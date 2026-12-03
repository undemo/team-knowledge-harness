import { HARNESS_FILES } from '../src/store.mjs';
import { detectDivergences, summarizeDivergenceDocument } from '../src/divergence.mjs';
import { bucketOf, loadTraces } from '../src/signals.mjs';
import { displayMember, permits, requireMaintainer, requireScope } from './access.mjs';
import {
  createKnowledgeChange, docTitle, listDocuments, markSignalsProcessed, publishKnowledgeChange, readChange,
  readEvolution, recoverEvolutionStage, recoverKnowledgeChange, revertChange, runEvolution, summarizeSources,
} from './engine.mjs';
import { workspaceBus } from './events.mjs';
import { buildRepoMutationPayload } from './repo-view.mjs';
import { dateField, fail, field, now, today, uid } from './workspaces.mjs';

const titleFor = (item) => item.document?.title ?? (item.kind === 'verifier' && item.status === 'checked' ? '夜间召回自测' : {
  verifier: '新增回归用例', strategy: '更新回答策略', knowledge: '发布知识变更', revert: '回退已发布的变更',
}[item.kind]);

function accessibleChange(change, actor) {
  if (!change) return false;
  const entries = change.status === 'checked' ? change.selfTestChecks : change.cases;
  return change.scope ? permits(actor, change.scope) : entries?.some((item) => permits(actor, item));
}

export function shapeChange(change, actor) {
  const { id, title, kind, scope, status, baseSha, proposalSha, mergeSha, created_at, revertedBy, targetId } = change;
  return { id, title, kind, scope, status, baseSha, proposalSha, mergeSha, created_at, revertedBy, targetId,
    canRevert: actor.member.permission === 'maintainer' && ['knowledge', 'strategy'].includes(kind) && Boolean(mergeSha) && !revertedBy };
}

export function getChange(ws, actor, id) {
  const item = ws.log.get('change', id);
  if (!accessibleChange(item, actor)) fail(404, '找不到可查阅的变更。');
  const { allowedProjects, allowedRoles, includeTeam, userId } = actor;
  const detail = readChange(ws.store, { change: item, allowedProjects, allowedRoles, includeTeam, userId });
  if (!detail) fail(404, '找不到可查阅的变更。');
  const visibleCases = (item.restoredCaseIds ?? []).length ? ws.store.readHarness('ci-suite').cases.filter((c) =>
    permits(actor, c) && (actor.includeTeam || c.user_id === actor.userId || c.origin === 'seed')) : [];
  return { ...detail, ...shapeChange(item, actor), restoredCaseIds: visibleCases.filter((c) => item.restoredCaseIds.includes(c.id)).map((c) => c.id) };
}

function countDiffStats(diffText) {
  let additions = 0;
  let deletions = 0;
  let inHunk = false;
  for (const line of diffText.split('\n')) {
    if (line.startsWith('diff --git ')) inHunk = false;
    else if (line.startsWith('@@ ')) inHunk = true;
    else if (inHunk && line.startsWith('+')) additions++;
    else if (inHunk && line.startsWith('-')) deletions++;
  }
  return { additions, deletions };
}

function readTimelineChange(ws, actor, change) {
  if (!change.baseSha || !change.proposalSha) return null;
  try {
    return readChange(ws.store, { ...actor, change });
  } catch {
    return null;
  }
}

function changeAuthor(ws, actor, change) {
  if (change.kind === 'knowledge') {
    const owner = permits(actor, change.document) && change.document.owner;
    if (owner) return owner;
    const job = change.jobId && ws.log.get('job', change.jobId);
    return displayMember(job?.userId).name || '知识维护';
  }
  if (change.kind === 'verifier') {
    const verified = change.cases?.find((c) => c.origin === 'verified' && permits(actor, c) &&
      (actor.includeTeam || c.user_id === actor.userId));
    return verified ? displayMember(verified.user_id).name || '问答沉淀' : '系统校验';
  }
  return { strategy: '规则整理', revert: '维护者' }[change.kind];
}

