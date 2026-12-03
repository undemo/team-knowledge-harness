import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Loading } from '../ui';

const ROW_H = 40;
const LANE_X = [18, 35, 52];
const CORNER_R = 7;
const DAY_MS = 86_400_000;
const COLUMNS = [
  ['分支', 66, 58, 100],
  ['类型', 102, 92, 148],
  ['演进过程与说明', 360, 180, 620],
  ['来源', 74, 60, 140],
  ['改动', 72, 60, 120],
  ['时间', 72, 60, 120],
  ['版本', 72, 64, 110],
];

export const CHANGE_KINDS = {
  knowledge: '文档更新',
  strategy: '规则整理',
  verifier: '校验题库',
  revert: '撤销变更',
};

export const draftRowId = (draft) => `draft:${draft.id}`;
const isBlocked = (change) => !change.mergeSha && ['blocked', 'rejected'].includes(change.status);
export const changeType = (change) => isBlocked(change) ? '校验拦截' : CHANGE_KINDS[change.kind];
const isMergePair = (change) => ['knowledge', 'strategy'].includes(change.kind) &&
  change.mergeSha && change.proposalSha && change.mergeSha !== change.proposalSha;
export function changeTitle(change) {
  const prefix = `合入${CHANGE_KINDS[change.kind]}`;
  return isMergePair(change) && !change.title.startsWith(prefix) ? `${prefix}：${change.title}` : change.title;
}
const center = (index) => index * ROW_H + ROW_H / 2;

