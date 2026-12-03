import { useEffect, useId, useState } from 'react';
import { Check, ChevronDown, ChevronRight, ChevronUp, LoaderCircle, Shield, ShieldAlert } from 'lucide-react';
import DepthStrip from './DepthStrip';

const previewPercent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });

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
  if (trace.context_clarification) return [{
    spanId: 'hist_context', kind: 'tool', tool: 'followup_rewrite', status: 'done', durationMs: null,
    args: { input: trace.original_input }, result: { clarification: trace.answer },
  }];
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
        mountedCount: trace.state === 'CLARIFY' ? null : trace.mounted_doc_ids?.length,
        project: trace.project,
        role: trace.role,
        asOf: trace.as_of,
      },
    },
    {
      spanId: 'hist_retrieved',
      kind: 'tool',
      tool: 'retrieved_docs',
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
      citations: trace.citations,
      tokens: trace.tokens,
      calls: trace.calls,
    },
  });
  return spans;
}

function blockedTotal(summary) {
  if (!summary) return null;
  const { draft, restrictedRole, otherProject } = summary;
  return [draft, restrictedRole, otherProject].every(Number.isFinite)
    ? draft + restrictedRole + otherProject
    : null;
}

function candidatePreviewSavings(docs) {
  if (!docs?.some((doc) => doc.truncated && doc.totalChars > doc.shownChars)) return null;

  let shown = 0;
  let total = 0;
  for (const doc of docs) {
    if (!Number.isFinite(doc.shownChars) || !Number.isFinite(doc.totalChars)) return null;
    shown += doc.shownChars;
    total += doc.totalChars;
  }
  return total > shown ? 1 - shown / total : null;
}

function readingDepthDocs(previews, pageInIds, pageInFiles, titles) {
  const truncated = new Map();
  for (const docs of previews) {
    for (const doc of docs) {
      if (doc.truncated) truncated.set(doc.id, doc);
    }
  }

  const filesById = new Map(pageInFiles?.map((file) => [file.docId, file]));
  const expanded = (pageInIds ?? []).map((id) => {
    const preview = truncated.get(id);
    const file = filesById.get(id);
    truncated.delete(id);
    return {
      id,
      path: file?.path ?? preview?.path,
      title: file?.title ?? preview?.title ?? titles?.[id] ?? id,
      triggers: preview?.triggers,
      pageIn: true,
    };
  });
  return [...expanded, ...truncated.values()];
}

function summarizeTrace(spans, liveTrace, storedTrace, elapsed) {
  const mount = liveTrace?.mount ?? spans.find((span) => span.tool === 'mount_knowledge')?.result;
  const mounted = mount?.mountedCount;
  const isolated = blockedTotal(mount?.blockedSummary);
  const pageIn = spans.find((span) => span.tool === 'page_in_fetch')?.result;
  const pageInIds = pageIn?.expandedIds ?? storedTrace?.page_in_doc_ids;
  const citations = spans.find((span) => span.tool === 'citation_ground')?.result?.citations ?? storedTrace?.citations;
  const previews = spans.filter((span) => span.tool === 'preview_scan' && span.result)
    .map((span) => span.result.docs ?? []);
  const savings = candidatePreviewSavings(previews.at(-1));
  const reading = pageInIds
    ? `精读 ${pageInIds.length}${mounted == null ? '' : `/${mounted}`} 篇`
    : mounted == null ? null : `已挂载 ${mounted} 篇`;
  const summary = [
    isolated == null ? null : `已隔离 ${isolated} 份`,
    reading,
    savings == null ? null : `按需精读，省去 ${previewPercent.format(savings)} 原文`,
    citations ? `引用 ${citations.length} 处` : null,
    elapsed ? `用时 ${elapsed}` : null,
  ].filter(Boolean).join(' · ');

  return { summary, depthDocs: readingDepthDocs(previews, pageInIds, pageIn?.files, storedTrace?.citation_titles) };
}