function proposalSummary(change, detail) {
  if (change.kind === 'knowledge') {
    if (change.status === 'merged') return `${change.scope?.project || '通用'}文档修订（语义校验通过）`;
    if (change.status === 'blocked') return detail?.report?.conflicts?.length
      ? '语义冲突拦截，未合入主干' : '校验未通过，未合入主干';
  }
  if (change.kind !== 'strategy' || !detail?.report?.changed_files?.length || !detail.comparisonAvailable) return null;
  const headers = new Set(detail.diff.match(/^diff --git .+$/gm));
  const targets = [
    [HARNESS_FILES.aliases, '别名表'], [HARNESS_FILES.playbook, '应答规则'],
    [HARNESS_FILES.retrieval, '检索策略'], [HARNESS_FILES['ci-suite'], '校验题库'],
  ].filter(([path]) => detail.report.changed_files.includes(path) && headers.has(`diff --git a/${path} b/${path}`))
    .map(([, label]) => label);
  return targets.length ? `${targets.join(' / ')} · ${change.status === 'merged' ? '门禁通过' : '门禁未通过'}` : null;
}

export function listChanges(ws, actor, project) {
  return ws.log.all('change').reverse().filter((c) => c.status !== 'checked' && accessibleChange(c, actor) &&
    (!project || c.scope?.project === project || (!c.scope && c.cases?.some((item) => item.project === project && permits(actor, item)))))
    .map((change) => {
      const detail = readTimelineChange(ws, actor, change);
      return {
        ...shapeChange(change, actor), branch: change.branch ?? null, author: changeAuthor(ws, actor, change),
        diffStats: detail && detail.comparisonAvailable !== false ? countDiffStats(detail.diff) : null,
        proposalSummary: proposalSummary(change, detail),
      };
    });
}

function draftVisible(draft, actor) {
  return permits(actor, draft.scope) && (actor.includeTeam || draft.userId === actor.userId);
}

function draftAuthor(draft) {
  return (draft.users ?? [draft.userId]).filter(Boolean).map((id) => displayMember(id).name).join('、') || '睡眠进化';
}

function draftDiffStats(ws, actor, draft) {
  const detail = readTimelineChange(ws, actor, { ...draft, kind: 'draft' });
  const path = detail?.document?.path;
  if (path && detail.comparisonAvailable !== false) {
    const headers = [`diff --git a/${path} b/${path}`, `diff --git ${JSON.stringify(`a/${path}`)} ${JSON.stringify(`b/${path}`)}`];
    const block = detail.diff.split(/(?=^diff --git )/m).find((part) => headers.includes(part.split('\n', 1)[0]));
    if (block) return countDiffStats(block);
  }
  const body = draft.document.body.trimEnd();
  return { additions: body ? body.split(/\r\n?|\n/).length : 0, deletions: 0 };
}

export function documents(ws, actor, project, asOf) {
  const docs = listDocuments(ws.store, { allowedProjects: actor.allowedProjects, allowedRoles: actor.allowedRoles, project, asOf });
  const publications = new Map(ws.log.all('change').filter((c) => c.kind === 'knowledge' && c.mergeSha && c.document)
    .map((c) => [c.document.id, c]));
  const drafts = ws.log.all('draft').filter((d) => d.status === 'draft' && draftVisible(d, actor) && (!project || d.scope.project === project))
    .map((draft) => {
      const { id, title, document, status, signalIds, created_at, baseSha = null, proposalSha = null, branch = null, scope = null } = draft;
      const supersedesDocs = summarizeSources(document.supersedes, docs);
      const supersedes = supersedesDocs.map((doc) => doc.id);
      return {
        id, title, document: { ...document, supersedes }, status, signalIds, created_at, canPublish: actor.includeTeam,
        baseSha, proposalSha, branch, scope, diffStats: draftDiffStats(ws, actor, draft),
        createdBy: draft.createdBy ?? draftAuthor(draft),
        ...(draft.source && { source: draft.source }),
        kind: draft.kind === 'draft' ? (signalIds?.length ? 'pushback' : 'revision') : draft.kind,
        note: draft.note ?? '', conflictDocIds: (draft.conflictDocIds ?? []).filter((id) => supersedes.includes(id)), supersedesDocs,
      };
    });
  return { documents: docs.map((d) => {
    const publication = publications.get(d.id);
    return { ...d, sha: d.revision, changeId: publication?.id, merged_at: d.merged_at ?? publication?.created_at };
  }), drafts };
}

