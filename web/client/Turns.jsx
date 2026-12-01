import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight, BookOpenText, ChevronDown, FileText, GitPullRequest, Plus, RotateCw, Sparkles,
} from 'lucide-react';
import { Button, Loading, Notice, Tag } from './ui';
import { Markdown, ZhixuMark } from './content';

const states = {
  RESOLVED: ['已回答', 'green'],
  CLARIFY: ['待澄清', 'blue'],
  GAP: ['缺依据', 'amber'],
  CONFLICT: ['有冲突', 'red'],
};

function requestTurns(api, sessionId, options) {
  return api(`/sessions/${encodeURIComponent(sessionId)}/turns`, options);
}

function mergeTurns(oldTurns, nextTurns) {
  const byId = new Map(oldTurns.map((turn) => [turn.id, turn]));
  for (const turn of nextTurns) byId.set(turn.id, turn);
  return [...byId.values()];
}

export function useTurns({ api, sessionId, createSession, onTurn, active }) {
  const [threads, setThreads] = useState({});
  const [readOnlyThreads, setReadOnlyThreads] = useState({});
  const [loading, setLoading] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [outbox, setOutbox] = useState({});
  const busy = useRef(false);
  const turns = threads[sessionId] ?? [];
  const activeDelivery = outbox[sessionId ?? ''];
  const pendingFeedback = turns.some((turn) => turn.feedback?.status === 'pending');
  const timer = useRef();

  function update(id, nextTurns, complete = false) {
    setThreads((current) => {
      const previous = current[id] ?? [];
      const seen = new Set(nextTurns.map((turn) => turn.id));
      const turns = complete
        ? [...nextTurns, ...previous.filter((turn) => !seen.has(turn.id))]
        : mergeTurns(previous, nextTurns);
      return { ...current, [id]: turns };
    });
  }

  function updateOutbox(id, delivery) {
    setOutbox((current) => {
      const next = { ...current };
      delete next[id ?? ''];
      if (delivery) next[delivery.sessionId ?? ''] = delivery;
      return next;
    });
  }

  useEffect(() => {
    if (!active || !sessionId) return;
    const controller = new AbortController();
    setLoading(sessionId);
    setLoadError(null);
    requestTurns(api, sessionId, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setReadOnlyThreads((current) => ({ ...current, [sessionId]: data.readOnly }));
        update(sessionId, data.turns, true);
      })
      .catch((error) => { if (!controller.signal.aborted) setLoadError({ sessionId, error }); })
      .finally(() => { if (!controller.signal.aborted) setLoading(null); });
    return () => controller.abort();
  }, [api, sessionId, attempt, active]);

  useEffect(() => {
    if (!sessionId || !pendingFeedback) return;
    const controller = new AbortController();
    async function poll() {
      try {
        const data = await requestTurns(api, sessionId, { signal: controller.signal });
        if (!controller.signal.aborted) {
          update(sessionId, data.turns, true);
          if (data.turns.some((turn) => turn.feedback?.status === 'pending')) {
            timer.current = window.setTimeout(poll, 2000);
          }
        }
      } catch {
        if (!controller.signal.aborted) timer.current = window.setTimeout(poll, 4000);
      }
    }
    timer.current = window.setTimeout(poll, 1200);
    return () => {
      controller.abort();
      window.clearTimeout(timer.current);
    };
  }, [api, sessionId, pendingFeedback]);

  async function deliver(request) {
    if (busy.current) return;
    busy.current = true;
    let delivery = { ...request, error: null };
    updateOutbox(delivery.sessionId, delivery);
    try {
      if (!delivery.sessionId) {
        const session = await createSession(delivery);
        delivery = { ...delivery, sessionId: session.id };
        updateOutbox(null, delivery);
      }
      const { id: requestId, question, project, asOf, resetContext } = delivery;
      const turn = await api('/turns', {
        method: 'POST', body: { sessionId: delivery.sessionId, requestId, question, project, asOf, resetContext },
      });
      update(delivery.sessionId, [turn]);
      updateOutbox(delivery.sessionId, null);
      onTurn(delivery.sessionId, turn);
      requestTurns(api, delivery.sessionId)
        .then((data) => update(delivery.sessionId, data.turns, true))
        .catch(() => {});
    } catch (error) {
      updateOutbox(delivery.sessionId, { ...delivery, error });
    } finally {
      busy.current = false;
    }
  }

  async function retryFeedback(turnId) {
    await api(`/turns/${encodeURIComponent(turnId)}/feedback/retry`, { method: 'POST', body: {} });
    const data = await requestTurns(api, sessionId);
    update(sessionId, data.turns, true);
  }

  return {
    turns,
    readOnly: Boolean(readOnlyThreads[sessionId]),
    loading: Boolean(sessionId && (loading === sessionId || !threads[sessionId]) && loadError?.sessionId !== sessionId),
    loadError: loadError?.sessionId === sessionId ? loadError.error : null,
    retryLoad: () => setAttempt((current) => current + 1),
    outbox: activeDelivery,
    sending: Object.values(outbox).some((delivery) => !delivery.error),
    send: (question, project, asOf, resetContext) => deliver({
      id: crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-'),
      sessionId, question, project, asOf, resetContext,
    }),
    retry: () => deliver(activeDelivery),
    discard: () => updateOutbox(sessionId, null),
    retryFeedback,
  };
}

