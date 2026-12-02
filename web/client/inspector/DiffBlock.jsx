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
      {blocks.map((block, idx) => {
        const lines = block.trimEnd().split('\n');
        const fileName = lines[0]?.split(' b/')[1] ?? lines[0];
        const bodyLines = lines.filter(
          (l) => !l.startsWith('diff --git ') && !l.startsWith('index ') && !l.startsWith('--- ') && !l.startsWith('+++ ')
        );
        return (
          <div className="vb-diff-file" key={`${idx}-${fileName}`}>
            <div className="vb-diff-head">{fileName}</div>
            <pre className="vb-diff-lines">
              {bodyLines.map((line, i) => {
                const cls = line.startsWith('+')
                  ? 'vb-diff-line vb-diff-line--add'
                  : line.startsWith('-')
                    ? 'vb-diff-line vb-diff-line--del'
                    : line.startsWith('@@')
                      ? 'vb-diff-line vb-diff-line--hunk'
                      : 'vb-diff-line';
                return (
                  <div className={cls} key={i}>
                    {line || ' '}
                  </div>
                );
              })}
            </pre>
          </div>
        );
      })}
    </div>
  );
}
