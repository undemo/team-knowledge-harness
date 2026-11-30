import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const DEFAULT_ROLE = 'team';

const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SAFE_BRANCH_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/;
const SAFE_REF_RE = /^[A-Za-z0-9][A-Za-z0-9._/^~-]{0,127}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const DOC_STATUSES = new Set(['draft', 'approved']);
const DOC_FIELD_ORDER = [
  'id', 'project', 'role', 'rule_key',
  'status', 'valid_from', 'valid_to', 'supersedes', 'owner',
];
const DOC_FM_KEYS = new Set(DOC_FIELD_ORDER);
const DOC_OBJ_KEYS = new Set([...DOC_FIELD_ORDER, 'body']);

const CI_STATES = new Set(['RESOLVED', 'CLARIFY', 'GAP', 'CONFLICT']);
const CI_ORIGINS = new Set(['seed', 'co_evolved']);

const KEYS = Object.freeze({
  retrieval: new Set([
    'snippet_chars', 'top_k', 'page_in_max_docs',
    'page_in_triggers', 'ci_review_budget', 'ci_max_token_multiplier',
  ]),
  aliases: new Set(['buckets']),
  aliasEntry: new Set(['alias', 'canonical', 'source', 'support_users']),
  playbook: new Set(['rules']),
  playbookRule: new Set(['id', 'bucket', 'kind', 'trigger', 'instruction', 'support_users']),
  ciSuite: new Set(['cases']),
  ciCase: new Set([
    'id', 'project', 'role', 'as_of', 'question',
    'expected_state', 'expected_answer', 'must_cite', 'forbidden_doc_ids', 'origin',
  ]),
});

export const HARNESS_FILES = Object.freeze({
  retrieval: 'harness/retrieval.json',
  aliases: 'harness/aliases.json',
  playbook: 'harness/playbook.json',
  'ci-suite': 'harness/ci-suite.json',
});

export const DEFAULT_HARNESS = Object.freeze({
  retrieval: Object.freeze({
    snippet_chars: 2400,
    top_k: 5,
    page_in_max_docs: 2,
    page_in_triggers: Object.freeze([
      'approval', 'exception', 'pending', 'attached',
      'see below', 'sign-off', '例外', '审批', '附件',
    ]),
    ci_review_budget: 4,
    ci_max_token_multiplier: 1.35,
  }),
  aliases: Object.freeze({ buckets: Object.freeze({}) }),
  playbook: Object.freeze({
    rules: Object.freeze([
      Object.freeze({
        id: 'pb_001',
        bucket: 'global::team',
        kind: 'conflict_policy',
        trigger: 'conflicting numeric limits with overlapping valid window',
        instruction:
          '并列输出冲突双方的数值、来源 ID 与生效日期，严禁折中猜测，并生成向 owner 的最小确认问题。',
      }),
    ]),
  }),
  'ci-suite': Object.freeze({ cases: Object.freeze([]) }),
});

