import { useRef, useState } from 'react';
import { CalendarDays, Code2, Copy, ExternalLink, FileText, GitBranch, Layers3, Play, UserRound } from 'lucide-react';
import { Button, Loading, Notice, Tag } from './ui.jsx';
import { localDate, MarkdownBody, Options, PhaseTag, projectId, projectLabel, roleLabel, shortSha, titleOf } from './workflow.jsx';

const sides = {
  versions: ['变更前', '变更后'],
  generic: ['通用模型', '知序 Agent'],
};

const quantityPattern = /(?:[￥¥$€£]\s*[0-9][0-9,，]*(?:\.[0-9]+)?|[0-9][0-9,，]*(?:\.[0-9]+)?\s*(?:工作日|个月|人民币|美元|欧元|港元|英镑|日元|平方米|平米|千米|公里|千克|公斤|毫升|元|%|％|小时|分钟|秒|天|日|周|月|晚|人|位|份|件|米|升|克|吨|[KMG]B\b))/gi;
const quantityKey = (value) => value.normalize('NFKC').toLowerCase().replace(/[\s,]/g, '');
const quantitiesIn = (answer) => new Set(Array.from((answer ?? '').matchAll(quantityPattern), ([value]) => quantityKey(value)));

function highlightQuantities(quantities) {
  return () => (tree) => {
    function visit(node) {
      if (!node.children) return;
      node.children = node.children.flatMap((child) => {
        if (child.type !== 'text') {
          visit(child);
          return child;
        }
        const parts = [];
        let cursor = 0;
        for (const match of child.value.matchAll(quantityPattern)) {
          if (!quantities.has(quantityKey(match[0]))) continue;
          if (match.index > cursor) parts.push({ type: 'text', value: child.value.slice(cursor, match.index) });
          parts.push({
            type: 'strong',
            data: { hProperties: { className: ['wf-quantity'] } },
            children: [{ type: 'text', value: match[0] }],
          });
          cursor = match.index + match[0].length;
        }
        if (!parts.length) return child;
        if (cursor < child.value.length) parts.push({ type: 'text', value: child.value.slice(cursor) });
        return parts;
      });
    }
    visit(tree);
  };
}

