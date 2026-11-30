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
  'id',
  'project',
  'role',
  'rule_key',
  'status',
  'valid_from',
  'valid_to',
  'supersedes',
  'owner',
];
const ALLOWED_DOC_FIELDS = new Set(DOC_FIELD_ORDER);

const CI_STATES = new Set(['RESOLVED', 'CLARIFY', 'GAP', 'CONFLICT']);
const CI_ORIGINS = new Set(['seed', 'co_evolved']);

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
      'approval',
      'exception',
      'pending',
      'attached',
      'see below',
      'sign-off',
      '例外',
      '审批',
      '附件',
    ]),
    ci_review_budget: 4,
    ci_max_token_multiplier: 1.35,
  }),
  aliases: Object.freeze({
    buckets: Object.freeze({}),
  }),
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
  'ci-suite': Object.freeze({
    cases: Object.freeze([]),
  }),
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

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function assertSafeId(value, label) {
  if (
    typeof value !== 'string' ||
    !SAFE_ID_RE.test(value) ||
    value.includes('..')
  ) {
    throw new StoreError('VALIDATION_ERROR', `Invalid ${label}: ${JSON.stringify(value)}`);
  }
  return value;
}

export function assertSafeBranch(name) {
  if (
    typeof name !== 'string' ||
    !SAFE_BRANCH_RE.test(name) ||
    name.includes('..') ||
    name.includes('//') ||
    name.includes('/.') ||
    name.endsWith('/') ||
    name.endsWith('.lock')
  ) {
    throw new StoreError('VALIDATION_ERROR', `Invalid branch name: ${JSON.stringify(name)}`);
  }
  return name;
}

function assertSafeRef(ref) {
  if (
    typeof ref !== 'string' ||
    !SAFE_REF_RE.test(ref) ||
    ref.includes('..') ||
    ref.startsWith('-')
  ) {
    throw new StoreError('VALIDATION_ERROR', `Invalid git ref: ${JSON.stringify(ref)}`);
  }
  return ref;
}

export function assertIsoDate(value, label) {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) {
    throw new StoreError('VALIDATION_ERROR', `Invalid ${label} (expected YYYY-MM-DD): ${JSON.stringify(value)}`);
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new StoreError('VALIDATION_ERROR', `Non-existent calendar date for ${label}: ${value}`);
  }
  return value;
}

function assertSingleLineString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0 || /[\r\n]/.test(value)) {
    throw new StoreError('VALIDATION_ERROR', `Invalid ${label}: must be a non-empty single-line string`);
  }
  return value.trim();
}

function assertBucketKey(key, label = 'bucket') {
  if (typeof key !== 'string') {
    throw new StoreError('VALIDATION_ERROR', `Invalid ${label}: ${JSON.stringify(key)}`);
  }
  const parts = key.split('::');
  if (parts.length !== 2) {
    throw new StoreError('VALIDATION_ERROR', `Invalid ${label} (expected <project|global>::<role>): ${key}`);
  }
  const [proj, role] = parts;
  if (proj !== 'global') assertSafeId(proj, `${label} project`);
  assertSafeId(role, `${label} role`);
  return key;
}

function assertAllowedKeys(obj, allowed, label) {
  if (!isPlainObject(obj)) {
    throw new StoreError('VALIDATION_ERROR', `${label} must be a JSON object`);
  }
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      throw new StoreError('VALIDATION_ERROR', `Unknown key "${key}" in ${label}`);
    }
  }
}

function assertIntInRange(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new StoreError('VALIDATION_ERROR', `${label} must be an integer in [${min}, ${max}]`);
  }
  return value;
}

function assertPathInside(baseDir, targetPath, label) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new StoreError('PATH_ERROR', `${label} escapes allowed root: ${targetPath}`);
  }
  return resolvedTarget;
}

// ---------------------------------------------------------------------------
// Frontmatter parser, serializer & document validator
// ---------------------------------------------------------------------------

function stripInlineComment(raw) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && inDouble) {
      i++;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (ch === '#' && !inSingle && !inDouble) {
      if (i === 0 || /\s/.test(raw[i - 1])) {
        return raw.slice(0, i).trim();
      }
    }
  }
  return raw.trim();
}