export class StoreError extends Error {
  constructor(code, message, options) {
    super(message, options);
    this.name = 'StoreError';
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Defensive validators
// ---------------------------------------------------------------------------

const assert = (cond, message, code = 'VALIDATION_ERROR') => {
  if (!cond) throw new StoreError(code, message);
};

const silently = (fn) => {
  try { fn(); } catch { /* best-effort cleanup */ }
};

const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

export function assertSafeId(value, label) {
  assert(
    typeof value === 'string' && SAFE_ID_RE.test(value) && !value.includes('..'),
    `Invalid ${label}: ${JSON.stringify(value)}`
  );
  return value;
}

const assertOptionalId = (value, label) =>
  value === null || value === undefined ? null : assertSafeId(value, label);

export function assertSafeBranch(name) {
  assert(
    typeof name === 'string' &&
      SAFE_BRANCH_RE.test(name) &&
      !name.includes('..') &&
      !name.includes('//') &&
      !name.includes('/.') &&
      !name.endsWith('/') &&
      !name.endsWith('.lock'),
    `Invalid branch name: ${JSON.stringify(name)}`
  );
  return name;
}

function assertSafeRef(ref) {
  assert(
    typeof ref === 'string' && SAFE_REF_RE.test(ref) && !ref.includes('..') && !ref.startsWith('-'),
    `Invalid git ref: ${JSON.stringify(ref)}`
  );
  return ref;
}

export function assertIsoDate(value, label) {
  assert(
    typeof value === 'string' && ISO_DATE_RE.test(value),
    `Invalid ${label} (expected YYYY-MM-DD): ${JSON.stringify(value)}`
  );
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  assert(
    dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d,
    `Non-existent calendar date for ${label}: ${value}`
  );
  return value;
}

function assertSingleLine(value, label) {
  assert(
    typeof value === 'string' && value.trim().length > 0 && !/[\r\n]/.test(value),
    `Invalid ${label}: must be a non-empty single-line string`
  );
  return value.trim();
}

function assertBucketKey(key, label = 'bucket') {
  assert(typeof key === 'string', `Invalid ${label}: ${JSON.stringify(key)}`);
  const parts = key.split('::');
  assert(parts.length === 2, `Invalid ${label} (expected <project|global>::<role>): ${key}`);
  const [proj, role] = parts;
  if (proj !== 'global') assertSafeId(proj, `${label} project`);
  assertSafeId(role, `${label} role`);
  return key;
}

function assertAllowedKeys(obj, allowed, label) {
  assert(isPlainObject(obj), `${label} must be a JSON object`);
  for (const key of Object.keys(obj)) {
    assert(allowed.has(key), `Unknown key "${key}" in ${label}`);
  }
}

function assertIntInRange(value, min, max, label) {
  assert(
    Number.isInteger(value) && value >= min && value <= max,
    `${label} must be an integer in [${min}, ${max}]`
  );
  return value;
}

function assertPathInside(baseDir, targetPath, label) {
  const base = path.resolve(baseDir);
  const target = path.resolve(targetPath);
  assert(
    target.startsWith(base + path.sep),
    `${label} escapes allowed root: ${targetPath}`,
    'PATH_ERROR'
  );
  return target;
}

function normalizeScope({ project = null, role = DEFAULT_ROLE } = {}) {
  return {
    project: assertOptionalId(project, 'project'),
    role: assertSafeId(role, 'role'),
  };
}

// ---------------------------------------------------------------------------
// Frontmatter parser, serializer & document validator (Track A)
// ---------------------------------------------------------------------------

function stripInlineComment(raw) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && inDouble) { i++; continue; }
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(raw[i - 1]))) {
      return raw.slice(0, i).trim();
    }
  }
  return raw.trim();
}

function parseYamlScalar(raw) {
  const value = stripInlineComment(raw);
  if (value === '' || value === 'null' || value === '~') return null;
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    try { return JSON.parse(value); }
    catch { throw new StoreError('VALIDATION_ERROR', `Malformed double-quoted YAML value: ${value}`); }
  }
  if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

function parseInlineArray(raw) {
  const inner = raw.slice(1, -1).trim();
  if (inner === '') return [];
  const items = [];
  let cur = '';
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '\\' && inDouble) { cur += ch + (inner[i + 1] ?? ''); i++; continue; }
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    if (ch === ',' && !inSingle && !inDouble) {
      items.push(parseYamlScalar(cur));
      cur = '';
    } else {
      cur += ch;
    }
  }
  items.push(parseYamlScalar(cur));
  return items;
}

