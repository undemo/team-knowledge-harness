import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, FileText, FolderPlus, History, Pencil, Plus, Search, Upload } from 'lucide-react';
import { Button, EmptyState, Field, Loading, Notice, PageHeader } from './ui.jsx';
import { dateTime, documentText, localDate, MarkdownBody, Options, PhaseTag, projectId, projectLabel, roleLabel, Tabs, titleOf, usePageResource } from './workflow.jsx';
import './pages.css';

const documentFilters = [
  { value: '', label: '全部状态' },
  { value: 'approved', label: '生效中' },
  { value: 'scheduled', label: '待生效' },
  { value: 'expired', label: '已失效' },
  { value: 'superseded', label: '已被替代' },
];

const editorTabs = [
  { value: 'edit', label: '编辑正文' },
  { value: 'preview', label: '预览与差异' },
];

const travelSample = 'spark-subsidy-v2';
const travelSampleDate = '2026-12-03';
const makeSampleRevision = (doc) => documentText(doc)
  .replace(/12(?=\s*元)/g, '16')
  .replace(/15(?=\s*元)/g, '19');
const documentStatus = (doc) => doc.state === 'active' ? 'approved' : (doc.state ?? doc.status);

function KnowledgeList({ documents, drafts, projects, initialProject, navigate, onCreateProject, refresh, canCreateProject }) {
  const [search, setSearch] = useState('');
  const [project, setProject] = useState(initialProject || '');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [owner, setOwner] = useState('');
  const [section, setSection] = useState('documents');
  const roles = [...new Set(documents.map((doc) => doc.role).filter(Boolean))];
  const owners = [...new Set(documents.map((doc) => doc.owner).filter(Boolean))];
  const searchTerm = search.trim().toLocaleLowerCase();
  const filtered = documents.filter((doc) =>
    (!project || project === (doc.project || '__global')) &&
    (!role || role === doc.role) &&
    (!status || status === documentStatus(doc)) &&
    (!owner || owner === doc.owner) &&
    (!searchTerm || `${titleOf(doc)} ${doc.body ?? ''} ${doc.id}`.toLocaleLowerCase().includes(searchTerm)));
  const clearFilters = () => { setProject(''); setRole(''); setStatus(''); setOwner(''); setSearch(''); };
  return (
    <>
      <PageHeader title="知识库" description="维护团队认可的资料，按生效日期追溯每一版规则。" actions={<>
        {canCreateProject ? <Button onClick={onCreateProject}><FolderPlus size={16} />新建项目</Button> : null}
        <Button variant="primary" onClick={() => navigate('knowledge', { edit: 'new', project: project === '__global' ? '' : project })}><Plus size={17} />新建资料</Button>
      </>} />
      <div className="wf-inner">
        <Tabs label="资料类型" value={section} onChange={setSection} options={[
          { value: 'documents', label: '团队资料' },
          { value: 'drafts', label: drafts.length ? `待核实草案 · ${drafts.length}` : '待核实草案' },
        ]} />
        {section === 'documents' ? (
          <>
            <div className="wf-toolbar">
              <label className="wf-search">
                <Search size={17} aria-hidden="true" />
                <input className="ui-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索资料" aria-label="搜索资料" />
              </label>
              <Options label="筛选项目" value={project} onChange={setProject} options={[
                { value: '', label: '全部项目' }, { value: '__global', label: '通用资料' },
                ...projects.map((entry) => ({ value: projectId(entry), label: projectLabel(projects, projectId(entry)) })),
              ]} />
              <Options label="筛选可见角色" value={role} onChange={setRole} options={[{ value: '', label: '全部角色' }, ...roles.map((entry) => ({ value: entry, label: roleLabel(entry) }))]} />
              <Options label="筛选生效状态" value={status} onChange={setStatus} options={documentFilters} />
              <Options label="筛选负责人" value={owner} onChange={setOwner} options={[{ value: '', label: '全部负责人' }, ...owners.map((entry) => ({ value: entry, label: entry }))]} />
              <span className="wf-filter-count" aria-live="polite">{filtered.length} 份资料</span>
            </div>
            {filtered.length ? (
              <div className="ui-card wf-table-wrap">
                <table className="wf-table">
                  <thead><tr><th>资料名称</th><th>项目</th><th>可见角色</th><th>生效状态</th><th>负责人</th><th>生效日期</th><th aria-label="打开资料" /></tr></thead>
                  <tbody>
                    {filtered.map((doc) => (
                      <tr key={doc.id} onClick={() => navigate('knowledge', { documentId: doc.id })}>
                        <td><button type="button" className="wf-document-link" onClick={(event) => { event.stopPropagation(); navigate('knowledge', { documentId: doc.id }); }}><span className="wf-file-icon"><FileText size={17} /></span><strong>{titleOf(doc)}</strong></button></td>
                        <td>{projectLabel(projects, doc.project)}</td>
                        <td>{roleLabel(doc.role)}</td>
                        <td><PhaseTag status={documentStatus(doc)} /></td>
                        <td>{doc.owner || '—'}</td>
                        <td className="wf-mono">{doc.valid_from || '—'}</td>
                        <td><ChevronRight size={16} className="wf-muted" aria-hidden="true" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon={<BookOpen size={22} />} title={documents.length ? '没有符合条件的资料' : '还没有团队资料'} description={documents.length ? undefined : '创建项目后，粘贴或导入第一份 Markdown 资料。'} actions={
                documents.length ? <Button onClick={clearFilters}>清除筛选</Button> : <Button variant="primary" onClick={() => navigate('knowledge', { edit: 'new', project: initialProject })}><Plus size={16} />新建资料</Button>
              } />
            )}
          </>
        ) : (
          drafts.length ? (
            <div className="ui-card wf-list">
              {drafts.map((draft) => {
                const id = draft.id ?? draft.branch;
                return <button type="button" className="wf-list-row" key={id} onClick={() => navigate('knowledge', { edit: 'new', draftId: id, project: draft.project })}>
                  <span className="wf-file-icon"><Pencil size={16} /></span>
                  <span className="wf-list-title"><strong>{titleOf(draft) ?? '事实异议草案'}</strong><small>{projectLabel(projects, draft.document?.project)} · {roleLabel(draft.document?.role)}</small></span>
                  <PhaseTag status={draft.status ?? 'draft'} /><ChevronRight size={16} />
                </button>;
              })}
            </div>
          ) : <EmptyState icon={<FileText size={22} />} title="暂无待核实草案" description="团队对话中的事实异议可以在学习周期中生成草案。" actions={<Button onClick={refresh}>刷新草案</Button>} />
        )}
      </div>
    </>
  );
}

function DocumentReader({ doc, documents, projects, navigate, onBack, readOnly = false }) {
  const byId = new Map(documents.map((item) => [item.id, item]));
  const status = documentStatus(doc);
  return (
    <>
      <PageHeader title={titleOf(doc)} description={projectLabel(projects, doc.project)} actions={readOnly ? null : <>
        {doc.id === travelSample && status === 'approved' ? <Button onClick={() => navigate('knowledge', { edit: 'revision', documentId: doc.id, project: doc.project, sample: '1' })}>起草示例修订</Button> : null}
        <Button variant="primary" onClick={() => navigate('knowledge', { edit: 'revision', documentId: doc.id, project: doc.project })}><Pencil size={16} />发起修订</Button>
      </>}>
        <Button variant="ghost" size="sm" className="wf-back" onClick={onBack}><ArrowLeft size={15} />返回知识库</Button>
      </PageHeader>
      <div className="wf-inner wf-reader-grid">
        <article className="ui-card wf-paper">
          <MarkdownBody>{documentText(doc)}</MarkdownBody>
        </article>
        <aside className="ui-card wf-side-card">
          <h2>规则信息</h2>
          <dl className="wf-meta-list">
            <div><dt>状态</dt><dd><PhaseTag status={status} /></dd></div>
            <div><dt>负责人</dt><dd>{doc.owner || '—'}</dd></div>
            <div><dt>可见角色</dt><dd>{roleLabel(doc.role)}</dd></div>
            <div><dt>业务生效日</dt><dd>{doc.valid_from || '—'}</dd></div>
            {doc.valid_to ? <div><dt>失效日期</dt><dd>{doc.valid_to}</dd></div> : null}
            {doc.merged_at ? <div><dt>Git 合入时间</dt><dd>{dateTime(doc.merged_at)}</dd></div> : null}
            <div><dt>文档 ID</dt><dd className="wf-mono">{doc.id}</dd></div>
          </dl>
          {(doc.supersedes ?? []).length ? (
            <div className="wf-reference-list">
              <h3>替代的资料</h3>
              {doc.supersedes.map((id) => byId.has(id) ? <Button key={id} variant="ghost" onClick={() => navigate('knowledge', { documentId: id })}><History size={15} />{titleOf(byId.get(id))}</Button> : <span key={id} className="wf-mono">{id}</span>)}
            </div>
          ) : null}
          {doc.changeId ? <Button variant="ghost" onClick={() => navigate('changes', { changeId: doc.changeId })}>查看发布记录<ArrowRight size={15} /></Button> : null}
        </aside>
      </div>
    </>
  );
}

function splitMarkdown(raw, fileName) {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const frontmatter = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  const markup = frontmatter ? text.slice(frontmatter[0].length).trimStart() : text;
  const heading = markup.match(/^#\s+(.+)(?:\n|$)/);
  return {
    title: heading?.[1]?.trim() ?? fileName.replace(/\.(?:md|markdown|txt)$/i, ''),
    body: (heading ? markup.slice(heading[0].length) : markup).trim(),
  };
}

function KnowledgeEditor({ api, member, projects, project, documents, doc, draft, params, navigate, onCreateProject, onDraftSubmitted, canPublish, canCreateProject }) {
  const reference = doc ?? draft?.document;
  const initialSample = params.sample === '1' && doc?.id === travelSample;
  const [form, setForm] = useState(() => ({
    title: titleOf(reference ?? draft) ?? '',
    body: initialSample ? makeSampleRevision(doc) : doc || !draft?.signalIds?.length ? documentText(reference) : '',
    project: reference ? (reference.project ?? '') : (params.project ?? project ?? ''),
    role: reference?.role ?? draft?.role ?? member?.role ?? 'team',
    owner: reference?.owner ?? draft?.owner ?? member?.name ?? '',
    valid_from: initialSample ? travelSampleDate : localDate(),
    valid_to: '',
    supersedes: doc?.id ?? reference?.supersedes?.[0] ?? '',
    rule_key: reference?.rule_key ?? '',
    source: '',
  }));
  const [tab, setTab] = useState('edit');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [fileName, setFileName] = useState('');
  const [appliedSample, setAppliedSample] = useState(initialSample);
  const inputFile = useRef(null);
  const requestId = useRef(null);
  const roles = [...new Set(['team', member?.role, form.role, ...(member?.roles ?? [])].filter(Boolean))];
  const replacements = documents.filter((item) => (item.project ?? '') === form.project && item.role === form.role);
  const previous = replacements.find((item) => item.id === form.supersedes);
  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value, ...(['project', 'role'].includes(key) ? { supersedes: '' } : {}) }));
    requestId.current = null;
  };
  const back = () => navigate('knowledge', doc ? { documentId: doc.id } : {});
  const importMarkdown = async (event) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    try {
      const content = splitMarkdown(await file.text(), file.name);
      setForm((current) => ({ ...current, ...content }));
      setFileName(file.name);
      requestId.current = null;
      setTab('edit');
      setError('');
    } catch {
      setError('无法读取这个文件，请重新选择。');
    }
  };
  async function submit(event) {
    event.preventDefault();
    if (!form.title.trim() || !form.body.trim() || !form.owner.trim() || !form.valid_from) {
      setError('请填写标题、正文、负责人和生效日期。');
      return;
    }
    if (form.valid_to && form.valid_to < form.valid_from) {
      setError('失效日期须等于或晚于生效日期。');
      return;
    }
    if (draft && !form.source.trim()) {
      setError('请注明可核实的资料来源，再提交事实修订。');
      return;
    }
    setError('');
    setSaving(true);
    requestId.current ??= crypto.randomUUID();
    try {
      const result = await api('/knowledge-changes', {
        method: 'POST',
        body: {
          ...form,
          project: form.project || null,
          valid_to: form.valid_to || null,
          rule_key: form.rule_key.trim() || null,
          supersedes: form.supersedes ? [form.supersedes] : [],
          draftId: params.draftId ?? null,
          gapId: params.gapId ?? null,
          requestId: requestId.current,
        },
      });
      const changeId = result.change?.id ?? result.changeId;
      const runId = result.run?.id ?? result.runId;
      if (changeId || runId) {
        navigate('changes', { changeId, runId, question: params.question });
      } else {
        setReceipt(result);
        onDraftSubmitted();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <PageHeader title={doc ? '修订资料' : draft ? '核实事实异议' : '新建资料'} description="填写规则内容和适用范围，提交后可查看校验结果。" actions={
        <Button variant="primary" type="submit" form="knowledge-editor" disabled={saving || Boolean(receipt)}>{saving ? '正在提交…' : canPublish ? '校验并发布' : '提交修订'}</Button>
      }>
        <Button variant="ghost" size="sm" className="wf-back" onClick={back}><ArrowLeft size={15} />{doc ? '返回资料' : '返回知识库'}</Button>
      </PageHeader>
      <div className="wf-inner">
        {params.question || draft || appliedSample ? <div className="wf-form-notice"><Notice tone="info" title={draft?.signalIds?.length ? '需要核实的事实' : appliedSample ? '示例修订' : draft ? '待审核草案' : '待补充依据的问题'}>{draft?.question ?? draft?.topic ?? params.question ?? (appliedSample ? '示例把星火增长新客首单基础补贴上限由 12 元上调至 16 元（高线城市叠加后最高 19 元）。你可以继续编辑或预览差异。' : draft?.signalIds?.length ? documentText(draft.document) : undefined)}{draft?.claimed_fact ? <p>{draft.claimed_fact}</p> : null}</Notice></div> : null}
        {error ? <div className="wf-form-notice"><Notice>{error}</Notice></div> : null}
        {receipt ? <div className="wf-form-notice"><Notice tone="success" title="修订已提交，等待负责人确认" actions={<Button onClick={() => navigate('knowledge')}>返回知识库</Button>} /></div> : null}
        <form id="knowledge-editor" className="wf-editor-grid" onSubmit={submit} noValidate>
          <section className="ui-card wf-editor-main">
            <div className="wf-editor-toolbar">
              <Tabs label="编辑与预览" value={tab} onChange={setTab} options={editorTabs} />
              <div className="wf-import">
                {fileName ? <span className="wf-muted">{fileName}</span> : null}
                {doc?.id === travelSample && documentStatus(doc) === 'approved' && !appliedSample ? <Button size="sm" onClick={() => {
                  update('body', form.body.replace(/12(?=\s*元)/g, '16').replace(/15(?=\s*元)/g, '19'));
                  if (form.valid_from === localDate()) update('valid_from', travelSampleDate);
                  setAppliedSample(true);
                }}>填入示例调整</Button> : null}
                <input hidden ref={inputFile} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" onChange={importMarkdown} />
                <Button size="sm" onClick={() => inputFile.current?.click()}><Upload size={15} />导入 Markdown</Button>
              </div>
            </div>
            {tab === 'edit' ? (
              <div className="wf-editor-fields">
                <Field label="资料标题"><input className="ui-input" required value={form.title} onChange={(e) => update('title', e.target.value)} placeholder="请输入资料标题" /></Field>
                <Field label="正文" hint="支持 Markdown 标题、列表、表格和链接。"><textarea className="ui-input wf-edit-area" required value={form.body} onChange={(e) => update('body', e.target.value)} placeholder="粘贴或输入团队认可的规则内容…" /></Field>
              </div>
            ) : (
              <div className="wf-editor-fields">
                <div className={previous ? 'wf-preview-grid' : ''}>
                  {previous ? <article className="wf-preview-panel"><h3>现行规则</h3><h2>{titleOf(previous)}</h2><MarkdownBody>{documentText(previous)}</MarkdownBody></article> : null}
                  <article className="wf-preview-panel"><h3>{previous ? '拟发布版本' : '资料预览'}</h3><h2>{form.title || '未命名资料'}</h2><MarkdownBody>{form.body || '请在编辑页填写正文。'}</MarkdownBody></article>
                </div>
              </div>
            )}
          </section>
          <aside className="ui-card wf-side-card wf-editor-settings">
            <h2>适用范围</h2>
            <div className="wf-field-stack">
              <Field label="项目">
                <Options label="项目" value={form.project} onChange={(value) => update('project', value)} options={[
                  { value: '', label: '通用资料' }, ...projects.map((entry) => ({ value: projectId(entry), label: projectLabel(projects, projectId(entry)) })),
                ]} />
              </Field>
              {canCreateProject ? <button type="button" className="ui-link wf-new-project-link" onClick={() => onCreateProject((id) => update('project', id))}><Plus size={14} />新建项目</button> : null}
              <Field label="可见角色"><Options label="可见角色" value={form.role} onChange={(value) => update('role', value)} options={roles.map((value) => ({ value, label: roleLabel(value) }))} /></Field>
              <Field label="负责人"><input className="ui-input" required value={form.owner} onChange={(e) => update('owner', e.target.value)} placeholder="填写负责人姓名" /></Field>
              <Field label="生效日期"><input type="date" className="ui-input" required value={form.valid_from} onChange={(e) => update('valid_from', e.target.value)} /></Field>
              <Field label="失效日期（选填）"><input type="date" className="ui-input" min={form.valid_from} value={form.valid_to} onChange={(e) => update('valid_to', e.target.value)} /></Field>
              <Field label="替代的资料（选填）"><Options label="替代的资料（选填）" value={form.supersedes} onChange={(value) => update('supersedes', value)} options={[{ value: '', label: '选择旧版本' }, ...replacements.map((item) => ({ value: item.id, label: titleOf(item) }))]} /></Field>
              <Field label={draft ? '权威来源' : '权威来源（选填）'}><input className="ui-input" value={form.source} onChange={(e) => update('source', e.target.value)} placeholder="制度名称、审批记录或链接" /></Field>
              <details className="wf-advanced">
                <summary>高级选项</summary>
                <Field label="规则键" hint="同一事项的版本可使用相同的规则键。"><input className="ui-input" value={form.rule_key} onChange={(e) => update('rule_key', e.target.value)} placeholder="例如 travel_hotel_limit" /></Field>
              </details>
            </div>
          </aside>
        </form>
      </div>
    </>
  );
}

function ProjectDialog({ api, onCreated, onClose }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function create(event) {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError('');
    try {
      const result = await api('/projects', { method: 'POST', body: { name: name.trim() } });
      await onCreated(result.project ?? result);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }
  return (
    <dialog className="wf-dialog" aria-labelledby="project-dialog-title" ref={(element) => { if (element && !element.open) element.showModal(); }} onCancel={(event) => { if (saving) event.preventDefault(); else onClose(); }}>
      <form onSubmit={create}>
        <h2 id="project-dialog-title">新建项目</h2>
        <p>项目可以拥有自己的资料、问答和反馈。</p>
        <Field label="项目名称"><input className="ui-input" autoFocus required value={name} onChange={(event) => setName(event.target.value)} placeholder="请输入项目名称" /></Field>
        {error ? <p className="wf-inline-error" role="alert">{error}</p> : null}
        <div className="wf-dialog-actions"><Button onClick={onClose} disabled={saving}>取消</Button><Button variant="primary" type="submit" disabled={saving || !name.trim()}>{saving ? '正在创建…' : '创建项目'}</Button></div>
      </form>
    </dialog>
  );
}

export default function Knowledge({ workspace, member, project, asOf, onProjectChange, onWorkspaceChange, api, navigate, route }) {
  const [revision, setRevision] = useState(0);
  const [creatingProject, setCreatingProject] = useState(null);
  const [createdProjects, setCreatedProjects] = useState([]);
  const { loading, error, data } = usePageResource(api, asOf ? `/documents?asOf=${encodeURIComponent(asOf)}` : '/documents', revision);
  const params = route.params;
  const docs = data?.documents ?? [];
  const drafts = data?.drafts ?? [];
  const projects = [...new Map([...(workspace?.projects ?? []), ...createdProjects].map((entry) => [projectId(entry), entry])).values()];
  const doc = docs.find((item) => item.id === params.documentId);
  const draft = drafts.find((item) => (item.id ?? item.branch) === params.draftId);
  const refresh = () => setRevision((current) => current + 1);
  const createProject = (callback) => setCreatingProject({ callback: typeof callback === 'function' ? callback : null });
  const canCreateProject = ['maintainer', 'owner'].includes(member?.permission);
  const canPublish = draft?.canPublish ?? canCreateProject;
  const isRevision = params.edit === 'revision' || params.edit === '1' || Boolean(params.documentId && params.question);
  const returnToList = () => navigate('knowledge');
  let content;
  if (loading || error) {
    content = <><PageHeader title="知识库" /><div className="wf-inner">{loading ? <Loading /> : <Notice actions={<Button onClick={refresh}>重试</Button>}>{error.message}</Notice>}</div></>;
  } else if ((params.draftId && !draft) || ((params.documentId && isRevision) && !doc)) {
    content = <><PageHeader title="资料详情" /><div className="wf-inner"><EmptyState icon={<BookOpen size={22} />} title={params.draftId ? '这份草案已处理或不可查看' : '无法打开这份资料'} actions={<Button onClick={returnToList}>返回知识库</Button>} /></div></>;
  } else if (draft && !canPublish) {
    content = <DocumentReader doc={draft.document} documents={docs} projects={projects} navigate={navigate} onBack={returnToList} readOnly />;
  } else if (params.edit || params.draftId || params.gapId || params.question) {
    content = <KnowledgeEditor key={JSON.stringify(params)} {...{ api, member, projects, project, documents: docs, doc: isRevision ? doc : null, draft, params, navigate, canPublish, canCreateProject, onCreateProject: createProject, onDraftSubmitted: refresh }} />;
  } else if (params.documentId) {
    content = doc
      ? <DocumentReader doc={doc} documents={docs} projects={projects} navigate={navigate} onBack={returnToList} />
      : <><PageHeader title="资料详情" /><div className="wf-inner"><EmptyState icon={<BookOpen size={22} />} title="无法打开这份资料" actions={<Button onClick={returnToList}>返回知识库</Button>} /></div></>;
  } else {
    content = <KnowledgeList documents={docs} drafts={drafts} projects={projects} initialProject={params.project ?? project} navigate={navigate} onCreateProject={createProject} refresh={refresh} canCreateProject={canCreateProject} />;
  }
  return (
    <div className="wf-page">
      {content}
      {creatingProject ? <ProjectDialog api={api} onClose={() => setCreatingProject(null)} onCreated={async (entry) => {
        const id = projectId(entry);
        setCreatedProjects((current) => [...current, entry]);
        if (creatingProject.callback) creatingProject.callback(id);
        else {
          onProjectChange?.(id);
          navigate('knowledge', { edit: 'new', project: id });
        }
        setCreatingProject(null);
        await onWorkspaceChange?.();
      }} /> : null}
    </div>
  );
}
