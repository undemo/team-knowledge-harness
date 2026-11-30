import fs from 'node:fs';
import path from 'node:path';
import { completeWithPi } from './awake.mjs';
import { reviewKnowledgePR } from './ci.mjs';

function resolveGaps(root, gapIds, mergeCommit) {
  const targets = new Set(gapIds.filter(Boolean));
  const file = path.join(root, 'logs/gaps.json');
  if (!targets.size || !fs.existsSync(file)) return [];

  const gaps = JSON.parse(fs.readFileSync(file, 'utf8'));
  const resolved = [];
  const now = new Date().toISOString();

  for (const g of gaps) {
    if (g.status === 'open' && targets.has(g.gap_id)) {
      g.status = 'resolved';
      g.resolved_by = mergeCommit;
      g.resolved_at = now;
      resolved.push(g.gap_id);
    }
  }

  if (resolved.length) fs.writeFileSync(file, JSON.stringify(gaps, null, 2) + '\n', 'utf8');
  return resolved;
}

// --- Stage 1: Knowledge PR creation & gated digestion ---

export function createKnowledgePR(store, {
  id,
  docs,
  message,
  base = 'main',
}) {
  const list = Array.isArray(docs) ? docs : [docs];
  const branch = id.startsWith('pr/kb-') ? id : `pr/kb-${id}`;
  const orig = store.currentBranch();

  try {
    store.createBranch(branch, base);
    const paths = list.map((d) => store.writeDoc(d));
    store.commit(message || `Knowledge PR: ${id}`);
    return { branch, base, paths };
  } finally {
    if (store.currentBranch() !== orig) store.checkout(orig);
  }
}

export async function digestKnowledgePR(store, {
  branch,
  base = 'main',
  asOf = new Date().toISOString().slice(0, 10),
  complete = completeWithPi,
  deleteOnMerge = true,
}) {
  const report = await reviewKnowledgePR(store, { branch, base, asOf, complete });
  if (!report.pass) {
    return { status: 'blocked', branch, mergeCommit: null, resolvedGapIds: [], report };
  }

  const mergeCommit = store.mergeBranch(branch, base);
  if (deleteOnMerge) store.deleteBranch(branch);
  const resolvedGapIds = resolveGaps(
    store.root,
    report.impact.awakened.map((a) => a.gap_id),
    mergeCommit
  );

  return { status: 'merged', branch, mergeCommit, resolvedGapIds, report };
}
