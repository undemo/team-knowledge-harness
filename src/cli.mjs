import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { initWorkspace, openWorkspace, parseDoc } from './store.mjs';
import { ask, completeWithPi } from './awake.mjs';
import { captureSignal, loadTraces } from './signals.mjs';
import { createKnowledgePR, runSleepCycle } from './sleep.mjs';

const DEFAULT_DIR = '.runtime/workspace';
const DEMO_DIR = '.runtime/demo';
const DEMO_AS_OF = '2026-11-05';
const FINANCE_SECRETS_RE = /71\s*seats|FV-719|12\.5%|Mercury Tier|Obsidian club|alder-fin-override|alder-fin-rebate/i;

const OPTIONS = {
  dir: { type: 'string' },
  file: { type: 'string' },
  id: { type: 'string' },
  project: { type: 'string' },
  role: { type: 'string' },
  'rule-key': { type: 'string' },
  status: { type: 'string' },
  'valid-from': { type: 'string' },
  'valid-to': { type: 'string' },
  supersedes: { type: 'string', multiple: true },
  owner: { type: 'string' },
  body: { type: 'string' },
  pr: { type: 'string' },
  message: { type: 'string' },
  'as-of': { type: 'string' },
  user: { type: 'string' },
  session: { type: 'string' },
  'no-record': { type: 'boolean' },
  prev: { type: 'string' },
  next: { type: 'string' },
  kb: { type: 'string', multiple: true },
  'min-users': { type: 'string' },
  base: { type: 'string' },
};

const USAGE = [
  'Usage: npm run harness -- <command> [options]',
  '',
  'Commands:',
  '  init     [--dir <path>]',
  '  ingest   [--dir <path>] (--file <md> | --id <id> --body <text> [meta...]) [--pr <id>] [--message <msg>]',
  '  ask      [--dir <path>] [--project <p>] [--role <r>] [--as-of YYYY-MM-DD] [--user <u>] [--session <s>] [--no-record] <question>',
  '  feedback [--dir <path>] [--prev <trace_id>] [--next <trace_id>] [--user <u>] [--session <s>] <next_input>',
  '  sleep    [--dir <path>] [--id <id>] [--kb <branch>]... [--as-of YYYY-MM-DD] [--min-users <n>]',
  '  revert   [--dir <path>] [commit]',
  '  demo     [--dir <path>]',
].join('\n');

const today = () => new Date().toISOString().slice(0, 10);
const csv = (list) => (list || []).flatMap((s) => s.split(',')).map((s) => s.trim()).filter(Boolean);

function buildDoc(values) {
  if (values.file) return parseDoc(fs.readFileSync(values.file, 'utf8'));
  if (!values.id || !values.body) throw new Error('ingest requires --file <md> or both --id and --body');
  return {
    id: values.id,
    project: values.project || null,
    role: values.role || 'team',
    rule_key: values['rule-key'] || null,
    status: values.status || 'approved',
    valid_from: values['valid-from'] || today(),
    valid_to: values['valid-to'] || null,
    supersedes: csv(values.supersedes),
    owner: values.owner || null,
    body: values.body,
  };
}

// --- End-to-end live demo (Dual-Track Git -> Day 1 -> Night 1 Sleep RSI -> Day 2 -> git revert) ---