function jobVisible(job, actor) {
  return job && (job.userId === actor.userId || actor.includeTeam) && (job.scope ? permits(actor, job.scope) : actor.member.permission === 'maintainer');
}

export function jobDetails(ws, actor, id) {
  const job = ws.log.get('job', id);
  if (!jobVisible(job, actor)) fail(404, '找不到可查阅的运行记录。');
  const { kind, status, scope, created_at, updated_at, error, result } = job;
  const events = job.events.filter((e) => e.scope ? permits(actor, e.scope) : job.userId === actor.userId)
    .map(({ stage, title, status, scope, draftId, changeId }) => ({ stage, title, status, scope, draftId, changeId }));
  return { id, kind, status, scope, created_at, updated_at, error, events, canRetry: job.userId === actor.userId && status === 'failed',
    result: result ? { ...result, changeIds: events.flatMap((e) => e.changeId ? [e.changeId] : []) } : null };
}

export function evolution(ws, actor, project) {
  const view = readEvolution(ws.store, { ...actor, project, role: project ? actor.role : undefined });
  const changes = ws.log.all('change');
  const drafts = ws.log.all('draft');
  const groups = view.groups.map((group) => {
    const ids = new Set(group.signals.map((s) => s.signal_id));
    const change = changes.findLast((c) => accessibleChange(c, actor) && c.kind === 'strategy' && c.status === 'merged' && c.signalIds?.some((id) => ids.has(id)));
    const draft = drafts.findLast((d) => d.status === 'draft' && draftVisible(d, actor) && d.signalIds?.some((id) => ids.has(id)));
    return { ...group, changeId: change?.id, draftId: draft?.id,
      status: change ? 'used' : group.status,
      signals: group.signals.map((s) => ({
        id: s.signal_id, question: s.previousTrace?.original_input ?? s.previousTrace?.question,
        input: s.nextTrace?.original_input ?? s.nextTrace?.question ?? s.claimed_fact,
        member: displayMember(s.user_id).name, userId: s.user_id, turnId: s.prev_trace_id, sessionId: s.previousTrace?.session_id,
        type: s.type, ts: s.ts,
      })) };
  });
  const runs = ws.log.all('job').reverse().filter((j) => j.kind === 'sleep' && jobVisible(j, actor) &&
    (!project || !j.scope || j.scope.project === project)).map((j) => jobDetails(ws, actor, j.id));
  return { groups, gaps: view.gaps, runs, minUsers: view.minUsers };
}

export { jobVisible };

