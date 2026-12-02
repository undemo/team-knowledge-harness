import fs from 'node:fs';
import os from 'node:os';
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
    const scalar = typeof v === 'string' && (v === 'null' || v === '~' || /^["'\[]|[\r\n]/.test(v))
      ? JSON.stringify(v) : v;
    lines.push(k === 'supersedes' ? `supersedes: [${v.join(', ')}]` : `${k}: ${scalar ?? 'null'}`);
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

export function knowledgeMountCandidates({ project, role }, readDirectory) {
  const read = (dir, layer, rankOf) => readDirectory(dir).map((doc) => ({
    ...doc, layer, layerRank: rankOf(doc),
  }));
  return [
    ...read('kb/base', 'base', () => 0),
    ...(project ? read(`kb/projects/${project}`, 'project', () => 1) : []),
    ...(role !== DEFAULT_ROLE
      ? read(`kb/overlays/${role}`, 'overlay', (doc) => (doc.project ? 3 : 2))
          .filter((doc) => !doc.project || doc.project === project)
      : []),
  ];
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
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(root) },
  });
}

function gitBatch(root, args, input) {
  return execFileSync('git', args, {
    cwd: root,
    input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(root) },
  });
}

function cacheSet(map, key, value, limit = 32) {
  if (map.size >= limit) map.delete(map.keys().next().value);
  map.set(key, value);
  return value;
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
  const revParse = (ref) => run(['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]).trim();
  const head = () => revParse('HEAD');
  const currentBranch = () => run(['rev-parse', '--abbrev-ref', 'HEAD']).trim();

  const commit = (message, files = []) => {
    if (!files.length) run(['add', '-A']);
    run(['--literal-pathspecs', 'commit', '-m', message, ...(files.length ? ['--only', '--', ...files] : [])]);
    return head();
  };

  const checkout = (ref) => (run(['checkout', ref]), ref);

  const createBranch = (name, fromRef) => {
    run(fromRef ? ['checkout', '-b', name, fromRef] : ['checkout', '-b', name]);
    return name;
  };

  const mergeBranch = (branch, into = 'main') => {
    if (currentBranch() !== into) run(['checkout', into]);
    try {
      run(['merge', '--no-ff', '-m', `Merge branch '${branch}' into ${into}`, branch]);
    } catch (err) {
      if (fs.existsSync(path.join(root, '.git/MERGE_HEAD'))) run(['merge', '--abort']);
      throw err;
    }
    return head();
  };

  const mergeBase = (left, right) => run(['merge-base', revParse(left), revParse(right)]).trim();

  const findMerge = (proposal, base = 'main') => {
    const sha = revParse(proposal);
    const history = run(['log', '--first-parent', '--merges', '--format=%H %P', revParse(base)]).trim();
    const match = history.split('\n').map((entry) => entry.split(' ')).find(([, , parent]) => parent === sha);
    return match?.[0] ?? null;
  };

  const refreshBranch = (branch, base) => {
    const baseSha = revParse(base);
    if (mergeBase(branch, baseSha) === baseSha) return revParse(branch);
    const orig = currentBranch();
    checkout(branch);
    try {
      run(['rebase', baseSha]);
      return head();
    } catch (err) {
      run(['rebase', '--abort']);
      throw err;
    } finally {
      if (orig !== branch) checkout(orig);
    }
  };

  const deleteBranch = (name, force = false) => run(['branch', force ? '-D' : '-d', name]);

  const listBranches = (prefix = '') =>
    run(['branch', '--list', ...(prefix ? [`${prefix}*`] : []), '--format=%(refname:short)'])
      .trim()
      .split('\n')
      .filter(Boolean);

  const diff = (fromRef = 'HEAD', toRef, paths = []) => run([
    '--literal-pathspecs', '-c', 'core.quotePath=false', 'diff', '--no-ext-diff', '--no-renames',
    toRef ? `${revParse(fromRef)}..${revParse(toRef)}` : revParse(fromRef), '--', ...paths,
  ]);

  const changedFiles = (fromRef, toRef = 'HEAD') => {
    const fields = run(['diff', '--name-status', '-z', '--no-renames', `${revParse(fromRef)}..${revParse(toRef)}`])
      .split('\0').slice(0, -1);
    const files = [];
    for (let i = 0; i < fields.length; i += 2) files.push({ status: fields[i][0], path: fields[i + 1] });
    return files;
  };

  const commitParents = (ref) => run(['rev-list', '--parents', '-n', '1', revParse(ref)])
    .trim().split(' ').slice(1);

  const firstParentSuccessor = (base, ref = 'main') => {
    const sha = revParse(base);
    const next = run(['rev-list', '--first-parent', '--reverse', `${sha}..${revParse(ref)}`]).split('\n')[0];
    return next && commitParents(next)[0] === sha ? next : null;
  };

  const revertCommit = (hash) => {
    const sha = revParse(hash);
    const parents = commitParents(sha);
    try {
      run(['revert', '--no-edit', ...(parents.length > 1 ? ['-m', '1'] : []), sha]);
    } catch (err) {
      if (fs.existsSync(path.join(root, '.git/REVERT_HEAD'))) run(['revert', '--abort']);
      throw err;
    }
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

  const scanDir = (relDir) => {
    const abs = path.join(root, relDir);
    if (!fs.existsSync(abs)) return [];
    return fs.readdirSync(abs)
      .filter((f) => f.endsWith('.md'))
      .sort()
      .map((f) => {
        const doc = parseDoc(fs.readFileSync(path.join(abs, f), 'utf8'));
        return { ...doc, path: `${relDir}/${f}` };
      });
  };

  const writeDoc = (doc) => {
    const rel = docPath(doc);
    writeFile(path.join(root, rel), formatDoc(doc));
    return rel;
  };

  const readDoc = (rel, ref = null) => parseDoc(ref
    ? run(['show', `${revParse(ref)}:${rel}`])
    : fs.readFileSync(path.join(root, rel), 'utf8'));

  const docListCache = new Map();
  const changeDateCache = new Map();

  const listDocuments = (ref = 'HEAD') => {
    const sha = docListCache.has(ref) ? ref : revParse(ref);
    let cached = docListCache.get(sha);
    if (!cached) {
      const rels = run(['ls-tree', '-rz', '--name-only', sha, '--', 'kb/']).split('\0')
        .filter((rel) => rel.endsWith('.md'));
      if (!rels.length) {
        cached = cacheSet(docListCache, sha, []);
      } else {
        const raw = gitBatch(root, ['cat-file', '--batch'], rels.map((rel) => `${sha}:${rel}\n`).join(''));
        const docs = [];
        let offset = 0;
        for (const rel of rels) {
          const nl = raw.indexOf(0x0a, offset);
          const header = raw.subarray(offset, nl).toString('utf8');
          const parts = header.split(' ');
          if (parts[1] !== 'blob') {
            offset = nl + 1;
            continue;
          }
          const size = Number(parts[2]);
          const body = raw.subarray(nl + 1, nl + 1 + size).toString('utf8');
          docs.push({ ...parseDoc(body), path: rel });
          offset = nl + 1 + size + 1;
        }
        cached = cacheSet(docListCache, sha, docs);
      }
    }
    return cached.map((doc) => ({ ...doc, supersedes: [...doc.supersedes] }));
  };

  const fileChangeDate = (rel, ref = 'HEAD') => {
    const sha = changeDateCache.has(ref) ? ref : revParse(ref);
    if (rel.startsWith('kb/')) {
      let dates = changeDateCache.get(sha);
      if (!dates) {
        const logRaw = run([
          'log', '--first-parent', '-m', '-z', '--format=%x1e%cI%x00', '--name-only', sha, '--', 'kb/',
        ]);
        dates = new Map();
        let currentDate = null;
        for (const rawToken of logRaw.split('\0')) {
          const token = rawToken.replace(/^\n+/, '');
          if (!token) continue;
          if (token.startsWith('\x1e')) currentDate = token.slice(1).trim();
          else if (currentDate && !dates.has(token)) dates.set(token, currentDate);
        }
        cacheSet(changeDateCache, sha, dates);
      }
      return dates.get(rel) ?? null;
    }
    return run([
      '--literal-pathspecs', 'log', '--first-parent', '-m', '-1', '--format=%cI', sha, '--', rel,
    ]).trim().split('\n')[0] || null;
  };

  const listProjects = (role = DEFAULT_ROLE) => {
    const p = path.join(root, 'kb/projects');
    const projects = fs.existsSync(p)
      ? fs.readdirSync(p, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
      : [];
    if (role !== DEFAULT_ROLE) {
      projects.push(...scanDir(`kb/overlays/${role}`).map((d) => d.project).filter(Boolean));
    }
    return [...new Set(projects)].sort();
  };

  const countMdInDir = (relDir, predicate = null) => {
    const abs = path.join(root, relDir);
    if (!fs.existsSync(abs)) return 0;
    let count = 0;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const rel = `${relDir}/${entry.name}`;
      if (entry.isDirectory()) count += countMdInDir(rel, predicate);
      else if (entry.isFile() && entry.name.endsWith('.md')) {
        if (!predicate) count += 1;
        else {
          try {
            if (predicate(parseDoc(fs.readFileSync(path.join(root, rel), 'utf8')), rel)) count += 1;
          } catch { /* ignore malformed files during summary count */ }
        }
      }
    }
    return count;
  };

  const mountKnowledge = ({
    project = null,
    role = DEFAULT_ROLE,
    asOf = new Date().toISOString().slice(0, 10),
  } = {}) => {
    const candidates = knowledgeMountCandidates({ project, role }, scanDir);
    const resolved = resolveMountedDocs(candidates, asOf);

    const draftCount = countMdInDir('kb', (d) => d.status !== 'approved');
    let otherProjectCount = 0;
    const projectsRoot = path.join(root, 'kb/projects');
    if (fs.existsSync(projectsRoot)) {
      for (const entry of fs.readdirSync(projectsRoot, { withFileTypes: true })) {
        if (entry.isDirectory() && entry.name !== project) {
          otherProjectCount += countMdInDir(`kb/projects/${entry.name}`, (d) => d.status === 'approved');
        }
      }
    }
    if (role !== DEFAULT_ROLE && project) {
      otherProjectCount += countMdInDir(`kb/overlays/${role}`, (d) => d.status === 'approved' && Boolean(d.project) && d.project !== project);
    }
    let restrictedRoleCount = 0;
    const overlaysRoot = path.join(root, 'kb/overlays');
    if (fs.existsSync(overlaysRoot)) {
      for (const entry of fs.readdirSync(overlaysRoot, { withFileTypes: true })) {
        if (entry.isDirectory() && entry.name !== DEFAULT_ROLE && entry.name !== role) {
          restrictedRoleCount += countMdInDir(`kb/overlays/${entry.name}`, (d) => d.status === 'approved');
        }
      }
    }
    const approvedCandidates = candidates.filter((d) => d.status === 'approved');
    const scheduledCount = approvedCandidates.filter((d) => d.valid_from > asOf).length;
    const expiredCount = approvedCandidates.filter((d) => Boolean(d.valid_to) && d.valid_to < asOf).length;

    return {
      query: { project, role, asOf },
      ...resolved,
      blockedSummary: {
        draft: draftCount,
        restrictedRole: restrictedRoleCount,
        otherProject: otherProjectCount,
        scheduled: scheduledCount,
        expired: expiredCount,
      },
    };
  };

  const readHarness = (name, ref = null) => validateHarness(name, JSON.parse(ref
    ? run(['show', `${revParse(ref)}:${HARNESS_FILES[name]}`])
    : fs.readFileSync(path.join(root, HARNESS_FILES[name]), 'utf8')));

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
    root, revParse, head, currentBranch, commit, checkout, createBranch, mergeBranch, mergeBase, findMerge, refreshBranch,
    deleteBranch, listBranches, diff, changedFiles, commitParents, firstParentSuccessor, revertCommit, log,
    writeDoc, readDoc, listDocuments, listProjects, mountKnowledge, fileChangeDate,
    readHarness, writeHarness, readScopedHarness,
    async withRevision(ref, work) {
      const sha = revParse(ref);
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-revision-'));
      try {
        run(['worktree', 'add', '--detach', dir, sha]);
        try { return await work(openWorkspace(dir), sha); }
        finally { run(['worktree', 'remove', dir]); }
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