function EvidenceSummary({ trace, onEvidence }) {
  const documents = [...new Set([
    ...trace.citations, ...(trace.retrieved_doc_ids ?? []), ...(trace.page_in_doc_ids ?? []),
  ])];
  return (
    <details className="answer-evidence-summary">
      <summary><BookOpenText size={15} /> 查看依据 <ChevronDown size={14} /></summary>
      <div className="answer-evidence-body">
        <dl>
          <div><dt>检索到资料</dt><dd>{documents.length} 份</dd></div>
          <div><dt>引用</dt><dd>{trace.citations.length} 份</dd></div>
          <div><dt>全文展开</dt><dd>{trace.page_in_doc_ids?.length ?? 0} 份</dd></div>
          <div><dt>补充检索</dt><dd>{trace.rewrite_query ? 1 : 0} 次</dd></div>
          {trace.rewrite_query ? <div><dt>补搜用语</dt><dd>{trace.rewrite_query}</dd></div> : null}
          <div><dt>模型调用</dt><dd>{trace.calls ?? 0} 次</dd></div>
          <div><dt>用量</dt><dd>{(trace.tokens ?? 0).toLocaleString()} Token</dd></div>
          {trace.revision ? <div><dt>回答版本</dt><dd><code>{trace.revision.slice(0, 8)}</code></dd></div> : null}
        </dl>
        {documents.map((id, index) => (
          <button className="ui-link" key={id} type="button"
            onClick={() => onEvidence({ traceId: trace.trace_id, docId: id })}>
            {trace.citation_titles?.[id] ?? `资料 ${index + 1}`}
            {trace.page_in_doc_ids?.includes(id) ? ' · 已展开全文' : ''}
          </button>
        ))}
      </div>
    </details>
  );
}

function Feedback({ turn, navigate, retryFeedback, readOnly }) {
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const feedback = turn.feedback;
  if (!feedback || feedback.type === 'NEUTRAL') return null;

  async function retry() {
    setPending(true);
    setError(null);
    try { await retryFeedback(turn.id); } catch (failure) { setError(failure); }
    finally { setPending(false); }
  }

  return (
    <div className="answer-feedback">
      <GitPullRequest size={15} />
      {feedback.status === 'pending' ? <span>正在记录这条反馈…</span> : null}
      {feedback.status === 'captured' ? (
        <button className="ui-link" type="button" onClick={() => feedback.changeId
          ? navigate('changes', { changeId: feedback.changeId })
          : feedback.draftId
            ? navigate('knowledge', { project: turn.project, draftId: feedback.draftId })
            : navigate('evolution', { project: turn.project, feedbackId: feedback.id })}>
          {feedback.label || '查看反馈'} <ArrowRight size={13} />
        </button>
      ) : null}
      {feedback.status === 'failed' ? (
        <>
          <span>{error?.message ?? '反馈分类失败'}</span>
          {!readOnly ? <Button size="sm" variant="ghost" onClick={retry} disabled={pending}>
            {pending ? '重试中…' : '重试'}
          </Button> : null}
        </>
      ) : null}
    </div>
  );
}