function saveArtifact(ws, job, stage, artifact, draft = null) {
  const bus = workspaceBus(ws);
  const changeKey = artifact.mergeSha ?? artifact.proposalSha ?? artifact.id ?? job.id;
  const eventKey = [stage, artifact.scope?.project, artifact.scope?.role, artifact.status, changeKey].join('/');
  if (job.events.some((e) => e.eventKey === eventKey)) return;
  if (artifact.status === 'noop' && job.events.some((e) => e.stage === stage &&
      e.scope?.project === artifact.scope?.project && e.scope?.role === artifact.scope?.role)) return;
  const title = titleFor(artifact) ?? '待负责人核实';
  const event = { stage, title, status: artifact.status, scope: artifact.scope, eventKey };
  if (artifact.kind === 'draft' || (artifact.kind === 'strategy' && artifact.status === 'merged')) {
    event.processedSignals = artifact.consideredSignalIds ?? artifact.signalIds;
  }
  let createdChange = null;
  ws.log.transaction(() => {
    if (artifact.kind === 'draft') {
      event.draftId = artifact.id;
      const existing = ws.log.get('draft', artifact.id);
      if (!existing) ws.log.put('draft', { ...artifact, kind: 'pushback', createdBy: draftAuthor(artifact),
        note: '', conflictDocIds: [], supersedesDocs: [], title, created_at: now() });
    } else if (artifact.status !== 'noop') {
      const id = `${artifact.kind}-${changeKey}`;
      event.changeId = id;
      createdChange = ws.log.put('change', { ...artifact, id, title, jobId: job.id, created_at: now() });
      if (draft && artifact.status === 'merged' && artifact.mergeSha) closeDraft(ws, draft, 'published', id);
    }
    job.events.push(event);
    job.updated_at = now();
    ws.log.put('job', job);
  });
  bus.emit('job.stage', {
    stage,
    title,
    status: artifact.status,
    scope: artifact.scope ?? job.scope ?? null,
    changeId: event.changeId ?? null,
    draftId: event.draftId ?? null,
    mergeSha: artifact.mergeSha ?? null,
    proposalSha: artifact.proposalSha ?? null,
    summary: artifact.report?.summary ?? null,
    impact: artifact.report?.impact ? {
      reviewed_count: artifact.report.impact.reviewed_count,
      updated_count: artifact.report.impact.updated?.length ?? 0,
      awakened_count: artifact.report.impact.awakened?.length ?? 0,
    } : null,
  }, { jobId: job.id });
  if (artifact.mergeSha || artifact.kind === 'draft') {
    bus.emit('repo.mutated', buildRepoMutationPayload(ws, {
      beforeSha: artifact.baseSha ?? null,
      afterSha: ws.store.head(),
      reason: stage,
      change: createdChange,
    }));
  }
}

function reviewableDraft(ws, actor, id) {
  if (!actor.includeTeam) fail(403, '需要负责人或维护者裁决草案。');
  const draft = ws.log.get('draft', field(id, '草案编号'));
  if (!draft || !draftVisible(draft, actor)) fail(404, '找不到可裁决的草案。');
  if (draft.status !== 'draft') fail(409, '这份草案已经处理。');
  if (draft.activeJobId && ['queued', 'running'].includes(ws.log.get('job', draft.activeJobId)?.status)) {
    fail(409, '这份草案已经在校验中。');
  }
  return draft;
}

function closeDraft(ws, draft, status, changeId) {
  if (ws.store.listBranches('pr/kb-draft-').includes(draft.branch)) ws.store.deleteBranch(draft.branch, true);
  ws.log.put('draft', { ...draft, status, activeJobId: null, changeId });
}

export function rejectDraft(ws, actor, id) {
  const draft = reviewableDraft(ws, actor, id);
  closeDraft(ws, draft, 'rejected');
  const head = ws.store.head();
  workspaceBus(ws).emit('repo.mutated', buildRepoMutationPayload(ws, { beforeSha: head, afterSha: head, reason: 'draft_rejected' }));
  return { draftId: id, status: 'rejected' };
}

function pendingJobDraft(ws, job) {
  const draft = job.draftId && ws.log.get('draft', job.draftId);
  return draft?.status === 'draft' && draft.activeJobId === job.id ? draft : null;
}

function draftMetadata(body, actor) {
  const kind = body.kind ?? 'revision';
  if (!['conflict', 'revision', 'pushback'].includes(kind)) fail(400, '请选择有效的草案类型。');
  const conflictDocIds = kind === 'conflict' ? body.conflictDocIds : [];
  if (kind === 'conflict' && (!Array.isArray(conflictDocIds) || new Set(conflictDocIds).size < 2 ||
      !Array.isArray(body.supersedes) || !conflictDocIds.every((id) => body.supersedes.includes(id)))) {
    fail(400, '冲突双方都须列入被替代的原文档。');
  }
  return { kind, createdBy: actor.member.name, note: body.note ? field(body.note, '提交附言', 4000) : '',
    conflictDocIds: [...new Set(conflictDocIds)] };
}