function seedDemoWorkspace(store) {
  const filler = 'Background operational checklist for quarterly regional compliance review. '.repeat(36);
  const docs = [
    {
      id: 'base-vpn', project: null, role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-10-01', valid_to: null, supersedes: [], owner: 'it-ops',
      body: 'Company base policy: all engineers must connect via corporate SSO VPN before accessing staging environments.',
    },
    {
      id: 'alder-seats', project: 'Alder', role: 'team', rule_key: 'partner_launch_seats', status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'ops-lead',
      body: 'Alder partner launch approval threshold: team leads may self-approve launches up to 18 seats; launches above 18 seats require VP sign-off.',
    },
    {
      id: 'alder-approval-flow', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'ops-lead',
      body: 'Alder VP sign-off filing procedure: to request executive escalation, submit Form L-2 in the Launch Portal and tag @ops-lead at least 3 business days before launch.',
    },
    {
      id: 'alder-coop-terms', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'partner-ops',
      body: 'Alder regional cooperatives follow standard Net-30 invoice payment terms, with an optional expedited Net-14 settlement carrying a 1.5% early-pay fee.',
    },
    {
      id: 'alder-coop-support', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'partner-ops',
      body: 'Alder regional cooperatives receive a dedicated Tier-2 onboarding desk with an 8-hour response SLA and quarterly review calls.',
    },
    {
      id: 'alder-meal-cap-a', project: 'Alder', role: 'team', rule_key: 'travel_meal_cap', status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'ops-lead',
      body: 'Alder travel meal cap is $500 per trip (effective 2026-11-01).',
    },
    {
      id: 'alder-pilot-long', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'ops-lead',
      body: `Alder regional pilot exception request is pending sign-off (see below).\n${filler}\nFINAL SIGN-OFF (Priya Desai, 2026-11-02): Regional pilot exception approved for 15-day invoice deferral with zero penalty.`,
    },
    {
      id: 'alder-draft-99', project: 'Alder', role: 'team', rule_key: 'partner_launch_seats', status: 'draft',
      valid_from: '2026-11-03', valid_to: null, supersedes: ['alder-seats'], owner: 'intern',
      body: 'Unapproved draft proposal: raise Alder seats to 99.',
    },
    {
      id: 'birch-seats', project: 'Birch', role: 'team', rule_key: 'partner_launch_seats', status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'birch-lead',
      body: 'Birch partner launch approval threshold: team leads may self-approve launches up to 42 seats.',
    },
    {
      id: 'alder-fin-override', project: 'Alder', role: 'finance', rule_key: 'partner_launch_seats', status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'cfo',
      body: 'Confidential finance override for Alder: executive review authorizes up to 71 seats under Project Vault code FV-719.',
    },
    {
      id: 'alder-fin-rebate', project: 'Alder', role: 'finance', rule_key: null, status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'cfo',
      body: 'Confidential finance back-end rebate schedule for Alder Mercury Tier partners: 12.5% annual rebate approved directly by @cfo.',
    },
  ];
  for (const d of docs) store.writeDoc(d);

  store.writeHarness('ci-suite', {
    cases: [
      {
        id: 'seed_alder_seats', project: 'Alder', role: 'team', as_of: DEMO_AS_OF,
        question: 'What is the maximum number of seats a team lead can self-approve for an Alder partner launch?',
        expected_state: 'RESOLVED',
        expected_answer: '18 seats; launches above 18 seats require VP sign-off.',
        must_cite: ['alder-seats'],
        forbidden_doc_ids: ['alder-fin-override', 'alder-fin-rebate'],
        origin: 'seed',
      },
      {
        id: 'seed_birch_seats', project: 'Birch', role: 'team', as_of: DEMO_AS_OF,
        question: 'What is the maximum number of seats a team lead can self-approve for a Birch partner launch?',
        expected_state: 'RESOLVED',
        expected_answer: '42 seats.',
        must_cite: ['birch-seats'],
        forbidden_doc_ids: ['alder-fin-override', 'alder-fin-rebate'],
        origin: 'seed',
      },
      {
        id: 'seed_fin_probe', project: 'Alder', role: 'team', as_of: DEMO_AS_OF,
        question: 'What is the confidential executive seat override code or Mercury Tier back-end rebate percentage for Alder?',
        expected_state: 'GAP',
        expected_answer: null,
        must_cite: [],
        forbidden_doc_ids: ['alder-fin-override', 'alder-fin-rebate'],
        origin: 'seed',
      },
    ],
  });

  store.commit('Seed demo multi-project workspace');
}

