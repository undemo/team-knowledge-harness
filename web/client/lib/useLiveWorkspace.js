import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { connectWorkspaceBus } from './sse';

export function useLiveWorkspace({ workspace, api, project, asOf }) {
  const [sseStatus, setSseStatus] = useState('connecting');
  const [repoTree, setRepoTree] = useState(null);
  const [treeLoading, setTreeLoading] = useState(true);
  const [treeError, setTreeError] = useState(null);
  const [treeSeq, setTreeSeq] = useState(0);
  const [headSha, setHeadSha] = useState(null);
  const [lastMutation, setLastMutation] = useState(null);
  const [pulses, setPulses] = useState({});
  const [gitOps, setGitOps] = useState([]);
  const [changeVersion, setChangeVersion] = useState(0);

  const memberId = workspace.member.id;
  const [previousMemberId, setPreviousMemberId] = useState(memberId);
  const pulseTimers = useRef(new Map());

  if (memberId !== previousMemberId) {
    setPreviousMemberId(memberId);
    setRepoTree(null);
    setTreeLoading(true);
    setTreeError(null);
    setLastMutation(null);
    setPulses({});
    setGitOps([]);
  }

  const markFilesTouched = useCallback((op, files = [], ttlMs = 7000) => {
    if (!Array.isArray(files) || !files.length) return;
    const nowTs = Date.now();
    setPulses((prev) => {
      const next = { ...prev };
      for (const f of files) {
        const key = f.path || f.docId;
        if (!key) continue;
        next[key] = {
          op,
          rank: f.rank ?? null,
          score: f.score ?? null,
          chars: f.chars ?? null,
          status: f.status ?? null,
          at: nowTs,
        };
        if (f.docId && f.path) {
          next[f.docId] = next[key];
        }
      }
      return next;
    });

    for (const f of files) {
      for (const key of [f.path, f.docId].filter(Boolean)) {
        const prevTimer = pulseTimers.current.get(key);
        if (prevTimer) window.clearTimeout(prevTimer);
        const timer = window.setTimeout(() => {
          pulseTimers.current.delete(key);
          setPulses((curr) => {
            if (!curr[key]) return curr;
            const copy = { ...curr };
            delete copy[key];
            return copy;
          });
        }, ttlMs);
        pulseTimers.current.set(key, timer);
      }
    }
  }, []);

  useLayoutEffect(() => () => {
    for (const timer of pulseTimers.current.values()) window.clearTimeout(timer);
    pulseTimers.current.clear();
  }, [memberId]);

  const refreshTree = useCallback(() => {
    setTreeSeq((n) => n + 1);
    setChangeVersion((n) => n + 1);
  }, []);

  // Load /repo-tree whenever scope or treeSeq changes
  useEffect(() => {
    const controller = new AbortController();
    setTreeLoading(true);
    setTreeError(null);
    const params = new URLSearchParams({ asOf });
    if (project) params.set('project', project);
    api(`/repo-tree?${params.toString()}`, { signal: controller.signal })
      .then((tree) => {
        if (controller.signal.aborted) return;
        setRepoTree(tree);
        setHeadSha(tree.headSha);
      })
      .catch((err) => {
        if (!controller.signal.aborted && err.name !== 'AbortError') setTreeError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setTreeLoading(false);
      });
    return () => controller.abort();
  }, [api, project, asOf, treeSeq]);

  // Subscribe to persistent workspace SSE bus
  useLayoutEffect(() => {
    return connectWorkspaceBus({
      workspaceId: workspace.id,
      memberId,
      onStatusChange: setSseStatus,
      onEvent({ event, data }) {
        if (event === 'workspace.snapshot') {
          if (data.headSha) setHeadSha(data.headSha);
          return;
        }
        if (event === 'git.op') {
          setGitOps((prev) => [{ ...data, id: `${data.seq}-${data.op}` }, ...prev].slice(0, 30));
          if (data.toSha && data.branch === 'main') setHeadSha(data.toSha);
          return;
        }
        if (event === 'repo.mutated') {
          if (data.headSha) setHeadSha(data.headSha);
          if (data.changedFiles?.length || data.diff) {
            setLastMutation(data);
            markFilesTouched(data.reason === 'revert' ? 'reverted' : 'mutated', data.changedFiles, 12000);
          }
          setTreeSeq((n) => n + 1);
          setChangeVersion((n) => n + 1);
          return;
        }
        if (event === 'run.completed' || event === 'run.failed' || event === 'job.stage') {
          setTreeSeq((n) => n + 1);
          setChangeVersion((n) => n + 1);
        }
      },
    });
  }, [workspace.id, memberId, markFilesTouched]);

  return {
    sseStatus,
    repoTree,
    treeLoading,
    treeError,
    headSha: headSha ?? repoTree?.headSha ?? null,
    lastMutation,
    clearLastMutation: () => setLastMutation(null),
    pulses,
    markFilesTouched,
    gitOps,
    changeVersion,
    refreshTree,
  };
}
