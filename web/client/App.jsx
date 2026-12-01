import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen, Building2, ChevronDown, GitPullRequest, History, MessageCircleMore, Plus, Sprout,
} from 'lucide-react';
import Chat from './Chat';
import Evidence from './Evidence';
import WorkspaceDialog, { Avatar, permissionLabels } from './WorkspaceDialog';
import { ZhixuMark } from './content';
import { getRouteLink, readRoute } from './routes';
import { Button, Loading, Notice } from './ui';
import { useWorkspace } from './workspace';

const navigation = [
  { page: 'chat', label: '团队问答', icon: MessageCircleMore },
  { page: 'knowledge', label: '知识库', icon: BookOpen },
  { page: 'evolution', label: '团队进化', icon: Sprout },
  { page: 'changes', label: '变更与回归', icon: GitPullRequest },
];

const workflowPages = {
  knowledge: lazy(() => import('./Knowledge')),
  evolution: lazy(() => import('./Evolution')),
  changes: lazy(() => import('./Changes')),
};

function useRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const update = () => setRoute(readRoute());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  const navigate = useCallback((page, params) => {
    const hash = getRouteLink(page, params);
    if (window.location.hash !== hash) {
      window.location.hash = hash;
      setRoute(readRoute());
    }
  }, []);
  return { route, navigate };
}

function useNarrowDrawer() {
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 1100px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 1100px)');
    const handleChange = (event) => setNarrow(event.matches);
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);
  return narrow;
}

function Brand({ href }) {
  return (
    <a className="app-brand" href={href} aria-label="知序团队问答首页">
      <ZhixuMark />
      <span><strong>知序</strong><small>EvoHarness</small></span>
    </a>
  );
}