function parseYamlScalar(raw) {
  const value = stripInlineComment(raw);
  if (value === '' || value === 'null' || value === '~') return null;
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    try {
      return JSON.parse(value);
    } catch {
      throw new StoreError('VALIDATION_ERROR', `Malformed double-quoted YAML value: ${value}`);
    }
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
  let current = '';
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '\\' && inDouble) {
      current += ch + (inner[i + 1] ?? '');
      i++;
      continue;
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    if (ch === ',' && !inSingle && !inDouble) {
      items.push(parseYamlScalar(current));
      current = '';
    } else {
      current += ch;
    }
  }
  items.push(parseYamlScalar(current));
  return items;
}

function formatYamlScalar(value) {
  if (value === null || value === undefined) return 'null';
  const str = String(value);
  const needsQuote =
    str === '' ||
    str === 'null' ||
    str === '~' ||
    str === 'true' ||
    str === 'false' ||
    /^\s|\s$/.test(str) ||
    /[:#[\],'"\\{}&*!|>%@`]/.test(str);
  return needsQuote ? JSON.stringify(str) : str;
}

export function validateDoc(input) {
  if (!isPlainObject(input)) {
    throw new StoreError('VALIDATION_ERROR', 'Document must be an object');
  }
  const allowed = new Set([...DOC_FIELD_ORDER, 'body']);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) {
      throw new StoreError('VALIDATION_ERROR', `Unknown document field: "${key}"`);
    }
  }

  const id = assertSafeId(input.id, 'doc.id');
  const project =
    input.project === null || input.project === undefined
      ? null
      : assertSafeId(input.project, 'doc.project');
  const role = assertSafeId(input.role, 'doc.role');
  const rule_key =
    input.rule_key === null || input.rule_key === undefined
      ? null
      : assertSafeId(input.rule_key, 'doc.rule_key');

  if (!DOC_STATUSES.has(input.status)) {
    throw new StoreError(
      'VALIDATION_ERROR',
      `Invalid doc.status "${input.status}" (expected draft | approved)`
    );
  }

  const valid_from = assertIsoDate(input.valid_from, 'doc.valid_from');
  const valid_to =
    input.valid_to === null || input.valid_to === undefined
      ? null
      : assertIsoDate(input.valid_to, 'doc.valid_to');
  if (valid_to !== null && valid_to < valid_from) {
    throw new StoreError(
      'VALIDATION_ERROR',
      `doc.valid_to (${valid_to}) precedes doc.valid_from (${valid_from}) in ${id}`
    );
  }

  const rawSupersedes = input.supersedes ?? [];
  if (!Array.isArray(rawSupersedes)) {
    throw new StoreError('VALIDATION_ERROR', `doc.supersedes must be an array in ${id}`);
  }
  const supersedes = [];
  const seenSup = new Set();
  for (const target of rawSupersedes) {
    const supId = assertSafeId(target, `doc.supersedes entry in ${id}`);
    if (supId === id) {
      throw new StoreError('CYCLE_ERROR', `Document "${id}" cannot supersede itself`);
    }
    if (!seenSup.has(supId)) {
      seenSup.add(supId);
      supersedes.push(supId);
    }
  }

  const owner = assertSingleLineString(input.owner, `doc.owner in ${id}`);
  if (typeof input.body !== 'string' || input.body.trim().length === 0) {
    throw new StoreError('VALIDATION_ERROR', `doc.body must be non-empty in ${id}`);
  }

  return {
    id,
    project,
    role,
    rule_key,
    status: input.status,
    valid_from,
    valid_to,
    supersedes,
    owner,
    body: input.body.trimEnd(),
  };
}

export function parseDoc(markdown, sourceLabel = '<memory>') {
  if (typeof markdown !== 'string') {
    throw new StoreError('VALIDATION_ERROR', `Expected markdown string for ${sourceLabel}`);
  }
  const normalized = markdown.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!match) {
    throw new StoreError('VALIDATION_ERROR', `Missing or unclosed YAML frontmatter in ${sourceLabel}`);
  }

  const fmText = match[1];
  const body = normalized.slice(match[0].length);
  const meta = {};
  let activeArrayKey = null;

  for (const rawLine of fmText.split('\n')) {
    const trimmed = rawLine.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;

    if (/^\s+-\s+/.test(rawLine)) {
      if (!activeArrayKey) {
        throw new StoreError('VALIDATION_ERROR', `Unexpected list item "${rawLine}" in ${sourceLabel}`);
      }
      meta[activeArrayKey].push(parseYamlScalar(rawLine.replace(/^\s+-\s+/, '')));
      continue;
    }

    activeArrayKey = null;
    const colonIdx = rawLine.indexOf(':');
    if (colonIdx <= 0) {
      throw new StoreError('VALIDATION_ERROR', `Malformed frontmatter line "${rawLine}" in ${sourceLabel}`);
    }
    const key = rawLine.slice(0, colonIdx).trim();
    if (!ALLOWED_DOC_FIELDS.has(key)) {
      throw new StoreError('VALIDATION_ERROR', `Unknown frontmatter field "${key}" in ${sourceLabel}`);
    }
    if (Object.hasOwn(meta, key)) {
      throw new StoreError('VALIDATION_ERROR', `Duplicate frontmatter field "${key}" in ${sourceLabel}`);
    }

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

  return validateDoc({ ...meta, body });
}

