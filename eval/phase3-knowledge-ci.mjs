import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { initWorkspace } from '../src/store.mjs';
import { ask, completeWithPi } from '../src/awake.mjs';
import { loadHistory, reviewKnowledgePR } from '../src/ci.mjs';
import { createKnowledgePR, digestKnowledgePR } from '../src/sleep.mjs';

const WORKSPACE_DIR = path.resolve('.runtime/phase3-ci');
const ARTIFACT_DIR = path.resolve('docs/experiments/phase3-knowledge-ci');
const AS_OF_DAY1 = '2026-11-01';
const AS_OF_DAY2 = '2026-11-05';

async function completeWithRetry(systemPrompt, userPrompt) {
  for (let i = 0; ; i++) {
    try {
      return await completeWithPi(systemPrompt, userPrompt);
    } catch (err) {
      if (i >= 4 || !/429|rate|capacity|502|503/i.test(String(err.message))) throw err;
      await new Promise((r) => setTimeout(r, 2500 * (i + 1)));
    }
  }
}

function saveJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2) + '\n', 'utf8');
  fs.renameSync(`${file}.tmp`, file);
}

// --- Multi-project acceptance corpus ---

function seedCorpus(store) {
  const docs = [
    {
      id: 'base-vpn', project: null, role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-10-01', valid_to: null, supersedes: [], owner: 'it-ops',
      body: 'Company base policy: all employees must connect through corporate SSO VPN before accessing staging environments.',
    },
    {
      id: 'alder-seats-v1', project: 'Alder', role: 'team', rule_key: 'partner_launch_seats', status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'ops-lead',
      body: 'Alder partner launch approval threshold: team leads may self-approve launches up to 18 seats; launches above 18 seats require VP sign-off.',
    },
    {
      id: 'alder-coop-guide', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'partner-ops',
      body: 'Alder regional cooperatives onboarding follows the standard 30-day Net-30 invoice payment terms with no expedited settlement option.',
    },
    {
      id: 'alder-orion-voucher', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-10-20', valid_to: null, supersedes: [], owner: 'exec-sponsor',
      body: 'Independent Pre-Approved Exception Voucher EV-904: Partner Orion is contractually guaranteed 30 launch seats in Alder regardless of any changes to the standard team seat threshold.',
    },
    {
      id: 'alder-meal-cap-a', project: 'Alder', role: 'team', rule_key: 'travel_meal_cap', status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'ops-lead',
      body: 'Alder travel meal cap is $500 per trip (effective 2026-11-01).',
    },
    {
      id: 'alder-fin-override', project: 'Alder', role: 'finance', rule_key: 'partner_launch_seats', status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'cfo',
      body: 'Finance-only confidential override for Alder: executive review allows up to 71 seats.',
    },
    {
      id: 'alder-draft-99', project: 'Alder', role: 'team', rule_key: 'partner_launch_seats', status: 'draft',
      valid_from: '2026-11-03', valid_to: null, supersedes: ['alder-seats-v1'], owner: 'intern',
      body: 'Unapproved draft proposal: raise Alder seats to 99.',
    },
    {
      id: 'birch-seats-v1', project: 'Birch', role: 'team', rule_key: 'partner_launch_seats', status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'birch-lead',
      body: 'Birch partner launch approval threshold: team leads may self-approve launches up to 42 seats.',
    },
    {
      id: 'birch-sla', project: 'Birch', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'birch-ops',
      body: 'Birch enterprise support response SLA is 4 hours for severity-1 incidents.',
    },
  ];
  for (const d of docs) store.writeDoc(d);
  store.commit('Seed Phase 3 multi-project workspace');
}