function TraceStatusIcon({ running, result, tool, size = 12 }) {
  if (running) return <LoaderCircle size={size} className="vb-trace-icon vb-trace-icon--evolve vb-spin" aria-hidden="true" />;
  if (tool === 'mount_knowledge' && blockedTotal(result?.blockedSummary) > 0) {
    return <Shield size={size} className="vb-trace-icon vb-trace-icon--guard" aria-hidden="true" />;
  }
  if (tool === 'citation_ground' && (result?.state === 'GAP' || result?.state === 'CONFLICT')) {
    return <ShieldAlert size={size} className={`vb-trace-icon vb-trace-icon--${result.state === 'GAP' ? 'guard' : 'danger'}`} aria-hidden="true" />;
  }
  return <Check size={size} className="vb-trace-icon vb-trace-icon--fact" aria-hidden="true" />;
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
      const isolated = blockedTotal(r.blockedSummary);
      return `${r.mountedCount == null ? '挂载记录' : `${r.mountedCount} mounted`}${r.supersededCount ? ` · ${r.supersededCount} superseded` : ''}${isolated == null ? '' : ` · ${isolated} physically isolated`}`;
    }
    case 'followup_rewrite':
      if (r.clarification) return '需要确认追问指向';
      return r.parentTraceId ? `${r.rewrittenQuery} · ${r.asOf}` : '按当前问题检索';
    case 'fts5_search': {
      const first = r.hits[0];
      const topTitle = first?.title !== first?.docId ? first?.title : null;
      return `${r.hitCount} 篇命中${topTitle ? ` · Top1: ${topTitle}` : ''}`;
    }
    case 'retrieved_docs':
      return `${r.hitCount} 篇检索记录`;
    case 'clarify_detect':
      return r.ambiguous
        ? `ambiguous across [${r.candidates.join(', ')}] · 0 LLM calls`
        : 'unambiguous · 0 LLM calls';
    case 'preview_scan': {
      const docs = r.docs ?? [];
      const trunc = docs.filter((d) => d.truncated).length;
      const full = docs.filter((d) => d.full).length;
      return `${docs.length} docs scanned · ${trunc} truncated${full ? ` · ${full} full` : ''}`;
    }
    case 'page_in_fetch':
      return `expanded ${(r.expandedIds ?? []).join(', ') || '0 docs'}`;
    case 'rewrite_search':
      return `query="${r.query}" · +${r.addedIds?.length ?? 0} docs`;
    case 'citation_ground':
      return `state=${r.state}${r.citations ? ` · ${r.citations.length} verified citations` : ''}`;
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
          {r.mountedCount != null ? <span className="vb-badge vb-badge--fact">mounted: {r.mountedCount}</span> : null}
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

  if (span.tool === 'fts5_search' || span.tool === 'retrieved_docs') {
    return (
      <div className="vb-span-detail">
        {r.terms?.length ? <span className="vb-search-terms">分词：{r.terms.join(', ')}</span> : null}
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
          <DepthStrip key={doc.id} doc={doc} onSelectDoc={onSelectDoc} />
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
                onClick={() => onSelectDoc?.({
                  docId: f.docId,
                  path: f.path,
                  title: f.title,
                  tail: span.tool === 'page_in_fetch',
                })}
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

export default function TraceTree({ liveTrace, storedTrace, compact = false, collapseVersion, onSelectDoc }) {
  const isRunning = liveTrace?.status === 'running';
  const isDone = liveTrace ? liveTrace.status === 'done' : Boolean(storedTrace);
  const defaultCollapsed = isDone && !compact;
  const hasLiveSpans = Boolean(liveTrace?.spans.length);
  const spans = hasLiveSpans ? liveTrace.spans : buildSpansFromStoredTrace(storedTrace);
  const rowsId = useId();
  const [collapseOverride, setCollapseOverride] = useState(null);
  const collapsed = collapseOverride?.version === collapseVersion && collapseOverride?.defaultCollapsed === defaultCollapsed
    ? collapseOverride.collapsed
    : defaultCollapsed;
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
  const hasLiveMetrics = hasLiveSpans || isRunning;
  const totalTokens = storedTrace?.tokens ?? (hasLiveMetrics ? liveTrace.tokens : null);
  const totalCalls = storedTrace?.calls ?? (hasLiveMetrics ? liveTrace.calls : null);
  const elapsedMs = hasLiveMetrics
    ? Math.max(0, (liveTrace.finishedAt ?? nowTick) - liveTrace.startedAt)
    : null;
  const elapsed = elapsedMs == null ? null : elapsedMs === 0 ? '<1ms' : `${(elapsedMs / 1000).toFixed(2)}s`;
  const stats = [
    totalCalls == null ? null : `${totalCalls} LLM`,
    totalTokens == null ? null : `${totalTokens.toLocaleString()} tok`,
    elapsed,
  ].filter(Boolean).join(' · ');
  const { summary, depthDocs } = collapsed ? summarizeTrace(spans, liveTrace, storedTrace, elapsed) : {};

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
        <button type="button" className="vb-trace-toggle" aria-expanded={!collapsed} aria-controls={rowsId}
          onClick={() => setCollapseOverride({ version: collapseVersion, defaultCollapsed, collapsed: !collapsed })}>
          <TraceStatusIcon size={13} running={isRunning} />
          {collapsed ? (
            <span className="vb-trace-summary" title={summary}>{summary || '检索与推理过程'}</span>
          ) : (
            <>
              <span className="vb-trace-heading">
                <strong>{compact ? '推理过程' : '检索与推理过程'}</strong>
                {!compact ? <span className="vb-trace-meta">{traceId.slice(0, 13)}</span> : null}
                {revision ? <span className="vb-badge">@{revision}</span> : null}
              </span>
              <span className="vb-trace-meta" title={stats}>{stats}</span>
            </>
          )}
          {collapsed ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronUp size={13} aria-hidden="true" />}
        </button>
        {!collapsed && !compact ? (
          <button type="button" className="vb-chip-btn vb-trace-raw" onClick={toggleRawMode}>
            {rawMode ? '标准视图' : '原始载荷'}
          </button>
        ) : null}
      </div>

      {isDone && depthDocs?.length ? (
        <div className="vb-trace-depth" role="group" aria-label="文档阅读深度" data-tour="depth">
          {depthDocs.map((doc) => <DepthStrip key={doc.id} doc={doc} compact onSelectDoc={onSelectDoc} />)}
        </div>
      ) : null}

      <div className="vb-trace-rows" id={rowsId} hidden={collapsed}>
        {!collapsed ? spans.map((span, idx) => {
          const isLast = idx === spans.length - 1;
          const isOpen = rawOpen?.[span.spanId] ?? isStandardOpen(span);
          const setOpen = rawMode ? setRawOpen : setManualOpen;
          const desc = summarizeSpan(span);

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
                <TraceStatusIcon running={span.status === 'running'} result={span.result} tool={span.tool} />
                <span className="vb-span-tool">{span.tool}</span>
                <span className="vb-span-desc" title={desc}>{desc}</span>
                {span.kind === 'llm' && span.durationMs != null && elapsedMs > 0 ? (
                  <span className="vb-depth-bar vb-span-timebar" aria-hidden="true">
                    <span className="vb-depth-fill vb-depth-fill--full"
                      style={{ width: `${Math.min(100, span.durationMs / elapsedMs * 100)}%` }} />
                  </span>
                ) : null}
                {span.durationMs != null ? (
                  <span className="vb-span-dur">{span.durationMs === 0 ? '<1ms' : `${span.durationMs}ms`}</span>
                ) : null}
                {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>
              {isOpen ? (
                <SpanDetail span={span} rawMode={rawMode} onSelectDoc={onSelectDoc} />
              ) : null}
            </div>
          );
        }) : null}
      </div>
    </div>
  );
}