function AddCase({ api, turnId, navigate }) {
  const [pending, setPending] = useState(false);
  const [added, setAdded] = useState(null);
  const [error, setError] = useState(null);

  async function add() {
    setPending(true);
    setError(null);
    try {
      setAdded(await api('/cases', { method: 'POST', body: { turnId } }));
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  if (added) {
    return (
      <Button variant="ghost" size="sm" onClick={() => navigate('changes', { changeId: added.changeId })}>
        已加入回归用例 <ArrowRight size={14} />
      </Button>
    );
  }
  return (
    <>
      <Button variant="ghost" size="sm" disabled={pending} onClick={add}>
        <Plus size={15} />
        {pending ? '正在添加…' : '加入回归用例'}
      </Button>
      {error ? <span className="answer-action-error" role="alert">{error.message}</span> : null}
    </>
  );
}

export function Turn({ turn, member, onEvidence, onClarify, canClarify, navigate, api, retryFeedback, readOnly }) {
  const { trace } = turn;
  const [stateLabel, tone] = states[trace.state] ?? [trace.state, 'neutral'];
  const citations = trace.citations ?? [];
  const canAddCase = !readOnly && member.permission !== 'member' && trace.state === 'RESOLVED' && citations.length > 0;
  const needsMaterial = trace.state === 'GAP' || trace.state === 'CONFLICT';
  const answer = trace.answer?.replace(/\[([^\]\n]+)\]/g, (reference, id) => (
    trace.citation_titles?.[id] ? `【${trace.citation_titles[id]}】` : reference
  ));
  return (
    <article className="chat-turn" id={trace.trace_id}>
      <div className="chat-question">
        <span className="chat-question-avatar" aria-hidden="true">{member.name.slice(0, 1)}</span>
        <div>
          <div className="chat-message-context">{turn.project || '自动识别项目'} <span>·</span> {turn.as_of}</div>
          <div className="chat-question-bubble">{turn.question}</div>
        </div>
      </div>
      <div className="chat-answer">
        <span className="chat-answer-avatar" aria-hidden="true"><ZhixuMark size={19} /></span>
        <div className="chat-answer-content">
          <div className="chat-answer-header"><strong>知序</strong><Tag tone={tone}>{stateLabel}</Tag></div>
          <Markdown>{answer}</Markdown>
          {trace.missing_premise || trace.followup ? (
            <div className="chat-answer-followup">
              {trace.missing_premise ? <p>{trace.missing_premise}</p> : null}
              {trace.followup ? <p>{trace.followup}</p> : null}
            </div>
          ) : null}
          {trace.candidates?.length ? (
            <div className="chat-candidates">
              {trace.candidates.map((project) => (
                <Button key={project} variant="soft" size="sm" disabled={!canClarify}
                  onClick={() => onClarify(project, turn)}>
                  {project}<ArrowRight size={14} />
                </Button>
              ))}
            </div>
          ) : null}
          {citations.length ? (
            <div className="chat-citations">
              {citations.map((id, index) => (
                <button key={id} type="button" className="chat-citation"
                  onClick={() => onEvidence({ traceId: trace.trace_id, docId: id })}>
                  <FileText size={16} /> <span>{index + 1}. {trace.citation_titles?.[id] ?? id}</span>
                </button>
              ))}
            </div>
          ) : null}
          <div className="chat-answer-actions">
            <EvidenceSummary trace={{ ...trace, citations }} onEvidence={onEvidence} />
            {needsMaterial ? (
              <Button variant="ghost" size="sm" onClick={() => navigate('knowledge', {
                project: trace.project, question: trace.question, gapId: turn.gapId ?? trace.gap_id,
                ...(trace.state === 'CONFLICT' && citations.length
                  ? { documentId: citations[0], edit: 'revision' }
                  : { edit: 'new' }),
              })}>
                <Plus size={15} /> {trace.state === 'GAP' ? '补充资料' : '发起修订'}
              </Button>
            ) : null}
            {canAddCase ? <AddCase api={api} turnId={turn.id} navigate={navigate} /> : null}
          </div>
          <Feedback turn={turn} navigate={navigate} retryFeedback={retryFeedback} readOnly={readOnly} />
        </div>
      </div>
    </article>
  );
}

export function OutgoingTurn({ turn, member, onRetry, onEdit, sending }) {
  return (
    <article className="chat-turn">
      <div className="chat-question">
        <span className="chat-question-avatar" aria-hidden="true">{member.name.slice(0, 1)}</span>
        <div>
          <div className="chat-message-context">{turn.project || '自动识别项目'} <span>·</span> {turn.asOf}</div>
          <div className="chat-question-bubble">{turn.question}</div>
        </div>
      </div>
      <div className="chat-answer">
        <span className="chat-answer-avatar" aria-hidden="true"><Sparkles size={18} /></span>
        {turn.error ? (
          <Notice title="这次提问未完成" actions={
            <>
              <Button size="sm" variant="ghost" onClick={onEdit}>编辑问题</Button>
              <Button size="sm" onClick={onRetry} disabled={sending}><RotateCw size={14} /> 重试</Button>
            </>
          }>{turn.error.message}</Notice>
        ) : <Loading>正在查找团队资料并生成回答…</Loading>}
      </div>
    </article>
  );
}
