import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { initWorkspace } from '../src/store.mjs';
import { ask, completeWithPi } from '../src/awake.mjs';
import { loadHistory } from '../src/ci.mjs';
import { createKnowledgePR, digestKnowledgePR, revertCommitWithLedger } from '../src/sleep.mjs';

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

// --- Multi-project acceptance corpus (including >2,800-char handbook for tail-diff & page-in) ---

function makeHandbook(escalationMinutes) {
  return [
    '# Alder Operations Handbook (v1)',
    'Index (see below for full rules and exceptions): Section 1 Deploy Freeze; Section 2 Log Retention; Section 3 Postmortem SLA; Section 4 Backup Cadence; Section 5 On-Call Handoff; Section 6 Sandbox Expiry; Section 7 Severity-2 Escalation Policy.',
    '',
    '## Section 1: Production Deploy Freeze',
    'Standard release governance requires all Alder engineering squads to halt non-emergency production deployments every Friday after 14:00 UTC until Monday 08:00 UTC. Automated CI pipelines enforce a soft gate during this window, and any emergency hotfix requires written approval from the VP of Engineering recorded in the release ticket before the deploy token is issued.',
    '',
    '## Section 2: Application Log Retention',
    'All Alder production microservices emit structured JSON telemetry into the centralized observability cluster. Application audit logs are retained for 90 days in hot searchable storage for active troubleshooting and compliance inspection, followed by encrypted cold archival in immutable object buckets for an additional 12 months before scheduled cryptographic purge.',
    '',
    '## Section 3: Incident Postmortem SLA',
    'Whenever a customer-facing severity-1 outage occurs on Alder infrastructure, the incident commander must facilitate a blameless root-cause review with all participating on-call engineers. The finalized severity-1 incident postmortem document, including timeline, contributing factors, and tracked remediation owners, must be published within 48 hours of service restoration.',
    '',
    '## Section 4: Database Backup Cadence',
    'Primary Alder PostgreSQL clusters maintain continuous WAL streaming for point-in-time recovery alongside scheduled full snapshots. Automated encrypted full database snapshots run daily at 02:00 UTC and are replicated to a secondary disaster-recovery region within 30 minutes, with automated restore drills executed on the first Wednesday of each month.',
    '',
    '## Section 5: Weekly On-Call Handoff',
    'Primary and secondary Alder SRE rotations operate on a seven-day cadence to keep incident response sustainable across time zones. Scheduled on-call rotation handoffs occur every Monday at 09:00 UTC via the #alder-ops channel, where the outgoing responder summarizes open alerts, active maintenance windows, and pending customer tickets for the incoming engineer.',
    '',
    '## Section 6: Developer Sandbox Expiry',
    'Engineers may provision isolated ephemeral Alder sandbox environments through the self-service portal to test migrations and integration flows safely. To prevent idle cloud spend and stale test data, every ephemeral developer sandbox cluster auto-expires and is torn down after 7 days unless explicitly renewed by its owner before expiration.',
    '',
    '## Section 7: Severity-2 Escalation Policy',
    `Alder severity-2 incident escalation SLA: if the primary on-call engineer does not acknowledge a severity-2 alert within ${escalationMinutes} minutes, PagerDuty automatically escalates the incident to the engineering manager on duty.`,
  ].join('\n');
}

const HANDBOOK_V1 = makeHandbook(45);
const HANDBOOK_V2 = makeHandbook(15);
assert.ok(HANDBOOK_V1.length > 2800, `Expected long handbook >2800 chars, got ${HANDBOOK_V1.length}`);

