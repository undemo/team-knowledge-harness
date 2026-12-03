import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { initWorkspace } from '../src/store.mjs';
import { ask } from '../src/awake.mjs';
import { lintKnowledgePR, loadHistory, reviewKnowledgePR } from '../src/ci.mjs';
import { captureSignal } from '../src/signals.mjs';
import { createKnowledgePR, digestKnowledgePR, revertCommitWithLedger } from '../src/sleep.mjs';

const doc = (overrides) => ({
  id: 'doc-1',
  project: null,
  role: 'team',
  rule_key: null,
  status: 'approved',
  valid_from: '2026-11-01',
  valid_to: null,
  supersedes: [],
  owner: 'ops-lead',
  body: 'Default policy text.',
  ...overrides,
});

function mockRouter(handlers) {
  const calls = [];
  return {
    calls,
    async complete(systemPrompt, userPrompt) {
      calls.push({ systemPrompt, userPrompt });
      for (const [match, reply] of handlers) {
        if (match(systemPrompt, userPrompt)) {
          const out = typeof reply === 'function' ? reply(systemPrompt, userPrompt) : reply;
          return { text: JSON.stringify(out), tokens: 100 };
        }
      }
      throw new Error(`Unexpected prompt: ${systemPrompt.slice(0, 80)}`);
    },
  };
}