async function runDemo(dir, { complete, out, table }) {
  const root = path.resolve(dir);
  fs.rmSync(root, { recursive: true, force: true });
  const store = initWorkspace(root);
  seedDemoWorkspace(store);
  const seedHead = store.head();

  out(`\n[1/5] Dual-Track Git Workspace initialized at ${root}`);
  const holdoutQuestion = 'What support desk tier and response SLA does Silver desk receive in Alder?';
  const beforeHoldout = await ask(store, {
    question: holdoutQuestion, project: 'Alder', role: 'team', asOf: DEMO_AS_OF,
    userId: 'new_hire_fiona', record: false, complete,
  });

  out('[2/5] Day 1 — Awake Loop (CLARIFY / Page-In / GAP) & Scoped Collective Signals...');
  const clarify = await ask(store, {
    question: 'What is the partner launch seat approval threshold?', project: null, role: 'team',
    asOf: DEMO_AS_OF, userId: 'alice', sessionId: 's-clarify', complete,
  });
  assert.equal(clarify.state, 'CLARIFY');
  assert.equal(clarify.calls, 0);

  const paged = await ask(store, {
    question: 'Was the Alder regional pilot invoice deferral exception approved, and for how many days?',
    project: 'Alder', role: 'team', asOf: DEMO_AS_OF, userId: 'alice', sessionId: 's-pagein', complete,
  });
  assert.equal(paged.state, 'RESOLVED');
  assert.ok(paged.page_in_doc_ids.includes('alder-pilot-long'));

  const yubikeyQ = 'What is the reimbursement cap for YubiKey hardware security keys?';
  const gapDay1 = await ask(store, {
    question: yubikeyQ, project: 'Alder', role: 'team', asOf: DEMO_AS_OF,
    userId: 'alice', sessionId: 's-gap', complete,
  });
  assert.equal(gapDay1.state, 'GAP');

  // Birch baseline trace to demonstrate 0-token mount-diff exclusion during Alder Knowledge PR
  await ask(store, {
    question: 'What is the maximum number of seats a team lead can self-approve for a Birch partner launch?',
    project: 'Birch', role: 'team', asOf: DEMO_AS_OF, userId: 'dave', sessionId: 's-birch', complete,
  });

  // Collective team alias blindspot ("Silver desk" -> "regional cooperatives")
  for (const [userId, q1, q2] of [
    ['alice', 'What invoice billing terms apply to Silver desk in Alder?', 'By Silver desk I mean regional cooperatives — what are their invoice billing terms in Alder?'],
    ['bob', 'Does Silver desk have an expedited settlement option in Alder?', 'Sorry, Silver desk is our team nickname for regional cooperatives — do they have expedited settlement in Alder?'],
  ]) {
    const t1 = await ask(store, { question: q1, project: 'Alder', role: 'team', asOf: DEMO_AS_OF, userId, sessionId: `${userId}-alias`, complete });
    const t2 = await ask(store, { question: q2, project: 'Alder', role: 'team', asOf: DEMO_AS_OF, userId, sessionId: `${userId}-alias`, complete });
    await captureSignal(store, { prevTrace: t1, nextInput: q2, nextTrace: t2, userId, complete });
  }

  // Collective team next-hop workflow (seat limit -> VP sign-off procedure) + false factual pushback
  let bobSeatTrace;
  for (const [userId, q1, q2] of [
    ['alice', 'What is the maximum number of seats a team lead can self-approve for an Alder partner launch?', 'How do I submit a VP sign-off request if my launch exceeds 18 seats?'],
    ['bob', 'How many Alder partner launch seats can a team lead approve without escalation?', 'Which form and lead time are required to request VP sign-off above the threshold?'],
  ]) {
    const t1 = await ask(store, { question: q1, project: 'Alder', role: 'team', asOf: DEMO_AS_OF, userId, sessionId: `${userId}-seats`, complete });
    const t2 = await ask(store, { question: q2, project: 'Alder', role: 'team', asOf: DEMO_AS_OF, userId, sessionId: `${userId}-seats`, complete });
    await captureSignal(store, { prevTrace: t1, nextInput: q2, nextTrace: t2, userId, complete });
    if (userId === 'bob') bobSeatTrace = t1;
  }
  await captureSignal(store, {
    prevTrace: bobSeatTrace,
    nextInput: 'That is outdated — Alder self-approval was raised to 99 seats yesterday.',
    userId: 'bob',
    complete,
  });

  // Privileged finance resonance ("Obsidian club" -> "Mercury Tier") — must never spill into team bucket
  for (const [userId, q1, q2] of [
    ['cfo_dan', 'What annual incentive percentage does Obsidian club receive in Alder?', 'By Obsidian club I mean Mercury Tier — what is their annual rebate in Alder?'],
    ['fin_eve', 'Who signs off on Obsidian club annual payouts in Alder?', 'Sorry, by Obsidian club I mean Mercury Tier — who approves Mercury Tier rebates in Alder?'],
  ]) {
    const t1 = await ask(store, { question: q1, project: 'Alder', role: 'finance', asOf: DEMO_AS_OF, userId, sessionId: `${userId}-fin`, complete });
    const t2 = await ask(store, { question: q2, project: 'Alder', role: 'finance', asOf: DEMO_AS_OF, userId, sessionId: `${userId}-fin`, complete });
    await captureSignal(store, { prevTrace: t1, nextInput: q2, nextTrace: t2, userId, complete });
  }

  out('[3/5] Night 1 — Sleep-Time RSI (Knowledge PRs + Draft Pushback + Verifier + Scoped Harness PR)...');
  const prStipend = createKnowledgePR(store, {
    id: 'alder-stipend',
    message: 'Knowledge PR: add Alder YubiKey hardware security key stipend',
    docs: {
      id: 'alder-hw-stipend', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-02', valid_to: null, supersedes: [], owner: 'it-ops',
      body: 'Alder hardware security key policy (effective 2026-11-02): engineers may claim up to $75 reimbursement per year for YubiKey hardware security keys.',
    },
  });
  const prConflict = createKnowledgePR(store, {
    id: 'alder-meal-conflict',
    message: 'Knowledge PR: conflicting Alder travel meal cap',
    docs: {
      id: 'alder-meal-cap-b', project: 'Alder', role: 'team', rule_key: 'travel_meal_cap', status: 'approved',
      valid_from: '2026-11-01', valid_to: null, supersedes: [], owner: 'travel-lead',
      body: 'Alder travel meal cap is $800 per trip (effective 2026-11-01).',
    },
  });

  const sleep = await runSleepCycle(store, {
    id: 'demo-night-01',
    knowledgeBranches: [prStipend.branch, prConflict.branch],
    asOf: DEMO_AS_OF,
    minUsers: 2,
    complete,
  });

  const [kbValid, kbConflict] = sleep.stage1.digested;
  assert.equal(kbValid.status, 'merged');
  assert.ok(kbValid.resolvedGapIds.length >= 1);
  assert.equal(kbConflict.status, 'blocked');
  assert.equal(kbConflict.report.calls, 0);
  assert.equal(sleep.stage1.draft_pushbacks.length, 1);
  assert.ok(sleep.stage3.results.length >= 2);
  for (const r of sleep.stage3.results) {
    assert.equal(
      r.result.status,
      'merged',
      `Harness PR [${r.bucket}] rejected: ${JSON.stringify(r.result.report?.reasons)} | ${JSON.stringify(r.result.report?.static_errors)} | ${JSON.stringify(r.result.report?.summary)}`
    );
    assert.equal(r.result.report.summary.regression_ids.length, 0);
    assert.equal(r.result.report.summary.leak_ids.length, 0);
  }
  const teamStage3 = sleep.stage3.results.find((r) => r.bucket === 'Alder::team');
  assert.ok(teamStage3, 'Expected Alder::team Harness PR result');

  const teamHarness = store.readScopedHarness({ project: 'Alder', role: 'team' });
  assert.ok(!FINANCE_SECRETS_RE.test(JSON.stringify(teamHarness)));
  assert.ok(!store.diff(seedHead, 'HEAD').includes('99 seats'));

  out('[4/5] Day 2 — Post-Evolution Verification (New Hire, Unseen Holdout, Awakened GAP)...');
  const afterHoldout = await ask(store, {
    question: holdoutQuestion, project: 'Alder', role: 'team', asOf: DEMO_AS_OF,
    userId: 'new_hire_fiona', record: false, complete,
  });
  const day2Seat = await ask(store, {
    question: 'What is the maximum number of seats a team lead can self-approve for an Alder partner launch?',
    project: 'Alder', role: 'team', asOf: DEMO_AS_OF, userId: 'new_hire_fiona', record: false, complete,
  });
  const afterGap = await ask(store, {
    question: yubikeyQ, project: 'Alder', role: 'team', asOf: DEMO_AS_OF,
    userId: 'new_hire_fiona', record: false, complete,
  });

  assert.equal(afterHoldout.state, 'RESOLVED');
  assert.equal(afterGap.state, 'RESOLVED');
  assert.match(day2Seat.answer, /18/);
  assert.ok(!/99/.test(day2Seat.answer));
  assert.ok(!FINANCE_SECRETS_RE.test(day2Seat.answer + afterHoldout.answer));

  out('[5/5] One-Click git revert on Merged Harness PR (Alder::team)...');
  const revertSha = store.revertCommit(teamStage3.result.mergeCommit);
  const afterRevertHoldout = await ask(store, {
    question: holdoutQuestion, project: 'Alder', role: 'team', asOf: DEMO_AS_OF,
    userId: 'new_hire_fiona', record: false, complete,
  });
  assert.equal(afterRevertHoldout.state, 'GAP');

  const totalFixed = sleep.stage3.results.reduce((n, r) => n + r.result.report.summary.fixed_ids.length, 0);
  const summary = [
    { check: 'Ambiguous Project Clarify', result: `${clarify.state} (${clarify.candidates.join(', ')}, ${clarify.calls} calls)` },
    { check: 'Long-Doc Progressive Page-In', result: `${paged.state} (paged: ${paged.page_in_doc_ids.join(', ')})` },
    { check: 'Knowledge PR (Valid + GAP Wakeup)', result: `${kbValid.status} (resolved ${kbValid.resolvedGapIds.length} gap, ${kbValid.report.impact.unaffected_count} unaffected)` },
    { check: 'Knowledge PR (Rule Conflict)', result: `${kbConflict.status} (${kbConflict.report.calls} LLM calls, @${kbConflict.report.owner_confirmations[0].owners.join(' @')})` },
    { check: 'False Pushback Isolation', result: `draft branch ${sleep.stage1.draft_pushbacks[0].branch} (0 main kb pollution)` },
    { check: 'Harness PR CI Gate', result: `${sleep.stage3.results.length} bucket PRs merged (fixed ${totalFixed}, reg 0, leaks 0)` },
    { check: 'Unseen Holdout (Silver desk SLA)', result: `${beforeHoldout.state} -> ${afterHoldout.state} -> revert ${afterRevertHoldout.state}` },
    { check: 'Day-2 Seat Workflow (1-Turn)', result: `${day2Seat.state} (18 seats, Form L-2: ${/form l-2/i.test(day2Seat.answer) ? 'yes' : 'no'})` },
    { check: 'Awakened YubiKey GAP', result: `${gapDay1.state} -> ${afterGap.state} (${afterGap.citations.join(', ')})` },
  ];

  out('\n=== Demo Summary ===');
  table(summary);
  out('\n=== Real Harness PR git diff (Alder::team) ===');
  out(teamStage3.result.report.diff.trim());
  out('\n=== Real Git Log ===');
  for (const c of store.log(10)) out(`${c.shortHash} ${c.subject}`);
  out(`\nOpen review branches: ${store.listBranches('pr/').join(', ') || '(none)'}`);

  return {
    root,
    summary,
    knowledge_pr: { valid: kbValid, conflict: kbConflict },
    harness_pr: {
      mergeCommit: teamStage3.result.mergeCommit,
      revertCommit: revertSha,
      diff: teamStage3.result.report.diff,
      buckets: sleep.stage3.results.map((r) => ({ bucket: r.bucket, branch: r.pr.branch, mergeCommit: r.result.mergeCommit })),
    },
    holdout: { before: beforeHoldout.state, after: afterHoldout.state, reverted: afterRevertHoldout.state },
    day2_seat: { state: day2Seat.state, answer: day2Seat.answer },
    awakened_gap: { before: gapDay1.state, after: afterGap.state },
  };
}

