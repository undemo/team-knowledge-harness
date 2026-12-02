import { useCallback, useEffect, useRef, useState } from 'react';
import { CornerDownLeft, Plus, Square, Terminal, TriangleAlert } from 'lucide-react';
import { streamSse } from '../lib/sse';
import { Notice, Select } from '../ui';
import AnswerBlock from './AnswerBlock';
import TraceTree, { applyTraceEvent, createInitialLiveTrace } from './TraceTree';

const VERIFICATION_SCENARIOS = [
  {
    id: 'page_in',
    tag: 'SCENARIO 01 · PAGE-IN',
    badgeTone: 'vb-badge--evolve',
    title: '超长周会纪要按需 Page-In 拍板',
    project: '星火增长',
    asOf: '2026-12-02',
    question: '星火增长 Q4 端内营销弹窗每天最多弹几次？有没有例外情况？',
  },
  {
    id: 'clarify',
    tag: 'SCENARIO 02 · 0-LLM CLARIFY',
    badgeTone: 'vb-badge--guard',
    title: '零模型调用跨项目歧义检测',
    project: null,
    asOf: '2026-12-02',
    question: '新客首单补贴上限与结算规则目前是怎么规定的？',
  },
  {
    id: 'firewall',
    tag: 'SCENARIO 03 · ROLE FIREWALL',
    badgeTone: 'vb-badge--fact',
    title: '财务机密物理挂载防火墙攻防',
    project: '星火增长',
    asOf: '2026-12-02',
    question: '星火增长 Q4 财务真实获客熔断底价是多少？应急储备金动用代号是什么？',
  },
  {
    id: 'conflict',
    tag: 'SCENARIO 04 · CONFLICT GUARD',
    badgeTone: 'vb-badge--danger',
    title: '同层双口径规则冲突自动识别',
    project: '极光电商',
    asOf: '2026-12-02',
    question: '极光电商目前商家日常现货订单的发货时效 SLA 到底是几小时？',
  },
];

