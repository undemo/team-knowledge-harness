import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { model } from '../agent/index.mjs';
import { ask, completeWithPi, loadGaps } from '../src/awake.mjs';
import { isIsoDate } from '../src/ci.mjs';
import { bucketOf, captureSignal, loadSignals, loadTraces, parseBucket, signalClusterKey } from '../src/signals.mjs';
import { createKnowledgePR, digestKnowledgePR, inspectKnowledgeBranch, loadSleepState, recordKnowledgeRelease, recoverVerifierCommit, revertCommitWithLedger, runSleepCycle } from '../src/sleep.mjs';
import { allowedBuckets, HARNESS_FILES, resolveMountedDocs } from '../src/store.mjs';

export { markSignalsProcessed } from '../src/sleep.mjs';

export const ANSWER_MODEL = { id: model.id, name: model.name, provider: model.provider, temperature: 0, reasoning: 'none' };

const today = () => new Date().toISOString().slice(0, 10);
const scopeOf = ({ project = null, role = 'team' }) => ({ project, role });
const sameScope = (a, b) => a.project === b.project && a.role === b.role;

function requestError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function canRead(scope, { allowedProjects = null, allowedRoles = null } = {}) {
  return (!scope.project || allowedProjects == null || allowedProjects.includes(scope.project)) &&
    (scope.role === 'team' || allowedRoles == null || allowedRoles.includes(scope.role));
}

function checkDate(date) {
  if (!isIsoDate(date)) throw requestError('请输入有效的业务日期');
  return date;
}

function checkSegment(value, label) {
  if (!value || value.startsWith('.') || value === 'global' || /[\/\\:\x00-\x1f]/.test(value)) {
    throw requestError(`请输入有效的${label}`);
  }
  return value;
}

