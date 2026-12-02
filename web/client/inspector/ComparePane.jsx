import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, GitCompareArrows, Play, Square } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { streamSse } from '../lib/sse';
import TraceTree, { applyTraceEvent, createInitialLiveTrace } from '../stream/TraceTree';
import { Loading, Notice, Select } from '../ui';
import DiffBlock from './DiffBlock';

const QUANTITY_RE = /(?:[￥¥$€£]\s*[0-9][0-9,，]*(?:\.[0-9]+)?|[0-9][0-9,，]*(?:\.[0-9]+)?\s*(?:工作日|个月|人民币|美元|小时|分钟|秒|元|%|％|天|日|周|月|人|位|份|件|次|[KMG]B\b))/gi;

const normQty = (s) => s.normalize('NFKC').toLowerCase().replace(/[\s,，]/g, '');

function extractQuantities(text) {
  const set = new Set();
  for (const m of (text || '').matchAll(QUANTITY_RE)) {
    set.add(normQty(m[0]));
  }
  return set;
}

function remarkHighlightDiffQuantities(diffSet) {
  if (!diffSet || !diffSet.size) return () => () => {};
  return () => (tree) => {
    function walk(node) {
      if (!node.children) return;
      node.children = node.children.flatMap((child) => {
        if (child.type !== 'text') {
          walk(child);
          return child;
        }
        const parts = [];
        let cursor = 0;
        for (const m of child.value.matchAll(QUANTITY_RE)) {
          if (!diffSet.has(normQty(m[0]))) continue;
          if (m.index > cursor) parts.push({ type: 'text', value: child.value.slice(cursor, m.index) });
          parts.push({
            type: 'strong',
            data: { hProperties: { className: ['vb-num-diff'] } },
            children: [{ type: 'text', value: m[0] }],
          });
          cursor = m.index + m[0].length;
        }
        if (!parts.length) return child;
        if (cursor < child.value.length) parts.push({ type: 'text', value: child.value.slice(cursor) });
        return parts;
      });
    }
    walk(tree);
  };
}