function formatYamlScalar(value) {
  if (value === null || value === undefined) return 'null';
  const str = String(value);
  const needsQuote =
    str === '' ||
    /^(null|~|true|false)$/.test(str) ||
    /^\s|\s$/.test(str) ||
    /[:#[\],'"\\{}&*!|>%@`]/.test(str);
  return needsQuote ? JSON.stringify(str) : str;
}

export function validateDoc(input) {
  assertAllowedKeys(input, DOC_OBJ_KEYS, 'document');
  const id = assertSafeId(input.id, 'doc.id');
  const project = assertOptionalId(input.project, 'doc.project');
  const role = assertSafeId(input.role, 'doc.role');
  const rule_key = assertOptionalId(input.rule_key, 'doc.rule_key');
  assert(DOC_STATUSES.has(input.status), `Invalid doc.status "${input.status}" (expected draft | approved)`);

  const valid_from = assertIsoDate(input.valid_from, 'doc.valid_from');
  const valid_to =
    input.valid_to === null || input.valid_to === undefined
      ? null
      : assertIsoDate(input.valid_to, 'doc.valid_to');
  assert(
    valid_to === null || valid_to >= valid_from,
    `doc.valid_to (${valid_to}) precedes doc.valid_from (${valid_from}) in ${id}`
  );

  const rawSupersedes = input.supersedes ?? [];
  assert(Array.isArray(rawSupersedes), `doc.supersedes must be an array in ${id}`);
  const supersedes = [];
  const seen = new Set();
  for (const target of rawSupersedes) {
    const supId = assertSafeId(target, `doc.supersedes entry in ${id}`);
    assert(supId !== id, `Document "${id}" cannot supersede itself`, 'CYCLE_ERROR');
    if (!seen.has(supId)) { seen.add(supId); supersedes.push(supId); }
  }

  const owner = assertSingleLine(input.owner, `doc.owner in ${id}`);
  assert(typeof input.body === 'string' && input.body.trim().length > 0, `doc.body must be non-empty in ${id}`);

  return {
    id, project, role, rule_key,
    status: input.status, valid_from, valid_to, supersedes, owner,
    body: input.body.trimEnd(),
  };
}

export function parseDoc(markdown, sourceLabel = '<memory>') {
  assert(typeof markdown === 'string', `Expected markdown string for ${sourceLabel}`);
  const normalized = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  assert(match, `Missing or unclosed YAML frontmatter in ${sourceLabel}`);

  const meta = {};
  let activeArrayKey = null;

  for (const rawLine of match[1].split('\n')) {
    const trimmed = rawLine.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;

    if (/^\s*-\s+/.test(rawLine)) {
      assert(activeArrayKey, `Unexpected list item "${rawLine}" in ${sourceLabel}`);
      meta[activeArrayKey].push(parseYamlScalar(rawLine.replace(/^\s*-\s+/, '')));
      continue;
    }

    activeArrayKey = null;
    const colonIdx = rawLine.indexOf(':');
    assert(colonIdx > 0, `Malformed frontmatter line "${rawLine}" in ${sourceLabel}`);

    const key = rawLine.slice(0, colonIdx).trim();
    assert(DOC_FM_KEYS.has(key), `Unknown frontmatter field "${key}" in ${sourceLabel}`);
    assert(!Object.hasOwn(meta, key), `Duplicate frontmatter field "${key}" in ${sourceLabel}`);

    const rawValue = stripInlineComment(rawLine.slice(colonIdx + 1));
    if (rawValue === '' && key === 'supersedes') {
      meta[key] = [];
      activeArrayKey = key;
    } else if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
      meta[key] = parseInlineArray(rawValue);
    } else {
      meta[key] = parseYamlScalar(rawValue);
    }
  }

  return validateDoc({ ...meta, body: normalized.slice(match[0].length) });
}

export function formatDoc(input) {
  const doc = validateDoc(input);
  const lines = ['---'];
  for (const key of DOC_FIELD_ORDER) {
    const val = doc[key];
    lines.push(
      key === 'supersedes'
        ? `supersedes: [${val.map(formatYamlScalar).join(', ')}]`
        : `${key}: ${formatYamlScalar(val)}`
    );
  }
  lines.push('---', doc.body, '');
  return lines.join('\n');
}

export function canonicalDocPath(input) {
  const doc = validateDoc(input);
  if (doc.role !== DEFAULT_ROLE) return path.posix.join('kb', 'overlays', doc.role, `${doc.id}.md`);
  if (doc.project !== null) return path.posix.join('kb', 'projects', doc.project, `${doc.id}.md`);
  return path.posix.join('kb', 'base', `${doc.id}.md`);
}

// ---------------------------------------------------------------------------
// Harness schema validation (Track B)
// ---------------------------------------------------------------------------

