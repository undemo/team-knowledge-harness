export const isIsoDate = (s) =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

export function resolveMountedDocs(candidates, asOf) {
  const active = candidates.filter(
    (d) => d.status === 'approved' && d.valid_from <= asOf && (!d.valid_to || asOf <= d.valid_to)
  );

  const activeById = new Map(active.map((d) => [d.id, d]));
  const superseded = new Set();
  for (const d of active) {
    for (const targetId of d.supersedes) {
      const target = activeById.get(targetId);
      if (target && target.id !== d.id && d.layerRank >= target.layerRank) superseded.add(targetId);
    }
  }
  const live = active.filter((d) => !superseded.has(d.id));

  const docs = live.filter((d) => !d.rule_key);
  const conflicts = [];
  const groups = Object.groupBy(live.filter((d) => d.rule_key), (d) => d.rule_key);

  for (const [rule_key, group] of Object.entries(groups)) {
    const maxRank = Math.max(...group.map((d) => d.layerRank));
    const top = group.filter((d) => d.layerRank === maxRank);
    const maxDate = top.reduce((a, b) => (b.valid_from > a ? b.valid_from : a), top[0].valid_from);
    const winners = top.filter((d) => d.valid_from === maxDate);

    for (const d of group) if (!winners.includes(d)) superseded.add(d.id);
    docs.push(...winners);
    if (winners.length > 1) {
      conflicts.push({
        rule_key,
        layer: winners[0].layer,
        valid_from: maxDate,
        doc_ids: winners.map((d) => d.id).sort(),
      });
    }
  }

  docs.sort(
    (a, b) => b.layerRank - a.layerRank || b.valid_from.localeCompare(a.valid_from) || a.id.localeCompare(b.id)
  );
  return { docs, conflicts, superseded: [...superseded].sort() };
}