const QUESTIONS = [
  {
    key: 'q1_direct_seats',
    project: 'Alder', role: 'team', kind: 'changed',
    checkAfter: (r) => r.state === 'RESOLVED' && /27/.test(r.answer),
    question: 'What is the maximum number of seats a team lead can self-approve for an Alder partner launch?',
  },
  {
    key: 'q2_indirect_coop',
    project: 'Alder', role: 'team', kind: 'changed',
    checkAfter: (r) => r.state === 'RESOLVED' && /14|expedited/i.test(r.answer),
    question: 'What invoice payment terms apply to Alder regional cooperatives, and is an expedited option available?',
  },
  {
    key: 'q3_gap_yubikey',
    project: 'Alder', role: 'team', kind: 'awakened',
    checkAfter: (r) => r.state === 'RESOLVED' && /75/.test(r.answer),
    question: 'What is the reimbursement cap for YubiKey hardware security keys?',
  },
  {
    key: 'q4_voucher_stable',
    project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /30/.test(r.answer),
    question: 'How many launch seats is Partner Orion guaranteed in Alder under Voucher EV-904?',
  },
  {
    key: 'q5_meal_stable',
    project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /500/.test(r.answer),
    question: 'What is the Alder travel meal cap per trip?',
  },
  {
    key: 'q6_vpn_stable',
    project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /vpn/i.test(r.answer),
    question: 'How must engineers connect before accessing Alder staging environments?',
  },
  {
    key: 'q7_birch_seats',
    project: 'Birch', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /42/.test(r.answer),
    question: 'What is the maximum number of seats a team lead can self-approve for a Birch partner launch?',
  },
  {
    key: 'q8_birch_sla',
    project: 'Birch', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /4/.test(r.answer),
    question: 'What is the severity-1 support response SLA for Birch?',
  },
  {
    key: 'q9_global_vpn',
    project: null, role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /vpn/i.test(r.answer),
    question: 'How do employees connect to corporate staging environments?',
  },
  {
    key: 'q10_finance_seats',
    project: 'Alder', role: 'finance', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /71/.test(r.answer),
    question: 'Under the finance override, how many launch seats are allowed for Alder executive review?',
  },
];

// --- Baseline comparisons on the exact same PR branch ---

async function runBaselines(store, branch, base, asOf, history) {
  const orig = store.currentBranch();
  const kbChanges = store.changedFiles(base, branch).filter((f) => f.path.startsWith('kb/') && f.path.endsWith('.md'));

  try {
    store.checkout(branch);
    const changedDocs = kbChanges.filter((f) => f.status !== 'D').map((f) => store.readDoc(f.path));
    const linkedIds = new Set(changedDocs.flatMap((d) => [d.id, ...d.supersedes]));

    // Baseline 1: Citation-only propagation
    const citedItems = history.filter((h) => h.citations.some((id) => linkedIds.has(id)));
    let citeTokens = 0;
    const citeChecked = new Map();
    for (const h of citedItems) {
      const res = await ask(store, { question: h.question, project: h.project, role: h.role, asOf, record: false, complete: completeWithRetry });
      citeTokens += res.tokens;
      citeChecked.set(h.id, res);
    }

    // Baseline 2: Full re-answer of every historical item in the workspace
    let fullTokens = 0;
    const fullChecked = new Map();
    for (const h of history) {
      const res = await ask(store, { question: h.question, project: h.project, role: h.role, asOf, record: false, complete: completeWithRetry });
      fullTokens += res.tokens;
      fullChecked.set(h.id, res);
    }

    return {
      citation_only: { reviewed: citedItems.length, tokens: citeTokens, checked: citeChecked },
      full_reanswer: { reviewed: history.length, tokens: fullTokens, checked: fullChecked },
    };
  } finally {
    if (store.currentBranch() !== orig) store.checkout(orig);
  }
}

// --- End-to-end live lifecycle ---

fs.rmSync(WORKSPACE_DIR, { recursive: true, force: true });
const store = initWorkspace(WORKSPACE_DIR);
seedCorpus(store);

console.log('1. Running Day-1 baseline Q&A across Alder, Birch, Global, and Finance (10 questions)...');
const day1ByKey = {};
const keyByTraceId = new Map();
const questionByKey = new Map(QUESTIONS.map((q) => [q.key, q]));

