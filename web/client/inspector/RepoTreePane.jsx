import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown, ChevronRight, Edit3, FileCode2, FilePlus2, FileText, Folder, FolderPlus, Lock, Play, ShieldCheck, X,
} from 'lucide-react';
import { Loading, Notice } from '../ui';
import DiffBlock from './DiffBlock';

const DOC_STATE_META = {
  active: { label: '生效', cls: 'vb-badge vb-badge--fact' },
  superseded: { label: '已替代', cls: 'vb-badge' },
  scheduled: { label: '待生效', cls: 'vb-badge vb-badge--evolve' },
  expired: { label: '已失效', cls: 'vb-badge vb-badge--danger' },
};

function PulseBadge({ pulse }) {
  if (!pulse) return null;
  if (pulse.op === 'page_in') {
    return <span className="vb-badge vb-badge--evolve">PAGE-IN FULL</span>;
  }
  if (pulse.op === 'hit') {
    return <span className="vb-badge vb-badge--hit">HIT{pulse.rank ? ` #${pulse.rank}` : ''}</span>;
  }
  if (pulse.op === 'reverted') {
    return <span className="vb-badge vb-badge--danger">↺ REVERT</span>;
  }
  if (pulse.op === 'mutated') {
    return <span className="vb-badge vb-badge--fact">~M 变更</span>;
  }
  return null;
}

