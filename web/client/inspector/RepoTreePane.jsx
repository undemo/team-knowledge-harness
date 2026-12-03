import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown, ChevronRight, Edit3, FileCode2, FilePlus2, FileText, Folder, FolderPlus, Lock, LockOpen,
  Maximize2, Minimize2, Play, X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { locatePassage } from '../lib/passage';
import { Loading, Notice, Select } from '../ui';
import DiffBlock from './DiffBlock';

const DOC_STATE_META = {
  superseded: { label: '已替代', cls: 'vb-badge' },
  scheduled: { label: '待生效', cls: 'vb-badge vb-badge--evolve' },
  expired: { label: '已失效', cls: 'vb-badge vb-badge--danger' },
};

const compactChars = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

function findTextMatch(element, terms) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const needles = terms.map((term) => term.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(needles.join('|'), 'iu');
  while (walker.nextNode()) {
    const text = walker.currentNode;
    const offset = text.data.search(pattern);
    if (offset < 0) continue;
    const range = new Range();
    range.setStart(text, offset);
    range.collapse(true);
    return range.getBoundingClientRect();
  }
  return null;
}

function PulseBadge({ pulse }) {
  if (!pulse) return null;
  if (pulse.op === 'page_in') {
    return <span className="vb-badge vb-badge--evolve">已读全文</span>;
  }
  if (pulse.op === 'hit') {
    return <span className="vb-badge vb-badge--hit">命中{pulse.rank ? ` #${pulse.rank}` : ''}</span>;
  }
  if (pulse.op === 'reverted') {
    return <span className="vb-badge vb-badge--danger">↺ 已撤销</span>;
  }
  if (pulse.op === 'mutated') {
    return <span className="vb-badge vb-badge--fact">已变更</span>;
  }
  return null;
}