export function CommitLabel({ sha }) {
  const [copied, setCopied] = useState(false);
  if (!sha) return <span className="wf-muted">—</span>;
  async function copy() {
    try {
      await navigator.clipboard.writeText(sha);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return <button title={sha} type="button" className="wf-commit" onClick={copy} aria-label={copied ? '已复制提交编号' : `复制提交编号 ${sha}`}><code>{shortSha(sha)}</code><span>{copied ? '已复制' : <Copy size={15} aria-hidden="true" />}</span></button>;
}

function AnswerCard({ side, label, index, sha, mode, onEvidence, busy, uniqueQuantities }) {
  const version = side?.sha ?? sha;
  const documents = new Map((side?.documents ?? []).map((doc) => [doc.id, doc]));
  const citations = (side?.citations ?? []).map((citation) => {
    const id = typeof citation === 'string' ? citation : citation.id;
    return { id, document: documents.get(id) ?? (typeof citation === 'object' ? citation : null) };
  });
  const citationNumbers = new Map(citations.map(({ id }, number) => [id, number + 1]));
  const answer = side?.answer?.replace(/\[([^\]\n]+)\](?!\()/g, (match, id) => citationNumbers.has(id) ? `〔${citationNumbers.get(id)}〕` : match);
  const materialCount = side?.retrieved_doc_ids?.length ?? documents.size;
  const isGeneric = mode === 'generic' && index === 0;
  return (
    <article className="ui-card wf-answer">
      <header className="wf-answer-header">
        <span className={`wf-answer-label${index === 1 ? ' wf-answer-label--new' : ''}`}>{label}</span>
        {side?.state ? <PhaseTag status={side.state} /> : null}
        {version ? <span className="wf-version-text">版本 <CommitLabel sha={version} /></span> : null}
      </header>
      {side ? (
        <div className="wf-answer-body">
          <div><h3>回答</h3><MarkdownBody remarkPlugins={uniqueQuantities?.size ? [highlightQuantities(uniqueQuantities)] : undefined}>{answer}</MarkdownBody></div>
          <div>
            <h3>来源</h3>
            {citations.length ? <div className="wf-chips">{citations.map(({ id, document }, number) => (
              document ? <button key={id} className="wf-source" type="button" onClick={() => onEvidence?.({ document: { ...document, sha: version } })}><FileText size={16} /><span>{number + 1}. {titleOf(document)}</span><ExternalLink size={14} /></button> : <Tag key={id}>来源 {number + 1}</Tag>
            ))}</div> : <p className="wf-muted">{isGeneric ? '仅收到原问题' : '未引用团队资料'}</p>}
          </div>
          <footer className="wf-answer-footer">
            <span><Code2 size={16} />{side.tokens ?? '—'} Tokens</span>
            <span>{side.calls ?? '—'} 次模型调用</span>
            <span>{isGeneric ? '0' : materialCount} 份检索材料</span>
            {side.page_in_doc_ids?.length ? <span>{side.page_in_doc_ids.length} 份全文展开</span> : null}
          </footer>
        </div>
      ) : <div className="wf-answer-placeholder">{busy ? <Loading>等待真实回答…</Loading> : <p>运行对比后显示回答与来源。</p>}</div>}
    </article>
  );
}

export function ComparisonRecordStatus({ history, showEmpty = false }) {
  if (history.loading) return <Loading>正在读取核验记录…</Loading>;
  if (history.error) return <Notice title="无法读取核验记录" actions={<Button onClick={history.retry}>重试读取</Button>}>{history.error.message}</Notice>;
  if (showEmpty && history.empty) return <p className="wf-muted">暂无已保存的核验记录。</p>;
  return null;
}

export default function Comparison({ api, change, member, project, projects, asOf, initialQuestion, defaultMode, history, onResult, onEvidence }) {
  const [fields, setFields] = useState({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState({});
  const composing = useRef(false);
  const latestResult = history.result;
  const defaultProject = latestResult?.scope ? (latestResult.scope.project ?? '') : (change?.scope?.project ?? project ?? '');
  const queryDate = asOf || localDate();
  const defaultDate = change?.document?.valid_from > queryDate ? change.document.valid_from : queryDate;
  const mode = fields.mode ?? latestResult?.mode ?? (change?.baseSha && defaultMode !== 'generic' ? 'versions' : 'generic');
  const question = fields.question ?? initialQuestion ?? latestResult?.question ?? '';
  const activeProject = fields.project ?? defaultProject;
  const date = fields.date ?? latestResult?.asOf ?? defaultDate;
  const result = results[mode] ?? (latestResult?.mode === mode ? latestResult : null);
  const showAnswers = result || pending || !(history.loading || history.error);
  const generic = mode === 'generic';
  const labels = sides[mode];
  const leftQuantities = !generic && result ? quantitiesIn(result.left?.answer) : null;
  const rightQuantities = !generic && result ? quantitiesIn(result.right?.answer) : null;
  const leftHighlights = leftQuantities && new Set([...leftQuantities].filter((value) => !rightQuantities.has(value)));
  const rightHighlights = rightQuantities && new Set([...rightQuantities].filter((value) => !leftQuantities.has(value)));
  const proposed = change?.mergeSha ?? change?.proposalSha;
  const model = result?.model?.label ?? result?.model?.name ?? result?.model?.id ?? result?.model;
  const update = (field, value) => setFields((current) => ({ ...current, [field]: value }));
  async function run(event) {
    event.preventDefault();
    if (!question.trim() || !date || pending || composing.current) return;
    setFields({ mode, question, project: activeProject, date });
    setPending(true);
    setError('');
    try {
      const data = await api('/comparisons', {
        method: 'POST',
        body: { changeId: change?.id ?? null, question, project: activeProject || null, asOf: date, mode },
      });
      const record = { ...data, mode };
      setResults((current) => ({ ...current, [mode]: record }));
      onResult(record);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="wf-comparison">
      <div className="wf-comparison-top">
        <div className="wf-segmented" role="group" aria-label="对比方式">
          <button type="button" aria-pressed={!generic} disabled={!change?.baseSha || !proposed || pending} onClick={() => { setError(''); update('mode', 'versions'); }}>版本对比</button>
          <button type="button" aria-pressed={generic} disabled={pending} onClick={() => { setError(''); update('mode', 'generic'); }}>通用模型对比</button>
        </div>
        <div className="wf-compare-context">
          <span><UserRound size={15} />{roleLabel(member?.role)}</span>
          <label><Layers3 size={15} aria-hidden="true" /><Options label="对比项目" value={activeProject} onChange={(value) => update('project', value)} disabled={pending} options={[
            { value: '', label: '通用资料' }, ...projects.map((item) => ({ value: projectId(item), label: projectLabel(projects, projectId(item)) })),
          ]} /></label>
          <label><CalendarDays size={15} aria-hidden="true" /><input className="ui-input" type="date" value={date} disabled={pending} onChange={(event) => update('date', event.target.value)} aria-label="对比的规则查询日期" required /></label>
        </div>
      </div>
      <form className="wf-comparison-form" onSubmit={run}>
        <input className="ui-input" aria-label="用我的问题比较" autoFocus value={question} onChange={(event) => update('question', event.target.value)} onCompositionStart={() => { composing.current = true; update('question', question); }} onCompositionEnd={() => { composing.current = false; }} placeholder="输入你想用两个答案核对的问题…" required />
        <Button variant="primary" type="submit" size="lg" disabled={pending || !question.trim() || !date}><Play size={17} />{pending ? '对比运行中…' : '运行对比'}</Button>
      </form>
      {error ? <Notice title="对比未完成">{error}</Notice> : null}
      <ComparisonRecordStatus history={history} showEmpty={!pending} />
      {result ? (
        <div className="wf-compare-result-meta">
          <span><strong>{pending ? '上次核验' : '核验问题'}</strong> {result.question}</span>
          <span>{result.asOf}</span>
          {typeof model === 'string' ? <span>{model}</span> : null}
          {result.model?.temperature != null ? <span>温度 {result.model.temperature}</span> : null}
          {result.id ? <span className="wf-mono">{result.id}</span> : null}
        </div>
      ) : null}
      {showAnswers ? <div className="wf-answer-grid" aria-busy={pending}>
        <AnswerCard side={result?.left} label={labels[0]} mode={mode} index={0} sha={generic ? null : change?.baseSha} onEvidence={onEvidence} busy={pending} uniqueQuantities={leftHighlights} />
        <AnswerCard side={result?.right} label={labels[1]} mode={mode} index={1} sha={proposed} onEvidence={onEvidence} busy={pending} uniqueQuantities={rightHighlights} />
      </div> : null}
      {result?.changes?.files?.length ? <details className="ui-card wf-comparison-changes"><summary>对照版本之间的文件变更</summary><ul>{result.changes.files.map((file) => <li key={file.path}><code>{file.path}</code></li>)}</ul></details> : null}
      {result && !generic ? <p className="wf-compare-footnote"><GitBranch size={15} />两侧使用相同的原问题、项目、角色和规则查询日期。</p> : null}
    </section>
  );
}