function versionRows(changes, drafts, headSha, kindFilter) {
  const entries = kindFilter ? changes.filter((c) => c.kind === kindFilter) : [...changes, ...drafts];
  const draftEntries = new Set(drafts);
  return entries.toSorted((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).flatMap((item) => {
    const draft = draftEntries.has(item);
    const pairId = draft ? draftRowId(item) : item.id;
    const blocked = isBlocked(item);
    const branchRef = item.branch?.split('-')[0] ?? (item.kind === 'strategy' ? 'pr/harness' : 'pr/kb');
    const sha = item.mergeSha || item.proposalSha;
    const head = Boolean(sha && sha === headSha);
    const common = { item, pairId, key: pairId, author: draft ? item.createdBy : item.author };

    if (draft || blocked) {
      const tone = draft ? 'draft' : 'blocked';
      return [{
        ...common, title: item.title, type: draft ? '待审草案' : '校验拦截', tone, node: tone,
        sha: item.proposalSha, ref: draft ? 'pr/draft' : branchRef, side: !kindFilter, indent: !draft,
      }];
    }

    const paired = isMergePair(item);
    const node = paired ? (head ? 'head-merge' : 'merge') : item.kind === 'revert' ? 'revert' : 'commit';
    const trunk = {
      ...common, title: changeTitle(item), type: CHANGE_KINDS[item.kind],
      tone: item.kind, node, sha, ref: head ? 'main' : null,
    };
    if (!paired) return [trunk];
    return [trunk, {
      ...common, key: `${pairId}:proposal`, title: item.proposalSummary || item.title,
      type: '分支提案', node: 'branch', tone: item.kind, sha: item.proposalSha,
      ref: branchRef, side: !kindFilter, indent: true, proposal: true,
    }];
  });
}

function railTopology(rows) {
  const trunk = [];
  const bySha = new Map();
  rows.forEach((row, index) => {
    if (row.side) return;
    trunk.push(index);
    if (row.sha) bySha.set(row.sha, index);
  });

  const lanes = rows.map(() => 0);
  const end = [-1, -1];
  let nextTrunk = 0;
  let tail = trunk.at(-1);
  const paths = rows.flatMap((row, index) => {
    if (!row.side) {
      nextTrunk += 1;
      return [];
    }
    const dashed = row.node !== 'branch';
    const merge = dashed ? index : index - 1;
    const base = bySha.get(row.item.baseSha) ?? trunk[nextTrunk] ?? rows.length - 0.5;
    tail = Math.max(tail ?? base, base);
    const start = Math.min(merge, base);
    const finish = Math.max(index, base);
    const track = end[0] <= start ? 0 : end[1] <= start ? 1 : Number(end[1] < end[0]);
    end[track] = Math.max(end[track], finish);
    const lane = track + 1;
    lanes[index] = lane;

    const x = LANE_X[lane];
    const main = LANE_X[0];
    const y = center(index);
    const parentY = center(base);
    const r = CORNER_R;
    const direction = Math.sign(parentY - y);
    const sweep = direction > 0 ? 1 : 0;
    const mid = (y + parentY) / 2;
    const mergeY = center(merge);
    const departure = dashed ? `M ${x} ${y}`
      : `M ${main} ${mergeY} H ${x - r} A ${r} ${r} 0 0 1 ${x} ${mergeY + r} V ${y}`;
    const arrival = dashed && base === index + 1
      ? `V ${mid - 3} C ${x} ${parentY - r} ${main} ${mid + r} ${main} ${parentY}`
      : `V ${parentY - direction * r} A ${r} ${r} 0 0 ${sweep} ${x - r} ${parentY} H ${main}`;
    const d = `${departure} ${arrival}`;
    return [{ d, dashed, lane, tone: row.tone, pairId: row.pairId }];
  });

  return { lanes, paths, start: trunk[0] ?? 0, tail };
}

function RailNode({ node }) {
  if (node === 'head-merge' || node === 'merge') {
    return <>
      {node === 'head-merge' ? <circle r="10" fill="var(--vg-head-glow)" /> : null}
      <circle r="5.2" fill="currentColor" stroke="var(--bg-surface)" strokeWidth="4" paintOrder="stroke" />
      <circle r="2" className="vb-vg-knockout" />
    </>;
  }
  if (node === 'commit') {
    return <circle r="3.4" fill="var(--vg-main)" stroke="var(--bg-surface)" strokeWidth="4" paintOrder="stroke" />;
  }
  const radius = node === 'revert' ? 5 : 4.4;
  return <>
    <circle r={radius + 2.8} className="vb-vg-knockout" />
    <circle r={radius} fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeDasharray={node === 'draft' ? '2.4 2' : undefined} />
    {node === 'blocked' ? <path d="M-2.4 2.4 2.4-2.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /> : null}
    {node === 'revert' ? <circle r="1.9" fill="currentColor" /> : null}
  </>;
}

function Rails({ rows, topology, focused }) {
  const maskId = useId();
  const { lanes, paths, start, tail } = topology;
  const height = rows.length * ROW_H;
  const outerPaths = paths.filter((path) => path.lane === 2);
  return (
    <svg className="vb-vg-rails" width="58" height={height} aria-hidden="true" data-focusing={Boolean(focused)}>
      {outerPaths.length ? (
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="58" height={height}>
          <rect width="58" height={height} fill="white" />
          {outerPaths.map((path) => <path key={path.pairId} d={path.d} fill="none" stroke="black" strokeWidth="4.5" />)}
        </mask>
      ) : null}
      {tail > start ? (
        <path d={`M ${LANE_X[0]} ${center(start)} V ${center(tail)}`} className="vb-vg-rail vb-vg-trunk" />
      ) : null}
      {paths.toSorted((a, b) => Number(a.pairId === focused) - Number(b.pairId === focused)).map((path) => (
        <path key={path.pairId} d={path.d} className="vb-vg-rail" data-tone={path.tone}
          data-focused={path.pairId === focused} strokeDasharray={path.dashed ? '3.2 2.8' : undefined}
          mask={path.lane === 1 && outerPaths.length ? `url(#${maskId})` : undefined} />
      ))}
      {rows.map((row, index) => (
        <g key={row.key} className="vb-vg-node" data-tone={row.node === 'head-merge' ? 'head' : row.tone}
          data-focused={row.pairId === focused} transform={`translate(${LANE_X[lanes[index]]}, ${center(index)})`}>
          <RailNode node={row.node} />
        </g>
      ))}
    </svg>
  );
}

function relativeTime(value, now) {
  const date = new Date(value);
  const minutes = Math.max(0, Math.floor((now - date) / 60_000));
  const full = date.toLocaleString('zh-CN');
  if (minutes < 60) return [minutes ? `${minutes} 分钟前` : '刚刚', full];
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return ['昨天', full];
  if (minutes < 1440) return [`${Math.floor(minutes / 60)} 小时前`, full];
  const days = Math.floor((now - date) / DAY_MS);
  const monthDay = [date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
  return [days < 7 ? `${days} 天前` : monthDay, full];
}

function GraphRow({ row, selected, focused, onHover, onToggle, now }) {
  const [time, fullTime] = relativeTime(row.item.created_at, now);
  const stats = row.item.diffStats;
  return (
    <div className="vb-vg-row" role="row" data-selected={selected} data-focused={focused} data-node={row.node}
      onPointerEnter={onHover} onClick={onToggle}>
      <div role="cell" />
      <div role="cell"><span className="vb-vg-type" data-tone={row.tone}>{row.type}</span></div>
      <div role="cell">
        <button type="button" className="vb-vg-title" aria-expanded={selected} title={row.title}>
          {row.indent ? <span className="vb-vg-arrow" aria-hidden="true">↳</span> : null}
          {row.ref ? <code className="vb-vg-ref" data-ref={row.ref} title={row.item.branch || undefined}>{row.ref}</code> : null}
          <span className="vb-vg-ellipsis">{row.title}</span>
          {row.item.revertedBy && !row.proposal ? <span className="vb-vg-reverted">已撤销</span> : null}
        </button>
      </div>
      <div role="cell" className="vb-vg-ellipsis" title={row.author}>{row.author || '—'}</div>
      <div role="cell" className="vb-vg-number vb-vg-stats">
        {stats ? <>
          {stats.additions > 0 ? <span className="vb-vg-add">+{stats.additions}</span> : null}
          {stats.deletions > 0 ? <span className="vb-vg-del">−{stats.deletions}</span> : null}
        </> : '—'}
      </div>
      <div role="cell" className="vb-vg-number" title={fullTime}><time dateTime={row.item.created_at}>{time}</time></div>
      <div role="cell" className="vb-vg-number vb-mono" title={row.sha}>{row.sha?.slice(0, 7) || '—'}</div>
    </div>
  );
}

export default function VersionGraph({ changes, drafts, headSha, loading, selectedId, onSelect, expanded }) {
  const [kindFilter, setKindFilter] = useState('');
  const [showDrafts, setShowDrafts] = useState(true);
  const [hovered, setHovered] = useState(null);
  const [widths, setWidths] = useState({});
  const [scrolled, setScrolled] = useState(false);
  const scroll = useRef(null);
  const drag = useRef(null);
  const tableId = useId();
  const selectedKind = changes.find((change) => change.id === selectedId)?.kind;
  const filter = selectedKind && selectedKind !== kindFilter ? '' : kindFilter;
  const rows = useMemo(() => versionRows(changes, showDrafts ? drafts : [], headSha, filter), [changes, drafts, headSha, filter, showDrafts]);
  const topology = useMemo(() => railTopology(rows), [rows]);
  const selected = rows.find((row) => row.pairId === selectedId);
  const focused = rows.some((row) => row.pairId === hovered) ? hovered : selected?.pairId;
  const minWidth = COLUMNS.reduce((sum, [, width], i) => sum + (widths[i] ?? width), 0);
  const grid = COLUMNS.map(([, width], i) => i === 2 && widths[i] == null ? `minmax(${width}px, 1fr)` : `${widths[i] ?? width}px`).join(' ');
  const now = Date.now();

  useEffect(() => {
    if (!selected) return;
    const viewport = scroll.current;
    const row = viewport.querySelector('.vb-vg-row[data-selected="true"]');
    const header = viewport.querySelector('.vb-vg-header').offsetHeight;
    const top = header + rows.indexOf(selected) * ROW_H;
    const bottom = top + (row.nextElementSibling?.dataset.selected === 'true' ? 2 : 1) * ROW_H;
    if (top < viewport.scrollTop + header) viewport.scrollTop = top - header;
    else if (bottom > viewport.scrollTop + viewport.clientHeight) viewport.scrollTop = bottom - viewport.clientHeight;
  }, [rows, selected]);

  function resize(event, index) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const [, , min, max] = COLUMNS[index];
    const width = Math.min(max, Math.max(min, drag.current.width + event.clientX - drag.current.x));
    setWidths((current) => ({ ...current, [index]: width }));
  }

  return (
    <>
      <div className="vb-vg-filters">
        <div className="vb-vg-filter-group" role="group" aria-label="变更类型">
          {Object.entries({ '': '全部变更', ...CHANGE_KINDS }).map(([kind, label]) => (
            <button key={kind} type="button" aria-pressed={filter === kind} onClick={() => {
              setKindFilter(kind);
              setHovered(null);
              if (kind && selectedKind !== kind) onSelect(null);
            }}>{label}</button>
          ))}
        </div>
        <div className="vb-vg-controls">
          <button type="button" role="switch" aria-checked={showDrafts} aria-controls={tableId} onClick={() => {
            if (showDrafts && selected?.node === 'draft') onSelect(null);
            setShowDrafts(!showDrafts);
            setHovered(null);
          }}>显示待审分支 <span aria-hidden="true" /></button>
          <span>共 {rows.length} 条</span>
        </div>
      </div>
      <section className="vb-vg-card" aria-label="版本演进图谱" data-expanded={expanded}>
        <header className="vb-vg-card-head">
          <strong>版本演进图谱</strong>
          <small>悬停联动分支路径 · 表头分隔线可拖宽</small>
        </header>
        <div className="vb-vg-scroll" ref={scroll} onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}>
          <div role="table" aria-label="版本演进图谱" id={tableId} style={{ '--vg-grid': grid, '--vg-row-h': `${ROW_H}px`, minWidth }}>
            <div className="vb-vg-header" role="row">
              {COLUMNS.map(([label], index) => (
                <div key={label} role="columnheader">
                  {label}
                  <span className="vb-vg-resizer" title={`拖动调整「${label}」列宽（双击复原）`}
                    onDoubleClick={() => setWidths((current) => ({ ...current, [index]: undefined }))}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      const handle = event.currentTarget;
                      drag.current = { x: event.clientX, width: handle.parentElement.getBoundingClientRect().width };
                      handle.setPointerCapture(event.pointerId);
                    }}
                    onPointerMove={(event) => resize(event, index)} />
                </div>
              ))}
            </div>
            <div className="vb-vg-rows" role="rowgroup" onPointerLeave={() => setHovered(null)}>
              {rows.map((row) => <GraphRow key={row.key} row={row} now={now}
                selected={row.pairId === selectedId} focused={row.pairId === focused}
                onHover={(event) => { if (event.pointerType !== 'touch') setHovered(row.pairId); }}
                onToggle={() => onSelect(row.pairId === selectedId ? null : row.pairId)} />)}
              {rows.length ? <Rails rows={rows} topology={topology} focused={focused} /> : null}
            </div>
          </div>
        </div>
        {!rows.length ? <div className="vb-vg-empty">{loading ? <Loading>读取变更历史…</Loading> : '暂无变更记录。'}</div> : null}
        <footer className="vb-vg-footer">
          <span>{expanded ? '再点同行、点「× 收起」或按 Esc 关闭' : '点击记录展开审计详情与 Diff'}</span>
          {scrolled ? <button type="button" onClick={() => scroll.current.scrollTo({ top: 0 })}>↑ 回到最新</button>
            : <span>{expanded ? '已展开详情' : '全览态'}</span>}
        </footer>
      </section>
    </>
  );
}