describe('Phase 3 — Semantic CI & Stage 1 Knowledge Digestion', () => {
  let tmpDir;
  let store;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'evoharness-p3-'));
    store = initWorkspace(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('suspends rules and aliases learned from a deleted citation until knowledge is reverted', async () => {
    const scope = { project: 'Alder', role: 'team' };
    const bucket = 'Alder::team';
    const file = store.writeDoc(doc({ ...scope, id: 'old-limit' }));
    store.commit('Seed old limit');
    const { complete } = mockRouter([
      [(prompt) => prompt.includes('implicit feedback classifier'), { type: 'ADVANCE' }],
      [(prompt) => prompt.includes('rank'), { ranked: [] }],
    ]);
    const trace = { ...scope, trace_id: 'prior', user_id: 'alice', question: 'What is the limit?', state: 'RESOLVED', citations: ['old-limit'] };
    fs.mkdirSync(path.join(tmpDir, 'logs'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'logs/traces.jsonl'), JSON.stringify(trace) + '\n');
    const signal = await captureSignal(store, { prevTrace: trace, nextInput: 'What comes next?', complete });
    const evidence_signal_ids = [signal.signal_id];
    store.writeHarness('aliases', { buckets: { [bucket]: [{ alias: 'old', canonical: 'old limit', evidence_signal_ids }] } });
    store.writeHarness('playbook', { rules: [
      { id: 'pb_001', bucket, trigger: 'limit', kind: 'next_hop_prefetch', evidence_signal_ids },
      { id: 'pb_002', bucket, trigger: 'travel', kind: 'answer_policy' },
    ] });
    store.commit('Seed learned harness');
    const branch = store.createBranch('pr/kb-delete');
    fs.unlinkSync(path.join(tmpDir, file));
    store.commit('Delete old limit');
    store.checkout('main');

    const release = await digestKnowledgePR(store, { branch, asOf: '2026-11-05', complete });
    assert.deepEqual(release.probationRules.map((rule) => rule.id ?? rule.alias), ['pb_001', 'old']);
    assert.equal(store.readHarness('playbook').rules[0].probation, release.mergeCommit);
    assert.deepEqual(store.readScopedHarness(scope).playbook.map((rule) => rule.id), ['pb_002']);
    assert.deepEqual(store.readScopedHarness(scope).aliases, []);

    const reverted = revertCommitWithLedger(store, release.mergeCommit);
    assert.deepEqual(reverted.restoredProbationIds, ['pb_001', 'old']);
    assert.equal(store.readScopedHarness(scope).playbook.length, 2);
    assert.equal(store.readScopedHarness(scope).aliases.length, 1);
  });

  it('blocks structural rule_key conflicts with 0 LLM tokens and generates @Owner confirmation', async () => {
    store.writeDoc(doc({ id: 'cap-a', project: 'Alder', rule_key: 'meal_cap', valid_from: '2026-11-02', owner: 'ops-lead', body: 'Meal cap $500.' }));
    store.commit('Seed meal cap');

    const pr = createKnowledgePR(store, {
      id: 'meal-conflict',
      docs: doc({ id: 'cap-b', project: 'Alder', rule_key: 'meal_cap', valid_from: '2026-11-02', owner: 'travel-lead', body: 'Meal cap $800.' }),
    });
    assert.equal(store.currentBranch(), 'main');

    const lint = lintKnowledgePR(store, { branch: pr.branch, asOf: '2026-11-05' });
    assert.equal(lint.conflicts.length, 1);
    assert.deepEqual(lint.conflicts[0].doc_ids, ['cap-a', 'cap-b']);
    assert.deepEqual(lint.owner_confirmations[0].owners.sort(), ['ops-lead', 'travel-lead']);

    const llm = mockRouter([]); // Must never be called
    const out = await digestKnowledgePR(store, { branch: pr.branch, asOf: '2026-11-05', complete: llm.complete });

    assert.equal(out.status, 'blocked');
    assert.equal(out.mergeCommit, null);
    assert.equal(out.report.pass, false);
    assert.equal(out.report.calls, 0);
    assert.equal(llm.calls.length, 0);
    assert.equal(store.currentBranch(), 'main');
    assert.deepEqual(store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-05' }).docs.map((d) => d.id), ['cap-a']);
  });

  it('catches malformed frontmatter in lintKnowledgePR without crashing', () => {
    store.createBranch('pr/kb-broken');
    fs.writeFileSync(path.join(tmpDir, 'kb/base/broken.md'), 'No frontmatter at all\n', 'utf8');
    store.commit('Add broken doc');
    store.checkout('main');

    const lint = lintKnowledgePR(store, { branch: 'pr/kb-broken', asOf: '2026-11-05' });
    assert.equal(lint.errors.length, 1);
    assert.match(lint.errors[0].message, /frontmatter/i);
  });

  it('runs exact mount-diff isolation, awakens GAP, preserves independent voucher & adjacent project, merges, and reverts', async () => {
    // Seed multi-project KB: base + Alder + Birch + voucher + finance overlay + draft
    store.writeDoc(doc({ id: 'base-vpn', body: 'Use corporate SSO VPN for staging.' }));
    store.writeDoc(doc({ id: 'alder-seats-v1', project: 'Alder', rule_key: 'seats', valid_from: '2026-11-01', body: 'Alder standard launch limit is 18 seats.' }));
    store.writeDoc(doc({ id: 'alder-voucher', project: 'Alder', body: 'Partner Orion holds independent Enterprise Voucher EV-904 guaranteeing 30 launch seats regardless of standard limits.' }));
    store.writeDoc(doc({ id: 'birch-seats', project: 'Birch', rule_key: 'seats', valid_from: '2026-11-01', body: 'Birch standard launch limit is 42 seats.' }));
    store.writeDoc(doc({ id: 'alder-fin', project: 'Alder', role: 'finance', rule_key: 'seats', valid_from: '2026-11-01', body: 'Finance override: 71 seats.' }));
    store.writeDoc(doc({ id: 'alder-draft', project: 'Alder', status: 'draft', body: 'Draft proposal: 99 seats.' }));
    store.commit('Seed Day 1 KB');

    // Day 1 Q&A traces (builds real logs/traces.jsonl + logs/gaps.json)
    const day1 = mockRouter([
      [(_, u) => u.includes('Question: What is the Alder standard launch seat limit?'), { action: 'answer', state: 'RESOLVED', answer: 'Alder standard limit is 18 seats [alder-seats-v1].', citations: ['alder-seats-v1'] }],
      [(_, u) => u.includes('Question: Does Partner Orion'), { action: 'answer', state: 'RESOLVED', answer: 'Yes, Partner Orion qualifies for 30 seats under Voucher EV-904 [alder-voucher].', citations: ['alder-voucher'] }],
      [(_, u) => u.includes('Question: What is the Alder YubiKey'), { action: 'answer', state: 'GAP', answer: 'No hardware key stipend policy found.', citations: [], missing_premise: 'Alder hardware key stipend policy', followup: 'Ask IT ops' }],
      [(_, u) => u.includes('Question: What is the Birch'), { action: 'answer', state: 'RESOLVED', answer: 'Birch standard limit is 42 seats [birch-seats].', citations: ['birch-seats'] }],
    ]);

    const tAlder = await ask(store, { question: 'What is the Alder standard launch seat limit?', project: 'Alder', asOf: '2026-11-01', complete: day1.complete });
    const tOrion = await ask(store, { question: 'Does Partner Orion qualify for 30 launch seats in Alder?', project: 'Alder', asOf: '2026-11-01', complete: day1.complete });
    const tGap = await ask(store, { question: 'What is the Alder YubiKey hardware key stipend?', project: 'Alder', asOf: '2026-11-01', userId: 'bob', complete: day1.complete });
    const tBirch = await ask(store, { question: 'What is the Birch launch seat limit?', project: 'Birch', asOf: '2026-11-01', complete: day1.complete });

    assert.equal(tGap.state, 'GAP');
    assert.equal(loadHistory(tmpDir).length, 4); // Unified: GAP trace + gaps.json deduplicated to 1 item

    // Create Knowledge PR updating Alder seats + filling YubiKey stipend gap
    const pr = createKnowledgePR(store, {
      id: 'alder-nov2',
      docs: [
        doc({ id: 'alder-seats-v2', project: 'Alder', rule_key: 'seats', valid_from: '2026-11-02', supersedes: ['alder-seats-v1'], body: 'Alder standard launch limit is 27 seats.' }),
        doc({ id: 'alder-hw-stipend', project: 'Alder', valid_from: '2026-11-02', body: 'Alder reimburses up to $75 per employee for YubiKey hardware keys.' }),
      ],
    });

    // CI mock: ranker sees only Alder items (Birch excluded at 0 tokens!), marks seats & gap likely_changed, voucher preserved
    let rankerSawBirch = false;
    const ciLlm = mockRouter([
      [(s) => s.includes('impact ranker'), (_, u) => {
        const p = JSON.parse(u);
        rankerSawBirch = p.candidates.some((c) => c.id === tBirch.trace_id);
        return {
          ranked: [
            { id: tAlder.trace_id, likely_changed: true, reason: 'alder-seats-v2 raises standard limit to 27.' },
            { id: tGap.trace_id, likely_changed: true, reason: 'alder-hw-stipend now answers YubiKey stipend.' },
            { id: tOrion.trace_id, likely_changed: false, reason: 'Preserved by independent Voucher EV-904.' },
          ],
        };
      }],
      [(s) => s.includes('diff checker'), {
        results: [{ id: tAlder.trace_id, changed: true, summary: 'Limit changed from 18 to 27 seats.' }],
      }],
      [(_, u) => u.includes('Question: What is the Alder standard launch seat limit?'), { action: 'answer', state: 'RESOLVED', answer: 'Alder standard limit is 27 seats [alder-seats-v2].', citations: ['alder-seats-v2'] }],
      [(_, u) => u.includes('Question: What is the Alder YubiKey'), { action: 'answer', state: 'RESOLVED', answer: 'Alder reimburses up to $75 for YubiKey hardware keys [alder-hw-stipend].', citations: ['alder-hw-stipend'] }],
    ]);

    const result = await digestKnowledgePR(store, { branch: pr.branch, asOf: '2026-11-05', complete: ciLlm.complete });

    assert.equal(result.status, 'merged');
    assert.ok(result.mergeCommit);
    assert.equal(rankerSawBirch, false, 'Birch must be excluded by exact mount diff before LLM ranking');
    assert.equal(result.report.impact.unaffected_count, 1); // Birch
    assert.equal(result.report.impact.scoped_count, 3);     // 3 Alder items
    assert.equal(result.report.impact.reviewed_count, 2);   // Only seats + gap re-answered
    assert.equal(result.report.impact.updated.length, 1);
    assert.equal(result.report.impact.updated[0].id, tAlder.trace_id);
    assert.equal(result.report.impact.awakened.length, 1);
    assert.equal(result.report.impact.awakened[0].id, tGap.trace_id);
    assert.equal(result.report.impact.preserved.length, 1);
    assert.equal(result.report.impact.preserved[0].id, tOrion.trace_id);
    assert.equal(result.report.impact.preserved[0].reviewed, false);

    // Awakened gap marked resolved in logs/gaps.json, and traces.jsonl was NOT polluted by dry-run CI
    const gaps = JSON.parse(fs.readFileSync(path.join(tmpDir, 'logs/gaps.json'), 'utf8'));
    assert.equal(gaps[0].status, 'resolved');
    assert.equal(gaps[0].resolved_by, result.mergeCommit);
    assert.deepEqual(result.resolvedGapIds, [gaps[0].gap_id]);
    const traceCount = fs.readFileSync(path.join(tmpDir, 'logs/traces.jsonl'), 'utf8').trim().split('\n').length;
    assert.equal(traceCount, 4);

    // Post-merge mount reflects v2; git revert restores v1 immediately
    assert.ok(store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-05' }).docs.some((d) => d.id === 'alder-seats-v2'));
    store.revertCommit(result.mergeCommit);
    const revertedIds = store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-05' }).docs.map((d) => d.id);
    assert.ok(revertedIds.includes('alder-seats-v1'));
    assert.ok(!revertedIds.includes('alder-seats-v2'));
    assert.ok(!revertedIds.includes('alder-hw-stipend'));
  });

  it('uses decision verdicts and summarizes only substantive answer changes', async () => {
    store.writeDoc(doc({ body: 'Daily reward: 8 coins. Claim once per day.' }));
    store.commit('Seed reward policy');
    const asOf = '2026-11-02';
    const reply = (answer) => ({ action: 'answer', state: 'RESOLVED', answer, citations: ['doc-1'] });
    const seed = mockRouter([[(_, input) => input.includes('amount'), reply('8 coins')], [() => true, reply('One claim a day')]]);
    const amount = await ask(store, { question: 'What is the daily reward amount?', asOf, complete: seed.complete });
    const limit = await ask(store, { question: 'How many claims per day?', asOf, complete: seed.complete });
    const { branch } = createKnowledgePR(store, { id: 'reward', docs: doc({ body: 'Daily reward: 12 coins. Claim once per day.' }) });
    const ci = mockRouter([
      [(system) => system.includes('impact ranker'), () => ({ ranked: [amount, limit].map((t) => ({ id: t.trace_id, likely_changed: true })) })],
      [(system) => system.includes('diff checker'), (_, input) => {
        assert.deepEqual(JSON.parse(input).map((pair) => pair.id), [amount.trace_id]);
        return { results: [{ id: amount.trace_id, changed: false, summary: 'Reward rose to 12 coins.' }] };
      }],
      [(_, input) => input.includes('What is the daily reward amount?'), reply('12 coins')],
      [() => true, reply('At most one claim per day')],
    ]);
    const report = await reviewKnowledgePR(store, { branch, asOf, complete: ci.complete, async decide(input, questions) {
      assert.deepEqual(questions.map((q) => q.name), JSON.parse(input).map((pair) => pair.id));
      assert.equal(questions.length, 2);
      return { answers: new Map([[amount.trace_id, { probability: 0.5 }], [limit.trace_id, { probability: 0.49 }]]), tokens: 25 };
    } });
    assert.deepEqual(report.impact.updated.map((row) => row.summary), ['Reward rose to 12 coins.']);
    assert.deepEqual(report.impact.preserved.map((row) => row.reason), ['Substantive answer preserved after re-check']);
    assert.equal(report.calls, ci.calls.length + 1);
    assert.equal(report.tokens, ci.calls.length * 100 + 25);
  });

  it('zero-token isolates draft and finance-overlay PRs from team history and blocks semantic conflicts', async () => {
    store.writeDoc(doc({ id: 'alder-policy', project: 'Alder', owner: 'ops-a', body: 'Alder conference travel cap is $1200.' }));
    store.commit('Seed conference cap');

    const seedLlm = mockRouter([
      [() => true, { action: 'answer', state: 'RESOLVED', answer: 'Conference travel cap is $1200 [alder-policy].', citations: ['alder-policy'] }],
    ]);
    await ask(store, { question: 'What is the Alder conference travel cap?', project: 'Alder', asOf: '2026-11-02', complete: seedLlm.complete });

    // Finance overlay PR causes 0 mount diff for team traces -> 0 LLM calls
    const finPr = createKnowledgePR(store, {
      id: 'fin-only',
      docs: doc({ id: 'alder-fin-cap', project: 'Alder', role: 'finance', body: 'Finance conference cap is $3000.' }),
    });
    const noCallLlm = mockRouter([]);
    const finReport = await reviewKnowledgePR(store, { branch: finPr.branch, asOf: '2026-11-05', complete: noCallLlm.complete });
    assert.equal(finReport.pass, true);
    assert.equal(finReport.calls, 0);
    assert.equal(finReport.impact.unaffected_count, 1);

    // Semantic conflict (no rule_key!) caught during targeted re-answer -> blocks merge
    const conflictPr = createKnowledgePR(store, {
      id: 'semantic-clash',
      docs: doc({ id: 'alder-policy-alt', project: 'Alder', owner: 'finance-ops', body: 'Alder conference travel cap is $600.' }),
    });
    const semLlm = mockRouter([
      [(s) => s.includes('impact ranker'), (_, u) => {
        const p = JSON.parse(u);
        return { ranked: p.candidates.map((c) => ({ id: c.id, likely_changed: true, reason: 'Conflicting cap.' })) };
      }],
      [() => true, {
        action: 'answer',
        state: 'CONFLICT',
        answer: 'Conflicting caps: $1200 [alder-policy] vs $600 [alder-policy-alt].',
        citations: ['alder-policy', 'alder-policy-alt'],
        followup: 'Confirm with ops-a and finance-ops.',
      }],
    ]);
    const blocked = await digestKnowledgePR(store, { branch: conflictPr.branch, asOf: '2026-11-05', complete: semLlm.complete });
    assert.equal(blocked.status, 'blocked');
    assert.equal(blocked.report.pass, false);
    assert.equal(blocked.report.conflicts[0].kind, 'semantic');
    assert.deepEqual(blocked.report.owner_confirmations[0].owners.sort(), ['finance-ops', 'ops-a']);
  });

  it('rejects invalid ISO dates, reversed valid windows, and mixed broken frontmatter with 0 LLM calls', async () => {
    const cases = [
      ['bad-slash', { id: 'd-slash', valid_from: '2026/11/01' }, /valid_from/i],
      ['bad-cal', { id: 'd-cal', valid_from: '2026-02-30' }, /valid_from/i],
      ['bad-to', { id: 'd-to', valid_from: '2026-11-01', valid_to: '2026-13-01' }, /valid_to/i],
      ['reversed', { id: 'd-rev', valid_from: '2026-11-10', valid_to: '2026-11-05' }, /valid window/i],
    ];
    const noCall = mockRouter([]);

    for (const [id, overrides, pattern] of cases) {
      const pr = createKnowledgePR(store, { id, docs: doc(overrides) });
      const out = await digestKnowledgePR(store, { branch: pr.branch, asOf: '2026-11-05', complete: noCall.complete });
      assert.equal(out.status, 'blocked');
      assert.equal(out.report.calls, 0);
      assert.match(out.report.lint.errors[0].message, pattern);
    }
    assert.equal(noCall.calls.length, 0);

    // Same-day valid window passes static lint cleanly
    const sameDay = createKnowledgePR(store, { id: 'same-day', docs: doc({ id: 'd-ok', valid_from: '2026-11-05', valid_to: '2026-11-05' }) });
    assert.equal(lintKnowledgePR(store, { branch: sameDay.branch, asOf: '2026-11-05' }).errors.length, 0);

    // Mixed valid approved doc + malformed frontmatter file returns errors without crashing mountKnowledge
    store.createBranch('pr/kb-mixed-broken');
    store.writeDoc(doc({ id: 'd-valid', project: 'Alder', valid_from: '2026-11-02' }));
    fs.writeFileSync(path.join(tmpDir, 'kb/projects/Alder/broken.md'), 'No frontmatter\n', 'utf8');
    store.commit('Mixed valid and broken docs');
    store.checkout('main');
    const mixed = lintKnowledgePR(store, { branch: 'pr/kb-mixed-broken', asOf: '2026-11-05' });
    assert.equal(mixed.errors.length, 1);
    assert.match(mixed.errors[0].message, /frontmatter/i);
  });

  it('stratifies prefilter pool so cited overflow never starves non-cited BM25 hits or open GAPs', async () => {
    const handbookLines = Array.from({ length: 10 }, (_, i) => `Section ${i + 1}: routine topic${i + 1} policy baseline.`);
    handbookLines.push('Section 11: Severity-2 escalation SLA is 45 minutes.');
    store.writeDoc(doc({ id: 'alder-handbook', project: 'Alder', body: handbookLines.join('\n') }));
    store.writeDoc(doc({ id: 'alder-coop', project: 'Alder', body: 'Regional cooperatives use Net-30 billing.' }));
    store.commit('Seed handbook and coop policy');

    // Record 16 historical Q&As in Alder::team (> poolLimit=12):
    // 10 citing alder-handbook (only the LAST one asks about escalation SLA!), 3 non-cited coop Q&As, 3 open GAPs
    const seed = mockRouter([
      [(_, u) => u.includes('GAP_Q'), { action: 'answer', state: 'GAP', answer: 'No policy found.', citations: [], missing_premise: 'missing policy', followup: 'Ask ops' }],
      [(_, u) => u.includes('COOP_Q'), { action: 'answer', state: 'RESOLVED', answer: 'Net-30 billing applies [alder-coop].', citations: ['alder-coop'] }],
      [() => true, { action: 'answer', state: 'RESOLVED', answer: 'Per handbook baseline [alder-handbook].', citations: ['alder-handbook'] }],
    ]);

    const citedIds = [];
    for (let i = 1; i <= 9; i++) {
      const t = await ask(store, { question: `What is routine topic${i} policy?`, project: 'Alder', asOf: '2026-11-01', complete: seed.complete });
      citedIds.push(t.trace_id);
    }
    const tTailCited = await ask(store, { question: 'What is the Severity-2 escalation SLA?', project: 'Alder', asOf: '2026-11-01', complete: seed.complete });
    citedIds.push(tTailCited.trace_id);

    const nonCitedIds = [];
    for (const label of ['cooperatives billing', 'cooperatives invoice', 'cooperatives settlement']) {
      const t = await ask(store, { question: `COOP_Q: What are Alder regional ${label} terms?`, project: 'Alder', asOf: '2026-11-01', complete: seed.complete });
      nonCitedIds.push(t.trace_id);
    }

    const gapIds = [];
    for (const q of [
      'GAP_Q: What is the office parking subsidy?',
      'GAP_Q: What is the gym membership allowance?',
      'GAP_Q: What is the YubiKey hardware key stipend?',
    ]) {
      const t = await ask(store, { question: q, project: 'Alder', asOf: '2026-11-01', complete: seed.complete });
      gapIds.push(t.trace_id);
    }
    const yubikeyGapId = gapIds[2];

    // PR modifies only Section 11 of alder-handbook + adds unlinked coop addendum + adds YubiKey stipend
    const updatedLines = [...handbookLines.slice(0, -1), 'Section 11: Severity-2 escalation SLA is 15 minutes.'];
    const pr = createKnowledgePR(store, {
      id: 'stratified-overflow',
      docs: [
        doc({ id: 'alder-handbook', project: 'Alder', valid_from: '2026-11-01', body: updatedLines.join('\n') }),
        doc({ id: 'alder-coop-addendum', project: 'Alder', valid_from: '2026-11-02', body: 'Regional cooperatives may opt into expedited Net-14 settlement.' }),
        doc({ id: 'alder-hw-stipend', project: 'Alder', valid_from: '2026-11-02', body: 'YubiKey hardware security key stipend is $75.' }),
      ],
    });

    let seenCandidates = [];
    const ciLlm = mockRouter([
      [(s) => s.includes('impact ranker'), (_, u) => {
        seenCandidates = JSON.parse(u).candidates;
        return { ranked: seenCandidates.map((c) => ({ id: c.id, likely_changed: false, reason: 'ok' })) };
      }],
    ]);

    await reviewKnowledgePR(store, { branch: pr.branch, asOf: '2026-11-05', complete: ciLlm.complete });
    const ids = seenCandidates.map((c) => c.id);

    assert.equal(ids.length, 12, 'Expected poolLimit = max(12, budget*3)');
    assert.ok(ids.includes(tTailCited.trace_id), 'Diff-focused BM25 must rank the relevant cited item inside Slot 1');
    for (const id of nonCitedIds) assert.ok(ids.includes(id), `Non-cited BM25 hit ${id} must not be starved`);
    for (const id of gapIds) assert.ok(ids.includes(id), `Open GAP ${id} must not be starved`);
    assert.equal(ids.filter((id) => citedIds.includes(id)).length, 6, 'Slot 1 must cap cited items at ceil(12 * 0.45) = 6');
    assert.ok(ids.indexOf(yubikeyGapId) < ids.indexOf(gapIds[0]), 'Matching GAP should rank before unrelated GAPs');
  });

  it('preserves tail edits >3000 chars in compact diffSnippet and added/cited headTail summaries', async () => {
    const filler = Array.from({ length: 45 }, (_, i) => `Paragraph ${i + 1}: ${'standard operational guidance '.repeat(3)}`).join('\n');
    const longBefore = `${filler}\nSection 46: Legacy escalation window is 45 minutes.\nEnd of handbook.`;
    const longAfter = `${filler}\nSection 46: Updated escalation window is 15 minutes.\nEnd of handbook.`;
    assert.ok(longBefore.length > 3500);

    store.writeDoc(doc({ id: 'alder-long', project: 'Alder', body: longBefore }));
    store.commit('Seed long handbook');

    const seed = mockRouter([
      [() => true, { action: 'answer', state: 'RESOLVED', answer: 'Escalation window is 45 minutes [alder-long].', citations: ['alder-long'] }],
    ]);
    await ask(store, { question: 'What is the escalation window?', project: 'Alder', asOf: '2026-11-01', complete: seed.complete });

    const longAdded = `Intro header.\n${'boilerplate '.repeat(220)}\nTail exception: emergency cap is $999.`;
    assert.ok(longAdded.length > 2500);

    const pr = createKnowledgePR(store, {
      id: 'long-tail-diff',
      docs: [
        doc({ id: 'alder-long', project: 'Alder', valid_from: '2026-11-01', body: longAfter }),
        doc({ id: 'alder-long-add', project: 'Alder', valid_from: '2026-11-02', body: longAdded }),
      ],
    });

    let capturedPayload = null;
    const ciLlm = mockRouter([
      [(s) => s.includes('impact ranker'), (_, u) => {
        capturedPayload = JSON.parse(u);
        return { ranked: capturedPayload.candidates.map((c) => ({ id: c.id, likely_changed: false, reason: 'ok' })) };
      }],
    ]);

    await reviewKnowledgePR(store, { branch: pr.branch, asOf: '2026-11-05', complete: ciLlm.complete });

    const mod = capturedPayload.delta.modified[0];
    assert.match(mod.diff, /- Section 46: Legacy escalation window is 45 minutes\./);
    assert.match(mod.diff, /\+ Section 46: Updated escalation window is 15 minutes\./);
    assert.match(mod.diff, /  Paragraph 45:/);
    assert.ok(mod.diff.length <= 1600);

    const added = capturedPayload.delta.added[0];
    assert.match(added.body, /^Intro header\./);
    assert.match(added.body, /\.\.\.\[omitted\]\.\.\./);
    assert.match(added.body, /Tail exception: emergency cap is \$999\.$/);

    const citedBody = capturedPayload.candidates[0].cited_docs[0].body;
    assert.match(citedBody, /\.\.\.\[omitted\]\.\.\./);
    assert.match(citedBody, /45 minutes/);
  });

  it('evaluates future-effective Knowledge PRs at valid_from instead of bypassing Semantic CI at 0 tokens', async () => {
    store.writeDoc(doc({ id: 'alder-cap-v1', project: 'Alder', owner: 'ops-a', valid_from: '2026-11-01', body: 'Alder meal cap is $500.' }));
    store.commit('Seed meal cap');

    const seed = mockRouter([
      [() => true, { action: 'answer', state: 'RESOLVED', answer: 'Meal cap is $500 [alder-cap-v1].', citations: ['alder-cap-v1'] }],
    ]);
    await ask(store, { question: 'What is the Alder meal cap?', project: 'Alder', asOf: '2026-11-02', complete: seed.complete });

    // Pre-approved future policy (valid_from 2026-11-10 > asOf 2026-11-05) with NO rule_key creating a semantic conflict
    const futurePr = createKnowledgePR(store, {
      id: 'future-meal-conflict',
      docs: doc({ id: 'alder-cap-future', project: 'Alder', owner: 'fin-b', valid_from: '2026-11-10', body: 'Alder meal cap is $900.' }),
    });

    let rankerScopeDate = null;
    const ciLlm = mockRouter([
      [(s) => s.includes('impact ranker'), (_, u) => {
        const p = JSON.parse(u);
        rankerScopeDate = p.scope.as_of;
        return { ranked: p.candidates.map((c) => ({ id: c.id, likely_changed: true, reason: 'Future conflicting meal cap.' })) };
      }],
      [() => true, {
        action: 'answer',
        state: 'CONFLICT',
        answer: 'Conflicting caps on 2026-11-10: $500 [alder-cap-v1] vs $900 [alder-cap-future].',
        citations: ['alder-cap-v1', 'alder-cap-future'],
        followup: 'Confirm with ops-a and fin-b.',
      }],
    ]);

    const blocked = await digestKnowledgePR(store, { branch: futurePr.branch, asOf: '2026-11-05', complete: ciLlm.complete });
    assert.equal(blocked.status, 'blocked');
    assert.equal(blocked.report.eval_as_of, '2026-11-10');
    assert.equal(rankerScopeDate, '2026-11-10');
    assert.ok(blocked.report.calls > 0, 'Future-effective PR must NOT skip Semantic CI');
    assert.equal(blocked.report.conflicts[0].kind, 'semantic');
    assert.deepEqual(blocked.report.owner_confirmations[0].owners.sort(), ['fin-b', 'ops-a']);
  });

  it('blocks non-kb/ file modifications in Knowledge PRs at 0 LLM calls, handles kb renames, and reports budget overflow', async () => {
    store.writeDoc(doc({ id: 'alder-base', project: 'Alder', body: 'Base Alder rule.' }));
    store.commit('Seed base');

    // 1. Knowledge PR touching harness/retrieval.json must be blocked at 0 tokens
    store.createBranch('pr/kb-tamper-harness');
    store.writeDoc(doc({ id: 'alder-new', project: 'Alder', body: 'Valid doc.' }));
    const ret = store.readHarness('retrieval');
    ret.top_k = 10;
    store.writeHarness('retrieval', ret);
    store.commit('Sneak harness edit inside KB PR');
    store.checkout('main');

    const noCall = mockRouter([]);
    const blocked = await digestKnowledgePR(store, { branch: 'pr/kb-tamper-harness', asOf: '2026-11-05', complete: noCall.complete });
    assert.equal(blocked.status, 'blocked');
    assert.equal(blocked.report.calls, 0);
    assert.equal(noCall.calls.length, 0);
    assert.ok(blocked.report.lint.errors.some((e) => e.path === 'harness/retrieval.json' && /only modify kb\//i.test(e.message)));

    // 2. Pure kb/ file rename lints cleanly without crashing readBaseDocs
    store.createBranch('pr/kb-rename-doc');
    fs.renameSync(path.join(tmpDir, 'kb/projects/Alder/alder-base.md'), path.join(tmpDir, 'kb/projects/Alder/alder-base-v2.md'));
    store.commit('Rename KB doc');
    store.checkout('main');
    const renameLint = lintKnowledgePR(store, { branch: 'pr/kb-rename-doc', asOf: '2026-11-05' });
    assert.equal(renameLint.errors.length, 0);

    // 3. Budget overflow reports truncated likely_changed IDs explicitly
    const seed = mockRouter([
      [() => true, { action: 'answer', state: 'RESOLVED', answer: 'Rule v1 [alder-base].', citations: ['alder-base'] }],
    ]);
    const traceIds = [];
    for (let i = 1; i <= 6; i++) {
      const t = await ask(store, { question: `Alder policy question ${i}?`, project: 'Alder', asOf: '2026-11-01', complete: seed.complete });
      traceIds.push(t.trace_id);
    }

    const overflowPr = createKnowledgePR(store, {
      id: 'overflow-check',
      docs: doc({ id: 'alder-base', project: 'Alder', body: 'Updated Alder rule affecting all 6 questions.' }),
    });
    const ciLlm = mockRouter([
      [(s) => s.includes('impact ranker'), () => ({
        ranked: traceIds.map((id) => ({ id, likely_changed: true, reason: 'Rule updated.' })),
      })],
      [(s) => s.includes('diff checker'), (_, u) => ({
        results: JSON.parse(u).map((x) => ({ id: x.id, changed: true, summary: 'Updated.' })),
      })],
      [() => true, { action: 'answer', state: 'RESOLVED', answer: 'Rule v2 [alder-base].', citations: ['alder-base'] }],
    ]);

    const rep = await reviewKnowledgePR(store, { branch: overflowPr.branch, asOf: '2026-11-05', complete: ciLlm.complete });
    assert.equal(rep.impact.reviewed_count, 4);
    assert.deepEqual(rep.impact.overflow_likely_changed_ids, traceIds.slice(4));
  });

  it('preserves pinned as_of cases across future updates (including mixed-date PRs) and syncs gaps + stale_by on revertCommitWithLedger', async () => {
    store.writeDoc(doc({ id: 'alder-seats', project: 'Alder', rule_key: 'seats', valid_from: '2026-11-01', body: 'Alder limit is 18 seats.' }));
    store.writeHarness('ci-suite', {
      cases: [
        {
          id: 'pinned_seats_nov5', project: 'Alder', role: 'team', as_of: '2026-11-05',
          question: 'What is the Alder seat limit?', expected_state: 'RESOLVED', expected_answer: '18 seats',
          must_cite: ['alder-seats'], forbidden_doc_ids: [], origin: 'seed',
        },
        {
          id: 'floating_seats_current', project: 'Alder', role: 'team', as_of: null,
          question: 'What is the Alder seat limit?', expected_state: 'RESOLVED', expected_answer: '18 seats',
          must_cite: ['alder-seats'], forbidden_doc_ids: [], origin: 'seed',
        },
      ],
    });
    store.commit('Seed pinned + floating CI suite');

    // Record Day-1 traces: one seat answer + one open YubiKey GAP
    const day1 = mockRouter([
      [(_, u) => u.includes('YubiKey'), { action: 'answer', state: 'GAP', answer: 'Not found.', citations: [], missing_premise: 'YubiKey stipend' }],
      [() => true, { action: 'answer', state: 'RESOLVED', answer: '18 seats [alder-seats].', citations: ['alder-seats'] }],
    ]);
    const tSeats = await ask(store, { question: 'What is the Alder seat limit?', project: 'Alder', asOf: '2026-11-05', userId: 'alice', complete: day1.complete });
    const tGap = await ask(store, { question: 'What is the YubiKey stipend?', project: 'Alder', asOf: '2026-11-05', userId: 'bob', complete: day1.complete });
    const [origGap] = JSON.parse(fs.readFileSync(path.join(tmpDir, 'logs/gaps.json'), 'utf8'));

    // Mixed-date PR: future seat update (2026-11-06) + retroactive YubiKey stipend (2026-11-02)
    const pr = createKnowledgePR(store, {
      id: 'mixed-nov6',
      docs: [
        doc({ id: 'alder-seats-v2', project: 'Alder', rule_key: 'seats', valid_from: '2026-11-06', supersedes: ['alder-seats'], body: 'Alder limit is 27 seats.' }),
        doc({ id: 'alder-hw', project: 'Alder', valid_from: '2026-11-02', body: 'YubiKey stipend is $75.' }),
      ],
    });
    const ciLlm = mockRouter([
      [(s) => s.includes('impact ranker'), () => ({
        ranked: [
          { id: tSeats.trace_id, likely_changed: true, reason: 'Seats updated on 11/06' },
          { id: tGap.trace_id, likely_changed: true, reason: 'YubiKey stipend added' },
        ],
      })],
      [(s) => s.includes('diff checker'), { results: [{ id: tSeats.trace_id, changed: true, summary: '18 -> 27 seats' }] }],
      [(_, u) => u.includes('YubiKey'), { action: 'answer', state: 'RESOLVED', answer: '$75 stipend [alder-hw].', citations: ['alder-hw'] }],
      [() => true, { action: 'answer', state: 'RESOLVED', answer: '27 seats [alder-seats-v2].', citations: ['alder-seats-v2'] }],
    ]);

    const merged = await digestKnowledgePR(store, { branch: pr.branch, asOf: '2026-11-06', complete: ciLlm.complete });
    assert.equal(merged.status, 'merged');
    // Only the floating case is marked stale; pinned 11/05 case stays active despite mixed-date PR!
    assert.deepEqual(merged.staleCaseIds, ['floating_seats_current']);
    const suiteMerged = store.readHarness('ci-suite').cases;
    assert.equal(suiteMerged.find((c) => c.id === 'pinned_seats_nov5').stale, undefined);
    assert.equal(suiteMerged.find((c) => c.id === 'floating_seats_current').stale, true);
    assert.equal(suiteMerged.find((c) => c.id === 'floating_seats_current').stale_by, merged.mergeCommit);

    // Revert by short SHA: reopens gaps.json (preserving gap_id & users) AND un-marks stale CI case!
    const rev = revertCommitWithLedger(store, merged.mergeCommit.slice(0, 7));
    assert.equal(rev.reverted, merged.mergeCommit);
    assert.deepEqual(rev.reopenedGapIds, [origGap.gap_id]);
    assert.deepEqual(rev.restoredStaleCaseIds, ['floating_seats_current']);

    const [reopenedGap] = JSON.parse(fs.readFileSync(path.join(tmpDir, 'logs/gaps.json'), 'utf8'));
    assert.equal(reopenedGap.gap_id, origGap.gap_id);
    assert.deepEqual(reopenedGap.asked_by_users, ['bob']);
    assert.equal(reopenedGap.status, 'open');
    assert.equal(reopenedGap.resolved_by, undefined);
    assert.equal(reopenedGap.reopened_by, rev.commit);

    const suiteReverted = store.readHarness('ci-suite').cases;
    assert.equal(suiteReverted.find((c) => c.id === 'floating_seats_current').stale, undefined);
    assert.equal(suiteReverted.find((c) => c.id === 'floating_seats_current').stale_by, undefined);

    // Re-applying a retroactive edit <= 2026-11-05 DOES mark the pinned 11/05 case stale and cleanly re-resolves the gap
    const pr2 = createKnowledgePR(store, {
      id: 'retroactive-fix',
      docs: [
        doc({ id: 'alder-seats', project: 'Alder', rule_key: 'seats', valid_from: '2026-11-01', body: 'Corrected Alder limit is 20 seats.' }),
        doc({ id: 'alder-hw', project: 'Alder', valid_from: '2026-11-02', body: 'YubiKey stipend is $75.' }),
      ],
    });
    const merged2 = await digestKnowledgePR(store, { branch: pr2.branch, asOf: '2026-11-06', complete: ciLlm.complete });
    assert.deepEqual(merged2.staleCaseIds.sort(), ['floating_seats_current', 'pinned_seats_nov5']);
    const [resolvedAgain] = JSON.parse(fs.readFileSync(path.join(tmpDir, 'logs/gaps.json'), 'utf8'));
    assert.equal(resolvedAgain.gap_id, origGap.gap_id);
    assert.equal(resolvedAgain.status, 'resolved');
    assert.equal(resolvedAgain.resolved_by, merged2.mergeCommit);
    assert.equal(resolvedAgain.reopened_by, undefined);
  });
});
