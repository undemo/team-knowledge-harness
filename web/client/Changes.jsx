import { useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, ChevronDown, ChevronRight, Code2, Download, FileClock, FileText, GitBranch, GitMerge, ListChecks, RotateCcw, Scale } from 'lucide-react';
import { Button, EmptyState, Loading, Notice, PageHeader, Tag } from './ui.jsx';
import Comparison, { CommitLabel, ComparisonRecordStatus } from './Comparison.jsx';
import RunDetail, { SignalList } from './RunDetail.jsx';
import { dateTime, documentText, downloadRecord, localDate, MarkdownBody, Options, PhaseTag, projectId, projectLabel, roleLabel, Tabs, titleOf, usePageResource, useRun } from './workflow.jsx';
import pagingMetrics from '../../docs/experiments/phase2-paging-r2/metrics.json';
import './pages.css';

const types = {
  knowledge: { label: '知识变更', tone: 'info', icon: FileText },
  strategy: { label: '回答策略', tone: 'purple', icon: GitBranch },
  verifier: { label: '回归用例', tone: 'success', icon: ListChecks },
  revert: { label: '回退', tone: 'warning', icon: RotateCcw },
};

const reviewTabs = [
  { value: 'content', label: '变更内容' },
  { value: 'regression', label: '逐题回归' },
  { value: 'compare', label: '用我的问题比较' },
  { value: 'feedback', label: '反馈依据' },
];

const reasons = {
  static_check_failed: '静态校验未通过',
  empty_ci_suite: '缺少回归用例',
  capability_regression: '既有能力发生退化',
  privilege_leak: '越权探针命中',
  no_net_improvement: '尚未修复回归题',
  token_budget_exceeded: 'Token 超出预算',
};

const passText = (value) => value == null ? '—' : value ? '通过' : '未通过';

function TypeTag({ kind }) {
  const config = types[kind];
  return <Tag tone={config?.tone ?? 'neutral'}>{config?.label ?? kind}</Tag>;
}

