import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DEFAULT_ROLE = 'team';
const DOC_FIELDS = [
  'id', 'project', 'role', 'rule_key',
  'status', 'valid_from', 'valid_to', 'supersedes', 'owner',
];

export const HARNESS_FILES = {
  retrieval: 'harness/retrieval.json',
  aliases: 'harness/aliases.json',
  playbook: 'harness/playbook.json',
  'ci-suite': 'harness/ci-suite.json',
};

export const DEFAULT_HARNESS = {
  retrieval: {
    snippet_chars: 2400,
    preview_chars: 800,
    top_k: 5,
    page_in_max_docs: 2,
    page_in_triggers: [
      'approval', 'exception', 'pending', 'attached',
      'see below', 'sign-off', '例外', '审批', '附件',
    ],
    ci_review_budget: 4,
    ci_max_token_multiplier: 1.35,
  },
  aliases: { buckets: {} },
  playbook: {
    rules: [{
      id: 'pb_001',
      bucket: 'global::team',
      kind: 'conflict_policy',
      trigger: 'genuinely conflicting rules for the same subject with no later update or distinct scope',
      instruction: '并列输出冲突双方的数值、来源 ID 与生效日期，严禁折中猜测，并生成向 owner 的最小确认问题。',
    }],
  },
  'ci-suite': { cases: [] },
};

const HARNESS_CHECKS = {
  retrieval: (d) =>
    Number.isInteger(d?.snippet_chars) &&
    (d?.preview_chars === undefined || Number.isInteger(d.preview_chars)) &&
    Number.isInteger(d?.top_k) &&
    Number.isInteger(d?.page_in_max_docs) &&
    Array.isArray(d?.page_in_triggers),
  aliases: (d) => Boolean(d?.buckets && typeof d.buckets === 'object' && !Array.isArray(d.buckets)),
  playbook: (d) => Array.isArray(d?.rules),
  'ci-suite': (d) => Array.isArray(d?.cases),
};

export function validateHarness(name, data) {
  if (!HARNESS_CHECKS[name]?.(data)) throw new Error(`Invalid harness/${name}.json`);
  return data;
}

// --- Frontmatter & Track A paths ---

const parseScalar = (raw) => {
  const s = raw.trim();
  if (!s || s === 'null' || s === '~') return null;
  if (s.startsWith('"') && s.endsWith('"')) return JSON.parse(s);
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1);
  return s;
};

export function parseDoc(markdown) {
  const text = markdown.replace(/\r\n/g, '\n');
  const match = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!match) throw new Error('Missing YAML frontmatter');

  const meta = {};
  for (const line of match[1].split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0 || line.trim().startsWith('#')) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    meta[key] = val.startsWith('[') && val.endsWith(']')
      ? val.slice(1, -1).split(',').map(parseScalar).filter(Boolean)
      : parseScalar(val);
  }

  return {
    id: meta.id,
    project: meta.project ?? null,
    role: meta.role ?? DEFAULT_ROLE,
    rule_key: meta.rule_key ?? null,
    status: meta.status ?? 'draft',
    valid_from: meta.valid_from,
    valid_to: meta.valid_to ?? null,
    supersedes: Array.isArray(meta.supersedes) ? meta.supersedes : [],
    owner: meta.owner ?? null,
    body: text.slice(match[0].length).trimEnd(),
  };
}

export function formatDoc(doc) {
  const lines = ['---'];
  for (const k of DOC_FIELDS) {
    const v = doc[k] ?? (k === 'supersedes' ? [] : k === 'role' ? DEFAULT_ROLE : null);
    lines.push(k === 'supersedes' ? `supersedes: [${v.join(', ')}]` : `${k}: ${v ?? 'null'}`);
  }
  return `${lines.join('\n')}\n---\n${doc.body.trimEnd()}\n`;
}

export function docPath(doc) {
  const role = doc.role ?? DEFAULT_ROLE;
  if (role !== DEFAULT_ROLE) return `kb/overlays/${role}/${doc.id}.md`;
  if (doc.project) return `kb/projects/${doc.project}/${doc.id}.md`;
  return `kb/base/${doc.id}.md`;
}

// --- Overlay resolution & bucket scoping ---