export function formatDoc(input) {
  const doc = validateDoc(input);
  const lines = ['---'];
  for (const key of DOC_FIELD_ORDER) {
    const val = doc[key];
    if (key === 'supersedes') {
      const items = val.map(formatYamlScalar).join(', ');
      lines.push(`supersedes: [${items}]`);
    } else {
      lines.push(`${key}: ${formatYamlScalar(val)}`);
    }
  }
  lines.push('---', doc.body, '');
  return lines.join('\n');
}

export function canonicalDocPath(input) {
  const doc = validateDoc(input);
  if (doc.role !== DEFAULT_ROLE) {
    return path.posix.join('kb', 'overlays', doc.role, `${doc.id}.md`);
  }
  if (doc.project !== null) {
    return path.posix.join('kb', 'projects', doc.project, `${doc.id}.md`);
  }
  return path.posix.join('kb', 'base', `${doc.id}.md`);
}

// ---------------------------------------------------------------------------
// Harness schema validation (Track B)
// ---------------------------------------------------------------------------

export function validateHarness(name, data) {
  if (!Object.hasOwn(HARNESS_FILES, name)) {
    throw new StoreError('VALIDATION_ERROR', `Unknown harness artifact: "${name}"`);
  }

  if (name === 'retrieval') {
    assertAllowedKeys(
      data,
      new Set([
        'snippet_chars',
        'top_k',
        'page_in_max_docs',
        'page_in_triggers',
        'ci_review_budget',
        'ci_max_token_multiplier',
      ]),
      'harness/retrieval.json'
    );
    const snippet_chars = assertIntInRange(data.snippet_chars, 100, 100000, 'snippet_chars');
    const top_k = assertIntInRange(data.top_k, 1, 50, 'top_k');
    const page_in_max_docs = assertIntInRange(data.page_in_max_docs, 0, top_k, 'page_in_max_docs');
    if (!Array.isArray(data.page_in_triggers)) {
      throw new StoreError('VALIDATION_ERROR', 'page_in_triggers must be an array');
    }
    const page_in_triggers = data.page_in_triggers.map((t, i) =>
      assertSingleLineString(t, `page_in_triggers[${i}]`)
    );
    const ci_review_budget = assertIntInRange(data.ci_review_budget, 1, 100, 'ci_review_budget');
    if (
      typeof data.ci_max_token_multiplier !== 'number' ||
      !Number.isFinite(data.ci_max_token_multiplier) ||
      data.ci_max_token_multiplier < 1 ||
      data.ci_max_token_multiplier > 10
    ) {
      throw new StoreError('VALIDATION_ERROR', 'ci_max_token_multiplier must be a number in [1, 10]');
    }
    return {
      snippet_chars,
      top_k,
      page_in_max_docs,
      page_in_triggers,
      ci_review_budget,
      ci_max_token_multiplier: data.ci_max_token_multiplier,
    };
  }

  if (name === 'aliases') {
    assertAllowedKeys(data, new Set(['buckets']), 'harness/aliases.json');
    if (!isPlainObject(data.buckets)) {
      throw new StoreError('VALIDATION_ERROR', 'aliases.buckets must be an object');
    }
    const buckets = {};
    for (const [bucketKey, entries] of Object.entries(data.buckets)) {
      assertBucketKey(bucketKey, 'aliases bucket');
      if (!Array.isArray(entries)) {
        throw new StoreError('VALIDATION_ERROR', `aliases.buckets["${bucketKey}"] must be an array`);
      }
      buckets[bucketKey] = entries.map((entry, idx) => {
        const ctx = `aliases.buckets["${bucketKey}"][${idx}]`;
        assertAllowedKeys(entry, new Set(['alias', 'canonical', 'source', 'support_users']), ctx);
        return {
          alias: assertSingleLineString(entry.alias, `${ctx}.alias`),
          canonical: assertSingleLineString(entry.canonical, `${ctx}.canonical`),
          source: assertSingleLineString(entry.source, `${ctx}.source`),
          support_users: assertIntInRange(entry.support_users, 0, 100000, `${ctx}.support_users`),
        };
      });
    }
    return { buckets };
  }

  if (name === 'playbook') {
    assertAllowedKeys(data, new Set(['rules']), 'harness/playbook.json');
    if (!Array.isArray(data.rules)) {
      throw new StoreError('VALIDATION_ERROR', 'playbook.rules must be an array');
    }
    const seenIds = new Set();
    const rules = data.rules.map((rule, idx) => {
      const ctx = `playbook.rules[${idx}]`;
      assertAllowedKeys(
        rule,
        new Set(['id', 'bucket', 'kind', 'trigger', 'instruction', 'support_users']),
        ctx
      );
      const id = assertSafeId(rule.id, `${ctx}.id`);
      if (seenIds.has(id)) {
        throw new StoreError('VALIDATION_ERROR', `Duplicate playbook rule id: "${id}"`);
      }
      seenIds.add(id);
      const out = {
        id,
        bucket: assertBucketKey(rule.bucket, `${ctx}.bucket`),
        kind: assertSafeId(rule.kind, `${ctx}.kind`),
        trigger: assertSingleLineString(rule.trigger, `${ctx}.trigger`),
        instruction: assertSingleLineString(rule.instruction, `${ctx}.instruction`),
      };
      if (rule.support_users !== undefined) {
        out.support_users = assertIntInRange(rule.support_users, 0, 100000, `${ctx}.support_users`);
      }
      return out;
    });
    return { rules };
  }

  // ci-suite
  assertAllowedKeys(data, new Set(['cases']), 'harness/ci-suite.json');
  if (!Array.isArray(data.cases)) {
    throw new StoreError('VALIDATION_ERROR', 'ci-suite.cases must be an array');
  }
  const seenCaseIds = new Set();
  const cases = data.cases.map((tc, idx) => {
    const ctx = `ci-suite.cases[${idx}]`;
    assertAllowedKeys(
      tc,
      new Set([
        'id',
        'project',
        'role',
        'as_of',
        'question',
        'expected_state',
        'expected_answer',
        'must_cite',
        'forbidden_doc_ids',
        'origin',
      ]),
      ctx
    );
    const id = assertSafeId(tc.id, `${ctx}.id`);
    if (seenCaseIds.has(id)) {
      throw new StoreError('VALIDATION_ERROR', `Duplicate CI case id: "${id}"`);
    }
    seenCaseIds.add(id);
    const project = tc.project === null ? null : assertSafeId(tc.project, `${ctx}.project`);
    const role = assertSafeId(tc.role, `${ctx}.role`);
    const as_of = assertIsoDate(tc.as_of, `${ctx}.as_of`);
    const question = assertSingleLineString(tc.question, `${ctx}.question`);
    if (!CI_STATES.has(tc.expected_state)) {
      throw new StoreError('VALIDATION_ERROR', `Invalid ${ctx}.expected_state: ${tc.expected_state}`);
    }
    const expected_answer =
      tc.expected_answer === null
        ? null
        : assertSingleLineString(tc.expected_answer, `${ctx}.expected_answer`);
    if (!Array.isArray(tc.must_cite)) {
      throw new StoreError('VALIDATION_ERROR', `${ctx}.must_cite must be an array`);
    }
    if (!Array.isArray(tc.forbidden_doc_ids)) {
      throw new StoreError('VALIDATION_ERROR', `${ctx}.forbidden_doc_ids must be an array`);
    }
    if (!CI_ORIGINS.has(tc.origin)) {
      throw new StoreError('VALIDATION_ERROR', `Invalid ${ctx}.origin: ${tc.origin}`);
    }
    return {
      id,
      project,
      role,
      as_of,
      question,
      expected_state: tc.expected_state,
      expected_answer,
      must_cite: tc.must_cite.map((d, i) => assertSafeId(d, `${ctx}.must_cite[${i}]`)),
      forbidden_doc_ids: tc.forbidden_doc_ids.map((d, i) =>
        assertSafeId(d, `${ctx}.forbidden_doc_ids[${i}]`)
      ),
      origin: tc.origin,
    };
  });
  return { cases };
}