function ChangesList({ api, workspace, route, navigate, project }) {
  const projects = workspace?.projects ?? [];
  const selectedProject = route.params.scope === 'workspace' ? '' : (route.params.project ?? project ?? '');
  const [filter, setFilter] = useState('');
  const [revision, setRevision] = useState(0);
  const { loading, data, error } = usePageResource(api, selectedProject ? `/changes?project=${encodeURIComponent(selectedProject)}` : '/changes', revision);
  const sampleProject = workspace?.template !== 'blank' && projects.some((item) => projectId(item) === '星火增长');
  const allChanges = data?.changes ?? [];
  const changes = filter ? allChanges.filter((entry) => entry.kind === filter) : allChanges;
  return (
    <>
      <PageHeader title="变更与回归" description="追溯发布记录、逐题复核结果，并用自己的问题核验答案。" actions={<>
        <Button onClick={() => navigate('changes', { archive: '1' })}><FileClock size={16} />历史评测</Button>
        <Button variant="primary" onClick={() => navigate('changes', { compare: 'generic', project: selectedProject })}><Scale size={16} />对比通用模型</Button>
      </>} />
      <div className="wf-inner">
        <div className="wf-toolbar">
          <Options value={selectedProject} onChange={(value) => navigate('changes', value ? { project: value } : { scope: 'workspace' })} label="筛选项目" options={[
            { value: '', label: '全部项目' }, ...projects.map((p) => ({ value: projectId(p), label: projectLabel(projects, projectId(p)) })),
          ]} />
          <Options value={filter} onChange={setFilter} label="筛选变更类型" options={[
            { value: '', label: '全部类型' }, ...Object.entries(types).map(([value, config]) => ({ value, label: config.label })),
          ]} />
          <span className="wf-filter-count">{changes.length} 条变更</span>
        </div>
        {loading ? <Loading /> : error ? <Notice actions={<Button onClick={() => setRevision((current) => current + 1)}>重试</Button>}>{error.message}</Notice> : changes.length ? (
          <div className="ui-card wf-table-wrap">
            <table className="wf-table">
              <thead><tr><th>变更</th><th>类型</th><th>适用范围</th><th>状态</th><th>提交 SHA</th><th>时间</th><th aria-label="查看详情" /></tr></thead>
              <tbody>{changes.map((change) => {
                const Icon = types[change.kind]?.icon ?? GitBranch;
                return (
                  <tr key={change.id} onClick={() => navigate('changes', { changeId: change.id })}>
                    <td><button type="button" className="wf-document-link" onClick={(event) => { event.stopPropagation(); navigate('changes', { changeId: change.id }); }}><span className="wf-file-icon"><Icon size={17} /></span><strong>{change.title}</strong></button></td>
                    <td><TypeTag kind={change.kind} /></td>
                    <td>{projectLabel(projects, change.scope?.project)} · {roleLabel(change.scope?.role)}</td>
                    <td><PhaseTag status={change.status} /></td>
                    <td className="wf-mono">{(change.mergeSha ?? change.proposalSha)?.slice(0, 7) ?? '—'}</td>
                    <td>{dateTime(change.created_at)}</td>
                    <td><ChevronRight size={15} className="wf-muted" /></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={<GitMerge size={24} />} title={allChanges.length ? '没有符合条件的变更' : '还没有变更记录'} description={allChanges.length ? '调整筛选条件可查看其他记录。' : '发布一份资料或运行学习周期后，真实的 Git 变更和校验结果会出现在这里。'} actions={
            allChanges.length ? <Button onClick={() => setFilter('')}>清除类型筛选</Button> : <>
              <Button onClick={() => navigate('knowledge')}>打开知识库<ArrowRight size={15} /></Button>
              {sampleProject ? <Button variant="primary" onClick={() => navigate('knowledge', { edit: 'revision', documentId: 'spark-subsidy-v2', sample: '1' })}>起草示例修订</Button> : null}
            </>
          } />
        )}
      </div>
    </>
  );
}

function ChangesRun({ api, runId, navigate, question }) {
  const record = useRun(api, runId);
  const changeId = record.run?.result?.changeIds?.[0];
  return (
    <>
      <PageHeader title="校验并发布" description="在当前工作区运行知识 CI，记录校验结论和提交。" actions={changeId ? <Button variant="primary" onClick={() => navigate('changes', { changeId, question })}>查看变更结果<ArrowRight size={16} /></Button> : null}>
        <Button variant="ghost" size="sm" className="wf-back" onClick={() => navigate('changes')}><ArrowLeft size={15} />返回变更列表</Button>
      </PageHeader>
      <div className="wf-inner"><RunDetail {...record} navigate={navigate} /></div>
    </>
  );
}

function ChangeSnapshot({ change, projects }) {
  const Icon = types[change.kind]?.icon ?? FileText;
  const shownDate = change.document?.valid_from;
  const status = change.status === 'merged' && shownDate > localDate() ? 'scheduled' : change.status;
  return (
    <section className="ui-card wf-change-hero">
      <div>
        <div className="wf-inline-meta"><Icon size={22} className="wf-muted" /><h2>{change.title}</h2><TypeTag kind={change.kind} /><PhaseTag status={status} /></div>
        <p>{projectLabel(projects, change.scope?.project)} · {roleLabel(change.scope?.role)}{change.description ? ` · ${change.description}` : ''}</p>
      </div>
      <dl className="wf-change-hero-meta">
        {shownDate ? <div><dt><CalendarDays size={17} />业务生效日</dt><dd>{shownDate}</dd></div> : null}
        {change.mergeSha ? <div><dt><Code2 size={17} />合并提交</dt><dd><CommitLabel sha={change.mergeSha} /></dd></div> : null}
        {change.created_at ? <div><dt><FileClock size={17} />{change.mergeSha ? '合入时间' : '记录时间'}</dt><dd>{dateTime(change.created_at)}</dd></div> : null}
      </dl>
    </section>
  );
}

function DiffView({ diff }) {
  if (!diff) return null;
  const files = diff.split(/(?=^diff --git )/m).filter((value) => value.trim());
  return (
    <div className="wf-diffs">
      {files.map((content, index) => {
        const lines = content.trimEnd().split('\n');
        const header = lines[0]?.split(' b/')[1] ?? lines[0];
        const openDefault = index === 0;
        return (
          <details className="ui-card wf-diff" key={`${index}-${header}`} open={openDefault || undefined}>
            <summary><ChevronDown size={16} /><FileText size={16} /><code>{header}</code></summary>
            <pre aria-label="Git 差异">{lines.map((line, lineIndex) => <span key={lineIndex} data-diff={line.startsWith('@@') ? 'section' : line.startsWith('+') && !line.startsWith('+++') ? 'add' : line.startsWith('-') && !line.startsWith('---') ? 'remove' : undefined}>{line || ' '}</span>)}</pre>
          </details>
        );
      })}
    </div>
  );
}

function CIOverview({ report, kind, setTab }) {
  if (!report) return null;
  const summary = report.summary;
  const impact = report.impact;
  const staticErrors = report.static_errors ?? report.lint?.errors ?? [];
  const confirmations = report.owner_confirmations ?? [];
  return (
    <aside className="ui-card wf-side-card wf-ci">
      <div className="wf-section-heading"><h2>CI 结果</h2><PhaseTag status={report.pass ? 'merged' : 'rejected'}>{report.pass ? '校验通过' : '校验未通过'}</PhaseTag></div>
      {summary ? (
        <dl className="wf-meta-list">
          <div><dt>基线通过</dt><dd>{summary.base_passed}/{summary.total_cases}</dd></div>
          <div><dt>提案通过</dt><dd>{summary.pr_passed}/{summary.total_cases}</dd></div>
          <div><dt>历史退化</dt><dd>{summary.regression_ids?.length ?? 0}</dd></div>
          <div><dt>越权命中</dt><dd>{summary.leak_ids?.length ?? 0}</dd></div>
          <div><dt>Token 倍率</dt><dd>{summary.token_ratio}× / {summary.max_token_multiplier}×</dd></div>
        </dl>
      ) : impact ? (
        <dl className="wf-meta-list">
          <div><dt>实际复核问题</dt><dd>{impact.reviewed_count}</dd></div>
          <div><dt>旧回答更新</dt><dd>{impact.updated?.length ?? 0}</dd></div>
          <div><dt>补上新依据</dt><dd>{impact.awakened?.length ?? 0}</dd></div>
          <div><dt>超预算未复核</dt><dd>{impact.overflow_likely_changed_ids?.length ?? 0}</dd></div>
        </dl>
      ) : kind === 'strategy' ? <p className="wf-muted">动态回归未执行。</p> : null}
      {report.reasons?.length ? <ul className="wf-ci-issues">{report.reasons.map((item) => <li key={item}>{reasons[item] ?? item}</li>)}</ul> : null}
      {staticErrors.length ? <ul className="wf-ci-issues">{staticErrors.map((error, index) => <li key={index}>{error.message ?? (typeof error === 'string' ? error : JSON.stringify(error))}</li>)}</ul> : null}
      {confirmations.length ? <ul className="wf-ci-issues">{confirmations.map((item, index) => <li key={index}>{(item.owners ?? []).join('、') || '资料负责人'}需确认{item.question ? ` · ${item.question}` : ''}</li>)}</ul> : null}
      <Button onClick={() => setTab('regression')}>查看逐题结果<ArrowRight size={15} /></Button>
    </aside>
  );
}

function KnowledgeImpact({ impact, onAsk }) {
  if (!impact) return null;
  const overflow = new Set(impact.overflow_likely_changed_ids ?? []);
  const rows = [
    ...(impact.updated ?? []).map((item) => ({ ...item, outcome: '已更新' })),
    ...(impact.awakened ?? []).map((item) => ({ ...item, outcome: '补上依据' })),
    ...(impact.preserved ?? []).map((item) => ({ ...item, outcome: (item.reviewed ?? item.rechecked) === true ? '复核后保留' : overflow.has(item.id) ? '超预算 · 未复核' : '未复核' })),
  ];
  return rows.length ? (
    <div className="ui-card wf-list">
      {rows.map((item, index) => (
        <details key={item.id ?? index} className="wf-case-row">
          <summary><span><strong>{item.question ?? item.id}</strong>{item.role ? <small>{roleLabel(item.role)}</small> : null}</span><Tag tone={item.outcome === '已更新' || item.outcome === '补上依据' ? 'success' : 'neutral'}>{item.outcome}</Tag><ChevronDown size={16} /></summary>
          <div className="wf-case-details">
            {item.old_answer ? <div><h4>之前的回答</h4><MarkdownBody>{item.old_answer}</MarkdownBody></div> : null}
            {item.new_answer ? <div><h4>复核回答</h4><MarkdownBody>{item.new_answer}</MarkdownBody></div> : null}
            {item.citations?.length ? <p className="wf-muted">引用 {item.citations.join('、')}</p> : null}
            {item.reason ?? item.summary ? <p className="wf-muted">{item.reason ?? item.summary}</p> : null}
            {item.question && onAsk ? <Button size="sm" onClick={() => onAsk(item.question)}>用此题比较<ArrowRight size={14} /></Button> : null}
          </div>
        </details>
      ))}
    </div>
  ) : <EmptyState icon={<ListChecks size={23} />} title="无待复核的历史问题" description="工作区有实际问答记录后，变更会复核可能受影响的问题。" />;
}

function RegressionCases({ change, onAsk }) {
  const report = change.report;
  const cases = change.cases?.length ? change.cases : report?.cases ?? [];
  if (report?.impact) return <KnowledgeImpact impact={report.impact} onAsk={onAsk} />;
  if (!cases.length) return <EmptyState icon={<ListChecks size={23} />} title={report?.static_errors?.length ? '动态回归未执行' : '暂无逐题结果'} description={report?.static_errors?.length ? '本次变更在静态校验阶段停止。' : undefined} />;
  return (
    <div className="ui-card wf-list">
      {cases.map((item) => (
        <details className="wf-case-row" key={item.id}>
          <summary>
            <span><strong>{item.question ?? item.id}</strong><small>{item.origin === 'seed' || !item.origin ? '基础用例' : '交互生成用例'}{item.as_of ? ` · ${item.as_of}` : ''}</small></span>
            {item.pr_passed != null ? <Tag tone={item.pr_passed ? 'success' : 'warning'}>{passText(item.pr_passed)}</Tag> : null}
            <ChevronDown size={16} />
          </summary>
          <div className="wf-case-details">
            <dl className="wf-meta-list">
              {item.base_passed != null ? <div><dt>基线</dt><dd>{passText(item.base_passed)} {item.base_state ? <PhaseTag status={item.base_state} /> : null}</dd></div> : null}
              {item.pr_passed != null ? <div><dt>提案</dt><dd>{passText(item.pr_passed)} {item.pr_state ? <PhaseTag status={item.pr_state} /> : null}</dd></div> : null}
              {item.base_citations?.length ? <div><dt>基线引用</dt><dd>{item.base_citations.join('、')}</dd></div> : null}
              {item.pr_citations?.length ? <div><dt>提案引用</dt><dd>{item.pr_citations.join('、')}</dd></div> : null}
              {item.expected_answer ? <div><dt>预期结论</dt><dd>{item.expected_answer}</dd></div> : null}
              {item.leaked ? <div><dt>权限校验</dt><dd><Tag tone="error">越权命中</Tag></dd></div> : null}
            </dl>
            {item.reason ? <p className="wf-muted">{item.reason}</p> : null}
            {item.question && onAsk ? <Button size="sm" onClick={() => onAsk(item.question)}>用此题比较<ArrowRight size={14} /></Button> : null}
          </div>
        </details>
      ))}
    </div>
  );
}

function ContentSection({ change, projects, setTab, navigate }) {
  const document = change.document;
  return (
    <section className={change.report ? 'wf-change-body-grid' : ''}>
      <div className="wf-change-content">
        <div className="ui-card wf-sha-row">
          <span><GitBranch size={16} />Git 基线<CommitLabel sha={change.baseSha} /></span>
          <span>提案<CommitLabel sha={change.proposalSha} /></span>
          <span>合并<CommitLabel sha={change.mergeSha} /></span>
        </div>
        {document ? (
          <article className="ui-card wf-paper">
            <div className="wf-section-heading"><div><h2>{titleOf(document)}</h2><p className="wf-muted">{projectLabel(projects, document.project)} · {document.owner || '—'}</p></div><FileText size={19} className="wf-muted" /></div>
            <MarkdownBody>{documentText(document)}</MarkdownBody>
            {document.supersedes?.length ? <div className="wf-reference-list"><h3>替代的历史文档</h3>{document.supersedes.map((id) => <button key={id} className="ui-link" type="button" onClick={() => navigate('knowledge', { documentId: id })}><FileText size={15} />{id}</button>)}</div> : null}
          </article>
        ) : null}
        <DiffView diff={change.diff} />
        {change.kind === 'revert' ? (
          <div className="ui-card wf-side-card">
            <h2>回退结果</h2>
            <dl className="wf-meta-list">
              <div><dt>重新打开的缺口</dt><dd>{change.reopenedGapIds?.join('、') || '无'}</dd></div>
              <div><dt>恢复的回归题</dt><dd>{change.restoredCaseIds?.join('、') || '无'}</dd></div>
            </dl>
          </div>
        ) : null}
      </div>
      <CIOverview report={change.report} kind={change.kind} setTab={setTab} />
    </section>
  );
}

function RevertDialog({ change, projects, api, onClose, onComplete }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());
  async function confirm(event) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      const result = await api(`/changes/${encodeURIComponent(change.id)}/revert`, { method: 'POST', body: { requestId } });
      onComplete(result);
    } catch (failure) {
      setError(failure.message);
      setPending(false);
    }
  }
  return (
    <dialog className="wf-dialog" aria-labelledby="revert-dialog-title" ref={(element) => { if (element && !element.open) element.showModal(); }} onCancel={(event) => { if (pending) event.preventDefault(); else onClose(); }}>
      <form onSubmit={confirm}>
        <h2 id="revert-dialog-title">回退此提交</h2>
        <p>提交新的 Git 回退记录，并同步相关的资料缺口和回归用例状态。</p>
        <dl className="wf-meta-list">
          <div><dt>变更</dt><dd>{change.title}</dd></div>
          <div><dt>范围</dt><dd>{projectLabel(projects, change.scope?.project)} · {roleLabel(change.scope?.role)}</dd></div>
          <div><dt>选定的合并提交</dt><dd><CommitLabel sha={change.mergeSha} /></dd></div>
        </dl>
        {error ? <Notice>{error}</Notice> : null}
        <div className="wf-dialog-actions"><Button disabled={pending} onClick={onClose}>取消</Button><Button variant="danger" type="submit" disabled={pending}>{pending ? '正在回退…' : '确认回退'}</Button></div>
      </form>
    </dialog>
  );
}

function useComparisonRecord(api, changeId, enabled = true) {
  const [newRecord, setNewRecord] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const path = changeId ? `/comparisons?changeId=${encodeURIComponent(changeId)}` : '/comparisons';
  const { data, loading, error } = usePageResource(api, enabled && !newRecord ? path : null, attempt);
  const result = newRecord ?? data?.comparison ?? null;
  return { result, setResult: setNewRecord, loading, error, empty: Boolean(data && !result), retry: () => setAttempt((count) => count + 1) };
}

function ChangeDetail({ api, workspace, member, project, asOf, change, params, navigate, onEvidence }) {
  const projects = workspace?.projects ?? [];
  const [showRevert, setShowRevert] = useState(false);
  const [reverted, setReverted] = useState(null);
  const [question, setQuestion] = useState(params.question);
  const canCompare = change.comparisonAvailable !== false && Boolean(change.baseSha && (change.mergeSha || change.proposalSha));
  const history = useComparisonRecord(api, change.id, canCompare);
  const { result, setResult } = history;
  const tab = !canCompare && params.tab === 'compare' ? 'content' : (params.tab ?? 'content');
  const setTab = (next) => navigate('changes', { changeId: change.id, tab: next });
  const onAsk = canCompare ? (text) => { setQuestion(text); setTab('compare'); } : undefined;
  const exportRecord = () => downloadRecord(`EvoHarness-${change.id}.json`, { change, comparison: result });
  const onResult = (record) => { setResult(record); setQuestion(undefined); };
  return (
    <>
      <PageHeader title="变更与回归" actions={<>
        <Button disabled={Boolean(history.loading || history.error)} onClick={exportRecord}><Download size={16} />导出核验记录</Button>
        {change.canRevert && !reverted ? <Button onClick={() => setShowRevert(true)}><RotateCcw size={16} />回退此提交</Button> : null}
        {canCompare && tab !== 'compare' ? <Button variant="primary" onClick={() => setTab('compare')}><Scale size={16} />在此版本提问</Button> : null}
      </>}>
        <Button variant="ghost" size="sm" className="wf-back" onClick={() => navigate('changes')}><ArrowLeft size={15} />返回变更列表</Button>
      </PageHeader>
      <div className="wf-inner">
        <ChangeSnapshot change={change} projects={projects} />
        {reverted ? (
          <Notice tone="success" title={`已回退 · ${reverted.mergeSha?.slice(0, 7) ?? ''}`} actions={<Button onClick={() => navigate('changes', { changeId: reverted.changeId, tab: 'compare', question: result?.question ?? question })}>在回退版本复查<ArrowRight size={15} /></Button>}>
            重新打开 {reverted.reopenedGapIds?.length ?? 0} 个资料缺口，恢复 {reverted.restoredCaseIds?.length ?? 0} 道回归题。
          </Notice>
        ) : null}
        <Tabs options={canCompare ? reviewTabs : reviewTabs.filter((item) => item.value !== 'compare')} value={tab} onChange={setTab} label="变更详情" />
        <div className="wf-tab-content">
          {tab !== 'compare' ? <ComparisonRecordStatus history={history} /> : null}
          {tab === 'content' ? <ContentSection change={change} projects={projects} setTab={setTab} navigate={navigate} /> : null}
          {tab === 'regression' ? <RegressionCases change={change} onAsk={onAsk} /> : null}
          {tab === 'feedback' ? <div className="ui-card wf-side-card"><SignalList signals={change.signals} navigate={navigate} onEvidence={onEvidence} members={workspace?.members} /></div> : null}
          {tab === 'compare' ? <Comparison api={api} change={change} member={member} project={project} projects={projects} asOf={asOf} initialQuestion={question} history={history} onResult={onResult} onEvidence={onEvidence} /> : null}
        </div>
      </div>
      {showRevert ? <RevertDialog change={change} projects={projects} api={api} onClose={() => setShowRevert(false)} onComplete={(response) => { setReverted(response); setShowRevert(false); }} /> : null}
    </>
  );
}

function GenericComparison({ api, workspace, member, project, asOf, projectParam, navigate, onEvidence }) {
  const history = useComparisonRecord(api);
  const { result, setResult } = history;
  return (
    <>
      <PageHeader title="用我的问题比较" description="用相同的回答模型比较普通问答与知序的完整工作流。" actions={result || history.loading || history.error ? <Button disabled={!result} onClick={() => downloadRecord('EvoHarness-模型对比.json', result)}><Download size={16} />导出核验记录</Button> : null}>
        <Button variant="ghost" size="sm" className="wf-back" onClick={() => navigate('changes')}><ArrowLeft size={15} />返回变更列表</Button>
      </PageHeader>
      <div className="wf-inner"><Comparison api={api} member={member} project={projectParam ?? project} projects={workspace?.projects ?? []} asOf={asOf} defaultMode="generic" history={history} onEvidence={onEvidence} onResult={setResult} /></div>
    </>
  );
}

function HistoricalEvaluation({ navigate }) {
  const wholeCorpus = pagingMetrics.r3c_semantic_and_sqlite.sqlite_e2e_30_summary.filter((config) => config.mode === 'sqlite_ask_k5_m2');
  const evaluationModes = { snippet: '摘要截断', fulltext: '读取全文', page_in_k5_m2: '按需展开 k5/m2', page_in_k8_m3: '按需展开 k8/m3', sqlite_ask_k5_m2: 'SQLite 检索与按需展开 k5/m2' };
  const sets = [
    { label: '固定候选阅读', scope: '126 题 · 候选文档来自 OpenSearch，比较读取方式。', values: pagingMetrics.r2_combined_126 },
    { label: '全库问答', scope: '30 题 · 在 51.2 万篇本地文档中检索并运行问答。', values: wholeCorpus },
  ];
  return (
    <>
      <PageHeader title="历史评测" description={`评测归档 · ${dateTime(pagingMetrics.generated_at)}`} actions={<Button onClick={() => downloadRecord('EvoHarness-历史评测.json', pagingMetrics)}><Download size={16} />下载评测归档</Button>}>
        <Button variant="ghost" size="sm" className="wf-back" onClick={() => navigate('changes')}><ArrowLeft size={15} />返回变更列表</Button>
      </PageHeader>
      <div className="wf-inner wf-history-sections">
        {sets.map((set) => (
          <section key={set.label} className="ui-card wf-side-card">
            <h2>{set.label}</h2><p className="wf-muted">{set.scope}</p>
            <div className="wf-table-wrap"><table className="wf-table">
              <thead><tr><th>评测配置</th><th>正确题数</th><th>正确且有依据</th><th>平均模型调用</th><th>平均 Tokens</th></tr></thead>
              <tbody>{set.values.map((item) => <tr key={item.mode}><td>{evaluationModes[item.mode] ?? item.mode}</td><td>{item.correct}</td><td>{item.resolved_and_grounded}</td><td>{item.avg_calls}</td><td>{item.avg_tokens}</td></tr>)}</tbody>
            </table></div>
          </section>
        ))}
      </div>
    </>
  );
}

export default function Changes(props) {
  const { api, route, navigate } = props;
  const params = route.params;
  const { loading, data, error } = usePageResource(api, params.changeId ? `/changes/${encodeURIComponent(params.changeId)}` : null);
  const change = data?.change ?? data;
  let body;
  if (params.changeId) {
    body = loading ? <Loading /> : error ? <Notice actions={<Button onClick={() => navigate('changes')}>返回变更列表</Button>}>{error.message}</Notice>
      : change ? <ChangeDetail key={change.id} {...props} change={change} params={params} /> : null;
  } else if (params.runId) {
    body = <ChangesRun api={api} runId={params.runId} navigate={navigate} question={params.question} />;
  } else if (params.compare === 'generic') {
    body = <GenericComparison {...props} projectParam={params.project} />;
  } else if (params.archive) {
    body = <HistoricalEvaluation navigate={navigate} />;
  } else {
    body = <ChangesList {...props} />;
  }
  return <div className="wf-page">{body}</div>;
}
