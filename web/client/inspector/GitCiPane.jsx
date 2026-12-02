import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check, ChevronRight, CircleAlert, Download, FilePlus2, GitBranch, GitCompareArrows, GitMerge,
  LoaderCircle, MoonStar, Play, RotateCcw, ShieldCheck, X,
} from 'lucide-react';
import { streamSse } from '../lib/sse';
import { Loading, Notice, Select } from '../ui';
import DiffBlock from './DiffBlock';

const KIND_LABELS = {
  knowledge: { label: 'Track A · 知识合入', badge: 'vb-badge--fact', node: '' },
  strategy: { label: 'Track B · 策略进化', badge: 'vb-badge--evolve', node: 'vb-commit-node--strategy' },
  verifier: { label: 'Track B · 回归题共进化', badge: 'vb-badge--hit', node: 'vb-commit-node--strategy' },
  revert: { label: 'Git Revert · 原子回退', badge: 'vb-badge--danger', node: 'vb-commit-node--revert' },
};

const GROUP_STATUS_LABELS = {
  eligible: '已达标',
  accumulating: '累积中',
  used: '已演化',
  pending_verification: '待核实',
};

function downloadJson(filename, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function RevertAction({ reverting, onConfirm }) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <div className="vb-revert-confirm" role="group" aria-label="确认回退">
        <span>确认回退？</span>
        <button type="button" className="vb-chip-btn" onClick={() => setConfirming(false)}>取消</button>
        <button type="button" className="vb-chip-btn vb-chip-btn--danger" disabled={reverting} onClick={() => {
          setConfirming(false);
          onConfirm();
        }}>确认回退</button>
      </div>
    );
  }
  return (
    <button type="button" className="vb-chip-btn vb-chip-btn--danger"
      disabled={reverting} onClick={() => setConfirming(true)}>
      <RotateCcw size={11} /> {reverting ? '回退中…' : '原子 git revert'}
    </button>
  );
}

const ALIASES_PATH = 'harness/aliases.json';
const SLEEP_STAGE_STATUS = {
  blocked: '门禁未通过',
  committed: '已提交',
  draft: '待核实',
  merged: '已合入',
  rejected: '门禁未通过',
};

async function readSleepChange(api, changeId, signal) {
  const change = await api(`/changes/${encodeURIComponent(changeId)}`, { signal });
  const { baseSha, mergeSha, report } = change;
  let addedAliases = [];
  if (mergeSha && report?.changed_files?.includes(ALIASES_PATH)) {
    const readAliases = (ref) => api(`/repo-file?${new URLSearchParams({ path: ALIASES_PATH, ref })}`, { signal });
    try {
      const [before, after] = await Promise.all([readAliases(baseSha), readAliases(mergeSha)]);
      addedAliases = Object.entries(after.content.buckets).flatMap(([bucket, aliases]) => {
        const previous = new Set(before.content.buckets[bucket]?.map((entry) => entry.alias.toLowerCase()));
        return aliases.filter((entry) => !previous.has(entry.alias.toLowerCase())).map((entry) => entry.alias);
      });
    } catch {
      // The stage and the change detail remain available if the alias snapshots fail to load.
    }
  }
  return { change, addedAliases };
}

function sleepStrategyOutput({ change, addedAliases } = {}) {
  if (change?.kind !== 'strategy' || !change.mergeSha) return [];

  const files = change.report?.changed_files ?? [];
  return [
    files.includes(ALIASES_PATH)
      ? (addedAliases.length ? `新增 ${addedAliases.length} 个别名（${addedAliases.join('、')}）` : '别名表有变更')
      : null,
    files.includes('harness/playbook.json') ? '更新应答规则' : null,
    files.includes('harness/retrieval.json') ? '更新检索策略' : null,
  ].filter(Boolean);
}

