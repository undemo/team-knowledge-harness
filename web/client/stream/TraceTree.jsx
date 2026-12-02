import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, LoaderCircle, ShieldAlert } from 'lucide-react';
import DepthStrip from './DepthStrip';

export function createInitialLiveTrace(seed = {}) {
  return {
    traceId: seed.traceId ?? null,
    revision: null,
    startedAt: Date.now(),
    finishedAt: null,
    status: 'running',
    spans: [],
    answerText: '',
    tokens: 0,
    calls: 0,
    mount: null,
    error: null,
  };
}

export function applyTraceEvent(prev, eventName, data) {
  const state = prev ?? createInitialLiveTrace();
  if (eventName === 'turn.started') {
    return { ...state, traceId: data.traceId ?? state.traceId };
  }
  if (eventName === 'repo.mount') {
    return { ...state, revision: data.revision ?? state.revision, mount: data };
  }
  if (eventName === 'tool.start') {
    const existingIdx = state.spans.findIndex((s) => s.spanId === data.spanId);
    const node = {
      spanId: data.spanId,
      kind: 'tool',
      tool: data.tool,
      status: 'running',
      startedAt: Date.now(),
      durationMs: null,
      args: data.args ?? {},
      result: null,
    };
    const spans = existingIdx >= 0
      ? state.spans.map((s, i) => (i === existingIdx ? node : s))
      : [...state.spans, node];
    return { ...state, spans };
  }
  if (eventName === 'tool.end') {
    const spans = state.spans.map((s) =>
      s.spanId === data.spanId
        ? { ...s, status: 'done', durationMs: data.durationMs ?? 0, result: data.result ?? null }
        : s
    );
    return { ...state, spans };
  }
  if (eventName === 'llm.start') {
    const node = {
      spanId: data.spanId,
      kind: 'llm',
      tool: data.purpose === 'generic_direct' ? 'llm_direct' : `llm_pass_${data.callIndex ?? 1}`,
      purpose: data.purpose,
      callIndex: data.callIndex ?? 1,
      status: 'running',
      startedAt: Date.now(),
      durationMs: null,
      promptChars: data.promptChars ?? 0,
      rawText: '',
      action: null,
      tokens: 0,
    };
    return { ...state, spans: [...state.spans, node] };
  }
  if (eventName === 'llm.delta') {
    const spans = state.spans.map((s) =>
      s.spanId === data.spanId
        ? { ...s, rawText: (s.rawText || '') + (data.rawDelta || '') }
        : s
    );
    const answerText = data.answerDelta ? state.answerText + data.answerDelta : state.answerText;
    return { ...state, spans, answerText };
  }
  if (eventName === 'llm.end') {
    const spans = state.spans.map((s) =>
      s.spanId === data.spanId
        ? {
            ...s,
            status: 'done',
            durationMs: data.durationMs ?? 0,
            action: data.action ?? 'answer',
            state: data.state ?? null,
            tokens: data.tokens ?? 0,
          }
        : s
    );
    return {
      ...state,
      spans,
      tokens: state.tokens + (data.tokens ?? 0),
      calls: state.calls + 1,
    };
  }
  if (eventName === 'turn.done' || eventName === 'comparison.done') {
    return {
      ...state,
      status: 'done',
      finishedAt: Date.now(),
      traceId: data.turn?.id ?? state.traceId,
      revision: data.turn?.trace?.revision ?? state.revision,
    };
  }
  if (eventName === 'turn.error' || eventName === 'comparison.error') {
    return {
      ...state,
      status: 'error',
      finishedAt: Date.now(),
      error: data.message ?? '执行中断',
    };
  }
  return state;
}

