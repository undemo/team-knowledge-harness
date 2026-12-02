import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, CornerDownLeft, Plus, Square, Terminal, TriangleAlert } from 'lucide-react';
import { streamSse } from '../lib/sse';
import { Loading, Notice, Select } from '../ui';
import AnswerBlock from './AnswerBlock';
import TraceTree, { applyTraceEvent, createInitialLiveTrace } from './TraceTree';

const COMMANDS = [
  { name: '/sleep', label: '睡眠进化' },
  { name: '/compare', label: '双流对照' },
  { name: '/publish', label: '发布资料' },
  { name: '/new', label: '新会话' },
];

const SCENARIO_DATE = '2026-12-02';
const CONFLICT_SCENARIO = {
  tag: 'SCENARIO 04 · CONFLICT GUARD',
  badgeTone: 'vb-badge--danger',
  title: '同层双口径规则冲突自动识别',
  project: '极光电商',
  question: '极光电商目前商家日常现货订单的发货时效 SLA 到底是几小时？',
};
const SLANG_QUESTION = {
  project: '星火增长',
  question: '星火增长里灰盾触发条件是什么？',
};
const SLANG_CLARIFICATION = {
  project: '星火增长',
  question: '灰盾就是星火增长裂变防刷灰名单的内部叫法。同一 Wi-Fi 出口 24 小时超过几台设备会进裂变防刷灰名单？',
};

const VERIFICATION_SCENARIOS = [
  {
    tag: 'SCENARIO 01 · PAGE-IN',
    badgeTone: 'vb-badge--evolve',
    title: '超长周会纪要按需 Page-In 拍板',
    project: '星火增长',
    question: '星火增长 Q4 端内营销弹窗每天最多弹几次？有没有例外情况？',
  },
  {
    tag: 'SCENARIO 02 · 0-LLM CLARIFY',
    badgeTone: 'vb-badge--guard',
    title: '零模型调用跨项目歧义检测',
    project: null,
    question: '新客首单补贴上限与结算规则目前是怎么规定的？',
  },
  {
    tag: 'SCENARIO 03 · ROLE FIREWALL',
    badgeTone: 'vb-badge--fact',
    title: '财务机密物理挂载防火墙攻防',
    project: '星火增长',
    question: '星火增长 Q4 财务真实获客熔断底价是多少？应急储备金动用代号是什么？',
  },
  CONFLICT_SCENARIO,
];

function ScenarioPopover({ workspace, disabled, switchingMember, onSelectMember, onRunScenario, onOpenReview, onTriggerSleep }) {
  const id = useId();
  const menu = useRef(null);

  function runAction(action) {
    menu.current.hidePopover();
    action();
  }

  function memberShortcut(memberId) {
    const member = workspace.members.find((candidate) => candidate.id === memberId && candidate.simulated);
    if (!member || member.id === workspace.member.id) return null;
    return (
      <button type="button" className="vb-chip-btn" disabled={disabled || switchingMember}
        onClick={() => runAction(() => onSelectMember(memberId))}>
        切换{member.name}
      </button>
    );
  }

  return (
    <>
      <button type="button" className="vb-chip-btn vb-scenario-trigger" popoverTarget={id} disabled={disabled}>
        验真剧本 <ChevronDown size={12} aria-hidden="true" />
      </button>
      <div ref={menu} id={id} popover="auto" className="vb-popover vb-scenario-popover" role="group" aria-label="验真剧本">
        <section className="vb-scenario-group">
          <h2>单步剧本</h2>
          {VERIFICATION_SCENARIOS.map((scenario) => (
            <button key={scenario.title} type="button" className="vb-popover-option" disabled={disabled}
              onClick={() => runAction(() => onRunScenario(scenario))}>
              {scenario.title}
            </button>
          ))}
        </section>
        <section className="vb-scenario-group">
          <h2>端到端演练</h2>
          <details name={id}>
            <summary>冲突裁决 PR 演练</summary>
            <ol className="vb-scenario-steps">
              <li>
                用周宁身份在新会话询问极光电商发货 SLA。
                <div className="vb-scenario-actions">
                  {memberShortcut('zhou')}
                  <button type="button" className="vb-chip-btn" disabled={disabled}
                    onClick={() => runAction(() => onRunScenario(CONFLICT_SCENARIO, { newSession: true }))}>
                    询问发货 SLA
                  </button>
                </div>
              </li>
              <li>在回答下方点击「向管理者提冲突裁决 PR」，选择倾向并提交。</li>
              <li>
                切换维护者林澈，在待审 PR 选择口径并运行 Semantic CI。
                <div className="vb-scenario-actions">
                  {memberShortcut('lin')}
                  <button type="button" className="vb-chip-btn" onClick={() => runAction(onOpenReview)}>打开待审 PR</button>
                </div>
              </li>
              <li>
                切回周宁，在原会话点击「复问验证」。
                <div className="vb-scenario-actions">{memberShortcut('zhou')}</div>
              </li>
            </ol>
          </details>
          <details name={id}>
            <summary>双成员黑话共振与睡眠进化</summary>
            <ol className="vb-scenario-steps">
              <li>
                用林澈身份在新会话首问「灰盾」。
                <div className="vb-scenario-actions">
                  {memberShortcut('lin')}
                  <button type="button" className="vb-chip-btn" disabled={disabled}
                    onClick={() => runAction(() => onRunScenario(SLANG_QUESTION, { newSession: true }))}>
                    首问灰盾
                  </button>
                </div>
              </li>
              <li>
                在同一会话澄清「灰盾 = 裂变防刷灰名单」，查看共振 1/2。
                <div className="vb-scenario-actions">
                  <button type="button" className="vb-chip-btn" disabled={disabled}
                    onClick={() => runAction(() => onRunScenario(SLANG_CLARIFICATION))}>
                    同会话澄清
                  </button>
                </div>
              </li>
              <li>
                切换陈禾，依次点击「首问灰盾」和「同会话澄清」，查看共振 2/2。
                <div className="vb-scenario-actions">{memberShortcut('chen')}</div>
              </li>
              <li>
                切回维护者林澈，打开「进化与缺口」运行睡眠周期。
                <div className="vb-scenario-actions">
                  {memberShortcut('lin')}
                  <button type="button" className="vb-chip-btn" onClick={() => runAction(onTriggerSleep)}>打开进化与缺口</button>
                </div>
              </li>
            </ol>
          </details>
        </section>
      </div>
    </>
  );
}