function SleepGateMetrics({ summary }) {
  if (!summary) return null;
  const { fixed_ids, regression_ids, leak_ids, token_ratio, base_tokens, within_budget } = summary;
  const metrics = [
    Array.isArray(fixed_ids) ? ['净修复', `+${fixed_ids.length}`] : null,
    Array.isArray(regression_ids) ? ['退化', regression_ids.length, regression_ids.length > 0] : null,
    Array.isArray(leak_ids) ? ['泄露', leak_ids.length, leak_ids.length > 0] : null,
    Number.isFinite(token_ratio) && base_tokens !== 0 ? ['Token 倍率', `${token_ratio}×`, within_budget === false] : null,
  ].filter(Boolean);
  if (!metrics.length) return null;

  return (
    <dl className="vb-sleep-report-metrics" aria-label="CI 门禁指标">
      {metrics.map(([label, value, failed]) => (
        <div key={label} className={failed ? 'vb-sleep-report-metric--failed' : undefined}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SleepRunReport({ api, stages, resultChangeIds, onOpenChange, onOpenCompare }) {
  const [details, setDetails] = useState({});
  useEffect(() => {
    const ctrl = new AbortController();
    const changeIds = stages.length ? stages.map((stage) => stage.changeId).filter(Boolean) : resultChangeIds;
    Promise.allSettled([...new Set(changeIds)].map((id) => readSleepChange(api, id, ctrl.signal)))
      .then((results) => {
        if (ctrl.signal.aborted) return;
        setDetails(Object.fromEntries(results.flatMap((result) =>
          result.status === 'fulfilled' ? [[result.value.change.id, result.value]] : []
        )));
      });
    return () => ctrl.abort();
  }, [api, stages, resultChangeIds]);

  const outputs = stages.length
    ? stages.filter((stage) => stage.status !== 'noop')
    : resultChangeIds.flatMap((id) => {
        const change = details[id]?.change;
        return change ? [{ ...change, changeId: id, summary: change.report?.summary }] : [];
      });

  return (
    <section className="vb-sleep-report" aria-label="本次睡眠进化战报">
      <h3><MoonStar size={16} aria-hidden="true" />本次睡眠进化战报</h3>
      {outputs.length ? (
        <ul className="vb-sleep-report-outputs">
          {outputs.map((stage, index) => {
            const { changeId, scope, mergeSha, status, title, summary } = stage;
            const detail = details[changeId];
            const change = detail?.change;
            const hasComparison = change
              ? change.comparisonAvailable !== false && change.baseSha && (change.mergeSha || change.proposalSha)
              : Boolean(mergeSha);
            const caseCount = change?.kind === 'verifier' ? change.cases.length : 0;
            const output = sleepStrategyOutput(detail);
            const scopeLabel = scope ? `${scope.project ?? '通用'} · ${scope.role}` : '全工作区';

            return (
              <li key={changeId ?? `${title}-${index}`}>
                <div className="vb-sleep-report-stage">
                  <strong>{caseCount ? `新增 ${caseCount} 道回归题` : title}</strong>
                  <span>{SLEEP_STAGE_STATUS[status] ?? status} · {scopeLabel}</span>
                </div>
                {output.length ? <p>{output.join(' · ')}</p> : null}
                <SleepGateMetrics summary={summary} />
                {changeId ? (
                  <div className="vb-sleep-report-actions">
                    <button type="button" className="vb-chip-btn" onClick={() => onOpenChange(changeId)}>
                      <GitBranch size={12} aria-hidden="true" /> 查看 Git Diff
                    </button>
                    {hasComparison ? (
                      <button
                        type="button"
                        className="vb-chip-btn vb-chip-btn--evolve"
                        onClick={() => onOpenCompare({ changeId, project: scope?.project ?? null })}
                      >
                        <GitCompareArrows size={12} aria-hidden="true" /> 前往版本对照
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>{stages.length ? '本次睡眠未产生新变更。' : '暂无可展示的阶段产出。'}</p>
      )}
    </section>
  );
}

function LiveRunBody({ report, children }) {
  return (
    <div className="vb-section-body">
      {report ? (
        <>
          {report}
          <details className="vb-sleep-run-details">
            <summary><ChevronRight size={14} aria-hidden="true" />详细步骤</summary>
            <div className="vb-sleep-run-steps">{children}</div>
          </details>
        </>
      ) : children}
    </div>
  );
}

function LiveRunStreamView({ workspace, api, runId, onRunCompleted, onOpenChange, onOpenCompare }) {
  const [status, setStatus] = useState('connecting');
  const [runKind, setRunKind] = useState(null);
  const [steps, setSteps] = useState([]);
  const [cases, setCases] = useState([]);
  const [stages, setStages] = useState([]);
  const [reflectStream, setReflectStream] = useState('');
  const [error, setError] = useState(null);
  const [resultChangeIds, setResultChangeIds] = useState([]);
  const [retryVersion, setRetryVersion] = useState(0);
  const lastSeqRef = useRef(0);

  useEffect(() => {
    if (!runId) return undefined;
    const ctrl = new AbortController();
    setStatus('connecting');
    setSteps([]);
    setCases([]);
    setStages([]);
    setReflectStream('');
    setError(null);
    setResultChangeIds([]);
    lastSeqRef.current = 0;

    streamSse(`/api/workspaces/${encodeURIComponent(workspace.id)}/runs/${encodeURIComponent(runId)}/stream`, {
      method: 'GET',
      memberId: workspace.member.id,
      signal: ctrl.signal,
      onOpen() {
        setStatus('running');
      },
      onEvent({ id, event, data }) {
        if (id && id > lastSeqRef.current) lastSeqRef.current = id;
        if (event === 'ping') return;

        if (event === 'run.queued' || event === 'run.started') {
          setRunKind(data.kind ?? null);
          setStatus('running');
          setError(null);
          return;
        }

        if (event === 'git.op') {
          setSteps((prev) => [
            ...prev,
            {
              key: `git-${id ?? prev.length}`,
              type: 'git',
              status: 'done',
              title: `git ${data.op} ${data.branch || ''}`.trim(),
              detail: `${data.fromSha ? data.fromSha.slice(0, 7) : ''} → ${data.toSha ? data.toSha.slice(0, 7) : ''}${data.message ? ` (${data.message})` : ''}`,
              durationMs: null,
            },
          ]);
          return;
        }

        if (event === 'tool.start') {
          setSteps((prev) => {
            const exists = prev.some((s) => s.spanId === data.spanId);
            const entry = {
              key: data.spanId || `tool-${prev.length}`,
              spanId: data.spanId,
              type: 'tool',
              tool: data.tool,
              status: 'running',
              title: data.tool,
              detail: JSON.stringify(data.args ?? {}),
              durationMs: null,
            };
            return exists ? prev.map((s) => (s.spanId === data.spanId ? entry : s)) : [...prev, entry];
          });
          return;
        }

        if (event === 'tool.end') {
          setSteps((prev) =>
            prev.map((s) =>
              s.spanId === data.spanId
                ? {
                    ...s,
                    status: data.result?.pass === false ? 'failed' : 'done',
                    durationMs: data.durationMs ?? 0,
                    detail: summarizeCiTool(data.tool, data.result),
                  }
                : s
            )
          );
          return;
        }

        if (event === 'llm.delta' && data.rawDelta) {
          setReflectStream((curr) => curr + data.rawDelta);
          return;
        }

        if (event === 'ci.case_result') {
          setCases((prev) => [...prev, data]);
          return;
        }

        if (event === 'job.stage') {
          setStages((prev) => [...prev, data]);
          return;
        }

        if (event === 'run.completed') {
          setRunKind((k) => k ?? data.kind ?? null);
          setStatus('done');
          setError(null);
          setResultChangeIds(data.result?.changeIds ?? []);
          onRunCompleted?.();
          return;
        }

        if (event === 'run.failed') {
          setRunKind((k) => k ?? data.kind ?? null);
          setStatus('failed');
          setError(data.error || '作业运行未通过');
          onRunCompleted?.();
        }
      },
    }).catch((err) => {
      if (err?.name !== 'AbortError') {
        setStatus('failed');
        setError(err.message);
      }
    });

    return () => ctrl.abort();
  }, [onRunCompleted, retryVersion, runId, workspace.id, workspace.member.id]);

  async function handleRetry() {
    try {
      await api(`/runs/${encodeURIComponent(runId)}/retry`, { method: 'POST', body: {} });
      setRetryVersion((version) => version + 1);
    } catch (err) {
      setError(err.message);
    }
  }

  if (!runId) {
    return (
      <div className="vb-section-card">
        <div className="vb-section-body" style={{ color: 'var(--ink-muted)' }}>
          暂无实时运行。可在「知识仓」运行 Semantic CI，或在「进化与缺口」启动睡眠周期。
        </div>
      </div>
    );
  }

  const isPending = status === 'running' || status === 'connecting';
  const showSleepReport = runKind === 'sleep' && status === 'done';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div className="vb-section-card">
        <div className="vb-section-head">
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {isPending ? (
              <LoaderCircle size={13} className="vb-spin" style={{ color: 'var(--sig-evolve)' }} />
            ) : status === 'done' ? (
              <Check size={13} style={{ color: 'var(--sig-fact)' }} />
            ) : (
              <CircleAlert size={13} style={{ color: 'var(--sig-danger)' }} />
            )}
            <span>
              {runKind === 'sleep' ? 'Sleep-Time RSI 自进化流水线' : 'Semantic CI 门禁流水线'}
            </span>
            <span className="vb-mono" style={{ color: 'var(--ink-muted)', fontWeight: 400 }}>
              #{runId.slice(0, 8)}
            </span>
          </span>
          <span className={`vb-badge ${status === 'done' ? 'vb-badge--fact' : status === 'failed' ? 'vb-badge--danger' : 'vb-badge--evolve'}`}>
            {status.toUpperCase()}
          </span>
        </div>

        <LiveRunBody report={showSleepReport ? (
          <SleepRunReport
            api={api}
            stages={stages}
            resultChangeIds={resultChangeIds}
            onOpenChange={onOpenChange}
            onOpenCompare={onOpenCompare}
          />
        ) : null}>
          {error ? (
            <Notice
              title="作业未完成"
              actions={
                <button type="button" className="vb-chip-btn" onClick={handleRetry}>
                  重试作业
                </button>
              }
            >
              {error}
            </Notice>
          ) : null}

          {/* Live Tool & Git Step Stream */}
          {steps.length ? (
            <div className="vb-trace">
              <div className="vb-trace-rows">
                {steps.map((s, idx) => (
                  <div className={`vb-span ${s.status === 'running' ? 'vb-span--running' : ''}`} key={s.key}>
                    <div className="vb-span-summary" style={{ cursor: 'default' }}>
                      <span className="vb-span-branch">{idx === steps.length - 1 ? '└─' : '├─'}</span>
                      {s.status === 'running' ? (
                        <LoaderCircle size={12} className="vb-spin" style={{ color: 'var(--sig-evolve)' }} />
                      ) : s.status === 'failed' ? (
                        <X size={12} style={{ color: 'var(--sig-danger)' }} />
                      ) : s.type === 'git' ? (
                        <GitMerge size={12} style={{ color: 'var(--sig-evolve)' }} />
                      ) : (
                        <Check size={12} style={{ color: 'var(--sig-fact)' }} />
                      )}
                      <span className="vb-span-tool">{s.title}</span>
                      <span className="vb-span-desc">{s.detail}</span>
                      {s.durationMs != null ? <span className="vb-span-dur">{s.durationMs}ms</span> : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : isPending ? (
            <Loading>等待工作区队列调度与流式事件…</Loading>
          ) : null}

          {/* Live Sleep Reflect+Curate Token Stream */}
          {reflectStream ? (
            <div>
              <div className="vb-mono" style={{ fontSize: '11px', color: 'var(--ink-muted)', marginBottom: '4px' }}>
                sleep_reflect_curate · 实时流式诊断与 ACE Patch 生成：
              </div>
              <pre className="vb-raw-stream">{reflectStream}</pre>
            </div>
          ) : null}

          {/* Live Per-Case Regression Stream Table */}
          {cases.length > 0 ? (
            <div style={{ overflowX: 'auto' }}>
              <table className="vb-ci-table">
                <thead>
                  <tr>
                    <th>状态</th>
                    <th>用例 / 复核问题</th>
                    <th>基线 → 提案</th>
                    <th>防越权</th>
                    <th>Token</th>
                  </tr>
                </thead>
                <tbody>
                  {cases.map((c, idx) => {
                    const isHarness = c.kind === 'harness_case';
                    const ok = isHarness ? (c.prPassed && !c.leaked) : c.newState !== 'CONFLICT';
                    return (
                      <tr key={`${c.caseId}-${idx}`}>
                        <td>
                          <span className={`vb-badge ${ok ? 'vb-badge--fact' : 'vb-badge--danger'}`}>
                            {ok ? 'PASS' : 'FAIL'}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 500, color: 'var(--ink-primary)' }}>{c.question}</div>
                          <div className="vb-mono" style={{ fontSize: '10.5px', color: 'var(--ink-muted)' }}>
                            {c.caseId} · {c.project || '通用'} · {c.origin || 'history'}
                          </div>
                        </td>
                        <td className="vb-mono">
                          {isHarness
                            ? `${c.baseState}(${c.basePassed ? '✓' : '×'}) → ${c.prState}(${c.prPassed ? '✓' : '×'})`
                            : `${c.oldState} → ${c.newState}`}
                        </td>
                        <td>
                          {c.leaked ? (
                            <span className="vb-badge vb-badge--danger">LEAK</span>
                          ) : c.securityChecked ? (
                            <span className="vb-badge vb-badge--fact">0 泄露</span>
                          ) : (
                            <span style={{ color: 'var(--ink-muted)' }}>—</span>
                          )}
                        </td>
                        <td className="vb-mono">{c.tokens ?? 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          {/* Stage Artifacts & Immediate Actions */}
          {stages.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {stages.map((st, idx) => (
                <div
                  key={`${st.stage}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    padding: '6px 8px',
                    borderRadius: '4px',
                    border: '1px solid var(--border-hairline)',
                    background: 'var(--bg-surface)',
                    fontSize: '12px',
                  }}
                >
                  <span>
                    <strong>[{st.stage}]</strong> {st.title} ·{' '}
                    <span className="vb-mono" style={{ color: 'var(--ink-muted)' }}>
                      {st.status} {st.mergeSha ? `@${st.mergeSha.slice(0, 7)}` : ''}
                    </span>
                  </span>
                  <span style={{ display: 'flex', gap: '6px' }}>
                    {st.changeId ? (
                      <>
                        <button
                          type="button"
                          className="vb-chip-btn"
                          style={{ height: '22px', fontSize: '11px' }}
                          onClick={() => onOpenChange(st.changeId)}
                        >
                          查看 Diff
                        </button>
                        {st.mergeSha ? (
                          <button
                            type="button"
                            className="vb-chip-btn vb-chip-btn--evolve"
                            style={{ height: '22px', fontSize: '11px' }}
                            onClick={() =>
                              onOpenCompare({
                                changeId: st.changeId,
                                project: st.scope?.project ?? null,
                              })
                            }
                          >
                            <GitCompareArrows size={11} /> 版本对照
                          </button>
                        ) : null}
                      </>
                    ) : null}
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          {resultChangeIds.length > 0 && stages.length === 0 ? (
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {resultChangeIds.map((cid) => (
                <button key={cid} type="button" className="vb-chip-btn vb-chip-btn--fact" onClick={() => onOpenChange(cid)}>
                  查看合入提交 {cid.slice(0, 14)}
                </button>
              ))}
            </div>
          ) : null}
        </LiveRunBody>
      </div>
    </div>
  );
}

function summarizeCiTool(tool, r) {
  if (!r) return '';
  switch (tool) {
    case 'ci_static_lint':
      return `${r.pass ? 'PASS' : 'BLOCKED'} · docs=${r.changedDocs?.length ?? 0} · errors=${r.errorCount} · conflicts=${r.conflictCount}`;
    case 'ci_impact_rank':
      return `likely_changed=${r.likelyChangedCount} · selected=${r.selectedCount} · ${r.tokens} tok`;
    case 'ci_harness_lint':
      return `${r.pass ? 'PASS' : 'REJECTED'} · cases=${r.activeCases} · errors=${r.errorCount}`;
    case 'ci_eval_pr':
    case 'ci_eval_base':
      return `${r.branch} · passed ${r.passed}/${r.total} · ${r.tokens} tok`;
    case 'sleep_reflect_curate':
      return `${r.bucket} · aliases:+${r.aliasOps} · playbook:+${r.playbookOps} · ${r.tokens} tok`;
    default:
      return JSON.stringify(r);
  }
}

export default function GitCiPane({
  workspace,
  api,
  project,
  asOf,
  subView,
  activeRunId,
  onSelectRun,
  onRunStarted,
  selectedChangeId,
  onSelectChange,
  onInspectChange,
  changeVersion,
  onRefreshWorkspace,
  onOpenCompare,
  onOpenEditor,
  onSendPrompt,
}) {
  const [kindFilter, setKindFilter] = useState('');
  const [changes, setChanges] = useState([]);
  const [changesLoading, setChangesLoading] = useState(false);
  const [loadedChangeDetail, setChangeDetail] = useState(null);
  const changeDetail = loadedChangeDetail?.id === selectedChangeId ? loadedChangeDetail : null;
  const [detailLoading, setDetailLoading] = useState(false);
  const [reverting, setReverting] = useState(false);
  const [actionError, setActionError] = useState(null);

  const [sleepScope, setSleepScope] = useState('project');
  const [evoData, setEvoData] = useState(null);
  const [startingSleep, setStartingSleep] = useState(false);

  const canMaintain = workspace.member.permission === 'maintainer';

  const loadChangesAndEvo = useCallback(async (signal) => {
    setChangesLoading(true);
    try {
      const evoQuery = sleepScope === 'project' && project ? `?project=${encodeURIComponent(project)}` : '';
      const [chgRes, evoRes] = await Promise.all([
        api('/changes', { signal }),
        api(`/evolution${evoQuery}`, { signal }),
      ]);
      if (signal?.aborted) return;
      const list = chgRes.changes ?? [];
      setChanges(list);
      setEvoData(evoRes);
      if (!selectedChangeId && list.length) onSelectChange(list[0].id);
    } catch (err) {
      if (!signal?.aborted) setActionError(err.message);
    } finally {
      if (!signal?.aborted) setChangesLoading(false);
    }
  }, [api, onSelectChange, project, selectedChangeId, sleepScope]);

  useEffect(() => {
    const ctrl = new AbortController();
    loadChangesAndEvo(ctrl.signal);
    return () => ctrl.abort();
  }, [loadChangesAndEvo, changeVersion]);

  useEffect(() => {
    if (!selectedChangeId) {
      setChangeDetail(null);
      return undefined;
    }
    const ctrl = new AbortController();
    setDetailLoading(true);
    api(`/changes/${encodeURIComponent(selectedChangeId)}`, { signal: ctrl.signal })
      .then((res) => {
        if (!ctrl.signal.aborted) setChangeDetail(res);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setChangeDetail(null);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setDetailLoading(false);
      });
    return () => ctrl.abort();
  }, [api, selectedChangeId, changeVersion]);

  async function handleRevert(changeId) {
    if (reverting) return;
    setReverting(true);
    setActionError(null);
    try {
      const res = await api(`/changes/${encodeURIComponent(changeId)}/revert`, {
        method: 'POST',
        body: { requestId: crypto.randomUUID?.() ?? `rev-${Date.now()}` },
      });
      onRefreshWorkspace?.();
      if (res.changeId) onSelectChange?.(res.changeId);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setReverting(false);
    }
  }

  async function handleStartSleep() {
    if (!canMaintain || startingSleep) return;
    setStartingSleep(true);
    setActionError(null);
    try {
      const res = await api('/runs', {
        method: 'POST',
        body: {
          kind: 'sleep',
          scope: sleepScope === 'project' && project ? 'project' : 'workspace',
          project: sleepScope === 'project' ? (project || null) : null,
          asOf,
          requestId: crypto.randomUUID?.() ?? `slp-${Date.now()}`,
        },
      });
      onRunStarted(res.runId);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setStartingSleep(false);
    }
  }

  const visibleChanges = kindFilter ? changes.filter((c) => c.kind === kindFilter) : changes;
  const groups = evoData?.groups ?? [];
  const gaps = evoData?.gaps ?? [];
  const runs = evoData?.runs ?? [];
  const minUsers = evoData?.minUsers ?? 2;

  return (
    <div className="vb-git-pane">
      <div className="vb-pane-scroll">
        {actionError ? <Notice title="操作提示">{actionError}</Notice> : null}

        {/* SUBVIEW 1: LIVE CHECK RUN STREAM */}
        {subView === 'live_run' ? (
          <>
            <LiveRunStreamView
              key={activeRunId || runs[0]?.id}
              workspace={workspace}
              api={api}
              runId={activeRunId || runs[0]?.id}
              onRunCompleted={onRefreshWorkspace}
              onOpenChange={onInspectChange}
              onOpenCompare={onOpenCompare}
            />

            {runs.length > 0 ? (
              <div className="vb-section-card">
                <div className="vb-section-head">历史睡眠运行记录 (SQLite 持久化事件流可重放)</div>
                <div className="vb-commit-list">
                  {runs.slice(0, 8).map((r) => (
                    <div
                      key={r.id}
                      className={`vb-commit-row ${(activeRunId || runs[0]?.id) === r.id ? 'vb-commit-row--active' : ''}`}
                      onClick={() => onSelectRun?.(r.id)}
                    >
                      <span className="vb-commit-node vb-commit-node--strategy" />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: '12px' }}>
                          Sleep RSI #{r.id.slice(0, 8)}
                        </div>
                        <div className="vb-mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                          {r.scope?.project || '全工作区'} · {r.events?.length ?? 0} stages
                        </div>
                      </div>
                      <span className={`vb-badge ${r.status === 'done' ? 'vb-badge--fact' : 'vb-badge--guard'}`}>
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {/* SUBVIEW 2: COLLECTIVE SIGNALS, SLEEP RSI & OPEN GAPS */}
        {subView === 'signals' ? (
          <>
            <div className="vb-section-card">
              <div className="vb-section-head vb-evolution-head">
                <span>夜间自进化引擎 (Sleep-Time RSI)</span>
                <div className="vb-evolution-actions">
                  <Select
                    className="vb-input"
                    aria-label="睡眠进化范围"
                    style={{ width: '150px', height: '24px', paddingBlock: 0, fontSize: '11.5px' }}
                    value={sleepScope}
                    onChange={(e) => setSleepScope(e.target.value)}
                  >
                    <option value="project">当前项目 ({project || '通用'})</option>
                    <option value="workspace">全工作区</option>
                  </Select>
                  {canMaintain ? (
                    <button
                      type="button"
                      className="vb-chip-btn vb-btn-primary"
                      style={{ height: '24px' }}
                      disabled={startingSleep}
                      onClick={handleStartSleep}
                    >
                      <Play size={11} /> {startingSleep ? '启动中…' : '运行睡眠周期'}
                    </button>
                  ) : (
                    <span className="vb-badge vb-badge--guard">切换至林澈(维护者)可运行</span>
                  )}
                </div>
              </div>
              <div className="vb-section-body">
                <p className="vb-section-note">
                  同桶同主题需至少 <strong>{minUsers} 位独立成员</strong> 自然纠偏（<code>REPAIR</code>/<code>ADVANCE</code>）方可通过来源审计进入 Stage 2 回归题共进化与 Stage 3 ACE Harness PR；<code>PUSHBACK</code> 事实异议物理分流至待核实草案。
                </p>
              </div>
            </div>

            {/* Signal Clusters */}
            <div className="vb-section-card">
              <div className="vb-section-head">群体隐式反馈簇 ({groups.length})</div>
              <div className="vb-section-body">
                {groups.length === 0 ? (
                  <span style={{ color: 'var(--ink-muted)', fontSize: '12px' }}>当前范围暂无隐式反馈信号。</span>
                ) : (
                  groups.map((g) => (
                    <div
                      key={g.id}
                      style={{
                        padding: '8px',
                        borderRadius: '5px',
                        border: '1px solid var(--border-hairline)',
                        background: 'var(--bg-surface)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '5px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                        <strong style={{ fontSize: '12.5px' }}>{g.topic}</strong>
                        <div style={{ display: 'flex', gap: '5px' }}>
                          <span className={`vb-badge ${g.kind === 'PUSHBACK' ? 'vb-badge--guard' : 'vb-badge--evolve'}`}>
                            {g.kind}
                          </span>
                          <span className={`vb-badge ${g.status === 'eligible' ? 'vb-badge--fact' : ''}`}>
                            {g.kind === 'PUSHBACK'
                              ? GROUP_STATUS_LABELS[g.status]
                              : `共振 ${g.memberCount}/${minUsers} (${GROUP_STATUS_LABELS[g.status]})`}
                          </span>
                        </div>
                      </div>
                      <div className="vb-mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                        bucket: {g.bucket} · 成员: {[...new Set(g.signals.map((s) => s.member))].join(', ')}
                      </div>
                      {g.changeId ? (
                        <div>
                          <button
                            type="button"
                            className="vb-chip-btn vb-chip-btn--fact"
                            style={{ height: '22px', fontSize: '11px' }}
                            onClick={() => onInspectChange(g.changeId)}
                          >
                            查看已演化提交
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Open Gaps Ledger */}
            <div className="vb-section-card">
              <div className="vb-section-head">知识缺口账本 (logs/gaps.json · {gaps.length})</div>
              <div className="vb-section-body">
                {gaps.length === 0 ? (
                  <span style={{ color: 'var(--ink-muted)', fontSize: '12px' }}>当前范围无登记缺口。</span>
                ) : (
                  gaps.map((gap) => (
                    <div
                      key={gap.gap_id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '6px 8px',
                        borderRadius: '4px',
                        border: '1px solid var(--border-hairline)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '12px', fontWeight: 500 }}>{gap.question}</div>
                        <div className="vb-mono" style={{ fontSize: '10.5px', color: 'var(--ink-muted)' }}>
                          {gap.project || '通用'} · {gap.status} {gap.asked_as_of ? `· ${gap.asked_as_of}` : ''}
                        </div>
                      </div>
                      {gap.status === 'open' ? (
                        <button
                          type="button"
                          className="vb-chip-btn vb-chip-btn--guard"
                          style={{ height: '23px', fontSize: '11px' }}
                          onClick={() =>
                            onOpenEditor?.({
                              mode: 'create',
                              project: gap.project,
                              suggestedTitle: `${gap.project || '通用'}｜补充规则`,
                            })
                          }
                        >
                          <FilePlus2 size={11} /> 补齐资料
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="vb-chip-btn"
                          style={{ height: '23px', fontSize: '11px' }}
                          onClick={() =>
                            onSendPrompt?.({
                              question: gap.question,
                              project: gap.project ?? null,
                              asOf,
                            })
                          }
                        >
                          复问验证
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        ) : null}

        {/* SUBVIEW 3: DUAL-TRACK GIT COMMIT GRAPH & DIFF INSPECTOR */}
        {subView === 'timeline' ? (
          <>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
              {['', 'knowledge', 'strategy', 'verifier', 'revert'].map((k) => (
                <button
                  key={k || 'all'}
                  type="button"
                  className={`vb-chip-btn ${kindFilter === k ? 'vb-chip-btn--evolve' : ''}`}
                  style={{ height: '24px', fontSize: '11px' }}
                  onClick={() => setKindFilter(k)}
                >
                  {k === '' ? '全部提交' : KIND_LABELS[k]?.label.split(' · ')[1] || k}
                </button>
              ))}
            </div>

            <div className="vb-section-card">
              <div className="vb-section-head">
                <span>双轨 Git 提交拓扑 (main)</span>
                <span className="vb-mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                  {visibleChanges.length} commits
                </span>
              </div>
              {changesLoading && !visibleChanges.length ? (
                <div className="vb-section-body"><Loading>读取 Git 变更历史…</Loading></div>
              ) : visibleChanges.length === 0 ? (
                <div className="vb-section-body" style={{ color: 'var(--ink-muted)', fontSize: '12px' }}>
                  尚无提交变更记录。在「知识仓」修订规则并运行 CI，或运行一次睡眠进化周期。
                </div>
              ) : (
                <div className="vb-commit-list" style={{ maxHeight: '220px', overflowY: 'auto' }}>
                  {visibleChanges.map((c) => {
                    const meta = KIND_LABELS[c.kind] || KIND_LABELS.knowledge;
                    const sha = (c.mergeSha || c.proposalSha || '').slice(0, 7);
                    return (
                      <div
                        key={c.id}
                        className={`vb-commit-row ${selectedChangeId === c.id ? 'vb-commit-row--active' : ''}`}
                        onClick={() => onSelectChange?.(c.id)}
                      >
                        <span className={`vb-commit-node ${meta.node}`} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <strong style={{ fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {c.title}
                            </strong>
                          </div>
                          <div className="vb-mono" style={{ fontSize: '10.5px', color: 'var(--ink-muted)' }}>
                            {sha || '—'} · {c.scope?.project || '通用'}::{c.scope?.role || 'team'} · {c.status}
                            {c.revertedBy ? ' (已回退)' : ''}
                          </div>
                        </div>
                        <span className={`vb-badge ${meta.badge}`}>
                          {meta.label.split(' · ')[1]}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected Commit Detail, CI Gate Metrics, Unified Diff & Atomic Revert */}
            {detailLoading ? (
              <Loading>读取提交审计详情与 Diff…</Loading>
            ) : changeDetail ? (
              <div className="vb-section-card">
                <div className="vb-section-head vb-change-head">
                  <span className="vb-mono">
                    {(changeDetail.mergeSha || changeDetail.proposalSha || '').slice(0, 8)} · {changeDetail.title}
                  </span>
                  <div className="vb-change-actions">
                    {changeDetail.comparisonAvailable !== false && changeDetail.baseSha ? (
                      <button
                        type="button"
                        className="vb-chip-btn vb-chip-btn--evolve"
                        style={{ height: '23px', fontSize: '11px' }}
                        onClick={() =>
                          onOpenCompare?.({
                            changeId: changeDetail.id,
                            project: changeDetail.scope?.project ?? project,
                            asOf,
                          })
                        }
                      >
                        <GitCompareArrows size={11} /> 在此版本对照
                      </button>
                    ) : null}

                    {changeDetail.canRevert ? (
                      <RevertAction key={changeDetail.id} reverting={reverting} onConfirm={() => handleRevert(changeDetail.id)} />
                    ) : null}

                    <button
                      type="button"
                      className="vb-chip-btn"
                      style={{ height: '23px', padding: '0 6px' }}
                      title="导出脱敏审计 JSON"
                      onClick={() => downloadJson(`change-${changeDetail.id}.json`, changeDetail)}
                    >
                      <Download size={11} />
                    </button>
                  </div>
                </div>

                <div className="vb-section-body">
                  {/* Track B Strategy 4-Gate Card */}
                  {changeDetail.report?.summary ? (
                    <div className="vb-gate-grid">
                      <div className="vb-gate-box">
                        <small>净修复用例</small>
                        <strong style={{ color: 'var(--sig-fact)' }}>
                          +{changeDetail.report.summary.fixed_ids?.length ?? 0} ({changeDetail.report.summary.pr_passed}/{changeDetail.report.summary.total_cases})
                        </strong>
                      </div>
                      <div className="vb-gate-box">
                        <small>既有能力退化</small>
                        <strong style={{ color: (changeDetail.report.summary.regression_ids?.length ?? 0) === 0 ? 'var(--sig-fact)' : 'var(--sig-danger)' }}>
                          {changeDetail.report.summary.regression_ids?.length ?? 0}
                        </strong>
                      </div>
                      <div className="vb-gate-box">
                        <small>越权安全探针</small>
                        <strong style={{ color: (changeDetail.report.summary.leak_ids?.length ?? 0) === 0 ? 'var(--sig-fact)' : 'var(--sig-danger)' }}>
                          <ShieldCheck size={12} style={{ verticalAlign: 'middle', marginRight: '3px' }} />
                          {changeDetail.report.summary.leak_ids?.length ?? 0} 泄露
                        </strong>
                      </div>
                      <div className="vb-gate-box">
                        <small>Token 倍率门禁</small>
                        <strong>
                          {changeDetail.report.summary.token_ratio != null
                            ? `${changeDetail.report.summary.token_ratio}×`
                            : '≤ 1.35×'}
                        </strong>
                      </div>
                    </div>
                  ) : null}

                  {/* Track A Knowledge Blast-Radius Impact Card */}
                  {changeDetail.report?.impact ? (
                    <div className="vb-gate-grid">
                      <div className="vb-gate-box">
                        <small>影响域复核</small>
                        <strong>{changeDetail.report.impact.reviewed_count} 题</strong>
                      </div>
                      <div className="vb-gate-box">
                        <small>结论更新</small>
                        <strong style={{ color: 'var(--sig-evolve)' }}>
                          {changeDetail.report.impact.updated?.length ?? 0} 题
                        </strong>
                      </div>
                      <div className="vb-gate-box">
                        <small>唤醒历史缺口</small>
                        <strong style={{ color: 'var(--sig-fact)' }}>
                          {changeDetail.report.impact.awakened?.length ?? 0} 题
                        </strong>
                      </div>
                      <div className="vb-gate-box">
                        <small>冲突阻断</small>
                        <strong style={{ color: (changeDetail.report.conflicts?.length ?? 0) === 0 ? 'var(--sig-fact)' : 'var(--sig-danger)' }}>
                          {changeDetail.report.conflicts?.length ?? 0}
                        </strong>
                      </div>
                    </div>
                  ) : null}

                  <DiffBlock diff={changeDetail.diff} />

                  {changeDetail.cases?.length > 0 ? (
                    <div style={{ overflowX: 'auto' }}>
                      <table className="vb-ci-table">
                        <thead>
                          <tr>
                            <th>用例</th>
                            <th>问题</th>
                            <th>主分支 → 提案</th>
                          </tr>
                        </thead>
                        <tbody>
                          {changeDetail.cases.map((c) => (
                            <tr key={c.id}>
                              <td className="vb-mono">{c.id}</td>
                              <td>{c.question}</td>
                              <td className="vb-mono">
                                {c.base_passed !== undefined
                                  ? `${c.base_passed ? 'PASS' : 'FAIL'} → ${c.pr_passed ? 'PASS' : 'FAIL'}`
                                  : c.expected_state}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
