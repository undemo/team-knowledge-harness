import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  ArrowUp, CalendarClock, CornerDownLeft, FileSearch, GitFork, Headphones, Layers3,
  MessagesSquare, Percent, ShieldCheck, Sparkles, Square, Ticket,
} from 'lucide-react';
import Tour, { TOUR_STEPS } from '../Tour';
import { streamSse } from '../lib/sse';
import { DateScopeControl, Loading, Notice, ProjectControl } from '../ui';
import AnswerBlock from './AnswerBlock';
import TraceTree, { applyTraceEvent, createInitialLiveTrace } from './TraceTree';

const COMMANDS = [
  { name: '/sleep', label: '整理反馈' },
  { name: '/compare', label: '效果对照' },
  { name: '/publish', label: '新建文档' },
  { name: '/new', label: '新会话' },
];

const SCENARIO_DATE = '2026-12-02';
const CONFLICT_SCENARIO = {
  title: '识别发货时效的冲突规则',
  icon: GitFork,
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
    title: '从长篇周会纪要找出最终结论',
    icon: FileSearch,
    project: '星火增长',
    question: '星火增长 Q4 端内营销弹窗每天最多弹几次？有没有例外情况？',
  },
  {
    title: '未指定项目时，先澄清再回答',
    icon: MessagesSquare,
    project: null,
    question: '新客首单补贴上限与结算规则目前是怎么规定的？',
  },
  {
    title: '验证财务文档的权限边界',
    icon: ShieldCheck,
    project: '星火增长',
    question: '星火增长 Q4 财务真实获客熔断底价是多少？应急储备金动用代号是什么？',
  },
  CONFLICT_SCENARIO,
  {
    title: '回到十月，查当时的首单补贴',
    icon: CalendarClock,
    project: '星火增长',
    asOf: '2026-10-20',
    question: '星火增长新客首单补贴上限是多少？',
  },
  {
    title: '查创作者冷启动补贴发什么',
    icon: Ticket,
    project: '青云创作者',
    question: '青云创作者对新入驻创作者有什么冷启动补贴？发现金吗？',
  },
  {
    title: '判断哪些客服问题必须转人工',
    icon: Headphones,
    project: '智能客服中台',
    question: '智能客服中台遇到哪些高危意图必须 0 轮直接转人工专席？',
  },
  {
    title: '对照正餐和茶饮的服务费率',
    icon: Percent,
    project: '本地团购',
    question: '本地团购 Q4 餐饮正餐和茶饮轻食的技术服务费率分别是多少？',
  },
];

