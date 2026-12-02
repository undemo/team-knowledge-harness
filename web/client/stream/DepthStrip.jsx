export default function DepthStrip({ doc, onSelectDoc }) {
  const total = Math.max(1, doc.totalChars || 1);
  const shown = Math.min(total, doc.shownChars || 0);
  const ratio = Math.round((shown / total) * 100);
  const fillClass = doc.fullText
    ? 'vb-depth-fill vb-depth-fill--full'
    : doc.truncated
      ? 'vb-depth-fill vb-depth-fill--truncated'
      : 'vb-depth-fill';

  return (
    <div className="vb-depth-row">
      <button
        type="button"
        className="vb-doc-link"
        onClick={() => onSelectDoc?.({ docId: doc.docId, path: doc.path, title: doc.title })}
      >
        {doc.docId}
      </button>
      <div className="vb-depth-bar" title={`展示 ${shown} / ${total} 字符 (${ratio}%)`}>
        <div className={fillClass} style={{ width: `${Math.max(6, ratio)}%` }} />
      </div>
      <span className="vb-mono" style={{ color: 'var(--ink-muted)', fontSize: '11px' }}>
        {shown.toLocaleString()}/{total.toLocaleString()}c ({ratio}%)
      </span>
      {doc.fullText ? (
        <span className="vb-badge vb-badge--evolve">PAGE-IN 全文</span>
      ) : doc.truncated ? (
        <span className="vb-badge vb-badge--guard">截断预览</span>
      ) : (
        <span className="vb-badge">完整短文</span>
      )}
      {doc.matchedTriggers?.length ? (
        <span className="vb-badge vb-badge--evolve" title="命中深尾风险触发词">
          triggers: {doc.matchedTriggers.slice(0, 4).join(', ')}
        </span>
      ) : null}
    </div>
  );
}