function buildSpansFromStoredTrace(trace) {
  if (!trace) return [];
  const spans = [
    {
      spanId: 'hist_mount',
      kind: 'tool',
      tool: 'mount_knowledge',
      status: 'done',
      durationMs: null,
      args: { project: trace.project, role: trace.role, asOf: trace.as_of },
      result: {
        revision: trace.revision,
        mountedCount: trace.mounted_doc_ids?.length ?? 0,
        project: trace.project,
        role: trace.role,
        asOf: trace.as_of,
      },
    },
    {
      spanId: 'hist_fts5',
      kind: 'tool',
      tool: 'fts5_search',
      status: 'done',
      durationMs: null,
      args: { query: trace.question },
      result: {
        hitCount: trace.retrieved_doc_ids?.length ?? 0,
        hits: (trace.retrieved_doc_ids ?? []).map((id, i) => ({
          rank: i + 1,
          docId: id,
          title: trace.citation_titles?.[id] ?? id,
          score: null,
        })),
      },
    },
  ];
  if (trace.state === 'CLARIFY') {
    spans.push({
      spanId: 'hist_clarify',
      kind: 'tool',
      tool: 'clarify_detect',
      status: 'done',
      durationMs: null,
      args: { question: trace.question },
      result: { ambiguous: true, candidates: trace.candidates ?? [], llmCalls: 0 },
    });
    return spans;
  }
  if (trace.page_in_doc_ids?.length) {
    spans.push({
      spanId: 'hist_pagein',
      kind: 'tool',
      tool: 'page_in_fetch',
      status: 'done',
      durationMs: null,
      args: { requestedIds: trace.page_in_doc_ids },
      result: {
        expandedIds: trace.page_in_doc_ids,
        files: trace.page_in_doc_ids.map((id) => ({ docId: id, title: trace.citation_titles?.[id] ?? id })),
      },
    });
  }
  if (trace.rewrite_query) {
    spans.push({
      spanId: 'hist_rewrite',
      kind: 'tool',
      tool: 'rewrite_search',
      status: 'done',
      durationMs: null,
      args: { query: trace.rewrite_query },
      result: { query: trace.rewrite_query, addedIds: [] },
    });
  }
  spans.push({
    spanId: 'hist_ground',
    kind: 'tool',
    tool: 'citation_ground',
    status: 'done',
    durationMs: null,
    args: {},
    result: {
      state: trace.state,
      verifiedCitations: trace.citations ?? [],
      tokens: trace.tokens ?? 0,
      calls: trace.calls ?? 0,
    },
  });
  return spans;
}

function summarizeSpan(span) {
  const r = span.result;
  if (span.kind === 'llm') {
    if (span.status === 'running') {
      return `streaming… ${(span.rawText || '').length} chars`;
    }
    return `action=${span.action || 'answer'}${span.state ? ` · ${span.state}` : ''} · ${(span.tokens ?? 0).toLocaleString()} tok`;
  }
  if (!r) return span.status === 'running' ? 'executing…' : '';
  switch (span.tool) {
    case 'mount_knowledge': {
      const b = r.blockedSummary;
      const blockedTotal = b
        ? (b.draft ?? 0) + (b.restrictedRole ?? 0) + (b.otherProject ?? 0)
        : null;
      return `${r.mountedCount ?? 0} mounted${r.supersededCount ? ` · ${r.supersededCount} superseded` : ''}${blockedTotal != null ? ` · ${blockedTotal} physically isolated` : ''}`;
    }
    case 'followup_rewrite':
      return `contextualized → "${r.rewrittenQuestion ?? ''}"`;
    case 'fts5_search':
      return `${r.hitCount ?? 0} hits${r.terms?.length ? ` · terms:[${r.terms.slice(0, 4).join(', ')}]` : ''}`;
    case 'clarify_detect':
      return r.ambiguous
        ? `ambiguous across [${r.candidates.join(', ')}] · 0 LLM calls`
        : 'unambiguous · 0 LLM calls';
    case 'preview_scan': {
      const docs = r.docs ?? [];
      const trunc = docs.filter((d) => d.truncated).length;
      const full = docs.filter((d) => d.fullText).length;
      return `${docs.length} docs scanned · ${trunc} truncated${full ? ` · ${full} full page-in` : ''}`;
    }
    case 'page_in_fetch':
      return `expanded ${(r.expandedIds ?? []).join(', ') || '0 docs'}`;
    case 'rewrite_search':
      return `query="${r.query}" · +${r.addedIds?.length ?? 0} docs`;
    case 'citation_ground':
      return `state=${r.state} · ${(r.verifiedCitations ?? []).length} verified citations`;
    case 'ledger_write':
      return r.traceId ? `traces.jsonl✓${r.gapTracked ? ' · gaps.json✓' : ''}` : '';
    case 'signal_classify':
      return r.feedback?.type ? `${r.feedback.type} · ${r.feedback.label ?? ''}` : 'NEUTRAL';
    default:
      return '';
  }
}