function prepareKnowledge(ws, actor, body) {
  const project = body.project || null;
  const role = body.role || actor.role;
  requireScope(actor, project, role);
  const draft = body.draftId ? reviewableDraft(ws, actor, body.draftId) : null;
  if (draft && (body.asDraft === true || draft.scope.project !== project || draft.scope.role !== role)) {
    fail(409, '请在原草案的范围内发布。');
  }
  const formal = actor.includeTeam && body.asDraft !== true;
  const metadata = formal ? null : draftMetadata(body, actor);
  const conflict = draft?.kind === 'conflict';
  const source = draft ? field(body.source, '已核实的资料来源', 4000) : body.source;
  const pr = createKnowledgeChange(ws.store, {
    project, role, title: field(body.title, '标题'), body: field(body.body, '资料正文', 180000),
    owner: field(body.owner ?? actor.member.name, '负责人'), validFrom: dateField(body.valid_from ?? today()),
    validTo: body.valid_to ? dateField(body.valid_to) : null, ruleKey: conflict ? draft.document.rule_key : body.rule_key || null,
    supersedes: conflict ? draft.document.supersedes : body.supersedes ?? [], source, formal,
  });
  return { pr, draft, metadata };
}

function saveDraft(ws, actor, pr, metadata) {
  return ws.log.put('draft', { ...pr, ...metadata, title: pr.document.title, created_at: now(), userId: actor.userId });
}

function inheritedDivergenceBody(docs, pairs) {
  const answerCount = new Set(pairs.flatMap(({ left, right }) => [left, right])).size;
  const claims = docs.map((doc) => `## ${docTitle(doc)}（${doc.id}）\n\n${summarizeDivergenceDocument(doc.body)}`);
  return [`涉及 ${answerCount} 条回答。`, ...claims].join('\n\n');
}

export function draftDivergences(ws, { scope = null, asOf, userId }) {
  const traces = loadTraces(ws.store.root).filter((trace) => !scope || bucketOf(trace) === bucketOf(scope));
  const seen = new Set(ws.log.all('draft').filter((draft) => draft.source === 'divergence')
    .map((draft) => JSON.stringify([bucketOf(draft.scope), draft.conflictDocIds])));
  const mountedByBucket = new Map();
  const created = [];
  for (const { bucket, project: answerProject, role: answerRole, conflictDocIds, differences, pairs } of detectDivergences(traces)) {
    if (!mountedByBucket.has(bucket)) {
      const scopedDocs = ws.store.mountKnowledge({ project: answerProject, role: answerRole, asOf }).docs;
      mountedByBucket.set(bucket, new Map(scopedDocs.map((doc) => [doc.id, doc])));
    }
    const mounted = mountedByBucket.get(bucket);
    const docs = conflictDocIds.map((id) => mounted.get(id));
    if (docs.some((doc) => !doc)) continue;
    const { project, role } = docs[0];
    if (docs.some((doc) => doc.project !== project || doc.role !== role)) continue;
    const inherited = project !== answerProject || role !== answerRole;
    if (inherited && docs.length !== 2) continue;
    const key = JSON.stringify([bucketOf({ project, role }), conflictDocIds]);
    if (seen.has(key)) continue;
    const actor = { userId, member: { name: '睡眠进化' }, role, allowedRoles: [role], allowedProjects: project ? [project] : [] };
    const body = inherited ? inheritedDivergenceBody(docs, pairs) : [
      '相近问题的回答引用了不同资料，且报告了不同数值。请核对各项数值的定义、适用范围和生效时间。',
      differences.map(({ unit, left, right }) => `- ${left.join('、')} ${unit} 与 ${right.join('、')} ${unit}`).join('\n'),
    ].join('\n\n');
    const { pr, metadata } = prepareKnowledge(ws, actor, {
      project, role, asDraft: true, kind: 'conflict', title: '待核实的知识冲突',
      body, owner: docs[0].owner ?? actor.member.name,
      supersedes: conflictDocIds, conflictDocIds, source: inherited ? undefined : 'divergence', valid_from: asOf,
    });
    created.push(saveDraft(ws, actor, pr, { ...metadata, source: 'divergence' }));
    seen.add(key);
  }
  return created;
}

