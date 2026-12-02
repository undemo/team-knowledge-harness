import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { request } from './api';

const selectionKey = 'zhixu.workspace.v1';

function readSelection() {
  const stored = localStorage.getItem(selectionKey);
  return stored ? JSON.parse(stored) : { workspaceId: '', members: {} };
}

function workspacePath(id) {
  return `/api/workspaces/${encodeURIComponent(id)}`;
}

function withMember(memberId, options = {}) {
  if (!memberId) return options;
  return { ...options, headers: { ...options.headers, 'X-Workspace-Member': memberId } };
}

function getWorkspace(workspaceId, memberId) {
  return request(workspacePath(workspaceId), withMember(memberId));
}

function rememberWorkspace(workspace) {
  const selection = readSelection();
  localStorage.setItem(selectionKey, JSON.stringify({
    workspaceId: workspace.id,
    members: { ...selection.members, [workspace.id]: workspace.member.id },
  }));
}

async function initialize() {
  const location = new URL(window.location.href);
  const invite = location.searchParams.get('join');
  if (invite) {
    const joined = await request('/api/join', { method: 'POST', body: { token: invite } });
    location.searchParams.delete('join');
    window.history.replaceState(null, '', location);
    return joined;
  }

  const data = await request('/api/bootstrap');
  if (!data.workspace) {
    return request('/api/workspaces', { method: 'POST', body: { template: 'sample' } });
  }

  const selection = readSelection();
  const id = data.workspaces.some((item) => item.id === selection.workspaceId)
    ? selection.workspaceId : data.workspace.id;
  const memberId = selection.members[id];
  if (id === data.workspace.id && (!memberId || memberId === data.workspace.member.id)) return data;

  try {
    return { ...data, workspace: await getWorkspace(id, memberId) };
  } catch (error) {
    if (error.status === 403 || error.status === 404) return data;
    throw error;
  }
}

export function useWorkspace() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const workspace = data?.workspace;
  const workspaceId = workspace?.id;
  const memberId = workspace?.member.id;
  const requestScope = useMemo(() => ({ controller: null }), [workspaceId, memberId]);
  useLayoutEffect(() => {
    const controller = new AbortController();
    requestScope.controller = controller;
    return () => controller.abort();
  }, [requestScope]);
  const api = useCallback(async (path, options = {}) => {
    const memberSignal = requestScope.controller.signal;
    const signal = options.signal ? AbortSignal.any([options.signal, memberSignal]) : memberSignal;
    try {
      return await request(`${workspacePath(workspaceId)}${path}`, withMember(memberId, { ...options, signal }));
    } finally {
      signal.throwIfAborted();
    }
  }, [workspaceId, memberId, requestScope]);
  const refresh = useCallback(async () => {
    const next = await api('');
    setData((current) => current.workspace.id === workspaceId && current.workspace.member.id === memberId
      ? { ...current, workspace: next }
      : current);
    return next;
  }, [api, workspaceId, memberId]);

  useEffect(() => {
    let active = true;
    initialize().then((initial) => {
      if (!active) return;
      rememberWorkspace(initial.workspace);
      setData(initial);
    }).catch((failure) => {
      if (active) setError(failure);
    });
    return () => { active = false; };
  }, [attempt]);

  function activate(next) {
    rememberWorkspace(next);
    setData((current) => ({ ...current, workspace: next }));
    return next;
  }

  const actions = {
    api,
    refresh,
    async select(id) {
      return activate(await getWorkspace(id, readSelection().members[id]));
    },
    async selectMember(id) {
      return activate(await getWorkspace(workspaceId, id));
    },
    async create(body) {
      const next = await request('/api/workspaces', { method: 'POST', body });
      rememberWorkspace(next.workspace);
      setData(next);
      return next.workspace;
    },
    retry() {
      setError(null);
      setAttempt((current) => current + 1);
    },
    discardInvite() {
      const location = new URL(window.location.href);
      location.searchParams.delete('join');
      window.history.replaceState(null, '', location);
      actions.retry();
    },
  };

  return { data, error, workspace, actions };
}
