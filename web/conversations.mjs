import { askTurn, classifyTurn, readEvidence, readEvolution } from './engine.mjs';
import { loadGaps } from '../src/awake.mjs';
import { loadTraces } from '../src/signals.mjs';
import { displayMember, permits, requireScope } from './access.mjs';
import { workspaceBus } from './events.mjs';
import { buildRepoMutationPayload } from './repo-view.mjs';
import { dateField, fail, field, now, today, uid } from './workspaces.mjs';

export function newSession(ws, actor) {
  return ws.log.put('session', { id: uid(), userId: actor.userId, title: '', updated_at: now() });
}

const captured = (signal) => ({
  status: 'captured', id: signal.signal_id, type: signal.type,
  label: { REPAIR: '已记下用语澄清', ADVANCE: '已记下后续步骤', PUSHBACK: '待负责人核实', NEUTRAL: '普通追问' }[signal.type],
});

function previousTurns(ws, actor, { session, project, asOf, resetContext }, cached) {
  if (cached ? !cached.prevId : resetContext) return [];
  const turns = ws.log.turns(session.id);
  const end = cached ? turns.findIndex((turn) => turn.id === cached.prevId) : turns.length - 1;
  const inScope = (turn) => turn?.userId === actor.userId && turn.trace.role === actor.role && permits(actor, turn.trace) &&
    (turn.as_of === asOf || turn.trace.requested_as_of === asOf) && (!project || turn.trace.project === project);
  if (!inScope(turns[end])) return [];
  const history = turns.slice(0, end + 1);
  return history.slice(Math.max(0, history.findLastIndex((turn) => turn.context_reset))).filter(inScope);
}

function canClassify(previous, trace) {
  return previous && previous.trace.project === trace.project && previous.as_of === trace.as_of &&
    previous.trace.role === trace.role && previous.trace.state !== 'CLARIFY' && trace.state !== 'CLARIFY';
}

async function classify(ws, previous, next, complete) {
  if (!canClassify(previous, next.trace)) return;
  previous.nextId = next.id;
  try {
    const signal = await classifyTurn(ws.store, { previousTrace: previous.trace, trace: next.trace, question: next.question, complete });
    previous.feedback = signal ? captured(signal) : null;
  } catch {
    previous.feedback = { status: 'failed', label: '反馈分类失败，可重试' };
  }
  ws.log.put('turn', previous);
}

function visibleTurn(ws, turn, feedbackGroups) {
  let feedback = turn.feedback;
  if (feedback?.id) {
    const change = ws.log.all('change').findLast((c) => c.signalIds?.includes(feedback.id) && c.status === 'merged');
    const draft = ws.log.all('draft').findLast((d) => d.signalIds?.includes(feedback.id));
    const group = feedbackGroups?.find((g) => g.signals.some((s) => s.signal_id === feedback.id));
    if (change) feedback = { ...feedback, label: '已用于变更', changeId: change.id };
    else if (draft) feedback = { ...feedback, label: '已形成待核实草案', draftId: draft.id };
    else if (group?.status === 'accumulating') feedback = { ...feedback, label: `继续积累 · ${group.memberCount} 位成员` };
    else if (group?.status === 'eligible') feedback = { ...feedback, label: '已达人数门槛，待运行学习周期' };
  }
  return { id: turn.id, question: turn.question, project: turn.project, as_of: turn.as_of,
    member: displayMember(turn.userId), sessionId: turn.sessionId, trace: turn.trace, feedback };
}

export function sessionTurns(ws, actor, id) {
  const session = ws.log.get('session', id);
  if (!session) fail(404, '对话不存在。');
  const readOnly = session.userId !== actor.userId;
  if (readOnly && !actor.includeTeam) fail(403, '你无法查看这段对话。');
  const turns = ws.log.turns(id).filter((t) => permits(actor, t.trace));
  const excerpts = new Set(turns.filter((t) => t.feedback?.type && t.feedback.type !== 'NEUTRAL').flatMap((t) => [t.id, t.nextId]));
  const feedbackGroups = excerpts.size ? readEvolution(ws.store, { ...actor, userId: session.userId, includeTeam: false }).groups : [];
  return { readOnly, member: displayMember(session.userId),
    turns: turns.filter((t) => !readOnly || excerpts.has(t.id)).map((t) => visibleTurn(ws, t, feedbackGroups)) };
}