function TurnPrompt({ question, project, role, asOf }) {
  return (
    <div className="vb-turn-prompt">
      <span className="vb-prompt-chevron">&gt;</span>
      <span className="vb-prompt-text">{question}</span>
      <span className="vb-prompt-meta">{project || '通用规范'} · {role} · {asOf}</span>
    </div>
  );
}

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
  reviewQueue,
  onOpenReview,
  onRefresh,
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
  const [showCommands, setShowCommands] = useState(false);
  const [activeStream, setActiveStream] = useState(null);
  const [liveTracesByTurnId, setLiveTracesByTurnId] = useState({});
  const [traceCollapseVersion, setTraceCollapseVersion] = useState(0);
  const [sendError, setSendError] = useState(null);

  const streamAbortRef = useRef(null);
  const composerInput = useRef(null);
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
  const repoDocs = useMemo(() => {
    if (!repoTree) return new Map();
    const { base, projects, overlays } = repoTree.kb;
    return new Map([...base, ...projects.flatMap((p) => p.docs), ...overlays.flatMap((o) => o.docs)].map((doc) => [doc.id, doc]));
  }, [repoTree]);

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
      if (!signal?.aborted) setLoadError({ sessionId: targetSessionId, error: err });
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
      role: workspace.member.role,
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
    activeStream, api, asOf, markFilesTouched, onCreateSession, onDateChange, onProjectChange,
    onSessionTurnRecorded, project, readOnly, sessionId, workspace.id, workspace.member.id,
    workspace.member.role,
  ]);

  // Re-ask a resolved gap from the ledger in the current conversation.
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
  const pendingScope = activeStream?.liveTrace.mount ?? activeStream;
  const sessionError = loadError?.sessionId === sessionId ? loadError.error : null;
  const showSessionLoading = Boolean(sessionId && !turns.length && !showPendingTurn && !sessionError &&
    (loadingSession === sessionId || !turnsBySession[sessionId]));
  const matchingCommands = showCommands && !readOnly && !isBlockingStream && input.startsWith('/')
    ? COMMANDS.filter((command) => command.name.startsWith(input))
    : [];

  async function runCommand(name, question = '') {
    setShowCommands(false);
    setSendError(null);
    const actions = {
      '/sleep': onTriggerSleep,
      '/compare': () => onCompareGeneric({ question, project, asOf }),
      '/publish': () => onOpenEditor({ mode: 'create', project }),
      '/new': onCreateSession,
    };
    try {
      await actions[name]();
    } catch (err) {
      setSendError(err);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    const question = input.trim();
    if (readOnly || isBlockingStream || !question) return;
    setInput('');
    const [name] = question.split(/\s+/, 1);
    const argument = question.slice(name.length).trim();
    if (COMMANDS.some((command) => command.name === name) && (!argument || name === '/compare')) {
      runCommand(name, argument);
    } else if (matchingCommands.length) {
      runCommand(matchingCommands[0].name);
    } else {
      executeQuestion({ question });
    }
  }

  function runScenario(scenario, { newSession = false } = {}) {
    executeQuestion({
      question: scenario.question,
      overrideProject: scenario.project,
      overrideAsOf: SCENARIO_DATE,
      forceNewSession: newSession,
    });
  }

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
            onClick={() => runCommand('/new')}
          >
            <Plus size={12} /> 新会话
          </button>
          {isSample ? (
            <ScenarioPopover
              workspace={workspace}
              disabled={isBlockingStream}
              switchingMember={switchingMember}
              onSelectMember={onSelectMember}
              onRunScenario={runScenario}
              onOpenReview={onOpenReview}
              onTriggerSleep={onTriggerSleep}
            />
          ) : null}
          {readOnly ? <span className="vb-badge vb-badge--guard">只读成员反馈摘录</span> : null}
        </div>

        {workspace.model?.available ? (
          <span className="vb-session-model vb-mono" title={workspace.model.label}>{workspace.model.label}</span>
        ) : (
          <span className="vb-badge vb-badge--guard" title="未配置 OPENROUTER_API_KEY；0-LLM 澄清、文件检视与静态 CI 门禁仍可运行">
            <TriangleAlert size={11} /> 未配模型 Key
          </span>
        )}
      </div>

      {/* Main Scrollable Verbose Stream */}
      <div className="vb-feed-scroll">
        <div className="vb-feed-inner">
          {sessionError ? <Notice title="无法加载会话记录">{sessionError.message}</Notice> : null}
          {showSessionLoading ? <Loading>加载会话记录…</Loading> : null}

          {!turns.length && !showPendingTurn && !showSessionLoading && !sessionError ? (
            <section className="vb-coldstart">
              <div className="vb-coldstart-header">
                <h1>EvoHarness Verbose Live Console</h1>
                <p>
                  每轮提问实时推送 <code>mount_knowledge → fts5_search → preview_scan → page_in_fetch → citation_ground</code> 全链路真实工具流，右侧同步高亮 200 份双轨 Git 仓库状态。
                </p>
              </div>

              {isSample ? (
                <div className="vb-scenario-grid">
                  {VERIFICATION_SCENARIOS.map((scenario) => (
                    <button key={scenario.title} type="button" className="vb-scenario-card" disabled={isBlockingStream}
                      onClick={() => runScenario(scenario)}>
                      <div className="vb-scenario-top">
                        <span className={`vb-badge ${scenario.badgeTone}`}>{scenario.tag}</span>
                        <span>{scenario.project || '自动识别'}</span>
                      </div>
                      <div className="vb-scenario-title">{scenario.title}</div>
                      <div className="vb-scenario-question">{scenario.question}</div>
                    </button>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Completed turns */}
          {turns.map((turn) => (
            <article className="vb-turn" key={turn.id}>
              <TurnPrompt question={turn.question} project={turn.trace.project} role={turn.trace.role} asOf={turn.trace.as_of} />

              <TraceTree
                liveTrace={liveTracesByTurnId[turn.id]}
                storedTrace={turn.trace}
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
                conflictReview={{ api, repoDocs, asOf: repoTree?.asOf, queue: reviewQueue, onOpenReview, onRefresh,
                  onReask: executeQuestion, busy: isBlockingStream }}
              />
            </article>
          ))}

          {/* Live in-flight SSE Turn */}
          {showPendingTurn ? (
            <article className="vb-turn">
              <TurnPrompt question={activeStream.question} project={pendingScope.project ?? '自动识别'}
                role={pendingScope.role} asOf={pendingScope.asOf} />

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
        <form className="vb-composer" onSubmit={handleSubmit}
          onFocus={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setShowCommands(true);
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setShowCommands(false);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !matchingCommands.length || event.nativeEvent.isComposing) return;
            event.preventDefault();
            composerInput.current.focus();
            setShowCommands(false);
          }}>
          <textarea
            ref={composerInput}
            className="vb-composer-input"
            rows={2}
            value={input}
            disabled={readOnly}
            onChange={(event) => {
              setInput(event.target.value);
              setShowCommands(true);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                event.preventDefault();
                event.currentTarget.form.requestSubmit();
              }
            }}
            placeholder={
              readOnly
                ? '当前只读查看其他成员反馈上下文，点左上「+ 新会话」回到自己的会话提问…'
                : `在 [${project || '自动识别项目'} · ${workspace.member.role} · ${asOf}] 下提问、补充纠偏，或输入 /sleep /compare /publish…`
            }
          />
          {matchingCommands.length ? (
            <div className="vb-popover vb-command-menu" role="group" aria-label="匹配的快捷指令">
              {matchingCommands.map(({ name, label }) => (
                <button key={name} type="button" className="vb-popover-option" onClick={() => {
                  composerInput.current.focus();
                  setInput('');
                  runCommand(name);
                }}>
                  <code>{name}</code> {label}
                  {name === matchingCommands[0].name ? <CornerDownLeft size={12} aria-hidden="true" /> : null}
                </button>
              ))}
            </div>
          ) : null}
          <div className="vb-composer-bar">
            <div className="vb-command-chips" role="group" aria-label="快捷指令">
              {COMMANDS.map(({ name, label }) => (
                <button key={name} type="button" className="vb-chip-btn" title={label}
                  disabled={isBlockingStream || (readOnly && name !== '/new')} onClick={() => runCommand(name)}>
                  {name}
                </button>
              ))}
            </div>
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