export default function RepoTreePane({
  workspace,
  api,
  project,
  asOf,
  repoTree,
  treeLoading,
  treeError,
  pulses,
  lastMutation,
  onClearMutation,
  selectedFile,
  onSelectFile,
  editorRequest,
  onClearEditorRequest,
  onRunStarted,
  onProjectCreated,
  onInspectChange,
}) {
  const [query, setQuery] = useState('');
  const [openGroups, setOpenGroups] = useState({
    kb: true,
    base: false,
    overlays: true,
    harness: true,
    logs: true,
  });
  const [openProjects, setOpenProjects] = useState({});
  const [fileContent, setFileContent] = useState(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState(null);

  // Editor state: null | { mode: 'create' | 'revise' | 'draft_publish', ...fields }
  const [editor, setEditor] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitNotice, setSubmitNotice] = useState(null);

  // New project mini-form
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjVisibility, setNewProjVisibility] = useState('team');

  // Auto-open active project folder & any folder containing pulsed files
  useEffect(() => {
    if (project) {
      setOpenProjects((curr) => (curr[project] ? curr : { ...curr, [project]: true }));
    }
  }, [project]);

  useEffect(() => {
    if (!repoTree) return;
    const keys = Object.keys(pulses);
    if (!keys.length) return;
    for (const proj of repoTree.kb.projects) {
      if (proj.docs.some((d) => pulses[d.path] || pulses[d.id])) {
        setOpenProjects((curr) => (curr[proj.name] ? curr : { ...curr, [proj.name]: true }));
      }
    }
    if (repoTree.kb.base.some((d) => pulses[d.path] || pulses[d.id])) {
      setOpenGroups((curr) => (curr.base ? curr : { ...curr, base: true }));
    }
  }, [pulses, repoTree]);

  // Load selected file content via /repo-file (or /traces/:id/evidence/:docId when viewing historical pinned ref)
  useEffect(() => {
    if (!selectedFile) {
      setFileContent(null);
      return undefined;
    }
    const ctrl = new AbortController();
    setFileLoading(true);
    setFileError(null);
    const params = new URLSearchParams({ asOf });
    if (selectedFile.ref) params.set('ref', selectedFile.ref);
    if (selectedFile.docId) params.set('docId', selectedFile.docId);
    if (selectedFile.path) params.set('path', selectedFile.path);

    api(`/repo-file?${params.toString()}`, { signal: ctrl.signal })
      .then((res) => {
        if (!ctrl.signal.aborted) setFileContent(res);
      })
      .catch((err) => {
        if (!ctrl.signal.aborted) setFileError(err);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setFileLoading(false);
      });
    return () => ctrl.abort();
  }, [api, asOf, selectedFile]);

  // Handle external editor request (from AnswerBlock GAP/CONFLICT or /publish or draft promotion)
  useEffect(() => {
    if (!editorRequest) return;
    onClearEditorRequest?.();
    if (editorRequest.mode === 'revise' && editorRequest.docId) {
      api(`/repo-file?docId=${encodeURIComponent(editorRequest.docId)}&asOf=${encodeURIComponent(asOf)}`)
        .then((res) => {
          const doc = res.document;
          const cleanBody = doc.body.replace(/^#\s+.+\n+/, '');
          setEditor({
            mode: 'revise',
            targetDocId: doc.id,
            project: doc.project ?? '',
            role: doc.role ?? workspace.member.role,
            title: `${doc.title}（修订版）`,
            owner: doc.owner || workspace.member.name,
            valid_from: asOf,
            valid_to: '',
            rule_key: doc.rule_key || '',
            supersedes: [doc.id],
            body: cleanBody,
            source: '',
          });
        })
        .catch((err) => setSubmitNotice({ tone: 'error', text: err.message }));
      return;
    }
    if (editorRequest.draft) {
      const d = editorRequest.draft;
      const cleanBody = (d.document?.body || '').replace(/^#\s+.+\n+/, '');
      setEditor({
        mode: 'draft_publish',
        draftId: d.id,
        project: d.document?.project ?? project ?? '',
        role: d.document?.role ?? workspace.member.role,
        title: d.title || d.document?.title || '核实补充规则',
        owner: workspace.member.name,
        valid_from: asOf,
        valid_to: '',
        rule_key: d.document?.rule_key || '',
        supersedes: d.document?.supersedes ?? [],
        body: cleanBody,
        source: '',
      });
      return;
    }
    setEditor({
      mode: 'create',
      project: editorRequest.project !== undefined ? (editorRequest.project || '') : (project || ''),
      role: workspace.member.role,
      title: editorRequest.suggestedTitle || '',
      owner: workspace.member.name,
      valid_from: asOf,
      valid_to: '',
      rule_key: '',
      supersedes: [],
      body: '',
      source: '',
    });
  }, [api, asOf, editorRequest, onClearEditorRequest, project, workspace.member.name, workspace.member.role]);

  const qLower = query.trim().toLowerCase();
  const filterDoc = (d) =>
    !qLower ||
    d.id.toLowerCase().includes(qLower) ||
    d.title.toLowerCase().includes(qLower) ||
    (d.rule_key && d.rule_key.toLowerCase().includes(qLower));

  const filteredTree = useMemo(() => {
    if (!repoTree) return null;
    return {
      base: repoTree.kb.base.filter(filterDoc),
      projects: repoTree.kb.projects.map((p) => ({ ...p, docs: p.docs.filter(filterDoc) })),
      overlays: repoTree.kb.overlays.map((o) => ({ ...o, docs: o.docs.filter(filterDoc) })),
    };
  }, [repoTree, qLower]);

  const canCreateProject = workspace.member.permission !== 'member';
  const isFormalPublisher = workspace.member.permission !== 'member';

  function startReviseCurrentDoc(doc) {
    const cleanBody = (doc.body || '').replace(/^#\s+.+\n+/, '');
    const isSampleSubsidy = doc.id === 'spark-subsidy-v2';
    setEditor({
      mode: 'revise',
      targetDocId: doc.id,
      project: doc.project ?? '',
      role: doc.role ?? 'team',
      title: isSampleSubsidy ? '星火增长｜12 月新客首单补贴策略调整（修订版）' : `${doc.title}（修订版）`,
      owner: doc.owner || workspace.member.name,
      valid_from: asOf,
      valid_to: '',
      rule_key: doc.rule_key || '',
      supersedes: [doc.id],
      body: isSampleSubsidy ? cleanBody.replace(/12 元/g, '16 元') : cleanBody,
      source: '',
    });
    setSubmitNotice(null);
  }

  async function handlePublishSubmit(e) {
    e.preventDefault();
    if (!editor || submitting) return;
    setSubmitting(true);
    setSubmitNotice(null);
    try {
      const res = await api('/knowledge-changes', {
        method: 'POST',
        body: {
          project: editor.project || null,
          role: editor.role || 'team',
          title: editor.title,
          owner: editor.owner,
          valid_from: editor.valid_from,
          valid_to: editor.valid_to || null,
          rule_key: editor.rule_key || null,
          supersedes: editor.supersedes ?? [],
          body: editor.body,
          ...(editor.source ? { source: editor.source } : {}),
          ...(editor.draftId ? { draftId: editor.draftId } : {}),
          asOf,
        },
      });
      setEditor(null);
      if (res.runId) {
        onRunStarted?.(res.runId);
      } else if (res.status === 'draft') {
        setSubmitNotice({
          tone: 'guard',
          text: `已写入待核实草案分支 (${res.draftId})，不会直接改动正式主库，待负责人校验发布。`,
        });
      }
    } catch (err) {
      setSubmitNotice({ tone: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateProject(e) {
    e.preventDefault();
    if (!newProjName.trim()) return;
    try {
      const created = await api('/projects', {
        method: 'POST',
        body: { name: newProjName.trim(), visibility: newProjVisibility },
      });
      setNewProjName('');
      setShowNewProject(false);
      await onProjectCreated?.(created.name);
    } catch (err) {
      setSubmitNotice({ tone: 'error', text: err.message });
    }
  }

  if (treeLoading && !repoTree) {
    return (
      <div style={{ padding: '16px' }}>
        <Loading>加载双轨 Git 仓库文件树…</Loading>
      </div>
    );
  }

  if (treeError && !repoTree) {
    return (
      <div style={{ padding: '12px' }}>
        <Notice title="无法读取仓库树">{treeError.message}</Notice>
      </div>
    );
  }

  if (!repoTree) return null;

  const { blockedGroups } = repoTree.kb;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Top Filter & Quick Create Bar */}
      <div className="vb-repo-toolbar">
        <input
          className="vb-search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`检索 ${repoTree.kb.visibleCount}/${repoTree.kb.totalPhysicalCount} 份受权资料…`}
        />
        <button
          type="button"
          className="vb-chip-btn"
          title="新建或起草资料"
          onClick={() => {
            setSubmitNotice(null);
            setEditor({
              mode: 'create',
              project: project || '',
              role: workspace.member.role,
              title: '',
              owner: workspace.member.name,
              valid_from: asOf,
              valid_to: '',
              rule_key: '',
              supersedes: [],
              body: '',
              source: '',
            });
          }}
        >
          <FilePlus2 size={13} /> 新建资料
        </button>
        {canCreateProject ? (
          <button
            type="button"
            className="vb-chip-btn"
            title="新建并行项目目录"
            onClick={() => setShowNewProject((v) => !v)}
          >
            <FolderPlus size={13} />
          </button>
        ) : null}
      </div>

      {showNewProject ? (
        <form
          onSubmit={handleCreateProject}
          style={{
            display: 'flex',
            gap: '6px',
            padding: '8px 10px',
            borderBottom: '1px solid var(--border-hairline)',
            background: 'var(--bg-elevated)',
          }}
        >
          <input
            className="vb-input"
            placeholder="输入新项目名…"
            value={newProjName}
            onChange={(e) => setNewProjName(e.target.value)}
          />
          <select
            className="vb-input"
            style={{ width: '92px' }}
            value={newProjVisibility}
            onChange={(e) => setNewProjVisibility(e.target.value)}
          >
            <option value="team">团队可见</option>
            <option value="private">仅负责人</option>
          </select>
          <button type="submit" className="vb-chip-btn vb-chip-btn--evolve">创建</button>
        </form>
      ) : null}

      {submitNotice ? (
        <div
          className="vb-mutation-banner"
          style={
            submitNotice.tone === 'error'
              ? { background: 'var(--sig-danger-bg)', borderColor: 'var(--sig-danger-border)', color: 'var(--sig-danger)' }
              : { background: 'var(--sig-guard-bg)', borderColor: 'var(--sig-guard-border)', color: 'var(--sig-guard)' }
          }
        >
          <span>{submitNotice.text}</span>
          <button type="button" className="vb-chip-btn" style={{ height: '20px' }} onClick={() => setSubmitNotice(null)}>
            <X size={11} />
          </button>
        </div>
      ) : null}

      {/* Live Mutation Notification Strip */}
      {lastMutation && (lastMutation.changedFiles?.length || lastMutation.diff) ? (
        <div className="vb-mutation-banner">
          <span>
            HEAD@{lastMutation.headSha?.slice(0, 7)} · 刚变更 {lastMutation.changedFiles?.length || 1} 个文件
          </span>
          <span style={{ display: 'flex', gap: '6px' }}>
            {lastMutation.changeId ? (
              <button
                type="button"
                className="vb-chip-btn vb-chip-btn--fact"
                style={{ height: '21px', fontSize: '11px' }}
                onClick={() => onInspectChange?.(lastMutation.changeId)}
              >
                查看 Git Diff
              </button>
            ) : null}
            <button type="button" className="vb-chip-btn" style={{ height: '21px', padding: '0 4px' }} onClick={onClearMutation}>
              <X size={11} />
            </button>
          </span>
        </div>
      ) : null}

      {/* Dual-Track Live Repository Tree */}
      <div className="vb-tree-scroll">
        {/* Track A: kb/ */}
        <button
          type="button"
          className="vb-tree-group-btn"
          onClick={() => setOpenGroups((g) => ({ ...g, kb: !g.kb }))}
        >
          {openGroups.kb ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <Folder size={13} style={{ color: 'var(--sig-fact)' }} />
          <span>kb/ (Track A · 事实知识库)</span>
          <span className="vb-tree-count">
            {repoTree.kb.visibleCount}/{repoTree.kb.totalPhysicalCount}
          </span>
        </button>

        {openGroups.kb && filteredTree ? (
          <div>
            {/* kb/base/ */}
            <button
              type="button"
              className="vb-tree-group-btn vb-tree-sub-btn"
              onClick={() => setOpenGroups((g) => ({ ...g, base: !g.base }))}
            >
              {openGroups.base || qLower ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              <Folder size={12} />
              <span>base/ (跨项目通用规范)</span>
              <span className="vb-tree-count">{filteredTree.base.length} 份</span>
            </button>
            {(openGroups.base || qLower) &&
              filteredTree.base.map((doc) => {
                const pulse = pulses[doc.path] || pulses[doc.id];
                const stateMeta = DOC_STATE_META[doc.state] || DOC_STATE_META.active;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    className={`vb-tree-item ${selectedFile?.docId === doc.id ? 'vb-tree-item--selected' : ''} ${pulse ? `vb-tree-item--${pulse.op}` : ''}`}
                    onClick={() => {
                      setEditor(null);
                      onSelectFile({ docId: doc.id, path: doc.path, ref: 'main', title: doc.title });
                    }}
                  >
                    <FileText size={12} style={{ flexShrink: 0 }} />
                    <span className="vb-tree-title" title={`${doc.title} (${doc.id})`}>{doc.id}</span>
                    <PulseBadge pulse={pulse} />
                    <span className={stateMeta.cls}>{stateMeta.label}</span>
                  </button>
                );
              })}

            {/* kb/projects/<name>/ */}
            {filteredTree.projects.map((proj) => {
              const isOpen = Boolean(openProjects[proj.name]) || Boolean(qLower);
              if (qLower && !proj.docs.length) return null;
              return (
                <div key={proj.name}>
                  <button
                    type="button"
                    className="vb-tree-group-btn vb-tree-sub-btn"
                    onClick={() => setOpenProjects((curr) => ({ ...curr, [proj.name]: !isOpen }))}
                  >
                    {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    <Folder size={12} style={{ color: proj.name === project ? 'var(--sig-evolve)' : undefined }} />
                    <span style={{ color: proj.name === project ? 'var(--ink-primary)' : undefined }}>
                      projects/{proj.name}/
                    </span>
                    <span className="vb-tree-count">
                      {proj.activeCount}/{proj.totalCount}
                    </span>
                  </button>
                  {isOpen &&
                    proj.docs.map((doc) => {
                      const pulse = pulses[doc.path] || pulses[doc.id];
                      const stateMeta = DOC_STATE_META[doc.state] || DOC_STATE_META.active;
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          className={`vb-tree-item ${selectedFile?.docId === doc.id ? 'vb-tree-item--selected' : ''} ${pulse ? `vb-tree-item--${pulse.op}` : ''}`}
                          onClick={() => {
                            setEditor(null);
                            onSelectFile({ docId: doc.id, path: doc.path, ref: 'main', title: doc.title });
                          }}
                        >
                          <FileText size={12} style={{ flexShrink: 0 }} />
                          <span className="vb-tree-title" title={`${doc.title} (${doc.id})`}>{doc.id}</span>
                          <PulseBadge pulse={pulse} />
                          <span className={stateMeta.cls}>
                            {doc.state === 'scheduled' ? doc.valid_from.slice(5) : stateMeta.label}
                          </span>
                        </button>
                      );
                    })}
                </div>
              );
            })}

            {/* Unlocked role overlays (e.g. when switched to xu / lin finance) */}
            {filteredTree.overlays.map((ov) => (
              <div key={ov.role}>
                <button
                  type="button"
                  className="vb-tree-group-btn vb-tree-sub-btn"
                  onClick={() => setOpenGroups((g) => ({ ...g, overlays: !g.overlays }))}
                >
                  {openGroups.overlays || qLower ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  <ShieldCheck size={12} style={{ color: 'var(--sig-fact)' }} />
                  <span style={{ color: 'var(--sig-fact)' }}>overlays/{ov.role}/ [已解锁授权]</span>
                  <span className="vb-tree-count">{ov.docs.length} 份</span>
                </button>
                {(openGroups.overlays || qLower) &&
                  ov.docs.map((doc) => {
                    const pulse = pulses[doc.path] || pulses[doc.id];
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        className={`vb-tree-item ${selectedFile?.docId === doc.id ? 'vb-tree-item--selected' : ''} ${pulse ? `vb-tree-item--${pulse.op}` : ''}`}
                        onClick={() => {
                          setEditor(null);
                          onSelectFile({ docId: doc.id, path: doc.path, ref: 'main', title: doc.title });
                        }}
                      >
                        <FileText size={12} style={{ color: 'var(--sig-fact)', flexShrink: 0 }} />
                        <span className="vb-tree-title" title={doc.title}>{doc.id}</span>
                        <PulseBadge pulse={pulse} />
                        <span className="vb-badge vb-badge--fact">{ov.role}</span>
                      </button>
                    );
                  })}
              </div>
            ))}

            {/* Physically Blocked Overlays & Drafts (Counts Only — Zero Filename Leakage) */}
            {blockedGroups.restrictedOverlays.map((ro) => (
              <div className="vb-tree-locked" key={ro.role} title="挂载前目录级物理隔离：0 字节进入检索索引或模型上下文">
                <Lock size={12} />
                <span>overlays/{ro.role}/</span>
                <span className="vb-badge vb-badge--guard" style={{ marginLeft: 'auto' }}>
                  ×{ro.count} 物理拦截
                </span>
              </div>
            ))}

            {blockedGroups.draftCount > 0 ? (
              <div className="vb-tree-locked" title="status=draft 未审批草稿已在挂载阶段物理拦截">
                <Lock size={12} />
                <span>status:draft 未核实草稿</span>
                <span className="vb-badge vb-badge--guard" style={{ marginLeft: 'auto' }}>
                  ×{blockedGroups.draftCount} 物理隔离
                </span>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Track B: harness/ */}
        <button
          type="button"
          className="vb-tree-group-btn"
          style={{ marginTop: '4px' }}
          onClick={() => setOpenGroups((g) => ({ ...g, harness: !g.harness }))}
        >
          {openGroups.harness ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <Folder size={13} style={{ color: 'var(--sig-evolve)' }} />
          <span>harness/ (Track B · 认知策略与门禁)</span>
        </button>

        {openGroups.harness &&
          repoTree.harness.files.map((hf) => {
            const pulse = pulses[hf.path];
            return (
              <button
                key={hf.path}
                type="button"
                className={`vb-tree-item ${selectedFile?.path === hf.path ? 'vb-tree-item--selected' : ''} ${pulse ? `vb-tree-item--${pulse.op}` : ''}`}
                style={{ paddingLeft: '24px' }}
                onClick={() => {
                  setEditor(null);
                  onSelectFile({ path: hf.path, ref: 'main', title: hf.path });
                }}
              >
                <FileCode2 size={12} style={{ color: 'var(--sig-evolve)', flexShrink: 0 }} />
                <span className="vb-tree-title vb-mono">{hf.path}</span>
                <PulseBadge pulse={pulse} />
                <span className="vb-badge">{hf.count}</span>
              </button>
            );
          })}

        {/* Runtime Ledger: logs/ */}
        <button
          type="button"
          className="vb-tree-group-btn"
          style={{ marginTop: '4px' }}
          onClick={() => setOpenGroups((g) => ({ ...g, logs: !g.logs }))}
        >
          {openGroups.logs ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <Folder size={13} />
          <span>logs/ (运行账本)</span>
        </button>

        {openGroups.logs ? (
          <div>
            <button
              type="button"
              className={`vb-tree-item ${selectedFile?.path === 'logs/gaps.json' ? 'vb-tree-item--selected' : ''}`}
              style={{ paddingLeft: '24px' }}
              onClick={() => {
                setEditor(null);
                onSelectFile({ path: 'logs/gaps.json', ref: 'main', title: 'logs/gaps.json' });
              }}
            >
              <FileCode2 size={12} />
              <span className="vb-tree-title vb-mono">logs/gaps.json</span>
              <span className={`vb-badge ${repoTree.logs.openGapsCount ? 'vb-badge--guard' : ''}`}>
                {repoTree.logs.openGapsCount} open
              </span>
            </button>
            <div className="vb-tree-item" style={{ paddingLeft: '24px', cursor: 'default' }}>
              <FileCode2 size={12} />
              <span className="vb-tree-title vb-mono">logs/traces.jsonl</span>
              <span className="vb-badge">{repoTree.logs.tracesCount} traces</span>
            </div>
          </div>
        ) : null}
      </div>

      {/* Bottom Split Drawer: In-Place Markdown Editor OR Source File Inspector */}
      {(editor || selectedFile) ? (
        <div className="vb-file-drawer">
          <div className="vb-file-drawer-head">
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {editor
                ? editor.mode === 'revise'
                  ? `修订资料 · 替代 ${editor.targetDocId}`
                  : editor.mode === 'draft_publish'
                    ? `核实并发布草案 · ${editor.draftId}`
                    : '新建知识资料 (Knowledge PR)'
                : `${selectedFile.path || selectedFile.docId} @${(fileContent?.sha || selectedFile.ref || 'main').slice(0, 7)}`}
            </span>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              {!editor && fileContent?.kind === 'markdown' ? (
                <button
                  type="button"
                  className="vb-chip-btn vb-chip-btn--evolve"
                  style={{ height: '22px', fontSize: '11px' }}
                  onClick={() => startReviseCurrentDoc(fileContent.document)}
                >
                  <Edit3 size={11} /> 就地发起修订
                </button>
              ) : null}
              <button
                type="button"
                className="vb-chip-btn"
                style={{ height: '22px', padding: '0 5px' }}
                onClick={() => {
                  if (editor) setEditor(null);
                  else onSelectFile(null);
                }}
              >
                <X size={12} />
              </button>
            </div>
          </div>

          <div className="vb-file-drawer-body">
            {editor ? (
              <form className="vb-form" onSubmit={handlePublishSubmit}>
                <div className="vb-form-grid">
                  <label className="vb-label">
                    所属项目 (留空为通用规范)
                    <select
                      className="vb-input"
                      value={editor.project}
                      onChange={(e) => setEditor({ ...editor, project: e.target.value })}
                    >
                      <option value="">通用规范 (kb/base)</option>
                      {workspace.projects.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                  <label className="vb-label">
                    可见角色层
                    <select
                      className="vb-input"
                      value={editor.role}
                      onChange={(e) => setEditor({ ...editor, role: e.target.value })}
                    >
                      {(workspace.member.roles ?? ['team', workspace.member.role])
                        .filter((v, i, a) => a.indexOf(v) === i)
                        .map((r) => (
                          <option key={r} value={r}>{r === 'finance' ? 'finance (财务叠加层)' : 'team (团队公共)'}</option>
                        ))}
                    </select>
                  </label>
                </div>

                <label className="vb-label">
                  文档标题
                  <input
                    className="vb-input"
                    required
                    value={editor.title}
                    onChange={(e) => setEditor({ ...editor, title: e.target.value })}
                    placeholder="例如：星火增长｜12 月新客首单补贴策略调整"
                  />
                </label>

                <div className="vb-form-grid">
                  <label className="vb-label">
                    生效日期 (valid_from)
                    <input
                      type="date"
                      className="vb-input vb-mono"
                      required
                      value={editor.valid_from}
                      onChange={(e) => setEditor({ ...editor, valid_from: e.target.value })}
                    />
                  </label>
                  <label className="vb-label">
                    规则键 (rule_key, 同层互斥)
                    <input
                      className="vb-input vb-mono"
                      value={editor.rule_key}
                      onChange={(e) => setEditor({ ...editor, rule_key: e.target.value })}
                      placeholder="可选，如 new_user_subsidy"
                    />
                  </label>
                </div>

                {editor.mode === 'draft_publish' ? (
                  <label className="vb-label">
                    已核实权威来源说明 (必填)
                    <input
                      className="vb-input"
                      required
                      value={editor.source}
                      onChange={(e) => setEditor({ ...editor, source: e.target.value })}
                      placeholder="例如：2026-12-02 增长运营周会决议纪要"
                    />
                  </label>
                ) : null}

                <label className="vb-label">
                  Markdown 正文
                  <textarea
                    className="vb-textarea"
                    required
                    value={editor.body}
                    onChange={(e) => setEditor({ ...editor, body: e.target.value })}
                    placeholder="输入规则条文、阈值、例外审批口径…"
                  />
                </label>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <span className="vb-mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                    {editor.supersedes?.length ? `supersedes: [${editor.supersedes.join(', ')}]` : '新增独立资料'}
                  </span>
                  <button type="submit" className="vb-chip-btn vb-chip-btn--fact" disabled={submitting}>
                    <Play size={12} />
                    {submitting
                      ? '创建分支中…'
                      : isFormalPublisher
                        ? '创建 PR 并运行实时 Semantic CI'
                        : '提交至待核实草案分支'}
                  </button>
                </div>
              </form>
            ) : fileLoading ? (
              <Loading>读取版本文件…</Loading>
            ) : fileError ? (
              <Notice title="无法读取该文件">{fileError.message}</Notice>
            ) : fileContent?.kind === 'markdown' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <span className={DOC_STATE_META[fileContent.document.state]?.cls || 'vb-badge'}>
                    {DOC_STATE_META[fileContent.document.state]?.label || fileContent.document.state}
                  </span>
                  <span className="vb-badge">owner: {fileContent.document.owner}</span>
                  <span className="vb-badge">valid_from: {fileContent.document.valid_from}</span>
                  {fileContent.document.rule_key ? (
                    <span className="vb-badge vb-badge--evolve">rule_key: {fileContent.document.rule_key}</span>
                  ) : null}
                  {fileContent.document.supersedes?.length ? (
                    <span className="vb-badge">supersedes: {fileContent.document.supersedes.join(', ')}</span>
                  ) : null}
                </div>
                <pre className="vb-code-block">{fileContent.document.body}</pre>
              </div>
            ) : fileContent?.kind === 'json' ? (
              <pre className="vb-code-block">{JSON.stringify(fileContent.content, null, 2)}</pre>
            ) : lastMutation?.diff ? (
              <DiffBlock diff={lastMutation.diff} />
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