export async function sendTurn(ws, actor, body, complete) {
  const prepared = prepareTurn(ws, actor, body);
  const { session, question, asOf, project, key, resetContext } = prepared;
  const cached = ws.log.recalled(actor.userId, 'turn', key);
  const finished = cached && ws.log.get('turn', cached.id);
  if (finished) return visibleTurn(ws, finished);
  const history = previousTurns(ws, actor, prepared, cached);
  const previous = history.at(-1);
  const reservation = cached ?? { id: `tr_${uid()}`, sessionId: session.id, question, project, asOf, resetContext, prevId: previous?.id };
  if (!cached) ws.log.remember(actor.userId, 'turn', key, reservation);
  const savedTrace = cached && loadTraces(ws.store.root).find((trace) => trace.trace_id === cached.id &&
    trace.user_id === actor.userId && trace.session_id === session.id);
  const trace = savedTrace || await askTurn(ws.store, { question, asOf, project, sessionId: session.id, role: actor.role, traceId: reservation.id,
    userId: actor.userId, previousTraces: history.map((turn) => turn.trace), allowedProjects: actor.allowedProjects, complete });
  const citationTitles = {};
  for (const docId of new Set([...(trace.citations ?? []), ...(trace.retrieved_doc_ids ?? []), ...(trace.page_in_doc_ids ?? [])])) {
    const doc = readEvidence(ws.store, { trace, docId, ...actor });
    if (doc) citationTitles[docId] = doc.title;
  }
  trace.citation_titles = citationTitles;
  if (trace.state === 'GAP') {
    trace.gap_id = loadGaps(ws.store.root).findLast((gap) => gap.project === trace.project && gap.role === trace.role &&
      gap.status === 'open' && gap.question === trace.question)?.gap_id;
  }
  const turn = { id: trace.trace_id, question, sessionId: session.id, userId: actor.userId,
    as_of: trace.as_of, project: trace.project, trace, ...(reservation.resetContext && { context_reset: true }) };
  const classifyPrevious = canClassify(previous, trace);
  ws.log.transaction(() => {
    if (classifyPrevious) ws.log.put('turn', { ...previous, nextId: turn.id, feedback: { status: 'pending', label: '正在整理反馈' } });
    ws.log.put('turn', turn);
    ws.log.put('session', { ...session, title: session.title || question.slice(0, 42), updated_at: now() });
    ws.log.remember(actor.userId, 'turn', key, reservation);
  });
  if (classifyPrevious) await classify(ws, previous, turn, complete);
  return visibleTurn(ws, turn);
}

export function prepareTurn(ws, actor, body) {
  const session = ws.log.get('session', field(body.sessionId, '会话编号'));
  if (!session || session.userId !== actor.userId) fail(403, '请在自己的对话中提问。');
  const question = field(body.question, '问题', 5000);
  const asOf = dateField(body.asOf ?? today());
  const project = body.project || null;
  requireScope(actor, project);
  const key = field(body.requestId ?? uid(), '请求编号');
  const cached = ws.log.recalled(actor.userId, 'turn', key);
  if (cached?.sessionId && (cached.sessionId !== session.id || cached.question !== question || cached.project !== project || cached.asOf !== asOf)) {
    fail(409, '这个请求编号已用于另一个问题。');
  }
  return { session, question, asOf, project, key, resetContext: Boolean(body.resetContext) };
}