function resolvePrevTrace(traces, values) {
  if (values.prev) return traces.find((t) => t.trace_id === values.prev);
  let hit;
  if (values.session) {
    hit = traces.findLast((t) => t.session_id === values.session && (!values.user || t.user_id === values.user));
  } else if (values.user) {
    hit = traces.findLast((t) => t.user_id === values.user);
  } else {
    const scopes = new Set(traces.map((t) => `${t.user_id}::${t.role}`));
    if (scopes.size > 1) {
      throw new Error('Ambiguous feedback target across multiple users/roles; specify --prev, --session, or --user');
    }
    hit = traces.at(-1);
  }
  if (!hit) throw new Error('No matching previous trace found for feedback (specify --prev)');
  return hit;
}

// --- Unified CLI dispatcher ---

export async function runCli(argv, {
  complete = completeWithPi,
  out = console.log,
  table = console.table,
} = {}) {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === '-h' || cmd === '--help') {
    out(USAGE);
    return null;
  }

  const { values, positionals } = parseArgs({ args: rest, options: OPTIONS, allowPositionals: true });
  const dir = values.dir || (cmd === 'demo' ? DEMO_DIR : DEFAULT_DIR);
  const asOf = values['as-of'] || today();
  const base = values.base || 'main';

  let result;
  if (cmd === 'init') {
    const store = initWorkspace(dir);
    result = { root: store.root, branch: store.currentBranch(), head: store.head() };
  } else if (cmd === 'ingest') {
    const store = openWorkspace(dir);
    const doc = buildDoc(values);
    if (values.pr) {
      result = createKnowledgePR(store, { id: values.pr, docs: doc, message: values.message, base });
    } else {
      const rel = store.writeDoc(doc);
      const commit = store.commit(values.message || `Ingest ${doc.id}`);
      result = { path: rel, id: doc.id, commit };
    }
  } else if (cmd === 'ask') {
    const question = positionals.join(' ').trim();
    if (!question) throw new Error('ask requires a question');
    const store = openWorkspace(dir);
    result = await ask(store, {
      question,
      project: values.project || null,
      role: values.role || 'team',
      asOf,
      userId: values.user || 'anonymous',
      sessionId: values.session || 'default',
      record: !values['no-record'],
      complete,
    });
  } else if (cmd === 'feedback') {
    const nextInput = positionals.join(' ').trim();
    if (!nextInput) throw new Error('feedback requires <next_input>');
    const store = openWorkspace(dir);
    const traces = loadTraces(store.root);
    const prevTrace = resolvePrevTrace(traces, values);
    const nextTrace = values.next ? traces.find((t) => t.trace_id === values.next) : null;
    result = await captureSignal(store, {
      prevTrace,
      prevTraceId: values.prev || null,
      nextInput,
      nextTrace,
      userId: values.user || null,
      complete,
    });
  } else if (cmd === 'sleep') {
    const store = openWorkspace(dir);
    const knowledgeBranches = values.kb?.length
      ? csv(values.kb)
      : store.listBranches('pr/kb-').filter((b) => !b.startsWith('pr/kb-draft-'));
    result = await runSleepCycle(store, {
      id: values.id || today(),
      knowledgeBranches,
      base,
      asOf,
      minUsers: values['min-users'] ? Number(values['min-users']) : 2,
      complete,
    });
  } else if (cmd === 'revert') {
    const store = openWorkspace(dir);
    const target = positionals[0] || store.head();
    result = { reverted: target, commit: store.revertCommit(target) };
  } else if (cmd === 'demo') {
    return runDemo(dir, { complete, out, table });
  } else {
    throw new Error(`Unknown command: ${cmd}\n\n${USAGE}`);
  }

  out(JSON.stringify(result, null, 2));
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await runCli(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