// Every Git checkout and model call for a workspace shares one queue. Jobs publish
// each completed stage to SQLite so polling does not need to wait for that queue.
export function jobRunner(catalog, complete) {
  async function execute(ws, job) {
    const bus = workspaceBus(ws);
    job.status = 'running';
    ws.log.put('job', job);
    bus.emit('run.started', { kind: job.kind, status: 'running', scope: job.scope ?? null }, { jobId: job.id });
    const forwardProgress = (ev) => bus.emit(ev.type, { ...ev, scope: ev.scope ?? job.scope ?? null }, { jobId: job.id });
    try {
      if (ws.store.currentBranch() !== 'main') ws.store.checkout('main');
      if (job.kind === 'knowledge') {
        const draft = pendingJobDraft(ws, job);
        const saved = job.events.find((e) => e.stage === 'knowledge');
        if (!saved) {
          if (job.draftId && !draft) fail(409, '这份草案已由其他裁决处理。');
          const branch = job.pr.branch;
          let artifact = job.reviewed && recoverKnowledgeChange(ws.store, job.reviewed);
          if (!artifact) {
            artifact = await publishKnowledgeChange(ws.store, { branch, asOf: job.asOf, complete,
              onProgress: forwardProgress,
              onReviewed(result) { job.reviewed = result; ws.log.put('job', job); } });
          }
          if (draft) artifact.signalIds = draft.signalIds ?? [];
          saveArtifact(ws, job, 'knowledge', artifact, draft);
        } else if (draft && saved.status === 'merged') {
          closeDraft(ws, draft, 'published', saved.changeId);
        }
      } else {
        for (const prepared of Object.values(job.prepared ?? {})) {
          const recovered = recoverEvolutionStage(ws.store, prepared);
          if (recovered) saveArtifact(ws, job, prepared.stage, recovered);
        }
        const processed = job.events.flatMap((e) => e.processedSignals ?? []);
        if (processed.length) markSignalsProcessed(ws.store, processed);
        const proposals = ws.log.all('job').filter((j) => j.kind === 'knowledge' &&
          (!job.scope || (j.scope.project === job.scope.project && j.scope.role === job.scope.role)) &&
          (!j.draftId || pendingJobDraft(ws, j)) &&
          (j.status === 'failed' || j.events.some((e) => e.stage === 'knowledge' && e.status === 'blocked')));
        const save = ({ stage, artifact }) => {
          const origin = stage === 'knowledge' ? proposals.find((j) => j.pr.branch === artifact.branch) : null;
          const draft = origin && pendingJobDraft(ws, origin);
          if (draft) artifact.signalIds = draft.signalIds ?? [];
          saveArtifact(ws, job, stage, artifact, draft);
        };
        for (const review of Object.values(job.reviews ?? {})) {
          const recovered = recoverKnowledgeChange(ws.store, review);
          if (recovered) save({ stage: 'knowledge', artifact: recovered });
        }
        await runEvolution(ws.store, {
          id: job.id, scope: job.scope, asOf: job.asOf, complete, knowledgeBranches: proposals.map((j) => j.pr.branch),
          onProgress: forwardProgress,
          onReviewed(review) {
            job.reviews = { ...job.reviews, [review.branch]: review };
            ws.log.put('job', job);
          },
          onPrepared(entry) {
            const key = JSON.stringify([entry.stage, entry.artifact.scope]);
            job.prepared = { ...job.prepared, [key]: entry };
            ws.log.put('job', job);
          },
          onEvent: save,
        });
        if (draftDivergences(ws, { scope: job.scope, asOf: job.asOf, userId: job.userId }).length) {
          const head = ws.store.head();
          bus.emit('repo.mutated', buildRepoMutationPayload(ws, { beforeSha: head, afterSha: head, reason: 'draft_created' }));
        }
        const feedback = readEvolution(ws.store, { ...job.scope, includeTeam: true, allowedRoles: null });
        job.remainingCount = feedback.groups.filter((group) => group.status === 'accumulating').length;
      }
      job.status = 'done';
      job.result = { remainingCount: job.remainingCount, changeIds: job.events.flatMap((e) => e.changeId ? [e.changeId] : []) };
    } catch (error) {
      job.status = 'failed';
      job.error = error.status ? error.message : '运行中断。已完成的步骤已保存，可以重试。';
      console.error('Workspace job failed', job.id, error.message);
    } finally {
      if (ws.store.currentBranch() !== 'main') ws.store.checkout('main');
      job.updated_at = now();
      ws.log.put('job', job);
      bus.emit(job.status === 'done' ? 'run.completed' : 'run.failed', {
        kind: job.kind,
        status: job.status,
        scope: job.scope ?? null,
        result: job.result ?? null,
        error: job.error ?? null,
      }, { jobId: job.id });
    }
  }
  const enqueue = (ws, job) => catalog.enqueue(ws.id, () => execute(ws, job));

  function start(ws, actor, kind, body) {
    const key = field(body.requestId ?? uid(), '请求编号');
    const cached = ws.log.recalled(actor.userId, kind, key);
    if (cached) return cached;
    const job = { id: uid(), userId: actor.userId, kind, events: [], status: 'queued', asOf: dateField(body.asOf ?? today()), created_at: now() };
    job.updated_at = job.created_at;
    if (kind === 'knowledge') {
      const { pr, draft, metadata } = prepareKnowledge(ws, actor, body);
      if (metadata) {
        const result = ws.log.transaction(() => {
          saveDraft(ws, actor, pr, metadata);
          return ws.log.remember(actor.userId, kind, key, { draftId: pr.id, status: 'draft' });
        });
        workspaceBus(ws).emit('repo.mutated', buildRepoMutationPayload(ws, {
          beforeSha: pr.baseSha,
          afterSha: ws.store.head(),
          reason: 'draft',
        }));
        return result;
      }
      job.pr = pr;
      job.scope = pr.scope;
      job.draftId = draft?.id;
    } else {
      requireMaintainer(actor);
      job.scope = body.scope === 'workspace' ? null : { project: body.project || null, role: actor.role };
      if (job.scope) requireScope(actor, job.scope.project);
    }
  const response = ws.log.transaction(() => {
    ws.log.put('job', job);
    if (job.draftId) ws.log.put('draft', { ...ws.log.get('draft', job.draftId), activeJobId: job.id });
    return ws.log.remember(actor.userId, kind, key, { runId: job.id });
  });
  workspaceBus(ws).emit('run.queued', { kind: job.kind, status: 'queued', scope: job.scope ?? null }, { jobId: job.id });
  enqueue(ws, job);
  return response;
  }

  function retry(ws, actor, id) {
    const job = ws.log.get('job', id);
    if (!job || job.userId !== actor.userId || !jobVisible(job, actor)) fail(404, '找不到这次运行。');
    if (job.status === 'failed') {
      if (job.draftId && !pendingJobDraft(ws, job)) fail(409, '这份草案已由其他裁决处理。');
      job.status = 'queued';
      delete job.error;
      ws.log.put('job', job);
      enqueue(ws, job);
    }
    return { runId: job.id };
  }
  function resume(restoreFeedback) {
    for (const id of catalog.ids()) {
      const ws = catalog.open(id);
      const active = ws.log.all('job').filter((j) => j.status === 'queued' || j.status === 'running');
      if (ws.store.currentBranch() !== 'main') ws.store.checkout('main');
      for (const job of active) enqueue(ws, job);
      if (restoreFeedback && ws.log.all('turn').some((t) => t.feedback?.status === 'pending')) {
        catalog.enqueue(id, () => restoreFeedback(ws, complete));
      }
    }
  }
  return { start, resume, retry };
}