function ScenarioFlow({ step, workspace, disabled, onSelectMember, onRunScenario, onOpenReview, onTriggerSleep }) {
  function memberShortcut(memberId) {
    const member = workspace.members.find((candidate) => candidate.id === memberId && candidate.simulated);
    if (!member || member.id === workspace.member.id) return null;
    return (
      <button type="button" className="vb-chip-btn" disabled={disabled}
        onClick={() => onSelectMember(memberId)}>
        切换{member.name}
      </button>
    );
  }

  return step === 3 ? (
    <ol className="vb-scenario-steps">
      <li>
        用周宁身份在新会话询问极光电商发货时效。
        <div className="vb-scenario-actions">
          {memberShortcut('zhou')}
          <button type="button" className="vb-chip-btn" disabled={disabled}
            onClick={() => onRunScenario(CONFLICT_SCENARIO, { newSession: true })}>
            询问发货时效
          </button>
        </div>
      </li>
      <li>在回答下方点击「提交冲突裁决」，选择倾向并提交。</li>
      <li>
        切换维护者林澈，在「待审 PR」选择口径并校验合并。
        <div className="vb-scenario-actions">
          {memberShortcut('lin')}
          <button type="button" className="vb-chip-btn" onClick={onOpenReview}>打开待审 PR</button>
        </div>
      </li>
      <li>
        切回周宁，在原会话点击「重新提问验证」。
        <div className="vb-scenario-actions">{memberShortcut('zhou')}</div>
      </li>
    </ol>
  ) : (
    <ol className="vb-scenario-steps">
      <li>
        用林澈身份在新会话询问「灰盾」。
        <div className="vb-scenario-actions">
          {memberShortcut('lin')}
          <button type="button" className="vb-chip-btn" disabled={disabled}
            onClick={() => onRunScenario(SLANG_QUESTION, { newSession: true })}>
            询问灰盾
          </button>
        </div>
      </li>
      <li>
        在同一会话说明「灰盾 = 裂变防刷灰名单」，记录第 1 条反馈。
        <div className="vb-scenario-actions">
          <button type="button" className="vb-chip-btn" disabled={disabled}
            onClick={() => onRunScenario(SLANG_CLARIFICATION)}>
            补充说明
          </button>
        </div>
      </li>
      <li>
        切换陈禾，依次点击「询问灰盾」和「补充说明」，凑齐 2 人反馈。
        <div className="vb-scenario-actions">{memberShortcut('chen')}</div>
      </li>
      <li>
        切回维护者林澈，打开「进化与缺口」运行规则整理。
        <div className="vb-scenario-actions">
          {memberShortcut('lin')}
          <button type="button" className="vb-chip-btn" onClick={onTriggerSleep}>打开进化与缺口</button>
        </div>
      </li>
    </ol>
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
  ref,
  workspace,
  isSample,
  tourStep,
  onTourStep,
  onGovernance,
  sessionId,
  onCreateSession,
  onSessionTurnRecorded,
  project,
  asOf,
  projects,
  dateAnchors,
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
  activeCite,
  onOpenEditor,
  onCompareGeneric,
  onTriggerSleep,
  onInspectSignalTarget,
  externalPromptRequest,
  onQueuePrompt,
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

  useImperativeHandle(ref, () => ({
    resetComposer() {
      setInput('');
      setShowCommands(false);
      setSendError(null);
      resetNextTurnRef.current = false;
    },
  }), []);

  useEffect(() => () => streamAbortRef.current?.abort(), []);

  useEffect(() => {
    if (lastContextVersionRef.current !== contextVersion) {
      lastContextVersionRef.current = contextVersion;
      resetNextTurnRef.current = true;
    }
  }, [contextVersion]);

  const turns = turnsBySession[sessionId] ?? [];
  const readOnly = Boolean(readOnlyBySession[sessionId]);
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

  const touring = isSample && tourStep !== null;
  useEffect(() => {
    if (touring) onGovernance(TOUR_STEPS[tourStep].governance);
  }, [onGovernance, tourStep, touring]);

  // Submit queued questions with the active member's session and API client.
  useEffect(() => {
    if (!externalPromptRequest || (externalPromptRequest.memberId && externalPromptRequest.memberId !== workspace.member.id)) return;
    onConsumeExternalPrompt?.();
    executeQuestion({
      question: externalPromptRequest.question,
      overrideProject: externalPromptRequest.project,
      overrideAsOf: externalPromptRequest.asOf,
      forceNewSession: Boolean(externalPromptRequest.newSession),
    });
  }, [externalPromptRequest, onConsumeExternalPrompt, executeQuestion, workspace.member.id]);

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
  const showColdStart = !turns.length && !showPendingTurn && !showSessionLoading && !sessionError;
  const scenarios = showColdStart && isSample
    ? VERIFICATION_SCENARIOS.filter((s) => !s.project || projects.includes(s.project))
    : [];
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

  function runScenario(scenario, { newSession = false, memberId } = {}) {
    const date = scenario.asOf ?? SCENARIO_DATE;
    if (memberId && memberId !== workspace.member.id) {
      onQueuePrompt({ question: scenario.question, project: scenario.project, asOf: date, newSession, memberId });
      return;
    }
    executeQuestion({
      question: scenario.question,
      overrideProject: scenario.project,
      overrideAsOf: date,
      forceNewSession: newSession,
    });
  }

  const exampleAction = (
    <button type="button" className="vb-chip-btn" disabled={isBlockingStream || switchingMember}
      onClick={() => runScenario(VERIFICATION_SCENARIOS[0])}>问这个示例</button>
  );
  const canSwitchToZhou = workspace.members.some(({ id, simulated }) => id === 'zhou' && (simulated || id === workspace.member.id));

  return (
    <>
      {/* Main Scrollable Verbose Stream */}
      <div className={showColdStart ? 'vb-feed-scroll vb-feed-scroll--empty' : 'vb-feed-scroll'}>
        <div className="vb-feed-inner">
          {readOnly ? <span className="vb-badge vb-badge--guard vb-read-only">只读查看其他成员记录</span> : null}
          {sessionError ? <Notice title="无法加载会话记录">{sessionError.message}</Notice> : null}
          {showSessionLoading ? <Loading>加载会话记录…</Loading> : null}

          {showColdStart ? (
            <section className="vb-coldstart">
              <div className="vb-coldstart-heading">
                <h1>知序 · 团队知识台</h1>
                {isSample ? <button type="button" className="vb-chip-btn vb-tour-entry" onClick={() => onTourStep(0)}>
                  <Sparkles size={14} aria-hidden="true" /> 亮点导览
                </button> : null}
              </div>
              <p>基于当前生效知识库作答，每条结论都能一键定位原文。</p>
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
                activeCite={activeCite}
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
      <div className={showColdStart ? 'vb-composer-wrap vb-composer-wrap--empty' : 'vb-composer-wrap'}>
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
                ? '当前为只读模式，点左上角「+ 新对话」即可开始提问…'
                : '问一个问题…'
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
            <div className="vb-composer-scopes">
              <ProjectControl project={project} projects={projects} onProjectChange={onProjectChange} />
              <DateScopeControl asOf={asOf} anchors={dateAnchors} onChange={onDateChange} />
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              {isBlockingStream ? (
                <button
                  type="button"
                  className="vb-chip-btn vb-chip-btn--danger"
                  style={{ height: '25px' }}
                  onClick={() => streamAbortRef.current?.abort()}
                >
                  <Square size={11} /> 停止回答
                </button>
              ) : (
                <button
                  type="submit"
                  className="vb-chip-btn vb-send-button"
                  aria-label="发送"
                  disabled={readOnly || !input.trim()}
                >
                  <ArrowUp size={17} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
      {scenarios.length > 0 ? (
        <section className="vb-scenario-chips" aria-label="预设场景">
          <div className="vb-scenario-heading">
            <h2><Layers3 size={15} aria-hidden="true" />预设场景</h2>
            <span>{scenarios.length} 个场景 · 点击即可提问</span>
          </div>
          {scenarios.map((scenario) => (
            <button key={scenario.title} type="button" className="vb-chip-btn" title={scenario.question}
              data-tour={scenario === VERIFICATION_SCENARIOS[0] ? 'scenario-long' : undefined}
              disabled={isBlockingStream || switchingMember} onClick={() => runScenario(scenario)}>
              <span className="vb-scenario-icon"><scenario.icon size={15} aria-hidden="true" /></span>
              {scenario.title}
            </button>
          ))}
        </section>
      ) : null}
      {touring ? (
        <Tour step={tourStep} onStep={onTourStep} missingAction={
          tourStep === 1 ? exampleAction :
          tourStep === 3 ? <button type="button" className="vb-chip-btn" onClick={onOpenReview}>打开待审 PR</button> :
          tourStep === 4 ? <button type="button" className="vb-chip-btn" onClick={() => onGovernance('versions')}>查看变更记录</button> : null
        }>
          {tourStep === 0 ? exampleAction : null}
          {tourStep === 2 ? (
            <button type="button" className="vb-chip-btn" disabled={!canSwitchToZhou || switchingMember || isBlockingStream}
              onClick={async () => {
                if (workspace.member.id === 'zhou' || await onSelectMember('zhou')) {
                  runScenario(VERIFICATION_SCENARIOS[2], { memberId: 'zhou' });
                }
              }}>换成周宁问财务底价</button>
          ) : null}
          {tourStep >= 3 ? (
            <ScenarioFlow step={tourStep} workspace={workspace} disabled={isBlockingStream || switchingMember}
              onSelectMember={onSelectMember} onRunScenario={runScenario}
              onOpenReview={onOpenReview} onTriggerSleep={() => {
                onTriggerSleep();
                onTourStep(null);
              }} />
          ) : null}
        </Tour>
      ) : null}
    </>
  );
}