export async function executeTurnStream(ws, actor, prepared, complete, stream) {
  const { session, question, asOf, project, key, resetContext } = prepared;
  const bus = workspaceBus(ws);
  const cached = ws.log.recalled(actor.userId, 'turn', key);
  const finished = cached && ws.log.get('turn', cached.id);
  if (finished) {
    const feedbackGroups = readEvolution(ws.store, { ...actor, includeTeam: false }).groups;
    stream.send('turn.done', { turn: visibleTurn(ws, finished, feedbackGroups) });
    return;
  }
  const history = previousTurns(ws, actor, prepared, cached);
  const previous = history.at(-1);
  const reservation = cached ?? { id: `tr_${uid()}`, sessionId: session.id, question, project, asOf, resetContext, prevId: previous?.id };
  if (!cached) ws.log.remember(actor.userId, 'turn', key, reservation);

  stream.send('turn.started', { traceId: reservation.id, sessionId: session.id, question, project, asOf });

  const savedTrace = cached && loadTraces(ws.store.root).find((trace) => trace.trace_id === cached.id &&
    trace.user_id === actor.userId && trace.session_id === session.id);
  const trace = savedTrace || await askTurn(ws.store, {
    question, asOf, project, sessionId: session.id, role: actor.role, traceId: reservation.id,
    userId: actor.userId, previousTraces: history.map((turn) => turn.trace), allowedProjects: actor.allowedProjects, complete,
    onEvent: (ev) => stream.send(ev.type, ev),
  });

  const citationTitles = {};
  for (const docId of new Set([...(trace.citations ?? []), ...(trace.retrieved_doc_ids ?? []), ...(trace.page_in_doc_ids ?? [])])) {
    const doc = readEvidence(ws.store, { trace, docId, ...actor });
    if (doc) citationTitles[docId] = doc.title;
  }
  trace.citation_titles = citationTitles;
  if (trace.state === 'GAP') {
    trace.gap_id = loadGaps(ws.store.root).findLast((gap) => gap.project === trace.project && gap.role === trace.role &&
      gap.status === 'open' && gap.question === trace.question)?.gap_id;
  }
  const turn = { id: trace.trace_id, question, sessionId: session.id, userId: actor.userId,
    as_of: trace.as_of, project: trace.project, trace, ...(reservation.resetContext && { context_reset: true }) };
  const classifyPrevious = canClassify(previous, trace);
  ws.log.transaction(() => {
    if (classifyPrevious) ws.log.put('turn', { ...previous, nextId: turn.id, feedback: { status: 'pending', label: '正在整理反馈' } });
    ws.log.put('turn', turn);
    ws.log.put('session', { ...session, title: session.title || question.slice(0, 42), updated_at: now() });
    ws.log.remember(actor.userId, 'turn', key, reservation);
  });

  stream.send('turn.done', { turn: visibleTurn(ws, turn) });
  if (trace.state === 'GAP' || trace.state === 'RESOLVED') {
    bus.emit('repo.mutated', buildRepoMutationPayload(ws, {
      beforeSha: trace.revision,
      afterSha: trace.revision,
      reason: 'ledger',
    }));
  }

  if (classifyPrevious) {
    const tSig = performance.now();
    stream.send('tool.start', {
      spanId: 'sp_signal',
      tool: 'signal_classify',
      args: { previousTraceId: previous.id, nextTraceId: turn.id },
    });
    await classify(ws, previous, turn, complete);
    const feedbackGroups = readEvolution(ws.store, { ...actor, includeTeam: false }).groups;
    const updatedPrev = visibleTurn(ws, previous, feedbackGroups);
    stream.send('tool.end', {
      spanId: 'sp_signal',
      tool: 'signal_classify',
      durationMs: Math.round(performance.now() - tSig),
      result: { feedback: updatedPrev.feedback },
    });
    stream.send('signal.captured', {
      previousTurnId: previous.id,
      turnId: turn.id,
      feedback: updatedPrev.feedback,
    });
    if (updatedPrev.feedback?.type && updatedPrev.feedback.type !== 'NEUTRAL') {
      bus.emit('repo.mutated', buildRepoMutationPayload(ws, {
        beforeSha: trace.revision,
        afterSha: trace.revision,
        reason: 'signal',
      }));
    }
  }
}

export async function retryFeedback(ws, actor, id, complete) {
  const turn = ws.log.get('turn', id);
  if (!turn || turn.userId !== actor.userId || !permits(actor, turn.trace)) fail(404, '未找到这条反馈。');
  if (turn.nextId && ['failed', 'pending'].includes(turn.feedback?.status)) {
    await classify(ws, turn, ws.log.get('turn', turn.nextId), complete);
  }
  return visibleTurn(ws, turn);
}

export async function resumeFeedback(ws, complete) {
  for (const turn of ws.log.all('turn').filter((t) => t.feedback?.status === 'pending')) {
    await classify(ws, turn, ws.log.get('turn', turn.nextId), complete);
  }
}

export function evidence(ws, actor, id, docId) {
  const turn = ws.log.get('turn', id);
  if (!turn || !permits(actor, turn.trace)) fail(404, '找不到可查阅的引用。');
  if (turn.userId !== actor.userId && !sessionTurns(ws, actor, turn.sessionId).turns.some((t) => t.id === id)) {
    fail(404, '找不到可查阅的引用。');
  }
  const doc = readEvidence(ws.store, { trace: turn.trace, docId, ...actor });
  if (!doc) fail(404, '找不到这个版本的引用。');
  return { ...doc, sha: doc.revision ?? turn.trace.revision };
}