function downloadJson(filename, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function SideColumn({ title, sha, liveTrace, finalSide, diffQuantities, isRunning, onSelectDoc }) {
  const answer = finalSide?.answer ?? liveTrace?.answerText ?? '';
  const state = finalSide?.state ?? null;
  const docsById = new Map((finalSide?.documents ?? []).map((d) => [d.id, d]));
  const citations = finalSide?.citations ?? [];

  const displayMarkdown = useMemo(() => {
    if (!answer) return '';
    if (!citations.length) return answer;
    const numMap = new Map(citations.map((id, i) => [id, i + 1]));
    return answer.replace(/\[([A-Za-z0-9_-]{3,80})\]/g, (full, id) =>
      numMap.has(id) ? `[${numMap.get(id)}]` : full
    );
  }, [answer, citations]);

  return (
    <div className="vb-compare-col">
      <div className="vb-compare-col-head">
        <strong style={{ color: 'var(--ink-primary)' }}>{title}</strong>
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
          {state ? (
            <span
              className={`vb-badge ${
                state === 'RESOLVED'
                  ? 'vb-badge--fact'
                  : state === 'CONFLICT'
                    ? 'vb-badge--danger'
                    : 'vb-badge--guard'
              }`}
            >
              {state}
            </span>
          ) : null}
          {sha ? <span className="vb-badge">@{sha.slice(0, 7)}</span> : <span className="vb-badge">0 挂载</span>}
        </div>
      </div>

      <div className="vb-compare-col-body">
        {liveTrace ? (
          <TraceTree
            liveTrace={liveTrace}
            compact
            onSelectDoc={(sel) => onSelectDoc?.({ ...sel, ref: sha || 'main' })}
          />
        ) : null}

        {displayMarkdown ? (
          <div className="vb-answer-prose" style={{ fontSize: '13px' }}>
            <ReactMarkdown
              remarkPlugins={[
                remarkGfm,
                ...(diffQuantities?.size ? [remarkHighlightDiffQuantities(diffQuantities)] : []),
              ]}
            >
              {displayMarkdown}
            </ReactMarkdown>
            {isRunning && !finalSide ? <span className="vb-stream-cursor" /> : null}
          </div>
        ) : isRunning ? (
          <Loading>流式执行中…</Loading>
        ) : (
          <span style={{ color: 'var(--ink-muted)', fontSize: '12px' }}>输入问题运行双流对照后展示实时工具链与回答差异。</span>
        )}

        {finalSide ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: 'auto', paddingTop: '6px', borderTop: '1px dashed var(--border-hairline)' }}>
            {citations.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {citations.map((cid, idx) => {
                  const doc = docsById.get(cid);
                  return (
                    <button
                      key={cid}
                      type="button"
                      className="vb-chip-btn"
                      style={{ height: '22px', fontSize: '11px' }}
                      onClick={() =>
                        onSelectDoc?.({
                          docId: cid,
                          ref: finalSide.sha || sha || 'main',
                          title: doc?.title || cid,
                        })
                      }
                    >
                      <FileText size={11} />
                      <span>[{idx + 1}] {doc?.title || cid}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            <div className="vb-mono" style={{ fontSize: '10.5px', color: 'var(--ink-muted)' }}>
              {finalSide.calls ?? 1} LLM · {(finalSide.tokens ?? 0).toLocaleString()} tok ·{' '}
              {finalSide.material === 'question_only'
                ? '仅接收原问题'
                : `${finalSide.retrieved_doc_ids?.length ?? 0} 检索 / ${finalSide.page_in_doc_ids?.length ?? 0} Page-In`}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function ComparePane({
  workspace,
  api,
  project,
  asOf,
  seed,
  changeVersion,
  onSelectDoc,
}) {
  const [changes, setChanges] = useState([]);
  const [mode, setMode] = useState('generic'); // 'versions' | 'generic'
  const [changeId, setChangeId] = useState('');
  const [cmpProject, setCmpProject] = useState(project || '');
  const [cmpAsOf, setCmpAsOf] = useState(asOf);
  const [question, setQuestion] = useState('');

  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  const [leftTrace, setLeftTrace] = useState(null);
  const [rightTrace, setRightTrace] = useState(null);
  const [result, setResult] = useState(null);

  const abortRef = useRef(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Load eligible version changes
  useEffect(() => {
    const ctrl = new AbortController();
    api('/changes', { signal: ctrl.signal })
      .then((res) => {
        if (ctrl.signal.aborted) return;
        const eligible = (res.changes ?? []).filter((c) => c.baseSha && (c.mergeSha || c.proposalSha));
        setChanges(eligible);
        if (!changeId && eligible.length) {
          setChangeId(eligible[0].id);
        }
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [api, changeVersion]);

  // Apply external seed (from AnswerBlock or GitCiPane)
  useEffect(() => {
    if (!seed) return;
    if (seed.mode === 'versions' && seed.changeId) {
      setMode('versions');
      setChangeId(seed.changeId);
    } else if (seed.mode === 'generic') {
      setMode('generic');
    }
    if (seed.project !== undefined) setCmpProject(seed.project || '');
    if (seed.asOf) setCmpAsOf(seed.asOf);
    if (seed.question) setQuestion(seed.question);
  }, [seed]);

  // Load saved comparison record when mode/changeId changes
  useEffect(() => {
    const ctrl = new AbortController();
    const qs = mode === 'versions' && changeId ? `?changeId=${encodeURIComponent(changeId)}` : '';
    if (mode === 'versions' && !changeId) return undefined;
    api(`/comparisons${qs}`, { signal: ctrl.signal })
      .then((res) => {
        if (ctrl.signal.aborted || running) return;
        if (res.comparison && res.comparison.mode === mode) {
          setResult(res.comparison);
          if (!question && res.comparison.question) setQuestion(res.comparison.question);
        }
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [api, mode, changeId]);

  // When selecting a change, align scope & future valid_from if applicable
  useEffect(() => {
    if (mode !== 'versions' || !changeId) return undefined;
    const ctrl = new AbortController();
    api(`/changes/${encodeURIComponent(changeId)}`, { signal: ctrl.signal })
      .then((detail) => {
        if (ctrl.signal.aborted) return;
        if (detail.scope?.project !== undefined) setCmpProject(detail.scope.project || '');
        if (detail.document?.valid_from && detail.document.valid_from > cmpAsOf) {
          setCmpAsOf(detail.document.valid_from);
        }
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [api, mode, changeId]);

  const selectedChange = changes.find((c) => c.id === changeId) ?? null;

  async function handleRun(e) {
    e?.preventDefault();
    if (!question.trim() || running) return;
    if (mode === 'versions' && !changeId) {
      setError('请先选择一条已产生的 Git 变更提交，或切换至「通用模型 vs EvoHarness」。');
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRunning(true);
    setError(null);
    setResult(null);

    let lState = createInitialLiveTrace({ traceId: 'left' });
    let rState = createInitialLiveTrace({ traceId: 'right' });
    setLeftTrace(lState);
    setRightTrace(rState);

    try {
      await streamSse(`/api/workspaces/${encodeURIComponent(workspace.id)}/comparisons/stream`, {
        method: 'POST',
        memberId: workspace.member.id,
        signal: ctrl.signal,
        body: {
          mode,
          changeId: mode === 'versions' ? changeId : null,
          project: cmpProject || null,
          asOf: cmpAsOf,
          question: question.trim(),
        },
        onEvent({ event, data }) {
          if (data?.side === 'left') {
            lState = applyTraceEvent(lState, event, data);
            setLeftTrace(lState);
            return;
          }
          if (data?.side === 'right') {
            rState = applyTraceEvent(rState, event, data);
            setRightTrace(rState);
            return;
          }
          if (event === 'comparison.done') {
            lState = applyTraceEvent(lState, 'comparison.done', data);
            rState = applyTraceEvent(rState, 'comparison.done', data);
            setLeftTrace(lState);
            setRightTrace(rState);
            setResult(data.comparison);
            return;
          }
          if (event === 'comparison.error') {
            setError(data.message || '对比未完成');
          }
        },
      });
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err.message);
    } finally {
      setRunning(false);
      if (abortRef.current === ctrl) abortRef.current = null;
    }
  }

  const leftQuantities = result ? extractQuantities(result.left?.answer) : null;
  const rightQuantities = result ? extractQuantities(result.right?.answer) : null;
  const leftDiffSet = leftQuantities && rightQuantities
    ? new Set([...leftQuantities].filter((q) => !rightQuantities.has(q)))
    : null;
  const rightDiffSet = leftQuantities && rightQuantities
    ? new Set([...rightQuantities].filter((q) => !leftQuantities.has(q)))
    : null;

  const quickQuestions = [
    '星火增长现在新客首单补贴上限是多少？一线城市能叠加吗？',
    '星火增长 Q4 端内营销弹窗每天最多弹几次？有没有例外情况？',
    '灰盾触发冻结提现的时长是多少小时？',
  ];

  return (
    <div className="vb-pane-scroll">
      <div className="vb-section-card">
        <div className="vb-section-head">
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <GitCompareArrows size={13} style={{ color: 'var(--sig-evolve)' }} />
            <span>双 SSE 通道并行对照 Arena (record=false 零账本污染)</span>
          </span>
          {result ? (
            <button
              type="button"
              className="vb-chip-btn"
              style={{ height: '22px', fontSize: '11px' }}
              onClick={() => downloadJson(`comparison-${result.id}.json`, result)}
            >
              <Download size={11} /> 导出 JSON
            </button>
          ) : null}
        </div>

        <form className="vb-section-body" onSubmit={handleRun}>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`vb-chip-btn ${mode === 'versions' ? 'vb-chip-btn--evolve' : ''}`}
              disabled={!changes.length || running}
              onClick={() => setMode('versions')}
            >
              Git 前后版本对照 (baseSha vs mergeSha)
            </button>
            <button
              type="button"
              className={`vb-chip-btn ${mode === 'generic' ? 'vb-chip-btn--evolve' : ''}`}
              disabled={running}
              onClick={() => setMode('generic')}
            >
              基线对照 (通用模型 vs EvoHarness)
            </button>
          </div>

          {mode === 'versions' ? (
            <label className="vb-label">
              选择要核验的 Git 变更提交
              <Select
                className="vb-input vb-mono"
                value={changeId}
                disabled={running}
                onChange={(e) => setChangeId(e.target.value)}
              >
                {!changes.length ? <option value="">暂无已发布的变更提交</option> : null}
                {changes.map((c) => (
                  <option key={c.id} value={c.id}>
                    [{(c.mergeSha || c.proposalSha || '').slice(0, 7)}] {c.title}
                  </option>
                ))}
              </Select>
            </label>
          ) : null}

          <div className="vb-form-grid">
            <label className="vb-label">
              项目范围
              <Select
                className="vb-input"
                value={cmpProject}
                disabled={running}
                onChange={(e) => setCmpProject(e.target.value)}
              >
                <option value="">通用规范 (kb/base)</option>
                {workspace.projects.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </Select>
            </label>
            <label className="vb-label">
              业务日期 (as_of)
              <input
                type="date"
                className="vb-input vb-mono"
                value={cmpAsOf}
                disabled={running}
                onChange={(e) => setCmpAsOf(e.target.value)}
              />
            </label>
          </div>

          <label className="vb-label">
            对照提问（支持用未在回归集中出现的新题检验真实泛化效果）
            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                className="vb-input"
                required
                value={question}
                disabled={running}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="输入要同时发往左右两侧引擎的问题…"
              />
              {running ? (
                <button
                  type="button"
                  className="vb-chip-btn vb-chip-btn--danger"
                  onClick={() => abortRef.current?.abort()}
                >
                  <Square size={11} /> 停止
                </button>
              ) : (
                <button type="submit" className="vb-chip-btn vb-btn-primary" disabled={!question.trim()}>
                  <Play size={11} /> 并行推流
                </button>
              )}
            </div>
          </label>

          {workspace.template !== 'blank' ? (
            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
              {quickQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="vb-chip-btn"
                  style={{ height: '22px', fontSize: '11px' }}
                  disabled={running}
                  onClick={() => {
                    setCmpProject('星火增长');
                    setQuestion(q);
                  }}
                >
                  {q.slice(0, 18)}…
                </button>
              ))}
            </div>
          ) : null}
        </form>
      </div>

      {error ? <Notice title="对比未完成">{error}</Notice> : null}

      {/* Parallel Side-by-Side Live Execution Trees + Answers */}
      <div className="vb-compare-split">
        <SideColumn
          title={mode === 'generic' ? 'LEFT · 通用模型 (无挂载)' : 'LEFT · 变更前 (baseSha)'}
          sha={mode === 'generic' ? null : (result?.left?.sha ?? selectedChange?.baseSha ?? null)}
          liveTrace={leftTrace}
          finalSide={result?.left}
          diffQuantities={mode === 'versions' ? leftDiffSet : null}
          isRunning={running}
          onSelectDoc={onSelectDoc}
        />

        <SideColumn
          title={mode === 'generic' ? 'RIGHT · EvoHarness' : 'RIGHT · 变更后 (mergeSha)'}
          sha={result?.right?.sha ?? (mode === 'versions' ? (selectedChange?.mergeSha ?? selectedChange?.proposalSha) : null)}
          liveTrace={rightTrace}
          finalSide={result?.right}
          diffQuantities={mode === 'versions' ? rightDiffSet : null}
          isRunning={running}
          onSelectDoc={onSelectDoc}
        />
      </div>

      {/* Underlying Version Diff */}
      {mode === 'versions' && result?.changes?.diff ? (
        <div className="vb-section-card">
          <div className="vb-section-head">两侧版本底层文件差异 (Unified Diff)</div>
          <div className="vb-section-body">
            <DiffBlock diff={result.changes.diff} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