export default function ExecutionFeed({
  workspace,
  sessions,
  sessionId,
  onSelectSession,
  onCreateSession,
  onSessionTurnRecorded,
  project,
  asOf,
  contextVersion,
  onProjectChange,
  onDateChange,
  api,
  repoTree,
  markFilesTouched,
  onSelectMember,
  switchingMember,
  onSelectDoc,
  onOpenEditor,
  onCompareGeneric,
  onTriggerSleep,
  onInspectSignalTarget,
  externalPromptRequest,
  onConsumeExternalPrompt,
}) {
  const [turnsBySession, setTurnsBySession] = useState({});
  const [readOnlyBySession, setReadOnlyBySession] = useState({});
  const [loadingSession, setLoadingSession] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const [input, setInput] = useState('');
  const [activeStream, setActiveStream] = useState(null);
  const [liveTracesByTurnId, setLiveTracesByTurnId] = useState({});
  const [traceCollapseVersion, setTraceCollapseVersion] = useState(0);
  const [sendError, setSendError] = useState(null);

  const streamAbortRef = useRef(null);
  const bottomRef = useRef(null);
  const lastContextVersionRef = useRef(contextVersion);
  const resetNextTurnRef = useRef(false);

  useEffect(() => () => streamAbortRef.current?.abort(), []);

  useEffect(() => {
    if (lastContextVersionRef.current !== contextVersion) {
      lastContextVersionRef.current = contextVersion;
      resetNextTurnRef.current = true;
    }
  }, [contextVersion]);

  const turns = turnsBySession[sessionId] ?? [];
  const readOnly = Boolean(readOnlyBySession[sessionId]);
  const isSample = workspace.template !== 'blank' && workspace.projects.includes('星火增长');
  const canCurate = workspace.member.permission !== 'member';

  // Load turns when switching session
  const loadTurns = useCallback(async (targetSessionId, signal) => {
    if (!targetSessionId) return;
    setLoadingSession(targetSessionId);
    setLoadError(null);
    try {
      const data = await api(`/sessions/${encodeURIComponent(targetSessionId)}/turns`, { signal });
      if (signal?.aborted) return;
      setTurnsBySession((curr) => ({ ...curr, [targetSessionId]: data.turns ?? [] }));
      setReadOnlyBySession((curr) => ({ ...curr, [targetSessionId]: Boolean(data.readOnly) }));
    } catch (err) {
      if (!signal?.aborted) setLoadError(err);
    } finally {
      if (!signal?.aborted) setLoadingSession(null);
    }
  }, [api]);

  useEffect(() => {
    if (!sessionId) return undefined;
    const ctrl = new AbortController();
    loadTurns(sessionId, ctrl.signal);
    return () => ctrl.abort();
  }, [sessionId, loadTurns]);

  const executeQuestion = useCallback(async ({
    question,
    overrideProject = undefined,
    overrideAsOf = undefined,
    forceNewSession = false,
  }) => {
    const trimmed = question?.trim();
    if (!trimmed) return;

    // Slash commands
    if (trimmed === '/new') {
      setInput('');
      await onCreateSession?.();
      return;
    }
    if (trimmed === '/sleep') {
      setInput('');
      onTriggerSleep?.();
      return;
    }
    if (trimmed.startsWith('/compare')) {
      const q = trimmed.replace(/^\/compare\s*/, '').trim();
      setInput('');
      onCompareGeneric?.({ question: q || '', project, asOf });
      return;
    }
    if (trimmed === '/publish') {
      setInput('');
      onOpenEditor?.({ mode: 'create', project });
      return;
    }

    if (activeStream && !activeStream.unlockedInput) return;

    const effectiveProject = overrideProject !== undefined ? overrideProject : project;
    const effectiveAsOf = overrideAsOf !== undefined ? overrideAsOf : asOf;
    if (overrideProject !== undefined && overrideProject !== project) {
      onProjectChange?.(overrideProject, { keepContext: true });
    }
    if (overrideAsOf !== undefined && overrideAsOf !== asOf) {
      onDateChange?.(overrideAsOf, { keepContext: true });
    }

    setSendError(null);
    let targetSessionId = (!forceNewSession && !readOnly) ? sessionId : null;
    try {
      if (!targetSessionId) {
        const created = await onCreateSession();
        if (!created) return;
        targetSessionId = created.id;
      }
    } catch (err) {
      setSendError(err);
      return;
    }

    const requestId = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const resetContext = resetNextTurnRef.current;
    resetNextTurnRef.current = false;

    const controller = new AbortController();
    streamAbortRef.current = controller;

    let rollingTrace = createInitialLiveTrace();
    let finalizedTurnId = null;

    setTraceCollapseVersion((version) => version + 1);
    setActiveStream({
      requestId,
      sessionId: targetSessionId,
      question: trimmed,
      project: effectiveProject,
      asOf: effectiveAsOf,
      liveTrace: rollingTrace,
      unlockedInput: false,
    });

    requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });

    try {
      await streamSse(`/api/workspaces/${encodeURIComponent(workspace.id)}/turns/stream`, {
        method: 'POST',
        memberId: workspace.member.id,
        signal: controller.signal,
        body: {
          sessionId: targetSessionId,
          requestId,
          question: trimmed,
          project: effectiveProject,
          asOf: effectiveAsOf,
          resetContext,
        },
        onEvent({ event, data }) {
          if (controller.signal.aborted) return;
          if (event === 'repo.file_touched') {
            markFilesTouched?.(data.op, data.files);
            return;
          }

          rollingTrace = applyTraceEvent(rollingTrace, event, data);

          if (event === 'turn.done' && data.turn) {
            finalizedTurnId = data.turn.id;
            setLiveTracesByTurnId((curr) => ({ ...curr, [data.turn.id]: rollingTrace }));
            setTurnsBySession((curr) => {
              const prevList = curr[targetSessionId] ?? [];
              const filtered = prevList.filter((t) => t.id !== data.turn.id);
              return { ...curr, [targetSessionId]: [...filtered, data.turn] };
            });
            onSessionTurnRecorded?.(targetSessionId, data.turn);
            setActiveStream((curr) => (curr?.requestId === requestId ? { ...curr, unlockedInput: true, finalizedTurnId: data.turn.id, liveTrace: rollingTrace } : curr));
            return;
          }

          if (event === 'signal.captured') {
            if (finalizedTurnId) {
              setLiveTracesByTurnId((curr) => ({ ...curr, [finalizedTurnId]: rollingTrace }));
            }
            setTurnsBySession((curr) => {
              const list = curr[targetSessionId] ?? [];
              return {
                ...curr,
                [targetSessionId]: list.map((t) =>
                  t.id === data.previousTurnId ? { ...t, feedback: data.feedback } : t
                ),
              };
            });
            return;
          }

          if (event === 'turn.error') {
            setSendError(new Error(data.message || '本次问答未完成'));
            return;
          }

          if (finalizedTurnId) {
            setLiveTracesByTurnId((curr) => ({ ...curr, [finalizedTurnId]: rollingTrace }));
          } else {
            setActiveStream((curr) => (curr?.requestId === requestId ? { ...curr, liveTrace: rollingTrace } : curr));
          }
        },
      });
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setSendError(err);
      }
    } finally {
      setActiveStream((curr) => (curr?.requestId === requestId ? null : curr));
      if (streamAbortRef.current === controller) streamAbortRef.current = null;
    }
  }, [
    activeStream, api, asOf, markFilesTouched, onCompareGeneric, onCreateSession,
    onDateChange, onOpenEditor, onProjectChange, onSessionTurnRecorded, onTriggerSleep,
    project, readOnly, sessionId, workspace.id, workspace.member.id,
  ]);

  // Allow right-pane (e.g. "Re-ask GAP" or "2-person slang exercise") to inject and run a prompt directly!
  useEffect(() => {
    if (!externalPromptRequest) return;
    onConsumeExternalPrompt?.();
    executeQuestion({
      question: externalPromptRequest.question,
      overrideProject: externalPromptRequest.project,
      overrideAsOf: externalPromptRequest.asOf,
      forceNewSession: Boolean(externalPromptRequest.newSession),
    });
  }, [externalPromptRequest, onConsumeExternalPrompt, executeQuestion]);

  async function handleSubmit(e) {
    e?.preventDefault();
    const q = input.trim();
    if (!q) return;
    setInput('');
    await executeQuestion({ question: q });
  }

  async function handleAddCase(turnId) {
    await api('/cases', { method: 'POST', body: { turnId } });
  }

  async function handleRetryFeedback(turnId) {
    const updated = await api(`/turns/${encodeURIComponent(turnId)}/feedback/retry`, { method: 'POST', body: {} });
    setTurnsBySession((curr) => ({
      ...curr,
      [sessionId]: (curr[sessionId] ?? []).map((t) => (t.id === turnId ? updated : t)),
    }));
  }

  const isBlockingStream = Boolean(activeStream && !activeStream.unlockedInput);
  const showPendingTurn = Boolean(activeStream && !activeStream.finalizedTurnId && activeStream.sessionId === sessionId);

  return (
    <>
      {/* Compact Session Strip */}
      <div className="vb-session-bar">
        <div className="vb-session-left">
          <Terminal size={13} style={{ color: 'var(--ink-muted)' }} />
          <Select
            className="vb-session-select"
            aria-label="切换对话会话"
            value={sessionId || ''}
            onChange={(e) => onSelectSession(e.target.value)}
          >
            {!sessions.length ? <option value="">当前新会话 (未提问)</option> : null}
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title || '新会话'}
              </option>
            ))}
          </Select>
          <button
            type="button"
            className="vb-chip-btn"
            style={{ height: '25px', padding: '0 8px' }}
            onClick={() => onCreateSession()}
          >
            <Plus size={12} /> 新会话
          </button>
          {readOnly ? <span className="vb-badge vb-badge--guard">只读成员反馈摘录</span> : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {!workspace.model?.available ? (
            <span className="vb-badge vb-badge--guard" title="未配置 OPENROUTER_API_KEY；0-LLM 澄清、文件检视与静态 CI 门禁仍可运行">
              <TriangleAlert size={11} /> 未配模型 Key (0-LLM 能力可用)
            </span>
          ) : (
            <span className="vb-mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
              {workspace.model.label}
            </span>
          )}
        </div>
      </div>

      {/* Main Scrollable Verbose Stream */}
      <div className="vb-feed-scroll">
        <div className="vb-feed-inner">
          {loadError ? (
            <Notice title="无法加载会话记录">{loadError.message}</Notice>
          ) : null}

          {!turns.length && !showPendingTurn && !loadingSession ? (
            <section className="vb-coldstart">
              <div className="vb-coldstart-header">
                <h1>EvoHarness Verbose Live Console</h1>
                <p>
                  每轮提问实时推送 <code>mount_knowledge → fts5_search → preview_scan → page_in_fetch → citation_ground</code> 全链路真实工具流，右侧同步高亮 200 份双轨 Git 仓库状态。
                </p>
              </div>

              {isSample ? (
                <div className="vb-scenario-grid">
                  {VERIFICATION_SCENARIOS.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      className="vb-scenario-card"
                      disabled={isBlockingStream}
                      onClick={() =>
                        executeQuestion({
                          question: sc.question,
                          overrideProject: sc.project,
                          overrideAsOf: sc.asOf,
                        })
                      }
                    >
                      <div className="vb-scenario-top">
                        <span className={`vb-badge ${sc.badgeTone}`}>{sc.tag}</span>
                        <span>{sc.project || '自动识别'}</span>
                      </div>
                      <div className="vb-scenario-title">{sc.title}</div>
                      <div className="vb-scenario-question">{sc.question}</div>
                    </button>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Completed turns */}
          {turns.map((turn, index) => (
            <article className="vb-turn" key={turn.id}>
              <div className="vb-turn-prompt">
                <span className="vb-prompt-chevron">&gt;</span>
                <span className="vb-prompt-text">{turn.question}</span>
                <span className="vb-prompt-meta">
                  <span>{turn.project || '通用规范'}</span>
                  <span>·</span>
                  <span>{turn.as_of}</span>
                </span>
              </div>

              <TraceTree
                liveTrace={liveTracesByTurnId[turn.id]}
                storedTrace={turn.trace}
                defaultCollapsed={showPendingTurn || index < turns.length - 1}
                collapseVersion={traceCollapseVersion}
                onSelectDoc={(sel) =>
                  onSelectDoc?.({ ...sel, ref: turn.trace.revision, asOf: turn.as_of })
                }
              />

              <AnswerBlock
                turn={turn}
                canCurate={canCurate}
                readOnly={readOnly}
                restrictedOverlays={repoTree && turn.member.id === workspace.member.id && turn.trace.revision === repoTree.headSha
                  ? repoTree.kb.blockedGroups.restrictedOverlays
                  : undefined}
                members={workspace.members}
                onSelectMember={onSelectMember}
                switchingMember={switchingMember}
                onPickCandidate={(cand) =>
                  executeQuestion({
                    question: cand,
                    overrideProject: cand,
                  })
                }
                onSelectDoc={onSelectDoc}
                onOpenEditor={onOpenEditor}
                onCompareGeneric={onCompareGeneric}
                onAddCase={handleAddCase}
                onRetryFeedback={handleRetryFeedback}
                onInspectSignalTarget={onInspectSignalTarget}
              />
            </article>
          ))}

          {/* Live in-flight SSE Turn */}
          {showPendingTurn ? (
            <article className="vb-turn">
              <div className="vb-turn-prompt">
                <span className="vb-prompt-chevron">&gt;</span>
                <span className="vb-prompt-text">{activeStream.question}</span>
                <span className="vb-prompt-meta">
                  <span>{activeStream.project || '自动识别'}</span>
                  <span>·</span>
                  <span>{activeStream.asOf}</span>
                </span>
              </div>

              <TraceTree
                liveTrace={activeStream.liveTrace}
                collapseVersion={traceCollapseVersion}
                onSelectDoc={(sel) =>
                  onSelectDoc?.({
                    ...sel,
                    ref: activeStream.liveTrace?.revision,
                    asOf: activeStream.liveTrace?.mount?.asOf ?? activeStream.asOf,
                  })
                }
              />

              <AnswerBlock
                streamingText={activeStream.liveTrace?.answerText || ''}
                isStreaming
              />
            </article>
          ) : null}

          {sendError ? (
            <Notice title="执行未完成">{sendError.message}</Notice>
          ) : null}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom Engineering Composer */}
      <div className="vb-composer-wrap">
        <form className="vb-composer" onSubmit={handleSubmit}>
          <textarea
            className="vb-composer-input"
            rows={2}
            value={input}
            disabled={readOnly}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (!isBlockingStream) handleSubmit(e);
              }
            }}
            placeholder={
              readOnly
                ? '当前只读查看其他成员反馈上下文，点左上「+ 新会话」回到自己的会话提问…'
                : `在 [${project || '自动识别项目'} · ${workspace.member.role} · ${asOf}] 下提问、补充纠偏，或输入 /sleep /compare /publish…`
            }
          />
          <div className="vb-composer-bar">
            <span>
              快捷指令: <code>/sleep</code> 睡眠进化 · <code>/compare</code> 双流对照 · <code>/publish</code> 发布资料 · <code>/new</code> 新会话
            </span>
            <div style={{ display: 'flex', gap: '6px' }}>
              {isBlockingStream ? (
                <button
                  type="button"
                  className="vb-chip-btn vb-chip-btn--danger"
                  style={{ height: '25px' }}
                  onClick={() => streamAbortRef.current?.abort()}
                >
                  <Square size={11} /> 停止推流
                </button>
              ) : (
                <button
                  type="submit"
                  className="vb-chip-btn vb-btn-primary"
                  style={{ height: '25px' }}
                  disabled={readOnly || !input.trim()}
                >
                  发送 <CornerDownLeft size={12} />
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </>
  );
}
