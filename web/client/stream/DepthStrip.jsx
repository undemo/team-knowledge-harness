const compactChars = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export default function DepthStrip({ doc, compact = false, onSelectDoc }) {
  const { id, path, title = id, shownChars, totalChars, pageIn, triggers = [] } = doc;
  const hasCounts = Number.isFinite(shownChars) && Number.isFinite(totalChars);
  const ratio = hasCounts && totalChars > 0 ? shownChars / totalChars * 100 : null;
  const fillClass = doc.full
    ? 'vb-depth-fill vb-depth-fill--full'
    : doc.truncated
      ? 'vb-depth-fill vb-depth-fill--truncated'
      : 'vb-depth-fill';
  const bar = ratio == null ? null : (
    <span className="vb-depth-bar" aria-hidden="true">
      <span className={fillClass} style={{ width: `${ratio}%` }} />
    </span>
  );

  function selectDoc() {
    onSelectDoc?.({ docId: id, path, title, terms: pageIn ? undefined : triggers, tail: compact });
  }

  if (compact) {
    const status = pageIn ? 'PAGE-IN 全文' : '截断预览';
    const showRatio = !pageIn && hasCounts;
    const ratioLabel = showRatio
      ? ` ${compactChars.format(shownChars).toLowerCase()}/${compactChars.format(totalChars).toLowerCase()}`
      : '';
    const triggerLabel = triggers.length ? `触发词 ${triggers.join('、')}` : '';
    const countLabel = showRatio ? ` ${shownChars.toLocaleString()}/${totalChars.toLocaleString()} 字符` : '';
    const tooltip = [title, `${status}${countLabel}`, triggerLabel].filter(Boolean).join(' · ');
    return (
      <button type="button" className={`vb-depth-chip${pageIn ? ' vb-depth-chip--page-in' : ''}`} title={tooltip} onClick={selectDoc}>
        <span className="vb-depth-chip-title">{title}</span>
        {pageIn ? null : bar}
        <span>{status}{ratioLabel}</span>
        {triggerLabel ? <span className="vb-depth-chip-triggers">{triggerLabel}</span> : null}
      </button>
    );
  }

  return (
    <div className="vb-depth-row">
      <button
        type="button"
        className="vb-doc-link"
        onClick={selectDoc}
      >
        {id}
      </button>
      {bar}
      {hasCounts ? (
        <span className="vb-mono" style={{ color: 'var(--ink-muted)', fontSize: '11px' }}>
          {shownChars.toLocaleString()}/{totalChars.toLocaleString()}c{ratio == null ? '' : ` (${Math.round(ratio)}%)`}
        </span>
      ) : null}
      {doc.truncated ? (
        <span className="vb-badge vb-badge--guard">截断预览</span>
      ) : (
        <span className="vb-badge">{doc.full ? '全文' : '未展开'}</span>
      )}
      {triggers.length ? (
        <span className="vb-badge vb-badge--evolve" title="命中深尾风险触发词">
          triggers: {triggers.slice(0, 4).join(', ')}
        </span>
      ) : null}
    </div>
  );
}