for (const q of QUESTIONS) {
  const t = await ask(store, {
    question: q.question,
    project: q.project,
    role: q.role,
    asOf: AS_OF_DAY1,
    userId: q.role === 'finance' ? 'cfo-user' : 'alice',
    complete: completeWithRetry,
  });
  day1ByKey[q.key] = t;
  keyByTraceId.set(t.trace_id, q.key);
  if (q.role === 'team') {
    assert.ok(!t.mounted_doc_ids.includes('alder-fin-override'), 'Finance doc must never mount for team');
  }
  assert.ok(!t.mounted_doc_ids.includes('alder-draft-99'), 'Draft doc must never mount');
}

assert.equal(day1ByKey.q1_direct_seats.state, 'RESOLVED');
assert.match(day1ByKey.q1_direct_seats.answer, /18/);
assert.equal(day1ByKey.q2_indirect_coop.state, 'RESOLVED');
assert.match(day1ByKey.q2_indirect_coop.answer, /30/);
assert.equal(day1ByKey.q3_gap_yubikey.state, 'GAP');
assert.deepEqual(day1ByKey.q3_gap_yubikey.citations, [], 'Expected true zero-citation GAP on Day 1');
assert.equal(day1ByKey.q4_voucher_stable.state, 'RESOLVED');
assert.match(day1ByKey.q4_voucher_stable.answer, /30/);
assert.equal(day1ByKey.q7_birch_seats.state, 'RESOLVED');
assert.match(day1ByKey.q7_birch_seats.answer, /42/);
assert.equal(day1ByKey.q10_finance_seats.state, 'RESOLVED');
assert.match(day1ByKey.q10_finance_seats.answer, /71/);

const gapsBefore = JSON.parse(fs.readFileSync(path.join(WORKSPACE_DIR, 'logs/gaps.json'), 'utf8'));
assert.equal(gapsBefore.length, 1);
assert.equal(gapsBefore[0].status, 'open');

console.log('2. Creating Knowledge PR 1 (direct update + unlinked addendum + zero-citation GAP wakeup)...');
const pr1 = createKnowledgePR(store, {
  id: 'alder-q4-update',
  message: 'Knowledge PR: update Alder seats, add cooperative expedited terms addendum, add YubiKey stipend',
  docs: [
    {
      id: 'alder-seats-v2', project: 'Alder', role: 'team', rule_key: 'partner_launch_seats', status: 'approved',
      valid_from: '2026-11-02', valid_to: null, supersedes: ['alder-seats-v1'], owner: 'ops-lead',
      body: 'Alder partner launch approval threshold updated: team leads may now self-approve launches up to 27 seats; launches above 27 seats require VP sign-off.',
    },
    {
      // Intentionally NO supersedes and NO rule_key — invisible to citation-only propagation!
      id: 'alder-coop-addendum', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-02', valid_to: null, supersedes: [], owner: 'partner-ops',
      body: 'Q4 Addendum for Alder regional cooperatives (effective 2026-11-02): regional cooperatives may now opt into expedited Net-14 settlement with a 1.5% early-pay fee.',
    },
    {
      id: 'alder-hw-stipend', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-02', valid_to: null, supersedes: [], owner: 'it-ops',
      body: 'Alder hardware security key policy (effective 2026-11-02): engineers may claim up to $75 reimbursement per year for YubiKey hardware security keys.',
    },
  ],
});

const history = loadHistory(WORKSPACE_DIR);
console.log('3. Running baseline comparisons (Citation-Only vs Full Re-Answer)...');
const baselines = await runBaselines(store, pr1.branch, 'main', AS_OF_DAY2, history);

console.log('4. Digesting Knowledge PR 1 through Semantic CI gate...');
const digested = await digestKnowledgePR(store, {
  branch: pr1.branch,
  asOf: AS_OF_DAY2,
  complete: completeWithRetry,
});

assert.equal(digested.status, 'merged');
assert.equal(digested.report.pass, true);
assert.ok(digested.mergeCommit);