const HARNESS_VALIDATORS = {
  retrieval(data) {
    assertAllowedKeys(data, KEYS.retrieval, 'harness/retrieval.json');
    const snippet_chars = assertIntInRange(data.snippet_chars, 100, 100000, 'snippet_chars');
    const top_k = assertIntInRange(data.top_k, 1, 50, 'top_k');
    const page_in_max_docs = assertIntInRange(data.page_in_max_docs, 0, top_k, 'page_in_max_docs');
    assert(Array.isArray(data.page_in_triggers), 'page_in_triggers must be an array');
    const page_in_triggers = data.page_in_triggers.map((t, i) =>
      assertSingleLine(t, `page_in_triggers[${i}]`)
    );
    const ci_review_budget = assertIntInRange(data.ci_review_budget, 1, 100, 'ci_review_budget');
    assert(
      typeof data.ci_max_token_multiplier === 'number' &&
        Number.isFinite(data.ci_max_token_multiplier) &&
        data.ci_max_token_multiplier >= 1 &&
        data.ci_max_token_multiplier <= 10,
      'ci_max_token_multiplier must be a number in [1, 10]'
    );
    return {
      snippet_chars, top_k, page_in_max_docs, page_in_triggers,
      ci_review_budget, ci_max_token_multiplier: data.ci_max_token_multiplier,
    };
  },

  aliases(data) {
    assertAllowedKeys(data, KEYS.aliases, 'harness/aliases.json');
    assert(isPlainObject(data.buckets), 'aliases.buckets must be an object');
    const buckets = {};
    for (const [bucketKey, entries] of Object.entries(data.buckets)) {
      assertBucketKey(bucketKey, 'aliases bucket');
      assert(Array.isArray(entries), `aliases.buckets["${bucketKey}"] must be an array`);
      buckets[bucketKey] = entries.map((entry, idx) => {
        const ctx = `aliases.buckets["${bucketKey}"][${idx}]`;
        assertAllowedKeys(entry, KEYS.aliasEntry, ctx);
        return {
          alias: assertSingleLine(entry.alias, `${ctx}.alias`),
          canonical: assertSingleLine(entry.canonical, `${ctx}.canonical`),
          source: assertSingleLine(entry.source, `${ctx}.source`),
          support_users: assertIntInRange(entry.support_users, 0, 100000, `${ctx}.support_users`),
        };
      });
    }
    return { buckets };
  },

  playbook(data) {
    assertAllowedKeys(data, KEYS.playbook, 'harness/playbook.json');
    assert(Array.isArray(data.rules), 'playbook.rules must be an array');
    const seen = new Set();
    const rules = data.rules.map((rule, idx) => {
      const ctx = `playbook.rules[${idx}]`;
      assertAllowedKeys(rule, KEYS.playbookRule, ctx);
      const id = assertSafeId(rule.id, `${ctx}.id`);
      assert(!seen.has(id), `Duplicate playbook rule id: "${id}"`);
      seen.add(id);
      const out = {
        id,
        bucket: assertBucketKey(rule.bucket, `${ctx}.bucket`),
        kind: assertSafeId(rule.kind, `${ctx}.kind`),
        trigger: assertSingleLine(rule.trigger, `${ctx}.trigger`),
        instruction: assertSingleLine(rule.instruction, `${ctx}.instruction`),
      };
      if (rule.support_users !== undefined) {
        out.support_users = assertIntInRange(rule.support_users, 0, 100000, `${ctx}.support_users`);
      }
      return out;
    });
    return { rules };
  },

  'ci-suite'(data) {
    assertAllowedKeys(data, KEYS.ciSuite, 'harness/ci-suite.json');
    assert(Array.isArray(data.cases), 'ci-suite.cases must be an array');
    const seen = new Set();
    const cases = data.cases.map((tc, idx) => {
      const ctx = `ci-suite.cases[${idx}]`;
      assertAllowedKeys(tc, KEYS.ciCase, ctx);
      const id = assertSafeId(tc.id, `${ctx}.id`);
      assert(!seen.has(id), `Duplicate CI case id: "${id}"`);
      seen.add(id);
      assert(CI_STATES.has(tc.expected_state), `Invalid ${ctx}.expected_state: ${tc.expected_state}`);
      assert(Array.isArray(tc.must_cite), `${ctx}.must_cite must be an array`);
      assert(Array.isArray(tc.forbidden_doc_ids), `${ctx}.forbidden_doc_ids must be an array`);
      assert(CI_ORIGINS.has(tc.origin), `Invalid ${ctx}.origin: ${tc.origin}`);
      return {
        id,
        project: assertOptionalId(tc.project, `${ctx}.project`),
        role: assertSafeId(tc.role, `${ctx}.role`),
        as_of: assertIsoDate(tc.as_of, `${ctx}.as_of`),
        question: assertSingleLine(tc.question, `${ctx}.question`),
        expected_state: tc.expected_state,
        expected_answer:
          tc.expected_answer === null ? null : assertSingleLine(tc.expected_answer, `${ctx}.expected_answer`),
        must_cite: tc.must_cite.map((d, i) => assertSafeId(d, `${ctx}.must_cite[${i}]`)),
        forbidden_doc_ids: tc.forbidden_doc_ids.map((d, i) =>
          assertSafeId(d, `${ctx}.forbidden_doc_ids[${i}]`)
        ),
        origin: tc.origin,
      };
    });
    return { cases };
  },
};