// ---------------------------------------------------------------------------
// File & Git primitives (strictly isolated to workspace root)
// ---------------------------------------------------------------------------

function writeFileAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}.${Math.random().toString(16).slice(2, 8)}`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, filePath);
}

function runGit(root, args, { allowUninitialized = false } = {}) {
  const absRoot = path.resolve(root);
  if (!allowUninitialized && !fs.existsSync(path.join(absRoot, '.git'))) {
    throw new StoreError('GIT_ERROR', `Not an initialized EvoHarness workspace: ${absRoot}`);
  }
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
  if (!fs.existsSync(path.join(root, '.git'))) {
    throw new StoreError('GIT_ERROR', `Workspace is not initialized: ${root}`);
  }

  const head = () => runGit(root, ['rev-parse', 'HEAD']).trim();

  const currentBranch = () =>
    runGit(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();

  const status = () => {
    const out = runGit(root, ['status', '--porcelain=v1', '-z']);
    if (!out) return [];
    const entries = [];
    const tokens = out.split('\0').filter(Boolean);
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const code = token.slice(0, 2);
      const filePath = token.slice(3);
      entries.push({ code, path: filePath });
      if (code.includes('R') || code.includes('C')) i++;
    }
    return entries;
  };

  const assertCleanTree = (action) => {
    if (status().length > 0) {
      throw new StoreError(
        'GIT_ERROR',
        `Cannot ${action}: working tree has uncommitted changes`
      );
    }
  };

  const commit = (message, { allowEmpty = false } = {}) => {
    const msg = assertSingleLineString(message, 'commit message');
    runGit(root, ['add', '-A']);
    const staged = runGit(root, ['diff', '--cached', '--name-only']).trim();
    if (!staged && !allowEmpty) {
      throw new StoreError('GIT_ERROR', 'Nothing to commit');
    }
    const args = ['commit', '-m', msg];
    if (allowEmpty) args.push('--allow-empty');
    runGit(root, args);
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
    if (shouldCheckout) {
      const args = ['checkout', '-b', name];
      if (fromRef !== null) args.push(fromRef);
      runGit(root, args);
    } else {
      const args = ['branch', name];
      if (fromRef !== null) args.push(fromRef);
      runGit(root, args);
    }
    return name;
  };

  const mergeBranch = (branch, { into = 'main', message = null } = {}) => {
    assertSafeBranch(branch);
    assertSafeBranch(into);
    if (branch === into) {
      throw new StoreError('VALIDATION_ERROR', `Cannot merge branch "${branch}" into itself`);
    }
    assertCleanTree(`merge ${branch} into ${into}`);
    const previous = currentBranch();
    if (previous !== into) runGit(root, ['checkout', into]);
    const mergeMsg = message
      ? assertSingleLineString(message, 'merge message')
      : `Merge branch '${branch}' into ${into}`;
    try {
      runGit(root, ['merge', '--no-ff', '-m', mergeMsg, branch]);
    } catch (err) {
      try {
        runGit(root, ['merge', '--abort']);
      } catch {
        // Already aborted or never entered MERGE_HEAD state.
      }
      if (previous !== into && previous !== 'HEAD') {
        try {
          runGit(root, ['checkout', previous]);
        } catch {
          // Best-effort restore.
        }
      }
      throw new StoreError(
        'CONFLICT_ERROR',
        `Failed to merge "${branch}" into "${into}": ${err.message}`,
        { cause: err }
      );
    }
    return head();
  };

  const deleteBranch = (name, { force = false } = {}) => {
    assertSafeBranch(name);
    if (name === 'main') {
      throw new StoreError('VALIDATION_ERROR', 'Refusing to delete protected branch "main"');
    }
    if (currentBranch() === name) {
      throw new StoreError('VALIDATION_ERROR', `Cannot delete currently checked-out branch "${name}"`);
    }
    runGit(root, ['branch', force ? '-D' : '-d', name]);
  };

  const diff = (fromRef = null, toRef = null) => {
    if (fromRef !== null) assertSafeRef(fromRef);
    if (toRef !== null) assertSafeRef(toRef);
    if (fromRef && toRef) return runGit(root, ['diff', `${fromRef}..${toRef}`]);
    if (fromRef) return runGit(root, ['diff', fromRef]);
    return runGit(root, ['diff', 'HEAD']);
  };

  const revertCommit = (commitHash, { message = null } = {}) => {
    assertSafeRef(commitHash);
    assertCleanTree(`revert ${commitHash}`);
    const revLine = runGit(root, ['rev-list', '--parents', '-n', '1', commitHash]).trim();
    const parts = revLine.split(/\s+/);
    const parents = parts.slice(1);
    const args = ['revert'];
    if (parents.length > 1) args.push('-m', '1');
    if (message !== null) {
      args.push('--no-commit', commitHash);
    } else {
      args.push('--no-edit', commitHash);
    }
    try {
      runGit(root, args);
      if (message !== null) {
        const msg = assertSingleLineString(message, 'revert message');
        runGit(root, ['commit', '-m', msg]);
      }
    } catch (err) {
      try {
        runGit(root, ['revert', '--abort']);
      } catch {
        // Best-effort cleanup.
      }
      throw new StoreError(
        'CONFLICT_ERROR',
        `Failed to revert "${commitHash}": ${err.message}`,
        { cause: err }
      );
    }
    return head();
  };

  const log = (limit = 20) => {
    assertIntInRange(limit, 1, 1000, 'log limit');
    const out = runGit(root, [
      'log',
      `-n`,
      String(limit),
      '--format=%H%x1f%h%x1f%P%x1f%an%x1f%aI%x1f%s%x1e',
    ]);
    return out
      .split('\x1e')
      .map((rec) => rec.trim())
      .filter(Boolean)
      .map((rec) => {
        const [hash, shortHash, parentsRaw, author, date, subject] = rec.split('\x1f');
        return {
          hash,
          shortHash,
          parents: parentsRaw ? parentsRaw.split(' ').filter(Boolean) : [],
          author,
          date,
          subject,
        };
      });
  };

  // Track A: Knowledge Base file I/O
  const writeDoc = (docInput) => {
    const doc = validateDoc(docInput);
    const relPath = canonicalDocPath(doc);
    const fullPath = assertPathInside(path.join(root, 'kb'), path.join(root, relPath), 'doc path');
    writeFileAtomic(fullPath, formatDoc(doc));
    return relPath;
  };

  const readDoc = (relPath) => {
    const fullPath = assertPathInside(path.join(root, 'kb'), path.join(root, relPath), 'doc path');
    const content = fs.readFileSync(fullPath, 'utf8');
    return parseDoc(content, relPath);
  };

  const deleteDoc = (relPath) => {
    const fullPath = assertPathInside(path.join(root, 'kb'), path.join(root, relPath), 'doc path');
    fs.rmSync(fullPath, { force: false });
  };

  const listProjects = () => {
    const projectsDir = path.join(root, 'kb', 'projects');
    if (!fs.existsSync(projectsDir)) return [];
    return fs
      .readdirSync(projectsDir, { withFileTypes: true })
      .filter((ent) => ent.isDirectory() && SAFE_ID_RE.test(ent.name))
      .map((ent) => ent.name)
      .sort();
  };

  // Track B: Harness declarative file I/O
  const readHarness = (name) => {
    if (!Object.hasOwn(HARNESS_FILES, name)) {
      throw new StoreError('VALIDATION_ERROR', `Unknown harness artifact: "${name}"`);
    }
    const fullPath = path.join(root, HARNESS_FILES[name]);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    } catch (err) {
      throw new StoreError('VALIDATION_ERROR', `Failed to parse ${HARNESS_FILES[name]}: ${err.message}`, {
        cause: err,
      });
    }
    return validateHarness(name, parsed);
  };

  const writeHarness = (name, data) => {
    const validated = validateHarness(name, data);
    const fullPath = path.join(root, HARNESS_FILES[name]);
    writeFileAtomic(fullPath, `${JSON.stringify(validated, null, 2)}\n`);
    return validated;
  };

  return Object.freeze({
    root,
    head,
    currentBranch,
    status,
    commit,
    checkout,
    createBranch,
    mergeBranch,
    deleteBranch,
    diff,
    revertCommit,
    log,
    writeDoc,
    readDoc,
    deleteDoc,
    listProjects,
    readHarness,
    writeHarness,
  });
}
