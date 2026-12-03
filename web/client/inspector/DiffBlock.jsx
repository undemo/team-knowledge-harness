import { useState } from 'react';

function DiffFile({ block, initiallyOpen }) {
  const [open, setOpen] = useState(initiallyOpen);
  const lines = block.replace(/\n+$/, '').split('\n');
  const fileName = lines[0].split(' b/')[1] ?? lines[0];
  const firstHunk = lines.findIndex((line) => line.startsWith('@@ '));
  const body = lines.filter((line, index) => (firstHunk !== -1 && index >= firstHunk) ||
    !/^(diff --git |index |--- |\+\+\+ )/.test(line));
  const additions = body.filter((line) => line.startsWith('+')).length;
  const deletions = body.filter((line) => line.startsWith('-')).length;

  return (
    <div className="vb-diff-file">
      <button type="button" className="vb-diff-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="vb-diff-path" title={fileName}><span aria-hidden="true">{open ? '▾' : '▸'}</span> {fileName}</span>
        <span className="vb-diff-stats">
          <span style={{ color: 'var(--sig-fact)' }}>+{additions}</span>{' '}
          <span style={{ color: 'var(--sig-danger)' }}>-{deletions}</span>
        </span>
        <span className="vb-diff-toggle">{open ? '收起文件' : '展开文件'}</span>
      </button>
      {open && (
        <pre className="vb-diff-lines">
          {body.map((line, i) => {
            const type = line.startsWith('+') ? 'add'
              : line.startsWith('-') ? 'del'
                : line.startsWith('@@') ? 'hunk' : '';
            return <div className={type ? `vb-diff-line vb-diff-line--${type}` : 'vb-diff-line'} key={i}>{line || ' '}</div>;
          })}
        </pre>
      )}
    </div>
  );
}

export default function DiffBlock({ diff, emptyText = '当前范围无可见文件差异' }) {
  if (!diff || !diff.trim()) {
    return (
      <div className="vb-mono" style={{ fontSize: '11.5px', color: 'var(--ink-muted)', padding: '6px 2px' }}>
        {emptyText}
      </div>
    );
  }

  const blocks = diff.split(/(?=^diff --git )/m).filter((b) => b.trim());

  return (
    <div>
      {blocks.map((block, index) => (
        <DiffFile key={`${index}-${block.split('\n', 1)[0]}`} block={block} initiallyOpen={blocks.length <= 2 || index === 0} />
      ))}
    </div>
  );
}
