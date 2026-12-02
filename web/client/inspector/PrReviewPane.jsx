import { useEffect, useRef, useState } from 'react';
import { Check, Copy, GitPullRequest } from 'lucide-react';
import { Loading, Notice } from '../ui';

const kinds = { conflict: '冲突裁决', revision: '成员修订', pushback: 'PUSHBACK 异议' };

export function useReviewQueue(api, asOf, count, version) {
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    if (!count) return;
    const controller = new AbortController();
    const save = (result) => {
      if (!controller.signal.aborted) setLoaded({ api, asOf, version, ...result });
    };
    api(`/documents?${new URLSearchParams({ asOf })}`, { signal: controller.signal })
      .then(save, (error) => save({ error }));
    return () => controller.abort();
  }, [api, asOf, count, version]);
  if (count === 0) return { drafts: [], documents: [], version };
  if (loaded?.api === api && loaded.asOf === asOf && loaded.version === version) return loaded;
  return { loading: true };
}

function reviewSummary(draft, workspace) {
  const link = new URL(window.location.pathname, window.location.origin);
  link.searchParams.set('workspace', workspace.id);
  link.hash = 'review';
  const owners = [...new Set(draft.supersedesDocs.map((doc) => doc.owner))];
  return [
    `## ${draft.title}`,
    `提交人：${draft.createdBy} · ${draft.document.project || '通用规范'} / ${draft.document.role}`,
    `请 ${owners.map((owner) => `@${owner}`).join('、') || '工作区维护者'} 核实。`,
    ...draft.supersedesDocs.map((doc) => `- ${doc.title}（${doc.id}） · @${doc.owner} · ${doc.valid_from} 生效`),
    `业务说明：${draft.note || '未附说明'}`,
    `[打开${workspace.name}的待审 PR](${link})`,
  ].join('\n');
}

function ReviewCard({ draft, documents, workspace, api, onOpenEditor, onSelectDoc, onRefresh }) {
  const [confirmReject, setConfirmReject] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const conflict = draft.kind === 'conflict';
  const sources = draft.conflictDocIds.map((id) => documents.find((d) => d.id === id)).filter(Boolean);

  function decide(choice) {
    const doc = sources[choice === 'A' ? 0 : 1];
    const fusion = choice === '融合';
    const bodyOf = (source) => source.body.replace(/^#\s+.+\n+/, '');
    const sourceRef = (source) => `${source.title}（${source.id}，${source.owner}，${source.valid_from} 生效）`;
    onOpenEditor({ draft, decision: {
      title: fusion ? draft.title : `${doc.title}（裁决版）`,
      body: fusion ? sources.map((s) => `## ${s.title}\n\n${bodyOf(s)}`).join('\n\n') : bodyOf(doc),
      owner: fusion ? workspace.member.name : doc.owner,
      source: fusion ? sources.map(sourceRef).join('、') : `采纳 ${choice} · ${sourceRef(doc)}`,
      fusion,
    } });
  }

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(reviewSummary(draft, workspace));
      setError('');
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch { setError('无法复制，请允许浏览器写入剪贴板后重试。'); }
  }

  async function reject() {
    setRejecting(true);
    setError('');
    try {
      await api(`/drafts/${encodeURIComponent(draft.id)}/reject`, { method: 'POST', body: {} });
      onRefresh();
    } catch (err) {
      setError(err.message);
      setRejecting(false);
    }
  }

  return (
    <article className="vb-section-card vb-review-card">
      <header className="vb-section-head"><span className="vb-badge vb-badge--guard">{kinds[draft.kind]}</span>
        <span>{draft.document.project || '通用规范'} · {draft.document.role}</span></header>
      <div className="vb-section-body">
        <h3>{draft.title}</h3>
        <p className="vb-section-note">提交人 · {draft.createdBy}</p>
        {draft.supersedesDocs.map((doc) => {
          const index = draft.conflictDocIds.indexOf(doc.id);
          return <button type="button" key={doc.id} className="vb-review-source" onClick={() => onSelectDoc({ docId: doc.id })}>
            <strong>{index >= 0 ? `${String.fromCharCode(65 + index)} · ` : ''}{doc.title}</strong>
            <span>Owner · {doc.owner}　{doc.valid_from} 生效</span>
          </button>;
        })}
        {draft.note ? <p className="vb-review-note">{draft.note}</p> : null}
        <div className="vb-review-actions">
          {draft.canPublish && (conflict ? sources.length >= 2 && ['A', 'B', '融合'].map((choice) => (
            <button key={choice} type="button" className="vb-chip-btn vb-chip-btn--fact" onClick={() => decide(choice)}>
              {choice === '融合' ? '融合修订' : `采纳 ${choice}`}
            </button>
          )) : <button type="button" className="vb-chip-btn vb-chip-btn--fact" onClick={() => onOpenEditor({ draft })}>核实并发布</button>)}
          <button type="button" className="vb-chip-btn" onClick={copySummary}>
            {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? '已复制' : '复制 @Owner 裁决单'}
          </button>
          {draft.canPublish && !confirmReject ? <button type="button" className="vb-chip-btn" onClick={() => setConfirmReject(true)}>驳回</button> : null}
        </div>
        {confirmReject ? <div className="vb-review-actions">
          <span>驳回这份草案并清理其分支？</span>
          <button type="button" className="vb-chip-btn vb-chip-btn--danger" disabled={rejecting} onClick={reject}>确认驳回</button>
          <button type="button" className="vb-chip-btn" disabled={rejecting} onClick={() => setConfirmReject(false)}>取消</button>
        </div> : null}
        {error ? <span className="vb-case-error" role="alert">{error}</span> : null}
      </div>
    </article>
  );
}

export default function PrReviewPane({ queue, ...props }) {
  return <section className="vb-pane-scroll" aria-label="待审 PR 裁决台">
    {queue.loading ? <Loading>读取待审 PR…</Loading> : queue.error ? (
      <Notice title="无法读取待审 PR" actions={<button className="vb-chip-btn" onClick={props.onRefresh}>重试</button>}>{queue.error.message}</Notice>
    ) : queue.drafts.length ? queue.drafts.map((draft) => (
      <ReviewCard key={draft.id} draft={draft} documents={queue.documents} {...props} />
    )) : <p className="vb-review-empty"><GitPullRequest size={16} /> 当前没有待审 PR</p>}
  </section>;
}
