import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react';
import {
  Building2, Check, ChevronDown, FolderTree, GitBranch, GitCompareArrows, GitPullRequest, History, Layers3, Moon,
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
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState(() => window.location.hash === '#review' ? 'review' : 'repo');
  const [searchFocusRequested, setSearchFocusRequested] = useState(false);

  const [selectedFile, setSelectedFile] = useState(null);
  const [editorRequest, setEditorRequest] = useState(null);
  const [activeRunId, setActiveRunId] = useState(null);
  const [selectedChangeId, setSelectedChangeId] = useState(null);
  const [gitSubView, setGitSubView] = useState('timeline'); // 'timeline' | 'signals' | 'live_run'
  const [compareSeed, setCompareSeed] = useState(null);
  const [externalPromptRequest, setExternalPromptRequest] = useState(null);

  const workbenchRef = useRef(null);
  const repoPaneRef = useRef(null);
  const clearSearchFocus = useCallback(() => setSearchFocusRequested(false), []);
  const toggleInspector = useCallback(() => {
    setInspectorOpen((open) => !open);
    clearSearchFocus();
  }, [clearSearchFocus]);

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
      if (!document.querySelector(':popover-open') && repoPaneRef.current?.closeDrawer()) event.preventDefault();
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    if (event.key.toLowerCase() === 'k') {
      event.preventDefault();
      setInspectorOpen(true);
      setInspectorTab('repo');
      setSearchFocusRequested(true);
    } else if (event.key === ']') {
      event.preventDefault();
      if (!event.repeat) toggleInspector();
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
    setInspectorOpen(true);
    setInspectorTab('repo');
    setSelectedFile({ ...sel, ref: sel.ref ?? 'main' });
  }, []);

  const openReview = useCallback(() => {
    setInspectorOpen(true);
    setInspectorTab('review');
  }, []);

  const handleOpenEditor = useCallback((req) => {
    if (req.draft?.kind === 'conflict' && !req.decision) return openReview();
    setInspectorOpen(true);
    setInspectorTab('repo');
    setEditorRequest(req);
  }, [openReview]);

  const handleRunStarted = useCallback((runId) => {
    setInspectorOpen(true);
    setInspectorTab('git');
    setGitSubView('live_run');
    setActiveRunId(runId);
  }, []);

  const handleOpenCompare = useCallback((seed) => {
    setInspectorOpen(true);
    setInspectorTab('compare');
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
    setInspectorOpen(true);
    setInspectorTab('git');
    setGitSubView('signals');
  }, []);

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
            <span>EvoHarness</span>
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
            title={sseLive ? `实时总线已连接 · ${headVersion}` : '打开双轨 Git 提交与 CI 视图'}
            onClick={() => {
              setInspectorOpen(true);
              setInspectorTab('git');
              setGitSubView('timeline');
            }}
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
              <option value="">自动识别 (跨项目)</option>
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
            <GitPullRequest size={13} /> 待审 PR ({draftsCount})
          </button> : null}
          {readySignals > 0 ? (
            <button
              type="button"
              className="vb-chip-btn vb-chip-btn--evolve"
              onClick={handleTriggerSleepView}
              title="群体反馈共振与夜间自进化周期 (Sleep-Time RSI)"
            >
              <Sparkles size={13} aria-hidden="true" /> 睡眠进化就绪 ({readySignals})
            </button>
          ) : null}

          <button
            type="button"
            className="vb-chip-btn"
            style={{ padding: '0 7px' }}
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
            title={theme === 'dark' ? '切换 Crisp Light 浅色台' : '切换 Dark Console 深色台'}
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          </button>

          <button
            type="button"
            className="vb-chip-btn"
            style={{ padding: '0 7px' }}
            onClick={toggleInspector}
            aria-label={inspectorOpen ? '收起右栏检视器' : '展开右栏检视器'}
            title={inspectorOpen ? '收起右栏仓库检视器' : '展开右栏仓库检视器'}
          >
            {inspectorOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
          </button>
        </div>

        {memberSwitchError ? (
          <div className="vb-member-notice vb-member-notice--error" role="alert">
            无法切换身份。{memberSwitchError}
          </div>
        ) : memberNoticeVisible ? (
          <div className="vb-member-notice" role="status">
            已切换至 {memberName} · {memberRole}，仓库已重挂载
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
            onOpenEditor={handleOpenEditor}
            onCompareGeneric={handleOpenCompare}
            onTriggerSleep={handleTriggerSleepView}
            onInspectSignalTarget={(fb) => {
              setInspectorOpen(true);
              setInspectorTab('git');
              if (fb.changeId) {
                setSelectedChangeId(fb.changeId);
                setGitSubView('timeline');
              } else if (fb.draftId) {
                openReview();
              } else {
                setGitSubView('signals');
              }
            }}
            externalPromptRequest={externalPromptRequest}
            onConsumeExternalPrompt={() => setExternalPromptRequest(null)}
          />
        </section>

        {inspectorOpen ? (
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
              <div className="vb-inspector-tabs">
                <div className="vb-tab-list" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inspectorTab === 'repo'}
                    className={`vb-tab-btn ${inspectorTab === 'repo' ? 'vb-tab-btn--active' : ''}`}
                    onClick={() => setInspectorTab('repo')}
                  >
                    <FolderTree size={13} />
                    <span>Repo Tree</span>
                    {live.repoTree ? (
                      <span className="vb-mono" style={{ fontSize: '10.5px', color: 'var(--ink-muted)' }}>
                        {live.repoTree.kb.visibleCount}
                      </span>
                    ) : null}
                  </button>

                  <button type="button" role="tab" aria-selected={inspectorTab === 'review'}
                    className={`vb-tab-btn ${inspectorTab === 'review' ? 'vb-tab-btn--active' : ''}`} onClick={openReview}>
                    <GitPullRequest size={13} /> 待审 PR
                    {draftsCount > 0 ? <span className="vb-badge vb-badge--guard">({draftsCount})</span> : null}
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={inspectorTab === 'git'}
                    className={`vb-tab-btn ${inspectorTab === 'git' ? 'vb-tab-btn--active' : ''}`}
                    onClick={() => setInspectorTab('git')}
                  >
                    <GitBranch size={13} />
                    <span>Git & CI</span>
                    {(readySignals > 0 || openGaps > 0) ? (
                      <span
                        className={`vb-badge ${readySignals > 0 ? 'vb-badge--evolve' : 'vb-badge--guard'}`}
                        style={{ height: '16px', padding: '0 4px' }}
                      >
                        {readySignals > 0 ? `${readySignals}就绪` : `${openGaps}缺口`}
                      </span>
                    ) : null}
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={inspectorTab === 'compare'}
                    className={`vb-tab-btn ${inspectorTab === 'compare' ? 'vb-tab-btn--active' : ''}`}
                    onClick={() => setInspectorTab('compare')}
                  >
                    <GitCompareArrows size={13} />
                    <span>Compare</span>
                  </button>
                </div>
              </div>

              <div className="vb-inspector-body">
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
                    onInspectChange={(changeId) => {
                      setSelectedChangeId(changeId);
                      setInspectorTab('git');
                      setGitSubView('timeline');
                    }}
                  />
                ) : inspectorTab === 'review' ? (
                  <PrReviewPane key={memberId} queue={reviewQueue} workspace={workspace} api={api} onOpenEditor={handleOpenEditor}
                    onSelectDoc={handleSelectDocFromStream} onRefresh={live.refreshTree} />
                ) : (
                  <Suspense fallback={<div style={{ padding: '16px' }}><Loading>加载面板…</Loading></div>}>
                    {inspectorTab === 'git' ? (
                      <GitCiPane
                        key={memberId}
                        workspace={workspace}
                        api={api}
                        project={project}
                        asOf={asOf}
                        subView={gitSubView}
                        onChangeSubView={setGitSubView}
                        activeRunId={activeRunId}
                        onSelectRun={setActiveRunId}
                        selectedChangeId={selectedChangeId}
                        onSelectChange={setSelectedChangeId}
                        changeVersion={live.changeVersion}
                        gitOps={live.gitOps}
                        onRefreshWorkspace={live.refreshTree}
                        onOpenCompare={handleOpenCompare}
                        onOpenEditor={handleOpenEditor}
                        onSelectMember={actions.selectMember}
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
          <span>EvoHarness Verbose Console</span>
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
          <Loading>{hasInvite ? '正在核验成员邀请凭据…' : '正在挂载双轨 Git 仓库…'}</Loading>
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