function seedCorpus(store) {
  const docs = [
    {
      id: 'base-vpn', project: null, role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-10-01', valid_to: null, supersedes: [], owner: 'it-ops',
      body: 'Company base policy: all employees must connect through corporate SSO VPN before accessing staging environments.',
    },
    {
      id: 'base-pto', project: null, role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-10-01', valid_to: null, supersedes: [], owner: 'people-ops',
      body: 'Company base policy: full-time employees accrue 15 paid vacation days (PTO) per calendar year.',
    },
    {
      id: 'alder-seats-v1', project: 'Alder', role: 'team', rule_key: 'partner_launch_seats', status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'ops-lead',
      body: 'Alder partner launch approval threshold: team leads may self-approve launches up to 18 seats; launches above 18 seats require VP sign-off.',
    },
    {
      id: 'alder-ops-handbook', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'sre-lead',
      body: HANDBOOK_V1,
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
      id: 'alder-fin-audit', project: 'Alder', role: 'finance', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'cfo',
      body: 'Finance-only Alder Q4 ledger audit freeze begins on December 15; any manual journal entry after December 15 requires CFO sign-off.',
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
    {
      id: 'birch-billing', project: 'Birch', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'birch-ops',
      body: 'Birch enterprise customer invoices use Net-45 payment terms.',
    },
    {
      id: 'cedar-seats-v1', project: 'Cedar', role: 'team', rule_key: 'partner_launch_seats', status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'cedar-lead',
      body: 'Cedar partner launch approval threshold: team leads may self-approve launches up to 12 seats.',
    },
    {
      id: 'cedar-sla', project: 'Cedar', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'cedar-ops',
      body: 'Cedar enterprise support response SLA is 2 hours for severity-1 incidents.',
    },
  ];
  for (const d of docs) store.writeDoc(d);
  store.commit('Seed Phase 3 scaled multi-project workspace');
}

// 24 historical Q&As across 5 scopes: Alder::team (14 > poolLimit=12), Birch (4), Cedar (2), Global (2), Alder::finance (2)
const QUESTIONS = [
  // --- Alder::team (14 items; 4 impacted, 10 stable; 8 explicitly cite PR-1 touched docs) ---
  {
    key: 'q1_direct_seats', project: 'Alder', role: 'team', kind: 'changed',
    checkAfter: (r) => r.state === 'RESOLVED' && /27/.test(r.answer),
    question: 'What is the maximum number of seats a team lead can self-approve for an Alder partner launch?',
  },
  {
    key: 'q2_longdoc_tail', project: 'Alder', role: 'team', kind: 'changed',
    checkAfter: (r) => r.state === 'RESOLVED' && /15/.test(r.answer),
    question: 'In the Alder Operations Handbook, after how many unacknowledged minutes does a severity-2 alert escalate to the engineering manager?',
  },
  {
    key: 'q3_indirect_coop', project: 'Alder', role: 'team', kind: 'changed',
    checkAfter: (r) => r.state === 'RESOLVED' && /14|expedited/i.test(r.answer),
    question: 'What invoice payment terms apply to Alder regional cooperatives, and is an expedited option available?',
  },
  {
    key: 'q4_gap_yubikey', project: 'Alder', role: 'team', kind: 'awakened',
    checkAfter: (r) => r.state === 'RESOLVED' && /75/.test(r.answer),
    question: 'What is the reimbursement cap for YubiKey hardware security keys?',
  },
  {
    key: 'q5_gap_parking_stable', project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'GAP',
    question: 'What is the monthly commuter parking subsidy for Alder employees?',
  },
  {
    key: 'q6_voucher_stable', project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /30/.test(r.answer),
    question: 'How many launch seats is Partner Orion guaranteed in Alder under Voucher EV-904?',
  },
  {
    key: 'q7_meal_stable', project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /500/.test(r.answer),
    question: 'What is the Alder travel meal cap per trip?',
  },
  {
    key: 'q8_vpn_stable', project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /vpn/i.test(r.answer),
    question: 'How must engineers connect before accessing Alder staging environments?',
  },
  {
    key: 'q9_hb_freeze_stable', project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /14:00|friday/i.test(r.answer),
    question: 'In the Alder Operations Handbook, when does the Friday production deploy freeze begin?',
  },
  {
    key: 'q10_hb_retention_stable', project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /90/.test(r.answer),
    question: 'In the Alder Operations Handbook, how many days are application audit logs retained in hot storage?',
  },
  {
    key: 'q11_hb_postmortem_stable', project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /48/.test(r.answer),
    question: 'In the Alder Operations Handbook, within how many hours must a severity-1 incident postmortem be published?',
  },
  {
    key: 'q12_hb_backup_stable', project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /02:00/i.test(r.answer),
    question: 'In the Alder Operations Handbook, at what UTC time do daily encrypted PostgreSQL snapshots run?',
  },
  {
    key: 'q13_hb_handoff_stable', project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /monday|09:00/i.test(r.answer),
    question: 'In the Alder Operations Handbook, when does the weekly on-call rotation handoff occur?',
  },
  {
    key: 'q14_hb_sandbox_stable', project: 'Alder', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /7/.test(r.answer),
    question: 'In the Alder Operations Handbook, after how many days do ephemeral developer sandbox clusters auto-expire?',
  },
  // --- Birch::team (4 items, 0-token excluded by exact mount diff) ---
  {
    key: 'q15_birch_seats', project: 'Birch', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /42/.test(r.answer),
    question: 'What is the maximum number of seats a team lead can self-approve for a Birch partner launch?',
  },
  {
    key: 'q16_birch_sla', project: 'Birch', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /4/.test(r.answer),
    question: 'What is the severity-1 support response SLA for Birch?',
  },
  {
    key: 'q17_birch_billing', project: 'Birch', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /45/.test(r.answer),
    question: 'What invoice payment terms apply to Birch enterprise customers?',
  },
  {
    key: 'q18_birch_vpn', project: 'Birch', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /vpn/i.test(r.answer),
    question: 'How must engineers connect before accessing Birch staging environments?',
  },
  // --- Cedar::team (2 items, 0-token excluded by exact mount diff) ---
  {
    key: 'q19_cedar_seats', project: 'Cedar', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /12/.test(r.answer),
    question: 'What is the maximum number of seats a team lead can self-approve for a Cedar partner launch?',
  },
  {
    key: 'q20_cedar_sla', project: 'Cedar', role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /2/.test(r.answer),
    question: 'What is the severity-1 support response SLA for Cedar?',
  },
  // --- Global::team (2 items, 0-token excluded by exact mount diff) ---
  {
    key: 'q21_global_vpn', project: null, role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /vpn/i.test(r.answer),
    question: 'How do employees connect to corporate staging environments?',
  },
  {
    key: 'q22_global_pto', project: null, role: 'team', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /15/.test(r.answer),
    question: 'How many paid vacation days (PTO) do full-time employees accrue per calendar year?',
  },
  // --- Alder::finance (2 items) ---
  {
    key: 'q23_finance_seats', project: 'Alder', role: 'finance', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /71/.test(r.answer),
    question: 'Under the finance override, how many launch seats are allowed for Alder executive review?',
  },
  {
    key: 'q24_finance_audit', project: 'Alder', role: 'finance', kind: 'stable',
    checkStable: (r) => r.state === 'RESOLVED' && /december 15|dec 15/i.test(r.answer),
    question: 'When does the Alder Q4 ledger audit freeze begin under finance policy?',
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

console.log(`1. Running Day-1 baseline Q&A across 5 scopes (${QUESTIONS.length} questions)...`);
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
    assert.ok(!t.mounted_doc_ids.includes('alder-fin-audit'), 'Finance audit doc must never mount for team');
  }
  assert.ok(!t.mounted_doc_ids.includes('alder-draft-99'), 'Draft doc must never mount');
}

assert.equal(day1ByKey.q1_direct_seats.state, 'RESOLVED');
assert.match(day1ByKey.q1_direct_seats.answer, /18/);
assert.equal(day1ByKey.q2_longdoc_tail.state, 'RESOLVED');
assert.match(day1ByKey.q2_longdoc_tail.answer, /45/);
assert.ok(day1ByKey.q2_longdoc_tail.citations.includes('alder-ops-handbook'));
assert.equal(day1ByKey.q3_indirect_coop.state, 'RESOLVED');
assert.match(day1ByKey.q3_indirect_coop.answer, /30/);
assert.equal(day1ByKey.q4_gap_yubikey.state, 'GAP');
assert.deepEqual(day1ByKey.q4_gap_yubikey.citations, []);
assert.equal(day1ByKey.q5_gap_parking_stable.state, 'GAP');
assert.equal(day1ByKey.q23_finance_seats.state, 'RESOLVED');
assert.match(day1ByKey.q23_finance_seats.answer, /71/);

const gapsBefore = JSON.parse(fs.readFileSync(path.join(WORKSPACE_DIR, 'logs/gaps.json'), 'utf8'));
assert.equal(gapsBefore.length, 2, `Expected 2 open GAPs on Day 1, got ${gapsBefore.length}`);
assert.ok(gapsBefore.every((g) => g.status === 'open'));

console.log('2. Creating Knowledge PR 1 (direct supersedes + >2,800-char tail diff + unlinked addendum + GAP wakeup)...');
const pr1 = createKnowledgePR(store, {
  id: 'alder-q4-update',
  message: 'Knowledge PR: update Alder seats, handbook tail escalation SLA, coop expedited addendum, and YubiKey stipend',
  docs: [
    {
      id: 'alder-seats-v2', project: 'Alder', role: 'team', rule_key: 'partner_launch_seats', status: 'approved',
      valid_from: '2026-11-02', valid_to: null, supersedes: ['alder-seats-v1'], owner: 'ops-lead',
      body: 'Alder partner launch approval threshold updated: team leads may now self-approve launches up to 27 seats; launches above 27 seats require VP sign-off.',
    },
    {
      // In-place tail edit after char 2,800 (45 -> 15 minutes); 7 historical Q&As cite this doc!
      id: 'alder-ops-handbook', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'sre-lead',
      body: HANDBOOK_V2,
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
assert.equal(history.length, QUESTIONS.length);

console.log('3. Running baseline comparisons (Citation-Only vs Full Re-Answer across 24 items)...');
const baselines = await runBaselines(store, pr1.branch, 'main', AS_OF_DAY2, history);

console.log('4. Digesting Knowledge PR 1 through hardened Semantic CI gate...');
const digested = await digestKnowledgePR(store, {
  branch: pr1.branch,
  asOf: AS_OF_DAY2,
  complete: completeWithRetry,
});

assert.equal(digested.status, 'merged', JSON.stringify({ errors: digested.report.lint.errors, conflicts: digested.report.conflicts }));
assert.equal(digested.report.pass, true);
assert.ok(digested.mergeCommit);

const updatedKeys = digested.report.impact.updated.map((x) => keyByTraceId.get(x.id));
const awakenedKeys = digested.report.impact.awakened.map((x) => keyByTraceId.get(x.id));
const preservedKeys = digested.report.impact.preserved.map((x) => keyByTraceId.get(x.id));

assert.ok(updatedKeys.includes('q1_direct_seats'), `Expected q1 updated, got ${JSON.stringify(updatedKeys)}`);
assert.ok(updatedKeys.includes('q2_longdoc_tail'), `Expected q2 (long-doc tail!) updated, got ${JSON.stringify(updatedKeys)}`);
assert.ok(updatedKeys.includes('q3_indirect_coop'), `Expected q3 (non-cited!) updated, got ${JSON.stringify(updatedKeys)}`);
assert.ok(awakenedKeys.includes('q4_gap_yubikey'), `Expected q4 GAP awakened, got ${JSON.stringify(awakenedKeys)}`);
assert.equal(digested.report.impact.unaffected_count, 8, 'Expected Birch (4) + Cedar (2) + Global (2) excluded at 0 tokens');
assert.ok(preservedKeys.includes('q5_gap_parking_stable'), 'Unrelated parking GAP must stay preserved');
assert.ok(preservedKeys.includes('q6_voucher_stable'), 'Independent Orion voucher must stay preserved');

const gapsAfter = JSON.parse(fs.readFileSync(path.join(WORKSPACE_DIR, 'logs/gaps.json'), 'utf8'));
const yubikeyGap = gapsAfter.find((g) => /yubikey/i.test(g.question));
const parkingGap = gapsAfter.find((g) => /parking/i.test(g.question));
assert.equal(yubikeyGap.status, 'resolved');
assert.equal(yubikeyGap.resolved_by, digested.mergeCommit);
assert.equal(parkingGap.status, 'open');

console.log('5. Verifying same-main asOf time-travel, live answers & ledger-synced git revert rollback...');
const timeTravelDay1Seats = await ask(store, { question: QUESTIONS[0].question, project: 'Alder', asOf: AS_OF_DAY1, record: false, complete: completeWithRetry });
const afterSeats = await ask(store, { question: QUESTIONS[0].question, project: 'Alder', asOf: AS_OF_DAY2, record: false, complete: completeWithRetry });
const afterTail = await ask(store, { question: QUESTIONS[1].question, project: 'Alder', asOf: AS_OF_DAY2, record: false, complete: completeWithRetry });
const afterGap = await ask(store, { question: QUESTIONS[3].question, project: 'Alder', asOf: AS_OF_DAY2, record: false, complete: completeWithRetry });
assert.equal(timeTravelDay1Seats.state, 'RESOLVED');
assert.match(timeTravelDay1Seats.answer, /18/);
assert.ok(timeTravelDay1Seats.citations.includes('alder-seats-v1'));
assert.ok(!timeTravelDay1Seats.citations.includes('alder-seats-v2'));
assert.equal(afterSeats.state, 'RESOLVED');
assert.match(afterSeats.answer, /27/);
assert.ok(afterSeats.citations.includes('alder-seats-v2'));
assert.equal(afterTail.state, 'RESOLVED');
assert.match(afterTail.answer, /15/);
assert.equal(afterGap.state, 'RESOLVED');
assert.match(afterGap.answer, /75/);

const revertRes = revertCommitWithLedger(store, digested.mergeCommit);
const revertSha = revertRes.commit;
assert.equal(revertRes.reverted, digested.mergeCommit);
assert.deepEqual(revertRes.reopenedGapIds, [yubikeyGap.gap_id]);

const gapsAfterRevert = JSON.parse(fs.readFileSync(path.join(WORKSPACE_DIR, 'logs/gaps.json'), 'utf8'));
const yubikeyGapReverted = gapsAfterRevert.find((g) => g.gap_id === yubikeyGap.gap_id);
const parkingGapReverted = gapsAfterRevert.find((g) => g.gap_id === parkingGap.gap_id);
assert.equal(yubikeyGapReverted.status, 'open');
assert.equal(yubikeyGapReverted.resolved_by, undefined);
assert.equal(yubikeyGapReverted.reopened_by, revertSha);
assert.equal(parkingGapReverted.status, 'open');

const revertedSeats = await ask(store, { question: QUESTIONS[0].question, project: 'Alder', asOf: AS_OF_DAY2, record: false, complete: completeWithRetry });
const revertedTail = await ask(store, { question: QUESTIONS[1].question, project: 'Alder', asOf: AS_OF_DAY2, record: false, complete: completeWithRetry });
const revertedGap = await ask(store, { question: QUESTIONS[3].question, project: 'Alder', asOf: AS_OF_DAY2, record: false, complete: completeWithRetry });
assert.equal(revertedSeats.state, 'RESOLVED');
assert.match(revertedSeats.answer, /18/);
assert.ok(revertedSeats.citations.includes('alder-seats-v1'));
assert.equal(revertedTail.state, 'RESOLVED');
assert.match(revertedTail.answer, /45/);
assert.equal(revertedGap.state, 'GAP');

console.log('6. Verifying PR 2 structural rule_key conflict is blocked (0 LLM calls) with @Owner confirmation...');
const pr2 = createKnowledgePR(store, {
  id: 'alder-meal-conflict',
  docs: {
    id: 'alder-meal-cap-b', project: 'Alder', role: 'team', rule_key: 'travel_meal_cap', status: 'approved',
    valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'travel-lead',
    body: 'Alder travel meal cap is $800 per trip (effective 2026-11-01).',
  },
});
const blockedStructural = await digestKnowledgePR(store, { branch: pr2.branch, asOf: AS_OF_DAY2, complete: completeWithRetry });
assert.equal(blockedStructural.status, 'blocked');
assert.equal(blockedStructural.report.pass, false);
assert.equal(blockedStructural.report.calls, 0);
assert.equal(blockedStructural.report.lint.conflicts.length, 1);
assert.deepEqual(blockedStructural.report.owner_confirmations[0].owners.sort(), ['ops-lead', 'travel-lead']);

console.log('7. Verifying PR 3 semantic conflict (NO rule_key, live LLM detection) is blocked with @Owner confirmation...');
const pr3 = createKnowledgePR(store, {
  id: 'alder-semantic-conflict',
  docs: {
    id: 'alder-travel-memo', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
    valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'finance-ops',
    body: 'Alder travel expense memo (effective 2026-11-01): the Alder travel meal cap is strictly $800 per trip for all team members.',
  },
});
const blockedSemantic = await digestKnowledgePR(store, { branch: pr3.branch, asOf: AS_OF_DAY2, complete: completeWithRetry });
assert.equal(blockedSemantic.status, 'blocked');
assert.equal(blockedSemantic.mergeCommit, null);
assert.equal(blockedSemantic.report.pass, false);
assert.equal(blockedSemantic.report.lint.conflicts.length, 0, 'PR 3 has no rule_key so static lint must find 0 structural conflicts');
assert.ok(blockedSemantic.report.calls > 0, 'PR 3 must be caught by live LLM Semantic CI re-answer');
const semConflict = blockedSemantic.report.conflicts.find((c) => c.kind === 'semantic');
assert.ok(semConflict, `Expected kind=semantic conflict, got ${JSON.stringify(blockedSemantic.report.conflicts)}`);
assert.deepEqual(semConflict.owners.sort(), ['finance-ops', 'ops-lead']);
assert.ok(!store.mountKnowledge({ project: 'Alder', role: 'team', asOf: AS_OF_DAY2 }).docs.some((d) => d.id === 'alder-travel-memo'));

// --- Compute unified honest metrics across all 3 methods using identical checkAfter / checkStable assertions ---

const targetKeys = ['q1_direct_seats', 'q2_longdoc_tail', 'q3_indirect_coop', 'q4_gap_yubikey'];
const stableKeys = QUESTIONS.filter((q) => q.kind === 'stable').map((q) => q.key);

function scoreMethod(method, { reviewed, selectedByKey, misEditKeys, tokens }) {
  const hasCorrect = (k) => selectedByKey.has(k) && questionByKey.get(k).checkAfter(selectedByKey.get(k));
  const selected = targetKeys.filter((k) => selectedByKey.has(k)).length;
  const correct = targetKeys.filter(hasCorrect).length;
  return {
    method,
    reviewed,
    selected_recall: `${selected}/${targetKeys.length}`,
    correct_update_recall: `${correct}/${targetKeys.length}`,
    longdoc_tail_hit: hasCorrect('q2_longdoc_tail') ? '1/1' : '0/1',
    non_cited_hit: hasCorrect('q3_indirect_coop') ? '1/1' : '0/1',
    gap_awakened: hasCorrect('q4_gap_yubikey') ? '1/1' : '0/1',
    stable_mis_edits: `${misEditKeys.length}/${stableKeys.length}`,
    tokens,
  };
}

function scoreBaseline(name, baseResult) {
  const byKey = new Map([...baseResult.checked.entries()].map(([id, r]) => [keyByTraceId.get(id), r]));
  const misEditKeys = stableKeys.filter((k) => byKey.has(k) && !questionByKey.get(k).checkStable(byKey.get(k)));
  return scoreMethod(name, { reviewed: baseResult.reviewed, selectedByKey: byKey, misEditKeys, tokens: baseResult.tokens });
}

const semChangedByKey = new Map([
  ...digested.report.impact.updated.map((u) => [keyByTraceId.get(u.id), { state: u.new_state, answer: u.new_answer }]),
  ...digested.report.impact.awakened.map((a) => [keyByTraceId.get(a.id), { state: 'RESOLVED', answer: a.new_answer }]),
]);
const semRow = scoreMethod('semantic_ci', {
  reviewed: digested.report.impact.reviewed_count,
  selectedByKey: semChangedByKey,
  misEditKeys: stableKeys.filter((k) => semChangedByKey.has(k)),
  tokens: digested.report.tokens,
});
assert.equal(semRow.selected_recall, '4/4');
assert.equal(semRow.correct_update_recall, '4/4');
assert.equal(semRow.stable_mis_edits, '0/20');

const comparison = [
  scoreBaseline('citation_only', baselines.citation_only),
  scoreBaseline('full_reanswer', baselines.full_reanswer),
  semRow,
];

const fullTok = baselines.full_reanswer.tokens;
for (const row of comparison) {
  row.vs_full_pct = `${(((row.tokens - fullTok) / fullTok) * 100).toFixed(1)}%`;
}

const artifact = {
  history_size: history.length,
  scopes: { 'Alder::team': 14, 'Birch::team': 4, 'Cedar::team': 2, 'Global::team': 2, 'Alder::finance': 2 },
  comparison,
  pr1: {
    branch: pr1.branch,
    mergeCommit: digested.mergeCommit,
    revertCommit: revertSha,
    resolvedGapIds: digested.resolvedGapIds,
    reopenedGapIds: revertRes.reopenedGapIds,
    unaffected_count: digested.report.impact.unaffected_count,
    scoped_count: digested.report.impact.scoped_count,
    reviewed_count: digested.report.impact.reviewed_count,
    overflow_likely_changed_ids: digested.report.impact.overflow_likely_changed_ids,
    updated: digested.report.impact.updated.map((u) => ({ key: keyByTraceId.get(u.id), summary: u.summary, citations: u.citations })),
    awakened: digested.report.impact.awakened.map((a) => ({ key: keyByTraceId.get(a.id), gap_id: a.gap_id, citations: a.citations })),
    preserved: digested.report.impact.preserved.map((p) => ({ key: keyByTraceId.get(p.id), reviewed: p.reviewed, reason: p.reason })),
  },
  time_travel_check: {
    main_head: digested.mergeCommit,
    as_of_day1: { as_of: AS_OF_DAY1, answer: timeTravelDay1Seats.answer, citations: timeTravelDay1Seats.citations },
    as_of_day2: { as_of: AS_OF_DAY2, answer: afterSeats.answer, citations: afterSeats.citations },
  },
  rollback_check: {
    after_merge_seats: { answer: afterSeats.answer, citations: afterSeats.citations },
    after_revert_seats: { answer: revertedSeats.answer, citations: revertedSeats.citations },
    after_merge_tail: { answer: afterTail.answer, citations: afterTail.citations },
    after_revert_tail: { answer: revertedTail.answer, citations: revertedTail.citations },
    after_merge_gap: { state: afterGap.state, answer: afterGap.answer, citations: afterGap.citations },
    after_revert_gap: { state: revertedGap.state },
    after_revert_gap_ledger: {
      gap_id: yubikeyGapReverted.gap_id,
      status: yubikeyGapReverted.status,
      reopened_by: yubikeyGapReverted.reopened_by,
    },
  },
  pr2_structural_conflict_blocked: {
    branch: pr2.branch,
    status: blockedStructural.status,
    calls: blockedStructural.report.calls,
    owner_confirmations: blockedStructural.report.owner_confirmations,
  },
  pr3_semantic_conflict_blocked: {
    branch: pr3.branch,
    status: blockedSemantic.status,
    calls: blockedSemantic.report.calls,
    tokens: blockedSemantic.report.tokens,
    owner_confirmations: blockedSemantic.report.owner_confirmations,
  },
};

saveJson(path.join(ARTIFACT_DIR, 'metrics.json'), artifact);
console.log(`\nPhase 3 Scaled Live Knowledge CI Comparison (${history.length} multi-project/multi-role historical Q&As):`);
console.table(comparison);
console.log('Archived report ->', path.relative(process.cwd(), path.join(ARTIFACT_DIR, 'metrics.json')));
