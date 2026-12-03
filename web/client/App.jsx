import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import {
  Building2, Check, ChevronDown, GitBranch, GitPullRequest, History, Layers3, Moon,
  PanelRightClose, PanelRightOpen, Sparkles, Sun, UserCog,
} from 'lucide-react';
import { resolveMountedDocs } from '../../src/knowledge-versions.mjs';
import WorkspaceDialog, { Avatar, permissionLabels } from './WorkspaceDialog';
import RepoTreePane from './inspector/RepoTreePane';
import PrReviewPane, { useReviewQueue } from './inspector/PrReviewPane';
import { useLiveWorkspace } from './lib/useLiveWorkspace';
import ExecutionFeed from './stream/ExecutionFeed';
import { Button, Loading, Notice, Select } from './ui';
import { useWorkspace } from './workspace';

const GitCiPane = lazy(() => import('./inspector/GitCiPane'));
const ComparePane = lazy(() => import('./inspector/ComparePane'));

const INSPECTOR_TABS = [
  ['repo', '知识仓'],
  ['review', '待审 PR'],
  ['evolution', '进化与缺口'],
  ['versions', '版本与对照'],
];

const VERSION_VIEWS = [
  ['timeline', '变更记录'],
  ['live_run', '校验进度'],
  ['compare', '效果对照'],
];

const THEME_KEY = 'evo.verbose.theme.v1';

function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || 'dark');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

function MemberMenu({ workspace, switching, onSelect, onManage }) {
  const { member, members } = workspace;
  const id = useId();
  const trigger = useRef(null);
  const menu = useRef(null);

  async function selectMember(memberId) {
    if (await onSelect(memberId) && menu.current?.matches(':popover-open')) {
      menu.current.hidePopover();
      trigger.current.focus();
    }
  }

  return (
    <>
      <button ref={trigger} type="button" className="vb-chip-btn vb-member-trigger" popoverTarget={id}>
        <span className="vb-scope-label">身份</span>
        <span>{member.name} · {member.role}</span>
        <ChevronDown size={12} aria-hidden="true" />
      </button>
      <div ref={menu} id={id} popover="auto" className="vb-popover vb-member-popover" role="group" aria-label="切换身份">
        {members.filter((candidate) => candidate.id === member.id || candidate.simulated).map((candidate) => {
          const current = candidate.id === member.id;
          return (
            <button key={candidate.id} type="button" className="vb-member-option"
              disabled={switching || current} onClick={() => selectMember(candidate.id)}>
              <Avatar member={candidate} />
              <span>{candidate.name} · {candidate.role}<small>{permissionLabels[candidate.permission]}</small></span>
              {current ? <Check size={14} className="workspace-check" aria-label="当前身份" /> : null}
            </button>
          );
        })}
        <div className="vb-member-menu-footer">
          <button type="button" className="vb-member-option" disabled={switching} onClick={() => {
            menu.current.hidePopover();
            onManage(trigger.current);
          }}>
            <UserCog size={15} aria-hidden="true" /> 成员管理与邀请
          </button>
        </div>
      </div>
    </>
  );
}

function shiftDate(date, days) {
  const utc = new Date(date);
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().split('T')[0];
}