export function validateHarness(name, data) {
  assert(Object.hasOwn(HARNESS_VALIDATORS, name), `Unknown harness artifact: "${name}"`);
  return HARNESS_VALIDATORS[name](data);
}

// ---------------------------------------------------------------------------
// Bucket scoping & deterministic Overlay resolution (pure domain logic)
// ---------------------------------------------------------------------------

export function allowedBuckets(scope) {
  const { project, role } = normalizeScope(scope);
  const buckets = [`global::${DEFAULT_ROLE}`];
  if (project !== null) buckets.push(`${project}::${DEFAULT_ROLE}`);
  if (role !== DEFAULT_ROLE) {
    buckets.push(`global::${role}`);
    if (project !== null) buckets.push(`${project}::${role}`);
  }
  return buckets;
}

function detectSupersedesCycle(activeMap) {
  const state = new Map();
  const stack = [];
  const dfs = (id) => {
    state.set(id, 1);
    stack.push(id);
    for (const target of activeMap.get(id).supersedes) {
      if (!activeMap.has(target)) continue;
      const st = state.get(target) ?? 0;
      if (st === 1) {
        const cycle = [...stack.slice(stack.indexOf(target)), target].join(' -> ');
        throw new StoreError('CYCLE_ERROR', `Circular supersedes chain detected: ${cycle}`);
      }
      if (st === 0) dfs(target);
    }
    stack.pop();
    state.set(id, 2);
  };
  for (const id of activeMap.keys()) {
    if ((state.get(id) ?? 0) === 0) dfs(id);
  }
}

export function resolveMountedDocs(candidates, { asOf }) {
  assertIsoDate(asOf, 'asOf');

  const seenIds = new Set();
  for (const doc of candidates) {
    assert(!seenIds.has(doc.id), `Duplicate document id across mounted layers: "${doc.id}"`);
    seenIds.add(doc.id);
  }

  // Stage A: keep only approved documents effective on `asOf`.
  const active = candidates.filter(
    (doc) =>
      doc.status === 'approved' &&
      doc.valid_from <= asOf &&
      (doc.valid_to === null || asOf <= doc.valid_to)
  );

  // Stage B: evaluate explicit `supersedes` strictly within Stage A's active set.
  const activeMap = new Map(active.map((doc) => [doc.id, doc]));
  detectSupersedesCycle(activeMap);

  const explicitlySuperseded = new Set();
  for (const doc of active) {
    for (const target of doc.supersedes) {
      if (activeMap.has(target)) explicitlySuperseded.add(target);
    }
  }
  const remaining = active.filter((doc) => !explicitlySuperseded.has(doc.id));

  // Stage C: resolve `rule_key` precedence (layerRank DESC -> valid_from DESC).
  // Ties at the same highest layer and valid_from are preserved and surfaced as conflicts.
  const docs = [];
  const conflicts = [];
  const overridden = new Set();
  const byRuleKey = new Map();

  for (const doc of remaining) {
    if (doc.rule_key === null) { docs.push(doc); continue; }
    const group = byRuleKey.get(doc.rule_key) ?? [];
    group.push(doc);
    byRuleKey.set(doc.rule_key, group);
  }

  for (const [rule_key, group] of byRuleKey.entries()) {
    const maxRank = Math.max(...group.map((d) => d.layerRank));
    const topLayer = group.filter((d) => d.layerRank === maxRank);
    const maxValidFrom = topLayer.reduce(
      (max, d) => (d.valid_from > max ? d.valid_from : max),
      topLayer[0].valid_from
    );
    const winners = topLayer.filter((d) => d.valid_from === maxValidFrom);
    const winnerIds = new Set(winners.map((d) => d.id));

    for (const d of group) if (!winnerIds.has(d.id)) overridden.add(d.id);
    docs.push(...winners);

    if (winners.length > 1) {
      conflicts.push({
        rule_key,
        layer: winners[0].layer,
        valid_from: maxValidFrom,
        doc_ids: winners.map((d) => d.id).sort(),
      });
    }
  }

  docs.sort(
    (a, b) =>
      b.layerRank - a.layerRank ||
      b.valid_from.localeCompare(a.valid_from) ||
      a.id.localeCompare(b.id)
  );
  conflicts.sort((a, b) => a.rule_key.localeCompare(b.rule_key));
  const superseded = [...new Set([...explicitlySuperseded, ...overridden])].sort();

  return { docs, conflicts, superseded };
}