export default function RepoTreePane({
  ref,
  reader,
  onOpenGovernance,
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
  searchFocusRequested,
  onSearchFocused,
  onRunStarted,
  onProjectCreated,
  onInspectChange,
}) {
  const [query, setQuery] = useState('');
  const [showAllVisible, setShowAllVisible] = useState(false);
  const [showDocId, setShowDocId] = useState(false);
  const [openGroups, setOpenGroups] = useState({
    kb: true,
    base: false,
    overlays: true,
    harness: true,
    logs: true,
  });
  const [openProjects, setOpenProjects] = useState({});
  const [fileRead, setFileRead] = useState(null);
  const [sourceSelection, setSourceSelection] = useState(null);
  const [drawerHeight, setDrawerHeight] = useState(52);
  const [drawerExpanded, setDrawerExpanded] = useState(false);
  const paneRef = useRef(null);
  const drawerBody = useRef(null);
  const fileText = useRef(null);
  const searchInput = useRef(null);

  // Editor state: null | { mode: 'create' | 'revise' | 'draft_publish', ...fields }
  const [editor, setEditor] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitNotice, setSubmitNotice] = useState(null);

  const fileAsOf = selectedFile?.asOf ?? asOf;
  const fileResponse = fileRead && fileRead.selection === selectedFile && fileRead.asOf === fileAsOf ? fileRead : null;
  const fileContent = fileResponse?.content;
  const showSource = sourceSelection === selectedFile;
  const editing = editor !== null;
  const treeReady = Boolean(repoTree);
  const drawerOpen = treeReady && (editing || Boolean(selectedFile));
  const fullHeight = reader || drawerExpanded;

  const closeDrawer = useCallback(() => {
    if (!drawerOpen) return false;
    if (editing) setEditor(null);
    else onSelectFile(null);
    return true;
  }, [drawerOpen, editing, onSelectFile]);
  useImperativeHandle(ref, () => ({ closeDrawer }), [closeDrawer]);

  useLayoutEffect(() => {
    if (!searchFocusRequested || !treeReady) return;
    setDrawerExpanded(false);
    searchInput.current.focus();
    onSearchFocused();
  }, [onSearchFocused, searchFocusRequested, treeReady]);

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

  useEffect(() => {
    if (!selectedFile) return undefined;
    const ctrl = new AbortController();
    const params = new URLSearchParams({ asOf: fileAsOf });
    if (selectedFile.ref) params.set('ref', selectedFile.ref);
    if (selectedFile.docId) params.set('docId', selectedFile.docId);
    if (selectedFile.path) params.set('path', selectedFile.path);

    api(`/repo-file?${params.toString()}`, { signal: ctrl.signal })
      .then((res) => {
        if (!ctrl.signal.aborted) setFileRead({ selection: selectedFile, asOf: fileAsOf, content: res });
      })
      .catch((err) => {
        if (!ctrl.signal.aborted) setFileRead({ selection: selectedFile, asOf: fileAsOf, error: err });
      });
    return () => ctrl.abort();
  }, [api, fileAsOf, selectedFile]);

  useLayoutEffect(() => {
    if (editing || !treeReady || !fileContent) return;
    const body = drawerBody.current;
    const passage = fileText.current && selectedFile.quote
      ? locatePassage(fileText.current, selectedFile.quote)
      : null;
    if (passage) {
      const rect = passage.getBoundingClientRect();
      body.scrollTop += rect.top - body.getBoundingClientRect().top - (body.clientHeight - rect.height) / 2;
      CSS.highlights?.set('zx-cite', new Highlight(passage));
      return () => CSS.highlights?.delete('zx-cite');
    }
    const match = fileText.current && selectedFile.terms?.length
      ? findTextMatch(fileText.current, selectedFile.terms)
      : null;
    body.scrollTop = match
      ? body.scrollTop + match.top - body.getBoundingClientRect().top - 12
      : selectedFile.tail ? body.scrollHeight : 0;
  }, [editing, fileContent, selectedFile, showSource, treeReady]);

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
      const decision = editorRequest.decision;
      const doc = d.document;
      setEditor({
        mode: 'draft_publish',
        draftId: d.id,
        project: doc.project ?? '',
        role: doc.role,
        title: decision?.title ?? d.title,
        owner: decision?.owner ?? workspace.member.name,
        valid_from: decision ? doc.valid_from : asOf,
        valid_to: '',
        rule_key: doc.rule_key || '',
        supersedes: doc.supersedes,
        body: decision?.body ?? doc.body.replace(/^#\s+.+\n+/, ''),
        source: decision?.source ?? '',
        decision,
      });
      if (decision) setDrawerExpanded(true);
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
  const filteredTree = useMemo(() => {
    if (!repoTree) return null;
    const filterDoc = (doc) =>
      !qLower ||
      doc.id.toLowerCase().includes(qLower) ||
      doc.title.toLowerCase().includes(qLower) ||
      doc.rule_key?.toLowerCase().includes(qLower);
    return {
      base: repoTree.kb.base.filter(filterDoc),
      projects: repoTree.kb.projects
        .filter((p) => showAllVisible || p.name === project)
        .toSorted((a, b) => Number(b.name === project) - Number(a.name === project))
        .map((p) => ({ ...p, docs: p.docs.filter(filterDoc) })),
      overlays: repoTree.kb.overlays.map((o) => ({ ...o, docs: o.docs.filter(filterDoc) })),
    };
  }, [project, qLower, repoTree, showAllVisible]);

  const canCreateProject = workspace.member.permission !== 'member';
  const isFormalPublisher = workspace.member.permission !== 'member';

  function resizeDrawer(height) {
    setDrawerHeight(Math.round(Math.min(88, Math.max(28, height))));
  }

  function renderDocument(doc) {
    const pulse = pulses[doc.path] || pulses[doc.id];
    const state = DOC_STATE_META[doc.state];
    return (
      <button
        key={doc.id}
        type="button"
        className={`vb-tree-item vb-tree-item--${doc.state} ${selectedFile?.docId === doc.id ? 'vb-tree-item--selected' : ''} ${pulse ? `vb-tree-item--${pulse.op}` : ''}`}
        onClick={() => {
          setEditor(null);
          onSelectFile({ docId: doc.id, path: doc.path, ref: 'main', title: doc.title });
        }}
      >
        <FileText size={12} />
        <span className={`vb-tree-title ${showDocId ? 'vb-mono' : ''}`} title={`${doc.title} (${doc.id})`}>
          {showDocId ? doc.id : doc.title}
        </span>
        <PulseBadge pulse={pulse} />
        {doc.state === 'active' ? (
          <span className="vb-state-dot" role="img" aria-label="生效" title="生效" />
        ) : (
          <span className={state.cls} title={doc.state === 'scheduled' ? doc.valid_from : undefined}>
            {state.label}
          </span>
        )}
        <span className="vb-tree-chars vb-mono" title={`${doc.chars} 字`}>
          {compactChars.format(doc.chars).toLowerCase()}
        </span>
      </button>
    );
  }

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
          text: `已提交为待审草案，不会直接改动正式文档，等待负责人核实发布。`,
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
        <Loading>加载文档目录…</Loading>
      </div>
    );
  }

  if (treeError && !repoTree) {
    return (
      <div style={{ padding: '12px' }}>
        <Notice title="无法读取文档目录">{treeError.message}</Notice>
      </div>
    );
  }

  if (!repoTree) return null;

  const { blockedGroups, mountedCount, overlays, totalPhysicalCount, visibleCount } = repoTree.kb;
  const isolated = [
    ...blockedGroups.restrictedOverlays,
    { role: 'draft', count: blockedGroups.draftCount },
    { role: '私有项目', count: blockedGroups.privateProjectDocsCount },
  ].filter((group) => group.count > 0);
  const mountCurrent = repoTree.activeScope.project === project && repoTree.asOf === asOf;

  const tree = (
    <>
      {/* Top Filter & Quick Create Bar */}
      <div className="vb-repo-toolbar">
        <input
          ref={searchInput}
          className="vb-search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索资料"
          aria-label="搜索资料"
        />
        <div className="vb-tree-switch" role="group" aria-label="文档名称显示">
          <button type="button" className="vb-chip-btn" aria-pressed={!showDocId} onClick={() => setShowDocId(false)}>
            标题
          </button>
          <button type="button" className="vb-chip-btn" aria-pressed={showDocId} onClick={() => setShowDocId(true)}>
            ID
          </button>
        </div>
        <button
          type="button"
          className="vb-chip-btn"
          title="新建或起草文档"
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
          <FilePlus2 size={13} /> 新建文档
        </button>
        {canCreateProject ? (
          <button
            type="button"
            className="vb-chip-btn"
            title="新建项目目录"
            onClick={() => setShowNewProject((v) => !v)}
          >
            <FolderPlus size={13} />
          </button>
        ) : null}
      </div>

      <div className="vb-mount-strip">
        <div className="vb-mount-strip-top">
          <span>
            {mountCurrent ? <>当前可用 <strong>{mountedCount}</strong> 份</> : treeError ? '文档统计暂不可用' : '正在加载…'}
          </span>
          <div className="vb-tree-switch" role="group" aria-label="文档显示范围">
            <button type="button" className="vb-chip-btn" aria-pressed={!showAllVisible} onClick={() => setShowAllVisible(false)}>
              当前项目
            </button>
            <button type="button" className="vb-chip-btn" aria-pressed={showAllVisible} onClick={() => setShowAllVisible(true)}>
              全部项目
            </button>
          </div>
        </div>
        <div className="vb-mount-access">
          {overlays.map((overlay) => (
            <span className="vb-mount-access--unlocked" key={overlay.role}>
              <LockOpen size={12} aria-hidden="true" /> {overlay.role === 'finance' ? '财务专属' : overlay.role} ×{overlay.totalCount} 已解锁
            </span>
          ))}
          {isolated.map((group) => (
            <span className="vb-mount-access--isolated" key={group.role}>
              <Lock size={12} aria-hidden="true" /> {group.role === 'draft' ? '待审草案' : group.role} ×{group.count} 已隔离
            </span>
          ))}
        </div>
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
          <Select
            className="vb-input"
            style={{ width: '92px' }}
            value={newProjVisibility}
            onChange={(e) => setNewProjVisibility(e.target.value)}
          >
            <option value="team">团队可见</option>
            <option value="private">仅负责人</option>
          </Select>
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
            当前版本 @{lastMutation.headSha?.slice(0, 7)} · 刚更新 {lastMutation.changedFiles?.length || 1} 份文档
          </span>
          <span style={{ display: 'flex', gap: '6px' }}>
            {lastMutation.changeId ? (
              <button
                type="button"
                className="vb-chip-btn vb-chip-btn--fact"
                style={{ height: '21px', fontSize: '11px' }}
                onClick={() => onInspectChange?.(lastMutation.changeId)}
              >
                查看变更内容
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
          aria-expanded={openGroups.kb}
          onClick={() => setOpenGroups((g) => ({ ...g, kb: !g.kb }))}
        >
          {openGroups.kb ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <Folder size={13} style={{ color: 'var(--sig-fact)' }} />
          <span className="vb-tree-title">正式文档库</span>
          <span className="vb-tree-count" title="当前成员可见份数 / 仓库总份数">
            可见 {visibleCount}/{totalPhysicalCount}
          </span>
        </button>

        {openGroups.kb ? (
          <div>
            {/* kb/base/ */}
            <button
              type="button"
              className="vb-tree-group-btn vb-tree-sub-btn"
              aria-expanded={openGroups.base || Boolean(qLower)}
              onClick={() => setOpenGroups((g) => ({ ...g, base: !g.base }))}
            >
              {openGroups.base || qLower ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              <Folder size={12} />
              <span className="vb-tree-title">通用规范</span>
              <span className="vb-tree-count">{filteredTree.base.length} 份</span>
            </button>
            {(openGroups.base || qLower) && filteredTree.base.map(renderDocument)}

            {/* kb/projects/<name>/ */}
            {filteredTree.projects.map((proj) => {
              const isOpen = Boolean(openProjects[proj.name]) || Boolean(qLower);
              const isCurrent = proj.name === project;
              if (qLower && !proj.docs.length) return null;
              return (
                <div key={proj.name}>
                  <button
                    type="button"
                    className={`vb-tree-group-btn vb-tree-sub-btn ${isCurrent ? 'vb-tree-group-btn--current' : ''}`}
                    aria-expanded={isOpen}
                    onClick={() => setOpenProjects((curr) => ({ ...curr, [proj.name]: !isOpen }))}
                  >
                    {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    <Folder size={12} />
                    <span className="vb-tree-title">
                      {proj.name}
                    </span>
                    <span className="vb-tree-count">
                      {proj.activeCount}/{proj.totalCount}
                    </span>
                  </button>
                  {isOpen && proj.docs.map(renderDocument)}
                </div>
              );
            })}

            {filteredTree.overlays.map((ov) => (
              <div key={ov.role}>
                <button
                  type="button"
                  className="vb-tree-group-btn vb-tree-sub-btn"
                  aria-expanded={openGroups.overlays || Boolean(qLower)}
                  onClick={() => setOpenGroups((g) => ({ ...g, overlays: !g.overlays }))}
                >
                  {openGroups.overlays || qLower ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  <Folder size={12} />
                  <span className="vb-tree-title">权限专属：{ov.role === 'finance' ? '财务' : ov.role}</span>
                  <span className="vb-tree-count">{ov.docs.length} 份</span>
                </button>
                {(openGroups.overlays || qLower) && ov.docs.map(renderDocument)}
              </div>
            ))}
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
          <span>检索与校验配置</span>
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
          <span>运行记录</span>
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
              <span className="vb-tree-title">暂缺资料记录</span>
              <span className={`vb-badge ${repoTree.logs.openGapsCount ? 'vb-badge--guard' : ''}`}>
                {repoTree.logs.openGapsCount} 待补
              </span>
            </button>
            <div className="vb-tree-item" style={{ paddingLeft: '24px', cursor: 'default' }}>
              <FileCode2 size={12} />
              <span className="vb-tree-title">问答记录</span>
              <span className="vb-badge">{repoTree.logs.tracesCount} 条</span>
            </div>
          </div>
        ) : null}
      </div>
    </>
  );

  return (
    <div className="vb-repo-pane" ref={paneRef}>
      {!reader ? <div className="vb-repo-content" hidden={drawerOpen && fullHeight && !searchFocusRequested}>{tree}</div> : null}

      {drawerOpen ? (
        <div className="vb-file-drawer" style={{ height: fullHeight ? '100%' : `${drawerHeight}%` }}>
          {!fullHeight ? (
            <div
              className="vb-file-resizer"
              role="separator"
              aria-label="调整文档抽屉高度"
              aria-orientation="horizontal"
              aria-valuemin={28}
              aria-valuemax={88}
              aria-valuenow={drawerHeight}
              tabIndex={0}
              onPointerDown={(event) => {
                if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                const rect = paneRef.current.getBoundingClientRect();
                resizeDrawer(((rect.bottom - event.clientY) / rect.height) * 100);
              }}
              onKeyDown={(event) => {
                const height = { ArrowUp: drawerHeight + 4, ArrowDown: drawerHeight - 4, Home: 28, End: 88 }[event.key];
                if (height === undefined) return;
                event.preventDefault();
                resizeDrawer(height);
              }}
            />
          ) : null}
          <div className="vb-file-drawer-head">
            <span className="vb-file-drawer-title">
              {editor
                ? editor.mode === 'revise'
                  ? `修订文档 · 替代 ${editor.targetDocId}`
                  : editor.mode === 'draft_publish'
                    ? `核实并发布草案`
                    : '新建文档'
                : `${fileContent?.path || selectedFile.path || selectedFile.docId} @${(fileContent?.sha || selectedFile.ref || 'main').slice(0, 7)}`}
            </span>
            <div className="vb-file-drawer-actions">
              {!editor && fileContent?.kind === 'markdown' ? (
                <>
                  <div className="vb-tree-switch" role="group" aria-label="Markdown 查看方式">
                    <button type="button" className="vb-chip-btn" aria-pressed={!showSource} onClick={() => setSourceSelection(null)}>渲染</button>
                    <button type="button" className="vb-chip-btn" aria-pressed={showSource} onClick={() => setSourceSelection(selectedFile)}>源码</button>
                  </div>
                  {!reader ? (
                    <button type="button" className="vb-chip-btn vb-chip-btn--evolve" onClick={() => startReviseCurrentDoc(fileContent.document)}>
                      <Edit3 size={11} /> 修订此文档
                    </button>
                  ) : null}
                </>
              ) : null}
              {reader ? (
                <button type="button" className="vb-chip-btn" onClick={onOpenGovernance}>在治理台打开</button>
              ) : (
                <button
                  type="button"
                  className="vb-chip-btn vb-drawer-icon"
                  aria-label={drawerExpanded ? '还原抽屉高度' : '展开至整栏'}
                  title={drawerExpanded ? '还原抽屉高度' : '展开至整栏'}
                  onClick={() => setDrawerExpanded((expanded) => !expanded)}
                >
                  {drawerExpanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                </button>
              )}
              <button
                type="button"
                className={reader ? 'vb-chip-btn' : 'vb-chip-btn vb-drawer-icon'}
                aria-label={editor ? '关闭编辑器' : '关闭文档抽屉'}
                onClick={closeDrawer}
              >
                <X size={12} aria-hidden="true" />{reader ? '关闭' : null}
              </button>
            </div>
          </div>

          <div className="vb-file-drawer-body" ref={drawerBody}>
            {editor ? (
              <form className="vb-form" onSubmit={handlePublishSubmit}>
                <div className="vb-form-grid">
                  <label className="vb-label">
                    所属项目
                    <Select
                      className="vb-input"
                      value={editor.project}
                      disabled={Boolean(editor.draftId)}
                      onChange={(e) => setEditor({ ...editor, project: e.target.value })}
                    >
                      <option value="">通用规范</option>
                      {workspace.projects.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </Select>
                  </label>
                  <label className="vb-label">
                    可见范围
                    <Select
                      className="vb-input"
                      value={editor.role}
                      disabled={Boolean(editor.draftId)}
                      onChange={(e) => setEditor({ ...editor, role: e.target.value })}
                    >
                      {(workspace.member.roles ?? ['team', workspace.member.role])
                        .filter((v, i, a) => a.indexOf(v) === i)
                        .map((r) => (
                          <option key={r} value={r}>{r === 'finance' ? '仅财务可见' : '团队全员可见'}</option>
                        ))}
                    </Select>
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
                    生效日期
                    <input
                      type="date"
                      className="vb-input vb-mono"
                      required
                      value={editor.valid_from}
                      onChange={(e) => setEditor({ ...editor, valid_from: e.target.value })}
                    />
                  </label>
                  <label className="vb-label">
                    规则标识（同项目同类规则唯一）
                    <input
                      className="vb-input vb-mono"
                      value={editor.rule_key}
                      readOnly={Boolean(editor.decision)}
                      onChange={(e) => setEditor({ ...editor, rule_key: e.target.value })}
                      placeholder="可选，如 new_user_subsidy"
                    />
                  </label>
                </div>

                {editor.mode === 'draft_publish' ? (
                  <label className="vb-label">
                    依据来源说明（必填）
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
                  文档正文
                  {editor.decision?.fusion ? <span className="vb-section-note">请将下方两份原文整理为统一的执行口径。</span> : null}
                  <textarea
                    className="vb-textarea"
                    required
                    value={editor.body}
                    onChange={(e) => setEditor({ ...editor, body: e.target.value })}
                    placeholder="输入规则条文、阈值、例外审批口径…"
                  />
                </label>

                <div className="vb-review-actions">
                  <span className="vb-mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                    {editor.supersedes?.length ? `将替代旧版：${editor.supersedes.join(', ')}` : '新增独立文档'}
                  </span>
                  <button type="submit" className="vb-chip-btn vb-btn-primary"
                    disabled={submitting || (editor.decision?.fusion && editor.body.trim() === editor.decision.body.trim())}>
                    <Play size={12} />
                    {submitting
                      ? '提交中…'
                      : editor.decision ? '校验通过并合并' : isFormalPublisher
                        ? '提交校验并发布'
                        : '提交为待审草案'}
                  </button>
                </div>
              </form>
            ) : !fileResponse ? (
              <Loading>读取文档内容…</Loading>
            ) : fileResponse.error ? (
              <Notice title="无法读取该文档">{fileResponse.error.message}</Notice>
            ) : fileContent?.kind === 'markdown' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  <span className={DOC_STATE_META[fileContent.document.state]?.cls || 'vb-badge'}>
                    {DOC_STATE_META[fileContent.document.state]?.label || fileContent.document.state}
                  </span>
                  <span className="vb-badge">负责人：{fileContent.document.owner}</span>
                  <span className="vb-badge">生效日期：{fileContent.document.valid_from}</span>
                  {fileContent.document.rule_key ? (
                    <span className="vb-badge vb-badge--evolve">规则标识：{fileContent.document.rule_key}</span>
                  ) : null}
                  {fileContent.document.supersedes?.length ? (
                    <span className="vb-badge">替代旧版：{fileContent.document.supersedes.join(', ')}</span>
                  ) : null}
                </div>
                <div ref={fileText}>
                  {showSource ? (
                    <pre className="vb-code-block">{fileContent.document.body}</pre>
                  ) : (
                    <div className="vb-answer-prose vb-file-prose">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{fileContent.document.body}</ReactMarkdown>
                    </div>
                  )}
                </div>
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