function getDateAnchors(repoTree, project, today) {
  if (repoTree?.activeScope.project !== project) return [];
  const { base, projects } = repoTree.kb;
  const projectDocs = projects.find(({ name }) => name === project)?.docs ?? [];
  const baseCandidates = base.map((doc) => ({ ...doc, status: 'approved', layer: 'base', layerRank: 0 }));
  const candidates = [
    ...baseCandidates,
    ...projectDocs.map((doc) => ({ ...doc, status: 'approved', layer: 'project', layerRank: 1 })),
  ];
  // The tree resolves common documents in their own scope.
  const activeOn = (date) => {
    const scoped = resolveMountedDocs(candidates, date).docs;
    return projectDocs.length
      ? [...resolveMountedDocs(baseCandidates, date).docs, ...scoped.filter((doc) => doc.project)]
      : scoped;
  };
  const activeToday = new Set(activeOn(today).map((doc) => doc.id));
  const starts = [...new Set(candidates.map((doc) => doc.valid_from))];
  const ends = [...new Set(candidates.map((doc) => doc.valid_to).filter(Boolean))];
  const oldDate = candidates.some((doc) => doc.valid_from < today && !activeToday.has(doc.id))
    ? [...new Set([
      ...starts.filter((date) => date <= today).map((date) => shiftDate(date, -1)),
      ...ends.filter((date) => date < today),
    ])].sort().reverse().find((date) => activeOn(date).some((doc) => !activeToday.has(doc.id)))
    : null;
  const nextDate = starts.some((date) => date > today)
    ? [...new Set([...starts, ...ends.map((date) => shiftDate(date, 1))])]
      .filter((date) => date > today).sort()
      .find((date) => activeOn(date).some((doc) => doc.valid_from > today))
    : null;

  if (!oldDate && !nextDate) return [];
  return [
    ...(oldDate ? [{ label: '旧版', date: oldDate }] : []),
    { label: '现行（今天）', date: today },
    ...(nextDate ? [{ label: '待生效', date: nextDate }] : []),
  ];
}