// ---------------------------------------------------------------------------
// File & Git primitives (strictly isolated to workspace root)
// ---------------------------------------------------------------------------

function writeFileAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}.${Math.random().toString(16).slice(2, 8)}`;
  try {
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, filePath);
  } catch (err) {
    silently(() => fs.rmSync(tmp, { force: true }));
    throw err;
  }
}

function runGit(root, args, { allowUninitialized = false } = {}) {
  const absRoot = path.resolve(root);
  assert(
    allowUninitialized || fs.existsSync(path.join(absRoot, '.git')),
    `Not an initialized EvoHarness workspace: ${absRoot}`,
    'GIT_ERROR'
  );
  try {
    return execFileSync('git', args, {
      cwd: absRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        // Physically prevents Git from climbing out into a parent repository.
        GIT_CEILING_DIRECTORIES: path.dirname(absRoot),
        GIT_TERMINAL_PROMPT: '0',
      },
    });
  } catch (err) {
    const stderr = err.stderr?.toString().trim() || err.message;
    throw new StoreError('GIT_ERROR', `git ${args.join(' ')} failed: ${stderr}`, { cause: err });
  }
}

export function initWorkspace(
  dir,
  { authorName = 'EvoHarness', authorEmail = 'harness@local' } = {}
) {
  const root = path.resolve(dir);
  for (const sub of ['kb/base', 'kb/projects', 'kb/overlays', 'harness', 'logs']) {
    fs.mkdirSync(path.join(root, sub), { recursive: true });
  }

  if (!fs.existsSync(path.join(root, '.git'))) {
    runGit(root, ['init', '-b', 'main'], { allowUninitialized: true });
    runGit(root, ['config', 'user.name', authorName]);
    runGit(root, ['config', 'user.email', authorEmail]);
    runGit(root, ['config', 'commit.gpgsign', 'false']);

    writeFileAtomic(path.join(root, '.gitignore'), 'logs/\n.DS_Store\n');
    for (const [name, relPath] of Object.entries(HARNESS_FILES)) {
      const validated = validateHarness(name, DEFAULT_HARNESS[name]);
      writeFileAtomic(path.join(root, relPath), `${JSON.stringify(validated, null, 2)}\n`);
    }

    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'Initialize EvoHarness dual-track workspace']);
  }

  return openWorkspace(root);
}

export function openWorkspace(dir) {
  const root = path.resolve(dir);
  const kbRoot = path.join(root, 'kb');
  assert(fs.existsSync(path.join(root, '.git')), `Workspace is not initialized: ${root}`, 'GIT_ERROR');

  const head = () => runGit(root, ['rev-parse', 'HEAD']).trim();
  const currentBranch = () => runGit(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();

  const status = () => {
    const out = runGit(root, ['status', '--porcelain=v1', '-uall', '-z']);
    if (!out) return [];
    const entries = [];
    const tokens = out.split('\0').filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      const code = tokens[i].slice(0, 2);
      entries.push({ code, path: tokens[i].slice(3) });
      if (code.includes('R') || code.includes('C')) i++;
    }
    return entries;
  };

  const assertCleanTree = (action) =>
    assert(status().length === 0, `Cannot ${action}: working tree has uncommitted changes`, 'GIT_ERROR');

  const commit = (message, { allowEmpty = false } = {}) => {
    const msg = assertSingleLine(message, 'commit message');
    runGit(root, ['add', '-A']);
    const staged = runGit(root, ['diff', '--cached', '--name-only']).trim();
    assert(staged || allowEmpty, 'Nothing to commit', 'GIT_ERROR');
    runGit(root, allowEmpty ? ['commit', '--allow-empty', '-m', msg] : ['commit', '-m', msg]);
    return head();
  };

  const checkout = (ref) => {
    assertSafeRef(ref);
    assertCleanTree(`checkout ${ref}`);
    runGit(root, ['checkout', ref]);
    return ref;
  };

  const createBranch = (name, { fromRef = null, checkout: shouldCheckout = true } = {}) => {
    assertSafeBranch(name);
    if (fromRef !== null) assertSafeRef(fromRef);
    assertCleanTree(`create branch ${name}`);
    const args = shouldCheckout ? ['checkout', '-b', name] : ['branch', name];
    if (fromRef !== null) args.push(fromRef);
    runGit(root, args);
    return name;
  };

  const mergeBranch = (branch, { into = 'main', message = null } = {}) => {
    assertSafeBranch(branch);
    assertSafeBranch(into);
    assert(branch !== into, `Cannot merge branch "${branch}" into itself`);
    assertCleanTree(`merge ${branch} into ${into}`);
    const previous = currentBranch();
    if (previous !== into) runGit(root, ['checkout', into]);
    const mergeMsg = message
      ? assertSingleLine(message, 'merge message')
      : `Merge branch '${branch}' into ${into}`;
    try {
      runGit(root, ['merge', '--no-ff', '-m', mergeMsg, branch]);
    } catch (err) {
      silently(() => runGit(root, ['merge', '--abort']));
      if (previous !== into && previous !== 'HEAD') silently(() => runGit(root, ['checkout', previous]));
      throw new StoreError('CONFLICT_ERROR', `Failed to merge "${branch}" into "${into}": ${err.message}`, {
        cause: err,
      });
    }
    return head();
  };

  const deleteBranch = (name, { force = false } = {}) => {
    assertSafeBranch(name);
    assert(name !== 'main', 'Refusing to delete protected branch "main"');
    assert(currentBranch() !== name, `Cannot delete currently checked-out branch "${name}"`);
    runGit(root, ['branch', force ? '-D' : '-d', name]);
  };

  const diff = (fromRef = null, toRef = null) => {
    if (fromRef !== null) assertSafeRef(fromRef);
    if (toRef !== null) assertSafeRef(toRef);
    if (fromRef && toRef) return runGit(root, ['diff', `${fromRef}..${toRef}`]);
    return runGit(root, ['diff', fromRef ?? 'HEAD']);
  };

  const revertCommit = (commitHash, { message = null } = {}) => {
    assertSafeRef(commitHash);
    assertCleanTree(`revert ${commitHash}`);
    const parents = runGit(root, ['rev-list', '--parents', '-n', '1', commitHash])
      .trim()
      .split(/\s+/)
      .slice(1);
    const args = ['revert', ...(parents.length > 1 ? ['-m', '1'] : [])];
    args.push(message !== null ? '--no-commit' : '--no-edit', commitHash);
    try {
      runGit(root, args);
      if (message !== null) {
        runGit(root, ['commit', '-m', assertSingleLine(message, 'revert message')]);
      }
    } catch (err) {
      silently(() => runGit(root, ['revert', '--abort']));
      throw new StoreError('CONFLICT_ERROR', `Failed to revert "${commitHash}": ${err.message}`, {
        cause: err,
      });
    }
    return head();
  };

  const log = (limit = 20) => {
    assertIntInRange(limit, 1, 1000, 'log limit');
    const out = runGit(root, ['log', '-n', String(limit), '--format=%H%x1f%h%x1f%P%x1f%an%x1f%aI%x1f%s%x1e']);
    return out
      .split('\x1e')
      .map((rec) => rec.trim())
      .filter(Boolean)
      .map((rec) => {
        const [hash, shortHash, parentsRaw, author, date, subject] = rec.split('\x1f');
        return {
          hash, shortHash, author, date, subject,
          parents: parentsRaw ? parentsRaw.split(' ').filter(Boolean) : [],
        };
      });
  };

  // Track A: Knowledge Base I/O & Overlay Mounting
  const writeDoc = (docInput) => {
    const doc = validateDoc(docInput);
    const relPath = canonicalDocPath(doc);
    writeFileAtomic(assertPathInside(kbRoot, path.join(root, relPath), 'doc path'), formatDoc(doc));
    return relPath;
  };

  const readDoc = (relPath) => {
    const fullPath = assertPathInside(kbRoot, path.join(root, relPath), 'doc path');
    return parseDoc(fs.readFileSync(fullPath, 'utf8'), relPath);
  };

  const deleteDoc = (relPath) => {
    fs.rmSync(assertPathInside(kbRoot, path.join(root, relPath), 'doc path'), { force: false });
  };

  const listProjects = () => {
    const dirPath = path.join(kbRoot, 'projects');
    if (!fs.existsSync(dirPath)) return [];
    return fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((ent) => ent.isDirectory() && SAFE_ID_RE.test(ent.name))
      .map((ent) => ent.name)
      .sort();
  };

  const scanLayerDir = (relDir) => {
    const absDir = assertPathInside(kbRoot, path.join(root, relDir), 'layer dir');
    if (!fs.existsSync(absDir)) return [];
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    for (const ent of entries) {
      assert(
        !(ent.isSymbolicLink() && ent.name.endsWith('.md')),
        `Symlink forbidden in kb layer: ${path.posix.join(relDir, ent.name)}`,
        'ISOLATION_VIOLATION'
      );
    }
    return entries
      .filter((ent) => ent.isFile() && ent.name.endsWith('.md'))
      .map((ent) => ent.name)
      .sort()
      .map((file) => {
        const relPath = path.posix.join(relDir, file);
        return { ...parseDoc(fs.readFileSync(path.join(absDir, file), 'utf8'), relPath), path: relPath };
      });
  };

  const mountKnowledge = ({
    project = null,
    role = DEFAULT_ROLE,
    asOf = new Date().toISOString().slice(0, 10),
  } = {}) => {
    const scope = normalizeScope({ project, role });
    assertIsoDate(asOf, 'asOf');
    const candidates = [];

    // Layer 0: global base
    for (const doc of scanLayerDir('kb/base')) {
      assert(
        doc.project === null && doc.role === DEFAULT_ROLE,
        `Base document "${doc.path}" must declare project: null and role: "${DEFAULT_ROLE}"`,
        'ISOLATION_VIOLATION'
      );
      candidates.push({ ...doc, layer: 'base', layerRank: 0 });
    }

    // Layer 1: current project (other projects' directories are never opened)
    if (scope.project !== null) {
      for (const doc of scanLayerDir(path.posix.join('kb', 'projects', scope.project))) {
        assert(
          doc.project === scope.project && doc.role === DEFAULT_ROLE,
          `Project document "${doc.path}" must declare project: "${scope.project}" and role: "${DEFAULT_ROLE}"`,
          'ISOLATION_VIOLATION'
        );
        candidates.push({ ...doc, layer: 'project', layerRank: 1 });
      }
    }

    // Layer 2/3: restricted role overlay (never opened for DEFAULT_ROLE; filtered by project)
    if (scope.role !== DEFAULT_ROLE) {
      for (const doc of scanLayerDir(path.posix.join('kb', 'overlays', scope.role))) {
        assert(
          doc.role === scope.role,
          `Overlay document "${doc.path}" must declare role: "${scope.role}"`,
          'ISOLATION_VIOLATION'
        );
        if (doc.project !== null && doc.project !== scope.project) continue;
        candidates.push({ ...doc, layer: 'overlay', layerRank: doc.project === null ? 2 : 3 });
      }
    }

    return {
      query: { ...scope, asOf },
      ...resolveMountedDocs(candidates, { asOf }),
    };
  };

  // Track B: Harness declarative I/O & Bucket-Scoped View
  const readHarness = (name) => {
    assert(Object.hasOwn(HARNESS_FILES, name), `Unknown harness artifact: "${name}"`);
    const fullPath = path.join(root, HARNESS_FILES[name]);
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8')); }
    catch (err) {
      throw new StoreError('VALIDATION_ERROR', `Failed to parse ${HARNESS_FILES[name]}: ${err.message}`, {
        cause: err,
      });
    }
    return validateHarness(name, parsed);
  };

  const writeHarness = (name, data) => {
    const validated = validateHarness(name, data);
    writeFileAtomic(path.join(root, HARNESS_FILES[name]), `${JSON.stringify(validated, null, 2)}\n`);
    return validated;
  };

  const readScopedHarness = (scopeInput) => {
    const scope = normalizeScope(scopeInput);
    const buckets = allowedBuckets(scope);
    const bucketRank = new Map(buckets.map((b, i) => [b, i]));
    const retrieval = readHarness('retrieval');
    const allAliases = readHarness('aliases');
    const allPlaybook = readHarness('playbook');

    const aliases = buckets.flatMap((bucket) =>
      (allAliases.buckets[bucket] ?? []).map((entry) => ({ ...entry, bucket }))
    );
    const playbook = allPlaybook.rules
      .filter((rule) => bucketRank.has(rule.bucket))
      .sort((a, b) => bucketRank.get(a.bucket) - bucketRank.get(b.bucket));

    return { query: scope, buckets, retrieval, aliases, playbook };
  };

  return Object.freeze({
    root, head, currentBranch, status, commit, checkout,
    createBranch, mergeBranch, deleteBranch, diff, revertCommit, log,
    writeDoc, readDoc, deleteDoc, listProjects, mountKnowledge,
    readHarness, writeHarness, readScopedHarness,
  });
}