function SpanDetail({ span, rawMode, onSelectDoc }) {
  if (rawMode) {
    return (
      <div className="vb-span-detail">
        <pre className="vb-raw-stream">
          {JSON.stringify(
            span.kind === 'llm'
              ? { purpose: span.purpose, promptChars: span.promptChars, action: span.action, tokens: span.tokens, stream: span.rawText }
              : { args: span.args, result: span.result },
            null,
            2
          )}
        </pre>
      </div>
    );
  }

  if (span.kind === 'llm') {
    return (
      <div className="vb-span-detail">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', color: 'var(--ink-muted)' }}>
          <span>purpose: {span.purpose}</span>
          <span>prompt: {(span.promptChars || 0).toLocaleString()} chars</span>
          {span.tokens ? <span>tokens: {span.tokens.toLocaleString()}</span> : null}
        </div>
        {span.rawText ? <pre className="vb-raw-stream">{span.rawText}</pre> : null}
      </div>
    );
  }

  const r = span.result;
  if (!r) {
    return (
      <div className="vb-span-detail">
        <span style={{ color: 'var(--ink-muted)' }}>args: {JSON.stringify(span.args)}</span>
      </div>
    );
  }

  if (span.tool === 'mount_knowledge') {
    const b = r.blockedSummary;
    return (
      <div className="vb-span-detail">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          <span className="vb-badge vb-badge--fact">mounted: {r.mountedCount}</span>
          {r.supersededCount ? <span className="vb-badge">superseded: {r.supersededCount}</span> : null}
          {b?.draft ? <span className="vb-badge vb-badge--guard">draft isolated: ×{b.draft}</span> : null}
          {b?.restrictedRole ? <span className="vb-badge vb-badge--guard">role isolated: ×{b.restrictedRole}</span> : null}
          {b?.otherProject ? <span className="vb-badge">other projects skipped: ×{b.otherProject}</span> : null}
          {b?.scheduled ? <span className="vb-badge">future scheduled: ×{b.scheduled}</span> : null}
          {b?.expired ? <span className="vb-badge">expired: ×{b.expired}</span> : null}
        </div>
        {r.conflictPairs?.length ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--sig-danger)' }}>
            <ShieldAlert size={13} />
            <span>
              同层规则冲突：{r.conflictPairs.map((c) => `${c.rule_key} (${c.doc_ids.join(' vs ')})`).join('; ')}
            </span>
          </div>
        ) : null}
        {r.activeAliases?.length ? (
          <div>
            生效演化别名：{r.activeAliases.map((a) => `"${a.alias}"→"${a.canonical}"`).join(', ')}
          </div>
        ) : null}
      </div>
    );
  }

  if (span.tool === 'fts5_search') {
    return (
      <div className="vb-span-detail">
        {r.hits?.length ? (
          <div className="vb-hit-list">
            {r.hits.map((h) => (
              <div className="vb-hit-row" key={h.docId}>
                <span className="vb-badge vb-badge--hit">#{h.rank}</span>
                <button
                  type="button"
                  className="vb-doc-link"
                  onClick={() => onSelectDoc?.({ docId: h.docId, path: h.path, title: h.title })}
                >
                  {h.docId}
                </button>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {h.title}
                </span>
                {typeof h.score === 'number' ? (
                  <span style={{ color: 'var(--ink-muted)' }}>bm25={Math.abs(h.score).toFixed(2)}</span>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <span style={{ color: 'var(--ink-muted)' }}>0 FTS5 matches in mounted scope</span>
        )}
      </div>
    );
  }

  if (span.tool === 'preview_scan') {
    return (
      <div className="vb-span-detail">
        {(r.docs ?? []).map((doc) => (
          <DepthStrip key={doc.docId} doc={doc} onSelectDoc={onSelectDoc} />
        ))}
      </div>
    );
  }

  if (span.tool === 'page_in_fetch' || span.tool === 'rewrite_search') {
    const files = r.files ?? [];
    return (
      <div className="vb-span-detail">
        {r.query ? <div>rewrite query: "{r.query}"</div> : null}
        <div className="vb-hit-list">
          {files.map((f) => (
            <div className="vb-hit-row" key={f.docId}>
              <span className="vb-badge vb-badge--evolve">{span.tool === 'page_in_fetch' ? 'FULL' : '+HIT'}</span>
              <button
                type="button"
                className="vb-doc-link"
                onClick={() => onSelectDoc?.({ docId: f.docId, path: f.path, title: f.title })}
              >
                {f.docId}
              </button>
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.title}</span>
              {f.chars ? <span style={{ color: 'var(--ink-muted)' }}>{f.chars.toLocaleString()} chars</span> : null}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="vb-span-detail">
      <pre className="vb-raw-stream">{JSON.stringify(r, null, 2)}</pre>
    </div>
  );
}

export default function TraceTree({ liveTrace, storedTrace, compact = false, onSelectDoc }) {
  const isRunning = liveTrace?.status === 'running';
  const spans = liveTrace?.spans?.length ? liveTrace.spans : buildSpansFromStoredTrace(storedTrace);
  const [rawOpen, setRawOpen] = useState(null);
  const rawMode = rawOpen !== null;
  const [manualOpen, setManualOpen] = useState({});
  const [recentAutoOpen, setRecentAutoOpen] = useState({});
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!isRunning) return undefined;
    const id = window.setInterval(() => setNowTick(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [isRunning]);

  // Keep freshly completed spans open for 320ms so fast steps are visibly readable before collapsing
  useEffect(() => {
    if (!liveTrace?.spans) return undefined;
    const timers = [];
    for (const s of liveTrace.spans) {
      if (s.status === 'running' && !recentAutoOpen[s.spanId]) {
        setRecentAutoOpen((curr) => ({ ...curr, [s.spanId]: true }));
      } else if (s.status === 'done' && recentAutoOpen[s.spanId]) {
        const t = window.setTimeout(() => {
          setRecentAutoOpen((curr) => {
            const copy = { ...curr };
            delete copy[s.spanId];
            return copy;
          });
        }, 320);
        timers.push(t);
      }
    }
    return () => timers.forEach(window.clearTimeout);
  }, [liveTrace?.spans]);

  if (!spans.length && !isRunning) return null;

  const traceId = liveTrace?.traceId ?? storedTrace?.trace_id ?? 'trace';
  const revision = (liveTrace?.revision ?? storedTrace?.revision)?.slice(0, 7);
  const totalTokens = storedTrace?.tokens ?? liveTrace?.tokens ?? 0;
  const totalCalls = storedTrace?.calls ?? liveTrace?.calls ?? 0;
  const elapsedMs = liveTrace?.startedAt
    ? (liveTrace.finishedAt ?? nowTick) - liveTrace.startedAt
    : null;

  function isStandardOpen(span) {
    return manualOpen[span.spanId] ?? (span.status === 'running' || Boolean(recentAutoOpen[span.spanId]));
  }

  function toggleRawMode() {
    if (rawMode) {
      setRawOpen(null);
      return;
    }
    const openAll = !spans.some(isStandardOpen);
    setRawOpen(Object.fromEntries(spans.map((span) => [span.spanId, openAll || isStandardOpen(span)])));
  }

  return (
    <div className={`vb-trace ${isRunning ? 'vb-trace--running' : ''}`}>
      <div className="vb-trace-header">
        <div className="vb-trace-header-left">
          {isRunning ? (
            <LoaderCircle size={13} className="vb-spin" style={{ color: 'var(--sig-evolve)' }} />
          ) : (
            <Check size={13} style={{ color: 'var(--sig-fact)' }} />
          )}
          <strong style={{ color: 'var(--ink-primary)' }}>
            {compact ? 'Trace' : 'Awake Execution Trace'}
          </strong>
          {!compact && <span style={{ color: 'var(--ink-muted)' }}>{traceId.slice(0, 13)}</span>}
          {revision ? <span className="vb-badge">@{revision}</span> : null}
        </div>
        <div className="vb-trace-header-right">
          <span style={{ color: 'var(--ink-muted)' }}>
            {totalCalls} LLM · {totalTokens.toLocaleString()} tok
            {elapsedMs != null ? ` · ${(elapsedMs / 1000).toFixed(2)}s` : ''}
          </span>
          {!compact ? (
            <button
              type="button"
              className="vb-chip-btn"
              style={{ height: '21px', padding: '0 6px', fontSize: '10.5px' }}
              onClick={toggleRawMode}
            >
              {rawMode ? '标准视图' : '原始载荷'}
            </button>
          ) : null}
        </div>
      </div>

      <div className="vb-trace-rows">
        {spans.map((span, idx) => {
          const isLast = idx === spans.length - 1;
          const isOpen = rawOpen?.[span.spanId] ?? isStandardOpen(span);
          const setOpen = rawMode ? setRawOpen : setManualOpen;

          return (
            <div
              key={span.spanId}
              className={`vb-span ${span.status === 'running' ? 'vb-span--running' : ''}`}
            >
              <button
                type="button"
                className="vb-span-summary"
                aria-expanded={isOpen}
                onClick={() => setOpen((curr) => ({ ...curr, [span.spanId]: !isOpen }))}
              >
                <span className="vb-span-branch">{isLast ? '└─' : '├─'}</span>
                {span.status === 'running' ? (
                  <LoaderCircle size={12} className="vb-spin" style={{ color: 'var(--sig-evolve)', flexShrink: 0 }} />
                ) : (
                  <Check size={12} style={{ color: 'var(--sig-fact)', flexShrink: 0 }} />
                )}
                <span className="vb-span-tool">{span.tool}</span>
                <span className="vb-span-desc">{summarizeSpan(span)}</span>
                {span.durationMs != null ? (
                  <span className="vb-span-dur">{span.durationMs}ms</span>
                ) : null}
                {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>
              {isOpen ? (
                <SpanDetail span={span} rawMode={rawMode} onSelectDoc={onSelectDoc} />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