export function allowedBuckets({ project = null, role = DEFAULT_ROLE } = {}) {
  const buckets = [`global::${DEFAULT_ROLE}`];
  if (project) buckets.push(`${project}::${DEFAULT_ROLE}`);
  if (role !== DEFAULT_ROLE) {
    buckets.push(`global::${role}`);
    if (project) buckets.push(`${project}::${role}`);
  }
  return buckets;
}

export function resolveMountedDocs(candidates, asOf) {
  const active = candidates.filter(
    (d) => d.status === 'approved' && d.valid_from <= asOf && (!d.valid_to || asOf <= d.valid_to)
  );

  const activeById = new Map(active.map((d) => [d.id, d]));
  const superseded = new Set();
  for (const d of active) {
    for (const targetId of d.supersedes) {
      const target = activeById.get(targetId);
      if (target && target.id !== d.id && d.layerRank >= target.layerRank) superseded.add(targetId);
    }
  }
  const live = active.filter((d) => !superseded.has(d.id));

  const docs = live.filter((d) => !d.rule_key);
  const conflicts = [];
  const groups = Object.groupBy(live.filter((d) => d.rule_key), (d) => d.rule_key);

  for (const [rule_key, group] of Object.entries(groups)) {
    const maxRank = Math.max(...group.map((d) => d.layerRank));
    const top = group.filter((d) => d.layerRank === maxRank);
    const maxDate = top.reduce((a, b) => (b.valid_from > a ? b.valid_from : a), top[0].valid_from);
    const winners = top.filter((d) => d.valid_from === maxDate);

    for (const d of group) if (!winners.includes(d)) superseded.add(d.id);
    docs.push(...winners);
    if (winners.length > 1) {
      conflicts.push({
        rule_key,
        layer: winners[0].layer,
        valid_from: maxDate,
        doc_ids: winners.map((d) => d.id).sort(),
      });
    }
  }

  docs.sort(
    (a, b) => b.layerRank - a.layerRank || b.valid_from.localeCompare(a.valid_from) || a.id.localeCompare(b.id)
  );
  return { docs, conflicts, superseded: [...superseded].sort() };
}

// --- Dual-track Git workspace ---

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function git(root, args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(root) },
  });
}

export function initWorkspace(dir) {
  const root = path.resolve(dir);
  for (const sub of ['kb/base', 'kb/projects', 'kb/overlays', 'harness', 'logs']) {
    fs.mkdirSync(path.join(root, sub), { recursive: true });
  }
  if (!fs.existsSync(path.join(root, '.git'))) {
    git(root, ['init', '-b', 'main']);
    git(root, ['config', 'user.name', 'EvoHarness']);
    git(root, ['config', 'user.email', 'harness@local']);
    git(root, ['config', 'commit.gpgsign', 'false']);
    writeFile(path.join(root, '.gitignore'), 'logs/\n.DS_Store\n');
    for (const [name, rel] of Object.entries(HARNESS_FILES)) {
      writeFile(path.join(root, rel), JSON.stringify(DEFAULT_HARNESS[name], null, 2) + '\n');
    }
    git(root, ['add', '-A']);
    git(root, ['commit', '-m', 'Initialize EvoHarness workspace']);
  }
  return openWorkspace(root);
}