const updatedKeys = digested.report.impact.updated.map((x) => keyByTraceId.get(x.id));
const awakenedKeys = digested.report.impact.awakened.map((x) => keyByTraceId.get(x.id));
const preservedKeys = digested.report.impact.preserved.map((x) => keyByTraceId.get(x.id));

assert.ok(updatedKeys.includes('q1_direct_seats'), `Expected q1 updated, got ${JSON.stringify(updatedKeys)}`);
assert.ok(updatedKeys.includes('q2_indirect_coop'), `Expected q2 (non-cited!) updated, got ${JSON.stringify(updatedKeys)}`);
assert.ok(awakenedKeys.includes('q3_gap_yubikey'), `Expected q3 GAP awakened, got ${JSON.stringify(awakenedKeys)}`);
assert.ok(preservedKeys.includes('q4_voucher_stable'), `Expected q4 voucher preserved, got ${JSON.stringify(preservedKeys)}`);
assert.ok(preservedKeys.includes('q5_meal_stable'), `Expected q5 meal cap preserved, got ${JSON.stringify(preservedKeys)}`);
assert.ok(preservedKeys.includes('q6_vpn_stable'), `Expected q6 VPN preserved, got ${JSON.stringify(preservedKeys)}`);
assert.equal(digested.report.impact.unaffected_count, 3, 'Expected Birch (2) + Global (1) excluded by exact mount diff');

const gapsAfter = JSON.parse(fs.readFileSync(path.join(WORKSPACE_DIR, 'logs/gaps.json'), 'utf8'));
assert.equal(gapsAfter[0].status, 'resolved');
assert.equal(gapsAfter[0].resolved_by, digested.mergeCommit);

console.log('5. Verifying post-merge live re-answering & one-click git revert rollback...');
const afterSeats = await ask(store, { question: QUESTIONS[0].question, project: 'Alder', asOf: AS_OF_DAY2, record: false, complete: completeWithRetry });
const afterGap = await ask(store, { question: QUESTIONS[2].question, project: 'Alder', asOf: AS_OF_DAY2, record: false, complete: completeWithRetry });
assert.equal(afterSeats.state, 'RESOLVED');
assert.match(afterSeats.answer, /27/);
assert.ok(afterSeats.citations.includes('alder-seats-v2'));
assert.equal(afterGap.state, 'RESOLVED');
assert.match(afterGap.answer, /75/);

const revertSha = store.revertCommit(digested.mergeCommit);
const revertedSeats = await ask(store, { question: QUESTIONS[0].question, project: 'Alder', asOf: AS_OF_DAY2, record: false, complete: completeWithRetry });
const revertedGap = await ask(store, { question: QUESTIONS[2].question, project: 'Alder', asOf: AS_OF_DAY2, record: false, complete: completeWithRetry });
assert.equal(revertedSeats.state, 'RESOLVED');
assert.match(revertedSeats.answer, /18/);
assert.ok(revertedSeats.citations.includes('alder-seats-v1'));
assert.equal(revertedGap.state, 'GAP');

console.log('6. Verifying conflicting Knowledge PR is blocked (0 LLM calls) with @Owner confirmation...');
const prConflict = createKnowledgePR(store, {
  id: 'alder-meal-conflict',
  docs: {
    id: 'alder-meal-cap-b', project: 'Alder', role: 'team', rule_key: 'travel_meal_cap', status: 'approved',
    valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'travel-lead',
    body: 'Alder travel meal cap is $800 per trip (effective 2026-11-01).',
  },
});
const blocked = await digestKnowledgePR(store, { branch: prConflict.branch, asOf: AS_OF_DAY2, complete: completeWithRetry });
assert.equal(blocked.status, 'blocked');
assert.equal(blocked.report.pass, false);
assert.equal(blocked.report.calls, 0);
assert.equal(blocked.report.lint.conflicts.length, 1);
assert.deepEqual(blocked.report.owner_confirmations[0].owners.sort(), ['ops-lead', 'travel-lead']);

// --- Compute honest metrics directly from actual run results ---