function Sidebar({ workspace, page, sessions, sessionId, ownSessionId, openPanel }) {
  const { member } = workspace;
  const chatLink = getRouteLink('chat', { sessionId: ownSessionId });
  return (
    <aside className="shell-sidebar">
      <Brand href={chatLink} />
      <button className="shell-workspace" type="button" aria-haspopup="dialog"
        onClick={(event) => openPanel('workspace', event.currentTarget)}>
        <Building2 size={19} aria-hidden="true" />
        <span>{workspace.name}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <nav className="shell-nav" aria-label="工作区导航">
        {navigation.map(({ page: target, label, icon: Icon }) => (
          <a key={target} href={target === 'chat' ? chatLink : getRouteLink(target)}
            aria-current={page === target ? 'page' : undefined}>
            <Icon size={19} aria-hidden="true" />
            <span>{label}</span>
          </a>
        ))}
      </nav>
      {sessions.length ? (
        <nav className="shell-history" aria-label="最近会话">
          <h2>最近会话</h2>
          {sessions.slice(0, 8).map((session) => (
            <a key={session.id} href={getRouteLink('chat', { sessionId: session.id })} title={session.title}
              aria-current={session.id === sessionId && page === 'chat' ? 'true' : undefined}>
              <MessageCircleMore size={15} aria-hidden="true" />
              <span>{session.title || '新会话'}</span>
            </a>
          ))}
        </nav>
      ) : null}
      <div className="shell-member">
        <button type="button" aria-haspopup="dialog" aria-label={`工作区成员，当前为${member.name}`}
          onClick={(event) => openPanel('member', event.currentTarget)}>
          <Avatar member={member} />
          <span className="shell-member-copy">
            <strong>{member.name}</strong>
            <small className="shell-member-desktop-context">
              {permissionLabels[member.permission]}{member.simulated ? ' · 模拟成员' : ''}
            </small>
            <small className="shell-member-mobile-context">
              {member.simulated ? '模拟成员' : permissionLabels[member.permission]}
            </small>
          </span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}

function MobileHistory({ sessions, sessionId }) {
  if (!sessions.length) return null;
  return (
    <details className="shell-mobile-history">
      <summary aria-label="最近会话" title="最近会话"><History size={17} /></summary>
      <nav aria-label="最近会话">
        {sessions.slice(0, 8).map((session) => (
          <a key={session.id} href={getRouteLink('chat', { sessionId: session.id })}
            aria-current={session.id === sessionId ? 'true' : undefined}
            onClick={(event) => { event.currentTarget.closest('details').open = false; }}>
            {session.title || '新会话'}
          </a>
        ))}
      </nav>
    </details>
  );
}

function WorkspaceApp({ workspace, workspaces, actions, route, navigate }) {
  const { member } = workspace;
  const [panel, setPanel] = useState(null);
  const [trigger, setTrigger] = useState(null);
  const [evidence, setEvidence] = useState(null);
  const [{ project, asOf, contextVersion }, setScope] = useState({
    project: workspace.projects[0] ?? null, asOf: workspace.asOf, contextVersion: 0,
  });
  const [newSessions, setNewSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(workspace.sessions[0]?.id ?? null);
  const [creatingSession, setCreatingSession] = useState(false);
  const [sessionError, setSessionError] = useState(null);
  const sessionCreation = useRef(null);
  const narrowDrawer = useNarrowDrawer();
  const sessions = useMemo(() => [...new Map([...workspace.sessions, ...newSessions]
    .map((session) => [session.id, session])).values()]
    .sort((first, second) => (second.updated_at ?? '').localeCompare(first.updated_at ?? '')),
  [newSessions, workspace.sessions]);
  const inChat = route.page === 'chat';
  const sessionId = (inChat ? route.params.sessionId : null) || activeSession;
  const requestedProject = route.params.project;
  const canSetRequestedProject = workspace.projects.includes(requestedProject);
  const currentPage = navigation.find((item) => item.page === route.page);
  const Workflow = workflowPages[route.page];
  const chatRoute = inChat ? route : { page: 'chat', params: {} };

  const onProjectChange = useCallback((next, { keepContext = false } = {}) => {
    setScope((scope) => next === scope.project ? scope : {
      ...scope, project: next, contextVersion: scope.contextVersion + Number(!keepContext),
    });
  }, []);

  const onDateChange = useCallback((next, { keepContext = false } = {}) => {
    setScope((scope) => next === scope.asOf ? scope : {
      ...scope, asOf: next, contextVersion: scope.contextVersion + Number(!keepContext),
    });
  }, []);

  useEffect(() => {
    if (canSetRequestedProject) onProjectChange(requestedProject);
  }, [requestedProject, canSetRequestedProject, onProjectChange]);

  useEffect(() => {
    if (inChat && sessionId && sessions.some((session) => session.id === sessionId)) setActiveSession(sessionId);
  }, [inChat, sessionId, sessions]);

  const closeEvidence = useCallback(() => setEvidence(null), []);
  const openEvidence = useCallback((selection) => {
    setEvidence({ ...selection, trigger: document.activeElement });
  }, []);

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [route.page]);

  useLayoutEffect(() => {
    closeEvidence();
  }, [route.page, sessionId, closeEvidence]);

  const navigateFromPage = useCallback((page, params) => {
    closeEvidence();
    navigate(page, params);
  }, [navigate, closeEvidence]);

  function openPanel(next, source) {
    setTrigger(source);
    setPanel(next);
  }

  function switchWorkspace() {
    setPanel(null);
    navigate('chat');
  }

  function createSession() {
    if (sessionCreation.current) return sessionCreation.current;
    setCreatingSession(true);
    setSessionError(null);
    sessionCreation.current = actions.api('/sessions', { method: 'POST', body: {} }).then((session) => {
      setNewSessions((current) => [{ ...session, updated_at: new Date().toISOString() }, ...current]);
      setActiveSession(session.id);
      if (readRoute().page === 'chat') navigate('chat', { sessionId: session.id });
      return session;
    }).finally(() => {
      sessionCreation.current = null;
      setCreatingSession(false);
    });
    return sessionCreation.current;
  }

  function startSession() {
    closeEvidence();
    createSession().catch(setSessionError);
  }

  function noteTurn(id, turn) {
    setNewSessions((current) => {
      const session = sessions.find((item) => item.id === id);
      const update = {
        ...session,
        id,
        title: session?.title && session.title !== '新会话' ? session.title : turn.question.slice(0, 45),
        updated_at: turn.trace?.ts ?? new Date().toISOString(),
      };
      return [update, ...current.filter((item) => item.id !== id)];
    });
  }

  const pageProps = {
    workspace, member, project, asOf, onProjectChange, api: actions.api, navigate: navigateFromPage,
    onWorkspaceChange: actions.refresh, onEvidence: openEvidence,
  };

  return (
    <div className={`workspace-shell ${evidence && !narrowDrawer ? 'workspace-shell--with-evidence' : ''}`}>
      <Sidebar workspace={workspace} page={route.page} sessions={sessions} sessionId={sessionId}
        ownSessionId={activeSession} openPanel={openPanel} />
      <div className="shell-main">
        <header className="shell-toolbar">
          <div className="shell-breadcrumb"><span>工作台</span><span aria-hidden="true">/</span><strong>{currentPage.label}</strong></div>
          {inChat ? (
            <div className="shell-chat-actions">
              <MobileHistory sessions={sessions} sessionId={sessionId} />
              <Button className="shell-new-chat" variant="ghost" size="sm" onClick={startSession} disabled={creatingSession}>
                <Plus size={17} /> {creatingSession ? '正在创建…' : '新建会话'}
              </Button>
            </div>
          ) : null}
        </header>
        <main className={`shell-content ${inChat ? 'shell-content--chat' : 'shell-content--workflow'}`}>
          {sessionError && inChat ? (
            <Notice title="无法创建会话" actions={<Button size="sm" onClick={startSession}>重试</Button>}>
              {sessionError.message}
            </Notice>
          ) : null}
          <div hidden={!inChat} className="shell-chat-page">
            <Chat {...pageProps} route={chatRoute} active={inChat} sessionId={sessionId}
              createSession={createSession} switchingSession={creatingSession}
              onTurn={noteTurn} contextVersion={contextVersion} onDateChange={onDateChange}
              onReturnSession={() => navigate('chat', { sessionId: activeSession })} />
          </div>
          {Workflow ? (
            <Suspense fallback={<Loading>正在打开{currentPage.label}…</Loading>}>
              <Workflow {...pageProps} route={route} />
            </Suspense>
          ) : null}
        </main>
      </div>
      <Evidence selection={evidence} api={actions.api} onClose={closeEvidence} mobile={narrowDrawer} navigate={navigate} />
      <WorkspaceDialog panel={panel} workspace={workspace} workspaces={workspaces} actions={actions}
        trigger={trigger} onClose={() => setPanel(null)} onSwitch={switchWorkspace} />
    </div>
  );
}

export default function App() {
  const { data, error, workspace, actions } = useWorkspace();
  const { route, navigate } = useRoute();
  if (!workspace) {
    const hasInvite = new URLSearchParams(window.location.search).has('join');
    return (
      <main className="app-opening">
        <Brand href={getRouteLink('chat')} />
        {error ? (
          <Notice title={hasInvite ? '无法加入工作区' : '无法打开工作区'} actions={
            <>
              {hasInvite ? <Button size="sm" variant="ghost" onClick={actions.discardInvite}>返回自己的工作区</Button> : null}
              <Button size="sm" onClick={actions.retry}>重试</Button>
            </>
          }>{error.message}</Notice>
        ) : <Loading>{hasInvite ? '正在加入工作区…' : '正在准备你的工作区…'}</Loading>}
      </main>
    );
  }
  return (
    <WorkspaceApp key={`${workspace.id}/${workspace.member.id}`} workspace={workspace}
      workspaces={data.workspaces} actions={actions} route={route} navigate={navigate} />
  );
}