export function openWorkspace(dir) {
  const root = path.resolve(dir);
  const run = (args) => git(root, args);
  const revParse = (ref) => run(['rev-parse', ref]).trim();
  const head = () => revParse('HEAD');
  const currentBranch = () => run(['rev-parse', '--abbrev-ref', 'HEAD']).trim();

  const commit = (message) => {
    run(['add', '-A']);
    run(['commit', '-m', message]);
    return head();
  };

  const checkout = (ref) => (run(['checkout', ref]), ref);

  const createBranch = (name, fromRef) => {
    run(fromRef ? ['checkout', '-b', name, fromRef] : ['checkout', '-b', name]);
    return name;
  };

  const mergeBranch = (branch, into = 'main') => {
    if (currentBranch() !== into) run(['checkout', into]);
    run(['merge', '--no-ff', '-m', `Merge branch '${branch}' into ${into}`, branch]);
    return head();
  };

  const deleteBranch = (name, force = false) => run(['branch', force ? '-D' : '-d', name]);

  const listBranches = (prefix = '') =>
    run(['branch', '--list', ...(prefix ? [`${prefix}*`] : []), '--format=%(refname:short)'])
      .trim()
      .split('\n')
      .filter(Boolean);

  const diff = (fromRef = 'HEAD', toRef) =>
    run(toRef ? ['diff', `${fromRef}..${toRef}`] : ['diff', fromRef]);

  const changedFiles = (fromRef, toRef = 'HEAD') =>
    run(['diff', '--name-status', '--no-renames', `${fromRef}..${toRef}`])
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [status, filePath] = line.split('\t');
        return { status: status[0], path: filePath };
      });

  const revertCommit = (hash) => {
    const parents = run(['rev-list', '--parents', '-n', '1', hash]).trim().split(/\s+/).slice(1);
    run(['revert', '--no-edit', ...(parents.length > 1 ? ['-m', '1'] : []), hash]);
    return head();
  };

  const log = (limit = 20) =>
    run(['log', '-n', String(limit), '--format=%H%x1f%h%x1f%aI%x1f%s'])
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [hash, shortHash, date, subject] = line.split('\x1f');
        return { hash, shortHash, date, subject };
      });

  const scanDir = (relDir, layer, rankOf) => {
    const abs = path.join(root, relDir);
    if (!fs.existsSync(abs)) return [];
    return fs.readdirSync(abs)
      .filter((f) => f.endsWith('.md'))
      .sort()
      .map((f) => {
        const doc = parseDoc(fs.readFileSync(path.join(abs, f), 'utf8'));
        return { ...doc, path: `${relDir}/${f}`, layer, layerRank: rankOf(doc) };
      });
  };

  const writeDoc = (doc) => {
    const rel = docPath(doc);
    writeFile(path.join(root, rel), formatDoc(doc));
    return rel;
  };

  const readDoc = (rel) => parseDoc(fs.readFileSync(path.join(root, rel), 'utf8'));

  const listProjects = () => {
    const p = path.join(root, 'kb/projects');
    return fs.existsSync(p)
      ? fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
      : [];
  };

  const mountKnowledge = ({
    project = null,
    role = DEFAULT_ROLE,
    asOf = new Date().toISOString().slice(0, 10),
  } = {}) => {
    const candidates = [
      ...scanDir('kb/base', 'base', () => 0),
      ...(project ? scanDir(`kb/projects/${project}`, 'project', () => 1) : []),
      ...(role !== DEFAULT_ROLE
        ? scanDir(`kb/overlays/${role}`, 'overlay', (d) => (d.project ? 3 : 2))
            .filter((d) => !d.project || d.project === project)
        : []),
    ];
    return { query: { project, role, asOf }, ...resolveMountedDocs(candidates, asOf) };
  };

  const readHarness = (name) =>
    validateHarness(name, JSON.parse(fs.readFileSync(path.join(root, HARNESS_FILES[name]), 'utf8')));

  const writeHarness = (name, data) => {
    validateHarness(name, data);
    writeFile(path.join(root, HARNESS_FILES[name]), JSON.stringify(data, null, 2) + '\n');
    return data;
  };

  const readScopedHarness = ({ project = null, role = DEFAULT_ROLE } = {}) => {
    const buckets = allowedBuckets({ project, role });
    const rank = new Map(buckets.map((b, i) => [b, i]));
    const allAliases = readHarness('aliases').buckets;
    const allRules = readHarness('playbook').rules;
    return {
      buckets,
      retrieval: readHarness('retrieval'),
      aliases: buckets.flatMap((b) => (allAliases[b] ?? []).map((e) => ({ ...e, bucket: b }))),
      playbook: allRules.filter((r) => rank.has(r.bucket)).sort((a, b) => rank.get(a.bucket) - rank.get(b.bucket)),
    };
  };

  return {
    root, revParse, head, currentBranch, commit, checkout, createBranch, mergeBranch,
    deleteBranch, listBranches, diff, changedFiles, revertCommit, log,
    writeDoc, readDoc, listProjects, mountKnowledge,
    readHarness, writeHarness, readScopedHarness,
  };
}
