import { queryTerms } from './awake.mjs';
import { bucketOf } from './signals.mjs';

const unitNames = new Map([
  ['hour', '小时'], ['hours', '小时'], ['day', '天'], ['days', '天'],
  ['yuan', '元'], ['cny', '元'], ['rmb', '元'], ['percent', '%'],
  ['time', '次'], ['times', '次'], ['device', '台'], ['devices', '台'],
]);
const quantities = /([+-]?\d+(?:,\d{3})*(?:\.\d+)?)\s*(万|千)?\s*(小时|hours?\b|天|days?\b|元|yuan\b|cny\b|rmb\b|%|percent\b|次|times?\b|台|devices?\b)/gi;

function measures(answer, citations = []) {
  const unmarked = citations.reduce((text, id) => text.replaceAll(`[${id}]`, ''), answer)
    .normalize('NFKC').replace(/[*`_]/g, '');
  const units = new Map();
  for (const [, literal, scale, label] of unmarked.matchAll(quantities)) {
    const unit = unitNames.get(label.toLowerCase()) ?? label;
    const value = Number(literal.replaceAll(',', '')) * ({ 万: 10_000, 千: 1_000 }[scale] ?? 1);
    if (!units.has(unit)) units.set(unit, new Set());
    units.get(unit).add(value);
  }
  return units;
}

const sentenceSegmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' });

export function summarizeDivergenceDocument(body) {
  const statements = body.split('\n').filter((line) => !/^\s*#/.test(line))
    .flatMap((line) => Array.from(sentenceSegmenter.segment(line), ({ segment }) => segment.trim()))
    .filter(Boolean);
  const numeric = statements.filter((text) => measures(text).size);
  const excerpt = numeric.length ? numeric.slice(0, 3).join(' ') : statements[0] ?? body.trim();
  return excerpt.length > 600 ? `${excerpt.slice(0, 600)}…` : excerpt;
}

function jaccard(left, right) {
  const shared = [...left].filter((term) => right.has(term)).length;
  return shared / (left.size + right.size - shared || 1);
}

export function detectDivergences(traces) {
  const buckets = Object.groupBy(traces.filter((trace) => trace.citations?.length && trace.answer), bucketOf);
  const result = [];
  for (const [bucket, entries] of Object.entries(buckets)) {
    const rows = entries.map((trace) => ({ trace, terms: new Set(queryTerms(trace.question)),
      ids: [...new Set(trace.citations)].sort(), numbers: measures(trace.answer, trace.citations) }));
    const groups = new Map();
    for (const [i, first] of rows.entries()) {
      if (!first.numbers.size) continue;
      for (let j = i + 1; j < rows.length; j++) {
        const second = rows[j];
        if (!second.numbers.size || first.ids.some((id) => second.ids.includes(id))) continue;
        const similarity = jaccard(first.terms, second.terms);
        if (similarity < 0.5) continue;
        const [left, right] = first.ids.join('\0') < second.ids.join('\0') ? [first, second] : [second, first];
        const differences = [...left.numbers].flatMap(([unit, values]) => {
          const other = right.numbers.get(unit);
          if (!other || (values.size === other.size && [...values].every((value) => other.has(value)))) return [];
          return [{ unit, left: [...values].sort((a, b) => a - b), right: [...other].sort((a, b) => a - b) }];
        }).sort((a, b) => a.unit.localeCompare(b.unit));
        if (!differences.length) continue;
        const key = JSON.stringify([left.ids, right.ids, differences]);
        if (!groups.has(key)) {
          groups.set(key, { bucket, project: left.trace.project ?? null, role: left.trace.role ?? 'team',
            conflictDocIds: [...left.ids, ...right.ids].sort(), differences, pairs: [] });
        }
        groups.get(key).pairs.push({ similarity, left: left.trace, right: right.trace });
      }
    }
    result.push(...groups.values());
  }
  return result;
}