export function addCase(ws, actor, turnId) {
  if (!actor.includeTeam) fail(403, '需要负责人或维护者确认回归用例。');
  const turn = ws.log.get('turn', turnId);
  if (!turn || !permits(actor, turn.trace) || turn.userId !== actor.userId) fail(404, '找不到这条可验证的回答。');
  if (turn.trace.state !== 'RESOLVED' || !turn.trace.citations.length) fail(409, '请选择一条已回答且有引用的问答。');
  const suite = ws.store.readHarness('ci-suite');
  const id = `manual_${turn.id}`;
  const existing = ws.log.all('change').find((item) => item.cases?.some((c) => c.id === id));
  if (existing) return { id, changeId: existing.id };
  const entry = { id, origin: 'verified', project: turn.project, role: actor.role, as_of: turn.as_of,
    question: turn.trace.question, expected_state: 'RESOLVED', expected_answer: turn.trace.answer,
    must_cite: turn.trace.citations, forbidden_doc_ids: [], source_trace_id: turn.id, user_id: actor.userId };
  const baseSha = ws.store.head();
  suite.cases.push(entry);
  ws.store.writeHarness('ci-suite', suite);
  const sha = ws.store.commit('从已核实的问答加入回归用例');
  const change = ws.log.put('change', { id: `verifier-${sha}`, title: '从问答建立回归用例', kind: 'verifier', status: 'committed',
    scope: { project: turn.project, role: actor.role }, baseSha, proposalSha: sha, mergeSha: sha, created_at: now(), cases: [entry] });
  workspaceBus(ws).emit('repo.mutated', buildRepoMutationPayload(ws, {
    beforeSha: baseSha,
    afterSha: sha,
    reason: 'verifier_case',
    change,
  }));
  return { id, changeId: change.id };
}