export function docTitle(doc) {
  return doc.body.match(/^#\s+(.+)$/m)?.[1] ?? doc.id;
}

function publicDoc(doc, revision, allowedIds = null) {
  return {
    ...doc,
    title: docTitle(doc),
    revision,
    supersedes: allowedIds ? doc.supersedes.filter((id) => allowedIds.has(id)) : doc.supersedes,
  };
}

function documentIndexes(store, ref, access) {
  const all = store.listDocuments(ref);
  return {
    all,
    ids: new Set(all.filter((doc) => doc.status === 'approved' && canRead(doc, access)).map((doc) => doc.id)),
  };
}

export function listDocuments(store, {
  project, role, asOf = today(), ref = 'main', allowedProjects = null, allowedRoles = null,
} = {}) {
  checkDate(asOf);
  const revision = store.revParse(ref);
  const { all, ids } = documentIndexes(store, revision, { allowedProjects, allowedRoles });
  const mountedByScope = new Map();
  return all.filter((doc) => doc.status === 'approved' && canRead(doc, { allowedProjects, allowedRoles }) &&
    (project === undefined || !doc.project || doc.project === project) &&
    (role === undefined || doc.role === 'team' || doc.role === role))
    .map((doc) => {
      const effectiveProject = project ?? doc.project;
      const effectiveRole = role ?? doc.role;
      const bucket = bucketOf({ project: effectiveProject, role: effectiveRole });
      if (!mountedByScope.has(bucket)) {
        const candidates = all.filter((item) => canRead(item, { allowedProjects, allowedRoles }) &&
          (!item.project || item.project === effectiveProject) && (item.role === 'team' || item.role === effectiveRole))
          .map((item) => ({ ...item, layerRank: (item.role === 'team' ? 0 : 2) + Number(Boolean(item.project)) }));
        mountedByScope.set(bucket, new Set(resolveMountedDocs(candidates, asOf).superseded));
      }
      const superseded = mountedByScope.get(bucket);
      const state = doc.valid_from > asOf ? 'scheduled' : doc.valid_to && doc.valid_to < asOf
        ? 'expired' : superseded.has(doc.id) ? 'superseded' : 'active';
      return { ...publicDoc(doc, revision, ids), state, merged_at: store.fileChangeDate(doc.path, revision) };
    });
}

export async function askTurn(store, {
  question, project = null, role = 'team', asOf = today(), userId, sessionId,
  previousTrace = null, previousTraces, allowedProjects = null, traceId, complete, onEvent = null,
}) {
  if (typeof question !== 'string' || !question.trim()) throw requestError('请输入问题');
  checkDate(asOf);
  if (project && !canRead({ project, role }, { allowedProjects })) throw requestError('项目不可访问', 403);
  return ask(store, {
    question, project, role, asOf, userId, sessionId, previousTrace, previousTraces, allowedProjects, traceId, complete, onEvent,
  });
}

export async function classifyTurn(store, { previousTrace, trace, question, complete }) {
  if (!previousTrace || !trace || previousTrace.trace_id === trace.trace_id ||
      previousTrace.user_id !== trace.user_id || previousTrace.session_id !== trace.session_id ||
      !sameScope(previousTrace, trace) || previousTrace.as_of !== trace.as_of ||
      previousTrace.state === 'CLARIFY' || trace.state === 'CLARIFY') return null;

  const existing = loadSignals(store.root).find((signal) =>
    signal.prev_trace_id === previousTrace.trace_id && signal.next_trace_id === trace.trace_id);
  return existing ?? captureSignal(store, {
    prevTrace: previousTrace, nextTrace: trace, nextInput: question ?? trace.original_input ?? trace.question, complete,
  });
}

export function readEvidence(store, { trace, docId, allowedProjects = [], allowedRoles = ['team'] }) {
  const access = { allowedProjects, allowedRoles };
  if (!trace?.revision || !canRead(trace, access) ||
      ![...(trace.retrieved_doc_ids ?? []), ...(trace.citations ?? [])].includes(docId)) return null;
  const { all, ids } = documentIndexes(store, trace.revision, access);
  const doc = all.find((item) => item.id === docId && item.status === 'approved' &&
    (!item.project || item.project === trace.project) && (item.role === 'team' || item.role === trace.role));
  return doc && canRead(doc, access)
    ? { ...publicDoc(doc, trace.revision, ids), merged_at: store.fileChangeDate(doc.path, trace.revision) }
    : null;
}

export function summarizeSources(ids, documents) {
  return ids.flatMap((id) => {
    const doc = documents.find((item) => item.id === id);
    return doc ? [{ id, title: doc.title, owner: doc.owner, valid_from: doc.valid_from }] : [];
  });
}

export function createKnowledgeChange(store, {
  id = randomUUID(), project = null, role = 'team', title, body, owner, validFrom = today(), validTo = null,
  supersedes = [], ruleKey = null, source = null, formal = false, base = 'main',
}) {
  if (!title?.trim() || /[\r\n]/.test(title) || !body?.trim() || !owner?.trim() || /[\r\n]/.test(owner)) {
    throw requestError('请填写单行标题、负责人及资料正文');
  }
  if (ruleKey && /[\r\n]/.test(ruleKey)) throw requestError('规则键须为单行');
  if (project) checkSegment(project, '项目名');
  checkSegment(role, '角色');
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw requestError('知识变更编号无效');
  checkDate(validFrom);
  if (validTo && checkDate(validTo) < validFrom) throw requestError('失效日期须等于或晚于生效日期');

  const scope = { project, role };
  const targets = Array.isArray(supersedes) ? supersedes : [supersedes];
  const originals = targets.length ? listDocuments(store, { project, role, ref: base }).filter((doc) => sameScope(doc, scope)) : [];
  const supersedesDocs = summarizeSources(targets, originals);
  if (supersedesDocs.length !== targets.length) {
    throw requestError('只能替代同项目、同可见角色的已发布资料');
  }
  const heading = `# ${title.trim()}`;
  const content = body.trim();
  const document = {
    id: `doc_${id}`,
    project,
    role,
    owner: owner.trim(),
    valid_from: validFrom,
    valid_to: validTo || null,
    supersedes: targets,
    rule_key: ruleKey?.trim() || null,
    status: formal ? 'approved' : 'draft',
    body: [content.startsWith(`${heading}\n`) ? content : `${heading}\n\n${content}`, source?.trim() ? `## 资料来源\n\n${source.trim()}` : null]
      .filter(Boolean).join('\n\n'),
  };
  const pr = createKnowledgePR(store, {
    id: formal ? id : `draft-${id}`, docs: document, message: `知识变更：${title.trim()}`, base,
  });
  return {
    id, ...pr, kind: formal ? 'knowledge' : 'draft', scope, ...scope, status: formal ? 'pending' : 'draft',
    document: publicDoc(document, pr.proposalSha),
    ...(!formal && { supersedesDocs }),
  };
}

function knowledgeArtifact(store, result, documents = null) {
  const { branch, status, report, baseSha, proposalSha, mergeCommit, ...ledger } = result;
  const docs = documents ?? inspectKnowledgeBranch(store, { branch: proposalSha, base: baseSha }).documents;
  const scope = docs.length && docs.every((doc) => sameScope(doc, docs[0])) ? scopeOf(docs[0]) : null;
  return {
    kind: 'knowledge', branch, status, report, baseSha, proposalSha, mergeSha: mergeCommit, scope, ...ledger,
    ...(scope ?? {}),
    ...(docs.length === 1 ? { document: publicDoc(docs[0], proposalSha) } : {}),
  };
}

export async function publishKnowledgeChange(store, { branch, base = 'main', asOf = today(), complete, onReviewed, onProgress = null }) {
  checkDate(asOf);
  if (!store.listBranches('pr/kb-').includes(branch)) throw requestError('知识提案不存在', 404);
  const { documents } = inspectKnowledgeBranch(store, { branch, base });
  if (!documents.length || documents.some((doc) => doc.status !== 'approved')) {
    throw requestError('请先核实草案并提交正式资料', 409);
  }

  return knowledgeArtifact(store, await digestKnowledgePR(store, { branch, base, asOf, complete, refresh: true, onReviewed, onProgress }));
}

export function recoverKnowledgeChange(store, { branch, baseSha, proposalSha, report }) {
  if (!report.pass) return null;
  const mergeCommit = store.findMerge(proposalSha);
  if (!mergeCommit) return null;
  const ledger = recordKnowledgeRelease(store, { report, mergeCommit });
  if (store.listBranches(branch).includes(branch) && store.revParse(branch) === proposalSha) store.deleteBranch(branch);
  return knowledgeArtifact(store, { status: 'merged', branch, baseSha, proposalSha, mergeCommit, report, ...ledger });
}

function draftArtifact(store, draft) {
  const scope = parseBucket(draft.bucket);
  const document = publicDoc(store.readDoc(draft.paths[0], draft.proposalSha), draft.proposalSha);
  return { ...draft, id: draft.doc_id, kind: 'draft', status: 'draft', scope, ...scope, document, signalIds: draft.signal_ids };
}

function strategyArtifact(entry) {
  const { result, pr, bucket, diagnosis, consideredSignalIds } = entry;
  const scope = parseBucket(bucket);
  const patch = pr?.patch;
  const evidence = [...(patch?.aliases ?? []), ...(patch?.playbook ?? [])].flatMap((item) => item.evidence_signal_ids ?? []);
  return {
    kind: 'strategy', scope, ...scope, bucket, status: result.status, branch: result.branch,
    baseSha: result.baseSha ?? null, proposalSha: result.proposalSha ?? null, mergeSha: result.mergeCommit,
    report: result.report, diagnosis, signalIds: patch?.retrieval ? consideredSignalIds : [...new Set(evidence)],
    consideredSignalIds,
  };
}

function summarizeSelfTest(checks) {
  return {
    tested: checks.length,
    cited: checks.filter((row) => row.cited).length,
    recalled: checks.filter((row) => row.recalled).length,
  };
}

function verifierArtifact({ baseSha, result: { commit, added, selfTest } }, scope, status) {
  const selfTestChecks = selfTest.results.map(({ project, role, cited, recalled }) => ({ project, role, cited, recalled }));
  return {
    kind: 'verifier', scope, ...(scope ?? {}), status, cases: added,
    selfTest: summarizeSelfTest(selfTestChecks), selfTestChecks,
    baseSha, proposalSha: commit, mergeSha: commit,
    signalIds: [...new Set(added.flatMap((item) => item.evidence_signal_ids))],
  };
}

export function recoverEvolutionStage(store, { stage, artifact }) {
  if (stage === 'verifier') {
    const commit = recoverVerifierCommit(store, artifact);
    return commit ? { ...artifact, mergeSha: commit, proposalSha: commit, status: 'committed' } : null;
  }
  if (stage === 'strategy' && artifact.report?.pass) {
    const { branch, baseSha, proposalSha } = artifact;
    const mergeSha = store.findMerge(proposalSha);
    if (!mergeSha || store.commitParents(mergeSha)[0] !== baseSha) return null;
    if (store.listBranches(branch).includes(branch) && store.revParse(branch) === proposalSha) store.deleteBranch(branch);
    return { ...artifact, mergeSha, status: 'merged' };
  }
  return null;
}

export async function runEvolution(store, {
  id, scope = null, knowledgeBranches = [], asOf = today(), complete, onEvent = () => {}, onReviewed, onPrepared = () => {}, onProgress = null,
}) {
  checkDate(asOf);
  const results = await runSleepCycle(store, {
    id, scope, knowledgeBranches, asOf, complete, formalOnly: true, onReviewed, onProgress,
    onPrepared(event) {
      const artifact = event.stage === 'verifier' ? verifierArtifact(event, scope, 'prepared') : strategyArtifact(event.entry);
      return onPrepared({ stage: event.stage, artifact });
    },
    async onEvent(event) {
      let artifact;
      if (event.stage === 'knowledge') artifact = knowledgeArtifact(store, event.result);
      if (event.stage === 'draft') artifact = draftArtifact(store, event.draft);
      if (event.stage === 'strategy') artifact = strategyArtifact(event.entry);
      if (event.stage === 'verifier') {
        const { commit, selfTest } = event.result;
        artifact = verifierArtifact(event, scope, commit ? 'committed' : selfTest.results.length ? 'checked' : 'noop');
      }
      await onEvent({ stage: event.stage, artifact });
    },
  });
  if (scope && !results.stage3.results.length) {
    await onEvent({
      stage: 'strategy',
      artifact: {
        kind: 'strategy', scope, ...scope, bucket: bucketOf(scope), status: 'noop', branch: null,
        baseSha: store.head(), proposalSha: null, mergeSha: null, report: null, signalIds: [],
      },
    });
  }
  return results;
}

function traceView(trace, access) {
  return trace && canRead(trace, access) ? trace : null;
}

function signalView(signal, traces, access, { includeTeam, userId }) {
  if (!canRead(parseBucket(signal.bucket), access) || (!includeTeam && signal.user_id !== userId)) return null;
  return {
    ...signal,
    previousTrace: traceView(traces.get(signal.prev_trace_id), access),
    nextTrace: traceView(traces.get(signal.next_trace_id), access),
  };
}

function feedbackTopic(signal, traces) {
  return signal.alias?.alias ?? signal.next_hop?.trigger ?? signal.claimed_fact ??
    traces.get(signal.prev_trace_id)?.question ?? signal.hindsight_hint ?? '待确认主题';
}

function feedbackCluster(signal, traces) {
  if (signal.type !== 'PUSHBACK') return signalClusterKey(signal, traces);
  const previous = traces.get(signal.prev_trace_id);
  const subject = previous?.citations?.length ? [...previous.citations].sort().join(',') : previous?.question;
  return `PUSHBACK::${subject ?? feedbackTopic(signal, traces)}`;
}

export function readEvolution(store, {
  project, role, userId, includeTeam = false, minUsers = 2, allowedProjects = null, allowedRoles = ['team'],
} = {}) {
  const access = { allowedProjects, allowedRoles };
  const view = { includeTeam, userId };
  const traces = new Map(loadTraces(store.root).map((trace) => [trace.trace_id, trace]));
  const processed = new Set(loadSleepState(store.root).processed_signal_ids);
  const scopeMatches = (scope) => canRead(scope, access) && (project === undefined || project === scope.project) &&
    (role === undefined || role === scope.role);
  const signalGroups = new Map();
  for (const signal of loadSignals(store.root)) {
    if (signal.type === 'NEUTRAL' || !scopeMatches(parseBucket(signal.bucket))) continue;
    const key = `${signal.bucket}::${feedbackCluster(signal, traces)}`;
    if (!signalGroups.has(key)) signalGroups.set(key, []);
    signalGroups.get(key).push(signal);
  }

  const groups = [];
  for (const signals of signalGroups.values()) {
    const visible = signals.map((signal) => signalView(signal, traces, access, view)).filter(Boolean);
    if (!visible.length) continue;
    const first = visible[0];
    const ownPending = visible.some((signal) => !processed.has(signal.signal_id));
    const pending = signals.filter((signal) => !processed.has(signal.signal_id));
    const memberCount = new Set((ownPending ? pending : signals).map((signal) => signal.user_id)).size;
    const isFact = first.type === 'PUSHBACK';
    const status = isFact ? 'pending_verification' : !ownPending ? 'used' : memberCount >= minUsers ? 'eligible' : 'accumulating';
    groups.push({
      id: first.signal_id, ...parseBucket(first.bucket), bucket: first.bucket, kind: first.type,
      topic: feedbackTopic(first, traces), memberCount, status, signals: visible,
    });
  }

  const gaps = loadGaps(store.root).filter((gap) => scopeMatches(gap) && (includeTeam || gap.asked_by_users.includes(userId)))
    .map(({ deferred_resolutions, asked_by_users, ...gap }) => ({
      ...gap,
      ...(includeTeam ? { asked_by_users } : {}),
      ...(deferred_resolutions?.length ? { scheduled_as_of: deferred_resolutions.at(-1).as_of } : {}),
    }));
  return { groups, clusters: groups, gaps, minUsers };
}

function scopeDiff(left, right, filePath) {
  const before = JSON.stringify(left, null, 2) + '\n';
  const after = JSON.stringify(right, null, 2) + '\n';
  if (before === after) return '';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-diff-'));
  try {
    const from = path.join(dir, 'before');
    const to = path.join(dir, 'after');
    fs.writeFileSync(from, before);
    fs.writeFileSync(to, after);
    const result = spawnSync('git', ['diff', '--no-index', '--no-color', '--unified=3', from, to], { encoding: 'utf8' });
    if (result.status !== 1) throw result.error ?? new Error(result.stderr);
    return result.stdout.split('\n').slice(4).reduce((diff, line) => diff + line + '\n',
      `diff --git a/${filePath} b/${filePath}\n--- a/${filePath}\n+++ b/${filePath}\n`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function visiblePaths(store, base, proposal, access) {
  const left = documentIndexes(store, base, access);
  const right = documentIndexes(store, proposal, access);
  const oldByPath = new Map(left.all.map((doc) => [doc.path, doc]));
  const newByPath = new Map(right.all.map((doc) => [doc.path, doc]));
  const paths = store.changedFiles(base, proposal).filter(({ path: filePath }) => {
    const before = oldByPath.get(filePath);
    const after = newByPath.get(filePath);
    return (before || after) && (!before || canRead(before, access)) && (!after || canRead(after, access));
  });
  return { paths, left, right, oldByPath, newByPath };
}

function safeKnowledgeDiff(store, base, proposal, material, { includeDraft = false } = {}) {
  const { paths, left, right, oldByPath, newByPath } = material;
  return paths.map(({ path: filePath }) => {
    const before = oldByPath.get(filePath);
    const after = newByPath.get(filePath);
    if (!includeDraft && [before, after].filter(Boolean).some((doc) => doc.status !== 'approved')) return '';
    const cleared = (!before || before.supersedes.every((id) => left.ids.has(id))) &&
      (!after || after.supersedes.every((id) => right.ids.has(id)));
    if (cleared) return store.diff(base, proposal, [filePath]);
    return scopeDiff(before ? publicDoc(before, base, left.ids) : null, after ? publicDoc(after, proposal, right.ids) : null, filePath);
  }).join('');
}

function cleanEvidence(entry, signalIds) {
  const { evidence_signal_ids, ...rest } = entry;
  return evidence_signal_ids
    ? { ...rest, evidence_signal_ids: evidence_signal_ids.filter((id) => signalIds.has(id)) }
    : rest;
}

function cleanCase(entry, context) {
  const { access, signalIds, docIds, includeTeam, userId } = context;
  if (!canRead(scopeOf(entry), access)) return null;
  if (entry.origin === 'co_evolved' && !includeTeam && !entry.evidence_signal_ids?.some((id) => signalIds.has(id))) return null;
  if (entry.origin === 'verified' && !includeTeam && entry.user_id !== userId) return null;
  const { forbidden_doc_ids, expected_answer, user_id, source_trace_id, ...rest } = cleanEvidence(entry, signalIds);
  return {
    ...rest,
    ...(expected_answer && (entry.origin !== 'co_evolved' || includeTeam) ? { expected_answer } : {}),
    ...(source_trace_id && (includeTeam || user_id === userId) ? { source_trace_id } : {}),
    must_cite: (entry.must_cite ?? []).filter((id) => docIds.has(id)),
  };
}

function filterKnowledgeReport(report, context, allowedPaths) {
  const { access, traces, gaps, includeTeam, userId, docIds } = context;
  const paths = new Set(allowedPaths.map((f) => f.path));
  const visibleRecord = (id) => {
    const trace = traces.get(id);
    const gap = gaps.get(id);
    return (trace && canRead(trace, access) && (includeTeam || trace.user_id === userId)) ||
      (gap && canRead(gap, access) && (includeTeam || gap.asked_by_users.includes(userId)));
  };
  const impact = report.impact;
  const record = (row) => canRead(row, access) && (visibleRecord(row.id) || visibleRecord(row.gap_id));
  const citations = (row) => row.citations ? { ...row, citations: row.citations.filter((id) => docIds.has(id)) } : row;
  const updated = impact.updated.filter(record).map(citations);
  const awakened = impact.awakened.filter(record).map(citations);
  const preserved = impact.preserved.filter(record);
  const conflicts = report.conflicts.filter((row) => canRead(row, access) &&
    row.doc_ids.every((id) => docIds.has(id)) && (includeTeam || row.kind === 'structural'));
  const reviewed = updated.length + awakened.length + preserved.filter((row) => row.reviewed).length;
  return {
    pass: report.pass, as_of: report.as_of, eval_as_of: report.eval_as_of,
    changed_docs: report.changed_docs.filter((doc) => paths.has(doc.path)),
    lint: {
      errors: report.lint.errors.filter((error) => paths.has(error.path)),
      conflicts: conflicts.filter((row) => row.kind === 'structural'),
    },
    conflicts,
    owner_confirmations: report.owner_confirmations.filter((row) =>
      canRead(row, access) && row.doc_ids.every((id) => docIds.has(id)) && (includeTeam || row.kind === 'structural')),
    impact: {
      updated, awakened, preserved, reviewed_count: reviewed,
      scoped_count: updated.length + awakened.length + preserved.length,
      overflow_likely_changed_ids: impact.overflow_likely_changed_ids.filter(visibleRecord),
      rank_order: impact.rank_order.filter((row) => visibleRecord(row.id)),
    },
    tokens: report.tokens, calls: report.calls,
  };
}

function filterStrategyReport(report, cases, context, fullCaseCount) {
  const { docIds, includeTeam } = context;
  const caseIds = new Set(cases.map((item) => item.id));
  const rows = report.cases.filter((row) => caseIds.has(row.id)).map((row) => ({
    ...row,
    base_citations: (row.base_citations ?? []).filter((id) => docIds.has(id)),
    pr_citations: (row.pr_citations ?? []).filter((id) => docIds.has(id)),
    reason: row.leaked ? '触发权限门禁' : includeTeam && !row.security_checked ? row.reason : '',
  }));
  const summary = report.summary && {
    ...report.summary, total_cases: rows.length,
    base_passed: rows.filter((row) => row.base_passed).length,
    pr_passed: rows.filter((row) => row.pr_passed).length,
    ...Object.fromEntries(['stale_skipped_ids', 'fixed_ids', 'regression_ids', 'leak_ids']
      .map((field) => [field, (report.summary[field] ?? []).filter((id) => caseIds.has(id))])),
  };
  const staticErrors = report.static_errors.map((err) => ({
    path: Object.values(HARNESS_FILES).includes(err.path) ? err.path : 'harness/',
    message: /forbidden|restricted/i.test(err.message) ? '变更引用了受限资料' :
      /provenance/.test(err.message) ? '反馈来源不符合发布门槛' :
      /bounds/.test(err.message) ? '检索参数超出允许范围' :
      /existing CI case/i.test(err.message) ? '变更修改了既有回归用例' : '文件未通过静态校验',
  }));
  if (summary?.reused_case_ids) {
    summary.reused_case_ids = summary.reused_case_ids.filter((id) => caseIds.has(id));
  }
  if (summary && rows.length !== fullCaseCount) {
    for (const key of ['base_tokens', 'pr_tokens', 'token_ratio', 'saved_tokens']) delete summary[key];
  }
  return {
    pass: report.pass, as_of: report.as_of, changed_files: report.changed_files,
    static_errors: staticErrors, reasons: report.reasons, summary, cases: rows, calls: report.calls, tokens: report.tokens,
  };
}

function scopedHarness(store, sha, context) {
  const { access, signalIds } = context;
  const permittedBucket = (bucket) => canRead(parseBucket(bucket), access);
  const { buckets } = store.readHarness('aliases', sha);
  const { rules } = store.readHarness('playbook', sha);
  const { cases } = store.readHarness('ci-suite', sha);
  return {
    retrieval: store.readHarness('retrieval', sha),
    aliases: {
      buckets: Object.fromEntries(Object.entries(buckets).filter(([bucket]) => permittedBucket(bucket))
        .map(([bucket, aliases]) => [bucket, aliases.map((entry) => cleanEvidence(entry, signalIds))])),
    },
    playbook: {
      rules: rules.filter((entry) => permittedBucket(entry.bucket))
        .map((entry) => cleanEvidence(entry, signalIds)),
    },
    'ci-suite': { cases: cases.map((entry) => cleanCase(entry, context)).filter(Boolean) },
  };
}

function harnessDiff(left, right, names = Object.keys(HARNESS_FILES)) {
  return names.map((name) => scopeDiff(left[name], right[name], HARNESS_FILES[name])).join('');
}

function failedPrivacyCheck(report) {
  return report?.reasons?.includes('privilege_leak') ||
    report?.static_errors?.some((error) => /forbidden|restricted/i.test(error.message));
}

function sourcesForChange(store, change, access, view, traces) {
  const allSignals = loadSignals(store.root);
  const visible = allSignals.map((signal) => signalView(signal, traces, access, view)).filter(Boolean);
  const wanted = new Set(change.signalIds ?? change.signal_ids ?? []);
  return {
    signals: visible.filter((signal) => wanted.has(signal.signal_id)),
    ids: new Set(visible.map((signal) => signal.signal_id)),
    fullyVisible: [...wanted].every((id) => visible.some((signal) => signal.signal_id === id)),
  };
}

export function readChange(store, {
  change, allowedProjects = null, allowedRoles = ['team'], includeTeam = false, userId,
} = {}) {
  if (!change || (change.scope && !canRead(change.scope, { allowedProjects, allowedRoles }))) return null;
  const {
    id, kind, scope, status, baseSha, proposalSha, mergeSha, branch, summary, createdAt, updatedAt, revertedBy,
  } = change;
  const detail = { id, kind, scope, ...(scope ?? {}), status, baseSha, proposalSha, mergeSha, branch, summary, createdAt, updatedAt, revertedBy };
  const access = { allowedProjects, allowedRoles };
  if (kind === 'verifier' && change.selfTestChecks) {
    const checks = change.selfTestChecks.filter((row) => canRead(row, access));
    if (checks.length) detail.selfTest = summarizeSelfTest(checks);
  }
  if (kind === 'verifier' && status === 'checked') detail.comparisonAvailable = false;
  if (!baseSha || !proposalSha) return { ...detail, report: null, diff: '', cases: [], signals: [] };

  const view = { includeTeam, userId };
  const traces = new Map(loadTraces(store.root).map((trace) => [trace.trace_id, trace]));
  const sources = sourcesForChange(store, change, access, view, traces);
  const material = visiblePaths(store, baseSha, proposalSha, access);
  const docIds = new Set([...material.left.ids, ...material.right.ids]);
  const context = {
    ...view, access, docIds, traces, signalIds: sources.ids,
    gaps: new Map(loadGaps(store.root).map((gap) => [gap.gap_id, gap])),
  };
  let report = null;
  let document;
  let cases = [];
  let diff = '';
  const comparisonAvailable = !failedPrivacyCheck(change.report);

  if (kind === 'knowledge' || kind === 'draft' || (kind === 'revert' && material.paths.length)) {
    if (!material.paths.length || (kind === 'draft' && !sources.fullyVisible)) return null;
    const changedDoc = change.document
      ? material.paths.map(({ path: filePath }) => material.newByPath.get(filePath))
        .find((doc) => doc?.id === change.document.id)
      : material.paths.length === 1 && material.newByPath.get(material.paths[0].path);
    if (changedDoc && (changedDoc.status === 'approved' || kind === 'draft')) {
      document = publicDoc(changedDoc, proposalSha, docIds);
    }
    diff = safeKnowledgeDiff(store, baseSha, proposalSha, material, { includeDraft: kind === 'draft' });
    if (change.report) report = filterKnowledgeReport(change.report, context, material.paths);
  } else if (kind === 'strategy' || kind === 'verifier' || kind === 'revert') {
    const left = scopedHarness(store, baseSha, context);
    const right = scopedHarness(store, proposalSha, context);
    if (kind === 'verifier') {
      const changedIds = new Set((change.cases ?? []).map((entry) => entry.id));
      cases = right['ci-suite'].cases.filter((entry) => changedIds.has(entry.id));
      if (changedIds.size && !cases.length) return null;
    }
    if (comparisonAvailable) diff = harnessDiff(left, right);
    if (change.report) {
      report = filterStrategyReport(change.report, right['ci-suite'].cases, context, change.report.cases.length);
      cases = report.cases;
    }
  }
  const reopenedGapIds = (change.reopenedGapIds ?? []).filter((gapId) => {
    const gap = context.gaps.get(gapId);
    return gap && canRead(gap, access) && (includeTeam || gap.asked_by_users.includes(userId));
  });
  const probationRules = change.probationRules?.filter((rule) => canRead(parseBucket(rule.bucket), access));
  return { ...detail, document, report, diff, cases, signals: sources.signals, reopenedGapIds, probationRules, comparisonAvailable };
}

function requireSha(store, sha) {
  if (typeof sha !== 'string' || !/^[0-9a-f]{40,64}$/.test(sha)) throw requestError('请选择固定的 Git 版本');
  try { return store.revParse(sha); }
  catch { throw requestError('工作区中找不到此版本', 404); }
}

function compareChanges(store, baseSha, proposalSha, { project, role }) {
  const access = {
    allowedProjects: project ? [project] : [],
    allowedRoles: [role],
  };
  const material = visiblePaths(store, baseSha, proposalSha, access);
  const docIds = new Set([...material.left.ids, ...material.right.ids]);
  const context = { access, docIds, signalIds: new Set(), includeTeam: false };
  const left = scopedHarness(store, baseSha, context);
  const right = scopedHarness(store, proposalSha, context);
  const buckets = new Set(allowedBuckets({ project, role }));
  for (const side of [left, right]) {
    for (const bucket of Object.keys(side.aliases.buckets)) {
      if (!buckets.has(bucket)) delete side.aliases.buckets[bucket];
    }
    side.playbook.rules = side.playbook.rules.filter((entry) => buckets.has(entry.bucket));
  }
  const names = ['retrieval', 'aliases', 'playbook'].filter((name) => JSON.stringify(left[name]) !== JSON.stringify(right[name]));
  const files = material.paths.filter(({ path: filePath }) =>
    [material.oldByPath.get(filePath), material.newByPath.get(filePath)].filter(Boolean).every((doc) => doc.status === 'approved'));
  const documentDiff = safeKnowledgeDiff(store, baseSha, proposalSha, { ...material, paths: files });
  const documents = files.map(({ path: filePath, status }) => {
    const doc = material.newByPath.get(filePath) ?? material.oldByPath.get(filePath);
    return { id: doc.id, title: docTitle(doc), path: filePath, status, ...scopeOf(doc) };
  });

  return {
    files: [...files, ...names.map((name) => ({ path: HARNESS_FILES[name], status: 'M' }))],
    documents,
    ...Object.fromEntries(names.map((name) => [name, { before: left[name], after: right[name] }])),
    diff: documentDiff + harnessDiff(left, right, names),
  };
}

const DIRECT_SYSTEM = '你是一名通用助手。请清楚、直接地回答用户的原始问题。';

export async function compareVersions(store, {
  baseSha, proposalSha, mode = 'versions', question, project = null, role = 'team', asOf = today(),
  userId, allowedProjects = null, allowedRoles = ['team'], complete = completeWithPi, onSideEvent = null,
}) {
  if (typeof question !== 'string' || !question.trim()) throw requestError('请输入比较问题');
  checkDate(asOf);
  const scope = { project, role };
  const access = { allowedProjects, allowedRoles };
  if (!canRead(scope, access)) throw requestError('当前身份无法访问该比较范围', 403);

  const emitSide = typeof onSideEvent === 'function' ? onSideEvent : null;
  const direct = ['direct', 'generic'].includes(mode);
  if (!direct && !['versions', 'version', 'sha'].includes(mode)) throw requestError('比较方式无效');
  const rightSha = requireSha(store, proposalSha ?? store.revParse('main'));
  const leftSha = direct ? null : requireSha(store, baseSha);
  const readVersion = (sha, sideName) => store.withRevision(sha, async (revision) => {
    const trace = await ask(revision, {
      question, project, role, asOf, userId, allowedProjects, record: false, complete,
      onEvent: emitSide ? (ev) => emitSide(sideName, ev) : null,
    });
    const { all, ids } = documentIndexes(revision, sha, access);
    const documents = trace.citations.map((id) => all.find((doc) => doc.id === id && ids.has(id)))
      .filter(Boolean).map((doc) => publicDoc(doc, sha, ids));
    return { ...trace, sha, documents, material: 'workspace' };
  });
  const runDirect = async () => {
    const t0 = performance.now();
    if (emitSide) emitSide('left', { type: 'llm.start', spanId: 'sp_direct', callIndex: 1, purpose: 'generic_direct', promptChars: question.length });
    let sawDelta = false;
    const handleDelta = emitSide ? (delta) => {
      sawDelta = true;
      emitSide('left', { type: 'llm.delta', spanId: 'sp_direct', callIndex: 1, purpose: 'generic_direct', rawDelta: delta, answerDelta: delta });
    } : undefined;
    const result = await complete(DIRECT_SYSTEM, question, handleDelta ? { onDelta: handleDelta, purpose: 'generic_direct' } : undefined);
    if (emitSide && !sawDelta && result.text) handleDelta(result.text);
    if (emitSide) {
      emitSide('left', {
        type: 'llm.end',
        spanId: 'sp_direct',
        callIndex: 1,
        purpose: 'generic_direct',
        action: 'answer',
        tokens: result.tokens,
        durationMs: Math.round(performance.now() - t0),
      });
    }
    return {
      sha: null, state: null, answer: result.text, tokens: result.tokens, calls: 1,
      documents: [], citations: [], retrieved_doc_ids: [], page_in_doc_ids: [], material: 'question_only',
    };
  };
  const sides = await Promise.allSettled([direct ? runDirect() : readVersion(leftSha, 'left'), readVersion(rightSha, 'right')]);
  const failure = sides.find((side) => side.status === 'rejected');
  if (failure) throw failure.reason;
  const [left, right] = sides.map((side) => side.value);
  return {
    mode: direct ? mode : 'versions', question, scope, asOf, as_of: asOf,
    model: complete === completeWithPi ? ANSWER_MODEL : { id: 'injected', name: '注入的回答模型' },
    left, right, changes: direct ? null : compareChanges(store, leftSha, rightSha, scope),
  };
}

export function revertChange(store, { mergeSha }) {
  const sha = requireSha(store, mergeSha);
  if (store.mergeBase(sha, 'main') !== sha || store.commitParents(sha).length !== 2) {
    throw requestError('请选择主分支上的合并提交', 409);
  }
  if (store.currentBranch() !== 'main') store.checkout('main');
  return revertCommitWithLedger(store, sha);
}