function DateScopeControl({ asOf, anchors, onChange }) {
  const id = useId();
  const trigger = useRef(null);
  const menu = useRef(null);

  return (
    <div className="vb-date-control">
      <label className="vb-scope-control">
        <span className="vb-scope-label">日期</span>
        <input
          type="date"
          className="vb-scope-date"
          aria-label="业务生效日期"
          value={asOf}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      {anchors.length ? (
        <>
          <button ref={trigger} type="button" className="vb-chip-btn vb-date-anchor-trigger" popoverTarget={id}
            aria-label="时间轴锚点" title="时间轴锚点">
            <History size={14} aria-hidden="true" />
          </button>
          <div ref={menu} id={id} popover="auto" className="vb-popover vb-date-popover" role="group" aria-label="时间轴锚点">
            {anchors.map(({ date, label }) => (
              <button key={date} type="button" className="vb-popover-option" aria-pressed={date === asOf} onClick={() => {
                onChange(date);
                menu.current.hidePopover();
                trigger.current.focus();
              }}>
                <span>{label}</span>
                <time className="vb-mono" dateTime={date}>{date}</time>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

function Workbench({ workspace, workspaces, actions, theme, toggleTheme }) {
  const { id: memberId, name: memberName, role: memberRole } = workspace.member;
  const { api } = actions;
  const [dialogPanel, setDialogPanel] = useState(null);
  const [dialogTrigger, setDialogTrigger] = useState(null);

  const [{ project: selectedProject, asOf, contextVersion }, setScope] = useState({
    project: workspace.projects[0] ?? null,
    asOf: workspace.asOf,
    contextVersion: 0,
  });
  const project = workspace.projects.includes(selectedProject) ? selectedProject : null;

  const [previousMemberId, setPreviousMemberId] = useState(memberId);
  const [showMemberNotice, setShowMemberNotice] = useState(false);
  const [switchingMember, setSwitchingMember] = useState(false);
  const [memberSwitchError, setMemberSwitchError] = useState(null);
  const [newSessions, setNewSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(workspace.sessions[0]?.id ?? null);
  const sessionCreationRef = useRef(null);

  // Split layout & Inspector state
  const [splitRatio, setSplitRatio] = useState(57);
  const [dragging, setDragging] = useState(false);
  const [governanceOpen, setGovernanceOpen] = useState(() => window.location.hash === '#review');
  const [inspectorTab, setInspectorTab] = useState(() => window.location.hash === '#review' ? 'review' : 'repo');
  const [searchFocusRequested, setSearchFocusRequested] = useState(false);

  const [selectedFile, setSelectedFile] = useState(null);
  const [editorRequest, setEditorRequest] = useState(null);
  const [activeRunId, setActiveRunId] = useState(null);
  const [selectedChangeId, setSelectedChangeId] = useState(null);
  const [versionView, setVersionView] = useState('timeline');
  const [compareSeed, setCompareSeed] = useState(null);
  const [externalPromptRequest, setExternalPromptRequest] = useState(null);

  const workbenchRef = useRef(null);
  const repoPaneRef = useRef(null);
  const clearSearchFocus = useCallback(() => setSearchFocusRequested(false), []);
  const toggleGovernance = useCallback(() => {
    if (governanceOpen) setSelectedFile(null);
    setGovernanceOpen(!governanceOpen);
    clearSearchFocus();
  }, [clearSearchFocus, governanceOpen]);

  if (memberId !== previousMemberId) {
    setPreviousMemberId(memberId);
    setNewSessions([]);
    setActiveSessionId(workspace.sessions[0]?.id ?? null);
    setSelectedFile(null);
    setEditorRequest(null);
    setSelectedChangeId(null);
    setActiveRunId(null);
    setCompareSeed(null);
    setExternalPromptRequest(null);
    setShowMemberNotice(true);
  }

  useEffect(() => () => {
    sessionCreationRef.current = null;
  }, [memberId]);

  const handleShortcut = useEffectEvent((event) => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || dialogPanel) return;
    if (event.key === 'Escape') {
      if (document.querySelector(':popover-open')) return;
      if (governanceOpen && inspectorTab === 'versions' && versionView === 'timeline' && selectedChangeId) {
        setSelectedChangeId(null);
        event.preventDefault();
      } else if (repoPaneRef.current?.closeDrawer()) {
        event.preventDefault();
      }
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    if (event.key.toLowerCase() === 'k') {
      event.preventDefault();
      setGovernanceOpen(true);
      setInspectorTab('repo');
      setSearchFocusRequested(true);
    } else if (event.key === ']') {
      event.preventDefault();
      if (!event.repeat) toggleGovernance();
    }
  });

  useEffect(() => {
    const onKeyDown = (event) => handleShortcut(event);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const sessions = useMemo(
    () =>
      [...new Map([...workspace.sessions, ...newSessions].map((s) => [s.id, s])).values()].sort(
        (a, b) => (b.updated_at ?? '').localeCompare(a.updated_at ?? '')
      ),
    [workspace.sessions, newSessions]
  );

  const live = useLiveWorkspace({
    workspace,
    api,
    project,
    asOf,
  });
  const draftsCount = live.repoTree?.logs.draftsCount;
  const reviewQueue = useReviewQueue(api, asOf, draftsCount, live.changeVersion);
  const dateAnchors = useMemo(() => getDateAnchors(live.repoTree, project, workspace.asOf),
    [live.repoTree, project, workspace.asOf]);
  const memberNoticeVisible = showMemberNotice && Boolean(live.repoTree);

  useEffect(() => {
    if (!memberNoticeVisible) return undefined;
    const timer = window.setTimeout(() => setShowMemberNotice(false), 2500);
    return () => window.clearTimeout(timer);
  }, [memberNoticeVisible]);

  const onProjectChange = useCallback((next, { keepContext = false } = {}) => {
    const normalized = next || null;
    setScope((curr) =>
      curr.project === normalized
        ? curr
        : { ...curr, project: normalized, contextVersion: curr.contextVersion + Number(!keepContext) }
    );
  }, []);

  const onDateChange = useCallback((next, { keepContext = false } = {}) => {
    if (!next) return;
    setScope((curr) =>
      curr.asOf === next
        ? curr
        : { ...curr, asOf: next, contextVersion: curr.contextVersion + Number(!keepContext) }
    );
  }, []);

  // Resizable split drag handler
  useEffect(() => {
    if (!dragging) return undefined;
    function onMove(e) {
      const rect = workbenchRef.current?.getBoundingClientRect();
      if (!rect) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitRatio(Math.min(72, Math.max(38, pct)));
    }
    function onUp() {
      setDragging(false);
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging]);

  const createSession = useCallback(() => {
    if (sessionCreationRef.current) return sessionCreationRef.current;
    const pending = api('/sessions', { method: 'POST', body: {} })
      .then((s) => {
        if (sessionCreationRef.current !== pending) return null;
        const enriched = { ...s, updated_at: new Date().toISOString() };
        setNewSessions((curr) => [enriched, ...curr]);
        setActiveSessionId(s.id);
        return enriched;
      })
      .finally(() => {
        if (sessionCreationRef.current === pending) sessionCreationRef.current = null;
      });
    sessionCreationRef.current = pending;
    return pending;
  }, [api]);

  const handleSessionTurnRecorded = useCallback((sid, turn) => {
    setNewSessions((curr) => {
      const existing = sessions.find((s) => s.id === sid);
      const updated = {
        ...existing,
        id: sid,
        title: existing?.title && existing.title !== '新会话' ? existing.title : turn.question.slice(0, 42),
        updated_at: turn.trace?.ts ?? new Date().toISOString(),
      };
      return [updated, ...curr.filter((s) => s.id !== sid)];
    });
  }, [sessions]);

  const handleSelectDocFromStream = useCallback((sel) => {
    if (governanceOpen) setInspectorTab('repo');
    setSelectedFile({ ...sel, ref: sel.ref ?? 'main' });
  }, [governanceOpen]);

  const openReview = useCallback(() => {
    setGovernanceOpen(true);
    setInspectorTab('review');
  }, []);

  const handleOpenEditor = useCallback((req) => {
    if (req.draft?.kind === 'conflict' && !req.decision) return openReview();
    setGovernanceOpen(true);
    setInspectorTab('repo');
    setEditorRequest(req);
  }, [openReview]);

  const handleRunStarted = useCallback((runId) => {
    setGovernanceOpen(true);
    setInspectorTab('versions');
    setVersionView('live_run');
    setActiveRunId(runId);
  }, []);

  const handleInspectChange = useCallback((changeId) => {
    setGovernanceOpen(true);
    setInspectorTab('versions');
    setVersionView('timeline');
    setSelectedChangeId(changeId ?? null);
  }, []);

  const handleOpenCompare = useCallback((seed) => {
    setGovernanceOpen(true);
    setInspectorTab('versions');
    setVersionView('compare');
    setCompareSeed({
      mode: seed?.changeId ? 'versions' : 'generic',
      changeId: seed?.changeId ?? null,
      question: seed?.question ?? '',
      project: seed?.project !== undefined ? seed.project : project,
      asOf: seed?.asOf ?? asOf,
      ts: Date.now(),
    });
  }, [asOf, project]);

  const handleTriggerSleepView = useCallback(() => {
    setGovernanceOpen(true);
    setInspectorTab('evolution');
  }, []);

  function selectInspectorTab(tab) {
    if (tab === 'versions' && inspectorTab !== tab) setSelectedChangeId(null);
    setInspectorTab(tab);
  }

  function selectVersionView(view) {
    if (view === 'timeline' && versionView !== view) setSelectedChangeId(null);
    setVersionView(view);
  }

  function handleInspectorTabKey(event) {
    const current = INSPECTOR_TABS.findIndex(([tab]) => tab === inspectorTab);
    const last = INSPECTOR_TABS.length - 1;
    const next = {
      ArrowLeft: current === 0 ? last : current - 1,
      ArrowRight: current === last ? 0 : current + 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const [tab] = INSPECTOR_TABS[next];
    selectInspectorTab(tab);
    event.currentTarget.querySelector(`#inspector-tab-${tab}`).focus();
  }

  async function selectMember(nextId) {
    setSwitchingMember(true);
    setMemberSwitchError(null);
    try {
      await actions.selectMember(nextId);
      return true;
    } catch (error) {
      setMemberSwitchError(error.message);
      return false;
    } finally {
      setSwitchingMember(false);
    }
  }

  const readySignals = live.repoTree?.logs?.readyClustersCount ?? 0;
  const openGaps = live.repoTree?.logs?.openGapsCount ?? 0;
  const tabCounts = {
    repo: live.repoTree ? <span className="vb-tab-count">{live.repoTree.kb.visibleCount}</span> : null,
    review: draftsCount > 0 ? <span className="vb-badge vb-badge--guard">{draftsCount}</span> : null,
    evolution: readySignals > 0
      ? <span className="vb-badge vb-badge--evolve">{readySignals} 待整理</span>
      : openGaps > 0
        ? <span className="vb-badge vb-badge--guard">{openGaps} 缺口</span>
        : null,
  };
  const sseLive = live.sseStatus === 'live';
  const reconnecting = live.sseStatus === 'reconnecting';
  const headVersion = `main@${live.headSha ? live.headSha.slice(0, 7) : 'loading'}`;

  return (
    <div className="vb-shell">
      <header className="vb-topbar">
        <div className="vb-topbar-group">
          <span className="vb-brand">
            <span className="vb-brand-mark">
              <Layers3 size={13} strokeWidth={2} />
            </span>
            <span>知序</span>
          </span>

          <button
            type="button"
            className="vb-chip-btn vb-workspace-trigger"
            disabled={switchingMember}
            onClick={(e) => {
              setDialogTrigger(e.currentTarget);
              setDialogPanel('workspace');
            }}
          >
            <Building2 size={13} />
            <span>{workspace.name}</span>
            <ChevronDown size={12} />
          </button>

          <button
            type="button"
            className="vb-head-pill"
            title={sseLive ? `实时连接正常 · ${headVersion}` : '查看变更记录与校验进度'}
            onClick={() => handleInspectChange()}
          >
            {sseLive ? <span className="vb-sse-dot vb-sse-dot--live" aria-hidden="true" /> : <GitBranch size={12} aria-hidden="true" />}
            <span>{headVersion}</span>
          </button>

          {!sseLive ? (
            <span className={`vb-sse-status${reconnecting ? ' vb-sse-status--reconnecting' : ''}`} role="status">
              <span className="vb-sse-dot" aria-hidden="true" /> {reconnecting ? '重连中' : '连接中'}
            </span>
          ) : null}
        </div>

        {/* Center Inline Scope Switchers */}
        <div className="vb-topbar-group">
          <label className="vb-scope-control">
            <span className="vb-scope-label">项目</span>
            <Select
              className="vb-scope-select"
              aria-label="当前项目范围"
              value={project ?? ''}
              onChange={(e) => onProjectChange(e.target.value || null)}
            >
              <option value="">自动识别项目</option>
              {workspace.projects.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </Select>
          </label>

          <MemberMenu workspace={workspace} switching={switchingMember} onSelect={selectMember} onManage={(trigger) => {
            setDialogTrigger(trigger);
            setDialogPanel('member');
          }} />

          <DateScopeControl asOf={asOf} anchors={dateAnchors} onChange={onDateChange} />
        </div>

        {/* Right Global Triggers */}
        <div className="vb-topbar-group">
          {draftsCount > 0 ? <button type="button" className="vb-chip-btn vb-chip-btn--guard" onClick={openReview}>
            <GitPullRequest size={13} /> 待审 PR {draftsCount}
          </button> : null}
          {readySignals > 0 ? (
            <button
              type="button"
              className="vb-chip-btn vb-chip-btn--evolve"
              onClick={handleTriggerSleepView}
              title="查看待整理的团队反馈并启动规则整理"
            >
              <Sparkles size={13} aria-hidden="true" /> 待整理反馈 ({readySignals})
            </button>
          ) : null}

          <button
            type="button"
            className="vb-chip-btn"
            style={{ padding: '0 7px' }}
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
            title={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          </button>

          <button
            type="button"
            className="vb-chip-btn"
            style={{ padding: '0 7px' }}
            onClick={toggleGovernance}
            aria-label={governanceOpen ? '收起右侧面板' : '展开右侧面板'}
            title={governanceOpen ? '收起右侧面板' : '展开右侧面板'}
          >
            {governanceOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
          </button>
        </div>

        {memberSwitchError ? (
          <div className="vb-member-notice vb-member-notice--error" role="alert">
            无法切换身份。{memberSwitchError}
          </div>
        ) : memberNoticeVisible ? (
          <div className="vb-member-notice" role="status">
            已切换为 {memberName}（{memberRole}），已按权限刷新可见文档
          </div>
        ) : null}
      </header>

      {/* Split-Screen Live Workbench */}
      <div className="vb-workbench" ref={workbenchRef} style={{ '--vb-split-ratio': `${splitRatio}%` }}>
        <section className="vb-left-pane">
          <ExecutionFeed
            key={memberId}
            workspace={workspace}
            sessions={sessions}
            sessionId={activeSessionId}
            onSelectSession={setActiveSessionId}
            onCreateSession={createSession}
            onSessionTurnRecorded={handleSessionTurnRecorded}
            project={project}
            asOf={asOf}
            contextVersion={contextVersion}
            onProjectChange={onProjectChange}
            onDateChange={onDateChange}
            api={api}
            repoTree={live.repoTree}
            reviewQueue={reviewQueue}
            onOpenReview={openReview}
            onRefresh={live.refreshTree}
            markFilesTouched={live.markFilesTouched}
            onSelectMember={selectMember}
            switchingMember={switchingMember}
            onSelectDoc={handleSelectDocFromStream}
            activeCite={(!governanceOpen || inspectorTab === 'repo') ? selectedFile?.cite : undefined}
            onOpenEditor={handleOpenEditor}
            onCompareGeneric={handleOpenCompare}
            onTriggerSleep={handleTriggerSleepView}
            onInspectSignalTarget={({ changeId, draftId }) => {
              if (changeId) handleInspectChange(changeId);
              else if (draftId) openReview();
              else handleTriggerSleepView();
            }}
            externalPromptRequest={externalPromptRequest}
            onConsumeExternalPrompt={() => setExternalPromptRequest(null)}
          />
        </section>

        {governanceOpen ? (
          <>
            <div
              className={`vb-resizer ${dragging ? 'vb-resizer--dragging' : ''}`}
              onMouseDown={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              role="separator"
              aria-orientation="vertical"
            />
            <aside className="vb-right-pane">
              <div className="vb-inspector-tabs" role="tablist" aria-label="仓库检视器" onKeyDown={handleInspectorTabKey}>
                {INSPECTOR_TABS.map(([tab, label]) => (
                  <button
                    key={tab}
                    id={`inspector-tab-${tab}`}
                    type="button"
                    role="tab"
                    aria-selected={inspectorTab === tab}
                    aria-controls="inspector-panel"
                    tabIndex={inspectorTab === tab ? 0 : -1}
                    className="vb-tab-btn"
                    onClick={() => selectInspectorTab(tab)}
                  >
                    {label}
                    {tabCounts[tab]}
                  </button>
                ))}
              </div>

              <div className="vb-inspector-body" id="inspector-panel" role="tabpanel" aria-labelledby={`inspector-tab-${inspectorTab}`}>
                {inspectorTab === 'versions' ? (
                  <div className={`vb-version-toolbar ${versionView === 'timeline' ? 'vb-version-toolbar--timeline' : ''}`}>
                    <div className="vb-version-segments" role="group" aria-label="版本与对照视图">
                      {VERSION_VIEWS.map(([view, label]) => (
                        <button key={view} type="button" aria-pressed={versionView === view} onClick={() => selectVersionView(view)}>
                          {label}
                        </button>
                      ))}
                    </div>
                    {versionView === 'timeline' ? (
                      <div className="vb-vg-legend" aria-label="泳道图图例">
                        <span>主干 main</span>
                        <span data-tone="knowledge">文档分支</span>
                        <span data-tone="strategy">规则整理</span>
                        <span data-tone="draft">待审 / 拦截</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {inspectorTab === 'repo' ? (
                  <RepoTreePane
                    key={memberId}
                    ref={repoPaneRef}
                    workspace={workspace}
                    api={api}
                    project={project}
                    asOf={asOf}
                    repoTree={live.repoTree}
                    treeLoading={live.treeLoading}
                    treeError={live.treeError}
                    pulses={live.pulses}
                    lastMutation={live.lastMutation}
                    onClearMutation={live.clearLastMutation}
                    selectedFile={selectedFile}
                    onSelectFile={setSelectedFile}
                    editorRequest={editorRequest}
                    onClearEditorRequest={() => setEditorRequest(null)}
                    searchFocusRequested={searchFocusRequested}
                    onSearchFocused={clearSearchFocus}
                    onRunStarted={handleRunStarted}
                    onProjectCreated={async (createdName) => {
                      await actions.refresh();
                      onProjectChange(createdName);
                      live.refreshTree();
                    }}
                    onInspectChange={handleInspectChange}
                  />
                ) : inspectorTab === 'review' ? (
                  <PrReviewPane key={memberId} queue={reviewQueue} workspace={workspace} api={api} onOpenEditor={handleOpenEditor}
                    onSelectDoc={handleSelectDocFromStream} onRefresh={live.refreshTree} />
                ) : (
                  <Suspense fallback={<div style={{ padding: '16px' }}><Loading>加载面板…</Loading></div>}>
                    {inspectorTab === 'evolution' || versionView !== 'compare' ? (
                      <GitCiPane
                        key={memberId}
                        workspace={workspace}
                        api={api}
                        project={project}
                        asOf={asOf}
                        subView={inspectorTab === 'evolution' ? 'signals' : versionView}
                        activeRunId={activeRunId}
                        onSelectRun={setActiveRunId}
                        onRunStarted={handleRunStarted}
                        selectedChangeId={selectedChangeId}
                        onSelectChange={setSelectedChangeId}
                        onInspectChange={handleInspectChange}
                        changeVersion={live.changeVersion}
                        onRefreshWorkspace={live.refreshTree}
                        onOpenCompare={handleOpenCompare}
                        onOpenReview={openReview}
                        reviewQueue={reviewQueue}
                        onOpenEditor={handleOpenEditor}
                        onSendPrompt={(req) => setExternalPromptRequest(req)}
                      />
                    ) : (
                      <ComparePane
                        key={memberId}
                        workspace={workspace}
                        api={api}
                        project={project}
                        asOf={asOf}
                        seed={compareSeed}
                        changeVersion={live.changeVersion}
                        onSelectDoc={handleSelectDocFromStream}
                      />
                    )}
                  </Suspense>
                )}
              </div>
            </aside>
          </>
        ) : selectedFile ? (
          <aside className="vb-right-pane vb-reader-pane" aria-label="引用原文">
            <RepoTreePane
              ref={repoPaneRef}
              reader
              workspace={workspace}
              api={api}
              project={project}
              asOf={asOf}
              repoTree={live.repoTree}
              pulses={live.pulses}
              selectedFile={selectedFile}
              onSelectFile={setSelectedFile}
              onOpenGovernance={() => {
                setGovernanceOpen(true);
                setInspectorTab('repo');
              }}
            />
          </aside>
        ) : null}
      </div>

      <WorkspaceDialog
        key={memberId}
        panel={dialogPanel}
        workspace={workspace}
        workspaces={workspaces}
        actions={actions}
        trigger={dialogTrigger}
        onClose={() => setDialogPanel(null)}
        onSwitch={() => setDialogPanel(null)}
      />
    </div>
  );
}

export default function App() {
  const [theme, toggleTheme] = useTheme();
  const { data, error, workspace, actions } = useWorkspace();

  if (!workspace) {
    const hasInvite = new URLSearchParams(window.location.search).has('join');
    return (
      <main className="vb-boot">
        <span className="vb-brand" style={{ fontSize: '15px' }}>
          <span className="vb-brand-mark">
            <Layers3 size={15} />
          </span>
          <span>知序 · 团队知识台</span>
        </span>
        {error ? (
          <Notice
            title={hasInvite ? '无法加入工作区' : '无法初始化工作区'}
            actions={
              <>
                {hasInvite ? <Button onClick={actions.discardInvite}>返回默认空间</Button> : null}
                <Button onClick={actions.retry}>重试</Button>
              </>
            }
          >
            {error.message}
          </Notice>
        ) : (
          <Loading>{hasInvite ? '正在核验邀请链接…' : '正在加载团队文档库…'}</Loading>
        )}
      </main>
    );
  }

  return (
    <Workbench
      key={workspace.id}
      workspace={workspace}
      workspaces={data.workspaces}
      actions={actions}
      theme={theme}
      toggleTheme={toggleTheme}
    />
  );
}