export function revert(ws, actor, changeId, key) {
  requireMaintainer(actor);
  const target = ws.log.get('change', changeId);
  if (!accessibleChange(target, actor)) fail(404, '找不到可回退的提交。');
  const cached = ws.log.recalled(actor.userId, 'revert', key);
  if (cached) return cached;
  if (!shapeChange(target, actor).canRevert) fail(409, '这个提交当前无法回退。');
  const before = ws.store.head();
  const result = revertChange(ws.store, { mergeSha: target.mergeSha });
  const sha = result.commit ?? result.mergeSha;
  const id = `revert-${sha}`;
  let revertChangeRecord = null;
  const response = ws.log.transaction(() => {
    revertChangeRecord = ws.log.put('change', { id, title: `回退 · ${target.title}`, kind: 'revert', status: 'reverted', scope: target.scope,
      baseSha: before, proposalSha: sha, mergeSha: sha, targetId: target.id, created_at: now(),
      reopenedGapIds: result.reopenedGapIds, restoredCaseIds: result.restoredStaleCaseIds });
    ws.log.put('change', { ...target, revertedBy: id });
    return ws.log.remember(actor.userId, 'revert', key, { changeId: id, mergeSha: sha,
      reopenedGapIds: result.reopenedGapIds, restoredCaseIds: result.restoredStaleCaseIds ?? result.restoredCaseIds });
  });
  workspaceBus(ws).emit('git.op', { op: 'revert', branch: 'main', fromSha: before, toSha: sha, targetSha: target.mergeSha, scope: target.scope ?? null });
  workspaceBus(ws).emit('repo.mutated', buildRepoMutationPayload(ws, {
    beforeSha: before,
    afterSha: sha,
    reason: 'revert',
    change: revertChangeRecord,
  }));
  return response;
}