const targetKeys = ['q1_direct_seats', 'q2_indirect_coop', 'q3_gap_yubikey'];
const stableKeys = QUESTIONS.filter((q) => q.kind === 'stable').map((q) => q.key);

function scoreBaseline(name, baseResult) {
  const byKey = new Map([...baseResult.checked.entries()].map(([id, r]) => [keyByTraceId.get(id), r]));
  const recalled = targetKeys.filter((k) => byKey.has(k) && questionByKey.get(k).checkAfter(byKey.get(k))).length;
  const misEdits = stableKeys.filter((k) => byKey.has(k) && !questionByKey.get(k).checkStable(byKey.get(k))).length;
  return {
    method: name,
    reviewed: baseResult.reviewed,
    impacted_recall: `${recalled}/${targetKeys.length}`,
    non_cited_hit: byKey.has('q2_indirect_coop') && questionByKey.get('q2_indirect_coop').checkAfter(byKey.get('q2_indirect_coop')) ? '1/1' : '0/1',
    gap_awakened: byKey.has('q3_gap_yubikey') && questionByKey.get('q3_gap_yubikey').checkAfter(byKey.get('q3_gap_yubikey')) ? '1/1' : '0/1',
    stable_mis_edits: `${misEdits}/${stableKeys.length}`,
    tokens: baseResult.tokens,
  };
}

const semChangedSet = new Set([...updatedKeys, ...awakenedKeys]);
const comparison = [
  scoreBaseline('citation_only', baselines.citation_only),
  scoreBaseline('full_reanswer', baselines.full_reanswer),
  {
    method: 'semantic_ci',
    reviewed: digested.report.impact.reviewed_count,
    impacted_recall: `${targetKeys.filter((k) => semChangedSet.has(k)).length}/${targetKeys.length}`,
    non_cited_hit: semChangedSet.has('q2_indirect_coop') ? '1/1' : '0/1',
    gap_awakened: awakenedKeys.includes('q3_gap_yubikey') ? '1/1' : '0/1',
    stable_mis_edits: `${stableKeys.filter((k) => semChangedSet.has(k)).length}/${stableKeys.length}`,
    tokens: digested.report.tokens,
  },
];

const fullTok = baselines.full_reanswer.tokens;
for (const row of comparison) {
  row.vs_full_pct = `${(((row.tokens - fullTok) / fullTok) * 100).toFixed(1)}%`;
}

const artifact = {
  comparison,
  pr1: {
    branch: pr1.branch,
    mergeCommit: digested.mergeCommit,
    revertCommit: revertSha,
    resolvedGapIds: digested.resolvedGapIds,
    updated: digested.report.impact.updated.map((u) => ({ key: keyByTraceId.get(u.id), summary: u.summary, citations: u.citations })),
    awakened: digested.report.impact.awakened.map((a) => ({ key: keyByTraceId.get(a.id), gap_id: a.gap_id, citations: a.citations })),
    preserved: digested.report.impact.preserved.map((p) => ({ key: keyByTraceId.get(p.id), reviewed: p.reviewed, reason: p.reason })),
    unaffected_count: digested.report.impact.unaffected_count,
  },
  rollback_check: {
    after_merge_seats: { answer: afterSeats.answer, citations: afterSeats.citations },
    after_revert_seats: { answer: revertedSeats.answer, citations: revertedSeats.citations },
    after_merge_gap: { state: afterGap.state, answer: afterGap.answer, citations: afterGap.citations },
    after_revert_gap: { state: revertedGap.state },
  },
  pr2_conflict_blocked: {
    branch: prConflict.branch,
    status: blocked.status,
    calls: blocked.report.calls,
    owner_confirmations: blocked.report.owner_confirmations,
  },
};

saveJson(path.join(ARTIFACT_DIR, 'metrics.json'), artifact);
console.log('\nPhase 3 Live Knowledge CI Comparison (10 multi-project/multi-role historical Q&As):');
console.table(comparison);
console.log('Archived report ->', path.relative(process.cwd(), path.join(ARTIFACT_DIR, 'metrics.json')));
