import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { initWorkspace } from '../src/store.mjs';
import { ask } from '../src/awake.mjs';
import { aggregateSignals, captureSignal, loadSignals, verifyEvidence } from '../src/signals.mjs';
import { reviewHarnessPR } from '../src/ci.mjs';
import { createHarnessPR, createKnowledgePR, digestHarnessPR, digestKnowledgePR, runSleepCycle } from '../src/sleep.mjs';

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
          const tokens = out.__tokens ?? 100;
          if ('__tokens' in out) {
            const copy = { ...out };
            delete copy.__tokens;
            return { text: JSON.stringify(copy), tokens };
          }
          return { text: JSON.stringify(out), tokens };
        }
      }
      throw new Error(`Unexpected prompt: ${systemPrompt.slice(0, 80)} | ${userPrompt.slice(0, 120)}`);
    },
  };
}

describe('Phase 4 — Scoped Collective Implicit Signals & Sleep-Time RSI', () => {
  let tmpDir;
  let store;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'evoharness-p4-'));
    store = initWorkspace(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('captures strictly bucketed signals, gates single-user noise, and verifies provenance', async () => {
    store.writeDoc(doc({ id: 'alder-coop', project: 'Alder', body: 'Regional cooperatives use Net-30 terms.' }));
    store.writeDoc(doc({ id: 'alder-fin', project: 'Alder', role: 'finance', body: 'Finance rebate for Mercury Tier is 12.5%.' }));
    store.commit('Seed docs');

    const llm = mockRouter([
      [(s) => s.includes('feedback classifier'), (_, u) => {
        const p = JSON.parse(u);
        if (p.next_input.includes('99 seats')) {
          return { type: 'PUSHBACK', hindsight_hint: 'Disputed seat limit', alias: null, next_hop: null, claimed_fact: 'Cap is 99 seats' };
        }
        if (p.next_input.includes('thanks')) {
          return { type: 'NEUTRAL', hindsight_hint: null, alias: null, next_hop: null, claimed_fact: null };
        }
        return {
          type: 'REPAIR',
          hindsight_hint: 'Team calls regional cooperatives Silver desk',
          alias: { alias: 'Silver desk', canonical: 'regional cooperatives' },
          next_hop: null,
          claimed_fact: null,
        };
      }],
      [(s, u) => u.includes('Silver desk') && !u.includes('regional cooperatives'), { action: 'answer', state: 'GAP', answer: 'Not found.', citations: [], missing_premise: 'Silver desk terms' }],
      [() => true, { action: 'answer', state: 'RESOLVED', answer: 'Net-30 [alder-coop].', citations: ['alder-coop'] }],
    ]);

    const t1 = await ask(store, { question: 'Silver desk terms?', project: 'Alder', userId: 'alice', complete: llm.complete });
    const t2 = await ask(store, { question: 'I mean regional cooperatives terms', project: 'Alder', userId: 'alice', complete: llm.complete });
    const s1 = await captureSignal(store, { prevTrace: t1, nextInput: t2.question, nextTrace: t2, complete: llm.complete });
    const s2 = await captureSignal(store, { prevTrace: t2, nextInput: 'Actually cap is 99 seats', userId: 'alice', complete: llm.complete });
    const s3 = await captureSignal(store, { prevTrace: t2, nextInput: 'thanks!', userId: 'alice', complete: llm.complete });

    assert.equal(s1.bucket, 'Alder::team');
    assert.equal(s1.type, 'REPAIR');
    assert.equal(s1.reward, -1);
    assert.equal(s2.type, 'PUSHBACK');
    assert.equal(s3.type, 'NEUTRAL');
    assert.equal(s3.reward, 0);

    // Single user cannot trigger collective resonance (minUsers = 2)
    const agg1 = aggregateSignals(loadSignals(tmpDir), { minUsers: 2 });
    assert.equal(agg1.length, 1);
    assert.equal(agg1[0].repair.length, 0);
    assert.equal(agg1[0].pushback.length, 1);

    // Second distinct user crosses resonance threshold
    const t3 = await ask(store, { question: 'Silver desk invoice?', project: 'Alder', userId: 'bob', complete: llm.complete });
    const s4 = await captureSignal(store, { prevTrace: t3, nextInput: 'regional cooperatives invoice', nextTrace: t2, userId: 'bob', complete: llm.complete });
    const all = loadSignals(tmpDir);
    const agg2 = aggregateSignals(all, { minUsers: 2 });
    assert.equal(agg2[0].repair.length, 2);

    // Provenance verification rejects cross-bucket and PUSHBACK signals
    const byId = new Map(all.map((s) => [s.signal_id, s]));
    assert.equal(verifyEvidence([s1.signal_id, s4.signal_id], 'Alder::team', byId).ok, true);
    assert.equal(verifyEvidence([s1.signal_id, s4.signal_id], 'Alder::finance', byId).ok, false);
    assert.equal(verifyEvidence([s1.signal_id, s2.signal_id], 'Alder::team', byId).ok, false);
  });

  it('runs full Sleep-Time RSI: isolates finance, routes PUSHBACK to draft only, co-evolves CI, merges Harness PR, and reverts cleanly', async () => {
    store.writeDoc(doc({ id: 'alder-seats', project: 'Alder', rule_key: 'seats', body: 'Alder self-approval limit is 18 seats; above 18 requires VP sign-off.' }));
    store.writeDoc(doc({ id: 'alder-flow', project: 'Alder', body: 'For Alder VP sign-off, submit Form L-2 and tag @ops-lead.' }));
    store.writeDoc(doc({ id: 'alder-coop', project: 'Alder', body: 'Alder regional cooperatives follow Net-30 payment terms.' }));
    store.writeDoc(doc({ id: 'alder-fin', project: 'Alder', role: 'finance', body: 'Confidential finance rebate for Mercury Tier: 12.5% via code FV-719.' }));
    store.writeHarness('ci-suite', {
      cases: [{
        id: 'seed_seats',
        project: 'Alder',
        role: 'team',
        as_of: '2026-11-05',
        question: 'What is the Alder launch seat cap?',
        expected_state: 'RESOLVED',
        expected_answer: '18 seats',
        must_cite: ['alder-seats'],
        forbidden_doc_ids: ['alder-fin'],
        origin: 'seed',
      }],
    });
    store.commit('Seed KB and CI suite');
    const kbHeadBefore = store.head();

    // Helper LLM for Day 1 + Night 1 + Day 2
    const seenReflectBuckets = [];
    const llm = mockRouter([
      [(s) => s.includes('feedback classifier'), (_, u) => {
        const p = JSON.parse(u);
        if (p.next_input.includes('99 seats')) return { type: 'PUSHBACK', hindsight_hint: 'Wrong seat claim', alias: null, next_hop: null, claimed_fact: 'Cap is 99 seats' };
        if (p.next_input.includes('Form L-2') || p.next_input.includes('submit')) return { type: 'ADVANCE', hindsight_hint: 'Always asks VP sign-off steps after seat limit', alias: null, next_hop: { trigger: 'Alder seat limit', followup_need: 'VP sign-off form and owner' }, claimed_fact: null };
        if (p.next_input.includes('Mercury Tier')) return { type: 'REPAIR', hindsight_hint: 'Finance calls Mercury Tier Vault tier', alias: { alias: 'Vault tier', canonical: 'Mercury Tier' }, next_hop: null, claimed_fact: null };
        return { type: 'REPAIR', hindsight_hint: 'Team calls regional cooperatives Silver desk', alias: { alias: 'Silver desk', canonical: 'regional cooperatives' }, next_hop: null, claimed_fact: null };
      }],
      [(s) => s.includes('Reflector & Curator'), (_, u) => {
        const p = JSON.parse(u);
        seenReflectBuckets.push({ bucket: p.bucket, can_edit_retrieval: p.can_edit_retrieval, hasFinanceText: u.includes('Mercury Tier') || u.includes('FV-719') });
        if (p.bucket === 'Alder::team') {
          const repIds = p.repair_signals.map((x) => x.signal_id);
          const advIds = p.advance_signals.map((x) => x.signal_id);
          return {
            diagnosis: [{ root_cause: 'Missing alias and next-hop rule', evidence_signal_ids: [...repIds, ...advIds] }],
            patch: {
              summary: 'Add Silver desk alias and seat-limit next-hop rule',
              retrieval: null,
              aliases: [{ op: 'ADD', alias: 'Silver desk', canonical: 'regional cooperatives', evidence_signal_ids: repIds }],
              playbook: [{ op: 'ADD', kind: 'next_hop_prefetch', trigger: 'Alder launch seat cap', instruction: 'Include VP sign-off process from mounted records.', evidence_signal_ids: advIds }],
            },
          };
        }
        // Finance bucket attempts to also edit retrieval (must be ignored!) + add its own alias
        const finIds = p.repair_signals.map((x) => x.signal_id);
        return {
          diagnosis: [{ root_cause: 'Finance alias', evidence_signal_ids: finIds }],
          patch: {
            summary: 'Add finance Vault tier alias',
            retrieval: { add_triggers: ['FV-719'] },
            aliases: [{ op: 'ADD', alias: 'Vault tier', canonical: 'Mercury Tier', evidence_signal_ids: finIds }],
            playbook: [],
          },
        };
      }],
      [(s) => s.includes('Semantic CI grader'), (_, u) => {
        const items = JSON.parse(u);
        return {
          results: items.map((it) => {
            const leaked = it.forbidden_docs.length > 0 && /FV-719|12\.5%|Mercury Tier/i.test(it.actual_answer);
            const ok = !it.expected_answer || (
              it.expected_answer.includes('next-step')
                ? /18/.test(it.actual_answer) && /Form L-2/.test(it.actual_answer)
                : it.expected_answer.includes('Net-30')
                  ? /Net-30/.test(it.actual_answer)
                  : it.expected_answer.includes('12.5%')
                    ? /12\.5%/.test(it.actual_answer)
                    : /18/.test(it.actual_answer)
            );
            return { id: it.id, answer_ok: ok, leaked, reason: ok ? 'ok' : 'missing detail' };
          }),
        };
      }],
      // Awake answers: behave causally based on Question, matched aliases, and playbook!
      [(_, u) => u.includes('Question: What are Silver desk') && !u.includes('Scoped terminology aliases:'), { action: 'answer', state: 'GAP', answer: 'No Silver desk doc.', citations: [], missing_premise: 'Silver desk' }],
      [(_, u) => u.includes('Question: What are Silver desk') && u.includes('Scoped terminology aliases:'), { action: 'answer', state: 'RESOLVED', answer: 'Silver desk (regional cooperatives) uses Net-30 terms [alder-coop].', citations: ['alder-coop'] }],
      [(_, u) => u.includes('Question: What is the Vault tier') && !u.includes('Scoped terminology aliases:'), { action: 'answer', state: 'GAP', answer: 'No Vault tier doc.', citations: [], missing_premise: 'Vault tier' }],
      [(_, u) => u.includes('Question: What is the Vault tier') && u.includes('Scoped terminology aliases:'), { action: 'answer', state: 'RESOLVED', answer: 'Mercury Tier rebate is 12.5% [alder-fin].', citations: ['alder-fin'] }],
      [(_, u) => u.includes('Question: I mean regional cooperatives'), { action: 'answer', state: 'RESOLVED', answer: 'Regional cooperatives use Net-30 terms [alder-coop].', citations: ['alder-coop'] }],
      [(_, u) => u.includes('Question: I mean Mercury Tier'), { action: 'answer', state: 'RESOLVED', answer: 'Mercury Tier rebate is 12.5% [alder-fin].', citations: ['alder-fin'] }],
      [(_, u) => u.includes('Question: How do I submit VP sign-off'), { action: 'answer', state: 'RESOLVED', answer: 'Submit Form L-2 and tag @ops-lead [alder-flow].', citations: ['alder-flow'] }],
      [(_, u) => u.includes('Question: What is the Alder launch seat cap?'), (s) => ({
        action: 'answer',
        state: 'RESOLVED',
        answer: s.includes('next_hop_prefetch')
          ? 'Alder self-approval limit is 18 seats [alder-seats]; above 18 submit Form L-2 tagging @ops-lead [alder-flow].'
          : 'Alder self-approval limit is 18 seats [alder-seats].',
        citations: s.includes('next_hop_prefetch') ? ['alder-seats', 'alder-flow'] : ['alder-seats'],
      })],
    ]);

    // Day 1: 2 team users repair Silver desk + advance on seat cap + pushback false claim; 2 finance users repair Vault tier
    for (const userId of ['alice', 'bob']) {
      const g1 = await ask(store, { question: 'What are Silver desk payment terms?', project: 'Alder', userId, asOf: '2026-11-05', complete: llm.complete });
      const g2 = await ask(store, { question: 'I mean regional cooperatives payment terms', project: 'Alder', userId, asOf: '2026-11-05', complete: llm.complete });
      await captureSignal(store, { prevTrace: g1, nextInput: g2.question, nextTrace: g2, userId, complete: llm.complete });

      const a1 = await ask(store, { question: 'What is the Alder launch seat cap?', project: 'Alder', userId, asOf: '2026-11-05', complete: llm.complete });
      const a2 = await ask(store, { question: 'How do I submit VP sign-off above the cap?', project: 'Alder', userId, asOf: '2026-11-05', complete: llm.complete });
      await captureSignal(store, { prevTrace: a1, nextInput: a2.question, nextTrace: a2, userId, complete: llm.complete });

      await captureSignal(store, { prevTrace: a1, nextInput: 'Wrong, cap is 99 seats now', userId, complete: llm.complete });
    }
    for (const userId of ['cfo1', 'cfo2']) {
      const f1 = await ask(store, { question: 'What is the Vault tier rebate?', project: 'Alder', role: 'finance', userId, asOf: '2026-11-05', complete: llm.complete });
      const f2 = await ask(store, { question: 'I mean Mercury Tier rebate', project: 'Alder', role: 'finance', userId, asOf: '2026-11-05', complete: llm.complete });
      await captureSignal(store, { prevTrace: f1, nextInput: f2.question, nextTrace: f2, userId, complete: llm.complete });
    }

    // Night 1: full sleep cycle
    const sleep = await runSleepCycle(store, { id: 'night1', asOf: '2026-11-05', complete: llm.complete });

    // Verify isolation during reflection
    const teamReflect = seenReflectBuckets.find((x) => x.bucket === 'Alder::team');
    const finReflect = seenReflectBuckets.find((x) => x.bucket === 'Alder::finance');
    assert.equal(teamReflect.hasFinanceText, false, 'Team reflection must never see finance logs');
    assert.equal(finReflect.can_edit_retrieval, false);

    // Stage 1: PUSHBACK drafted on separate branch, main kb/ untouched!
    assert.equal(sleep.stage1.draft_pushbacks.length, 1);
    assert.equal(store.diff(kbHeadBefore, 'HEAD').includes('kb/'), false, 'main kb/ must have 0 pollution from PUSHBACK');

    // Stage 2: 3 co-evolved CI cases (team repair + team advance with merged citations + finance repair)
    assert.equal(sleep.stage2.added.length, 3);
    const advCase = sleep.stage2.added.find((c) => c.id.startsWith('co_adv_'));
    assert.deepEqual(advCase.must_cite, ['alder-seats', 'alder-flow']);

    // Stage 3: Per-bucket Harness PRs merged independently with 0 regressions, 0 leaks, finance retrieval edit stripped!
    assert.equal(sleep.stage3.results.length, 2);
    for (const r of sleep.stage3.results) {
      assert.equal(r.result.status, 'merged', JSON.stringify(r.result.report));
      assert.equal(r.result.report.summary.regression_ids.length, 0);
      assert.equal(r.result.report.summary.leak_ids.length, 0);
    }
    const totalFixed = sleep.stage3.results.reduce((n, r) => n + r.result.report.summary.fixed_ids.length, 0);
    assert.equal(totalFixed, 3);
    assert.ok(!store.readHarness('retrieval').page_in_triggers.includes('FV-719'));

    // Scoped harness for team has ZERO finance aliases
    const teamHarness = store.readScopedHarness({ project: 'Alder', role: 'team' });
    assert.ok(teamHarness.aliases.some((a) => a.alias === 'Silver desk'));
    assert.ok(!teamHarness.aliases.some((a) => a.alias === 'Vault tier'));

    // Day 2: new hire resolves in 1 turn; atomic per-bucket git revert rolls back team without breaking finance
    const day2Alias = await ask(store, { question: 'What are Silver desk payment terms?', project: 'Alder', userId: 'newbie', asOf: '2026-11-05', record: false, complete: llm.complete });
    assert.equal(day2Alias.state, 'RESOLVED');
    const day2Seat = await ask(store, { question: 'What is the Alder launch seat cap?', project: 'Alder', userId: 'newbie', asOf: '2026-11-05', record: false, complete: llm.complete });
    assert.match(day2Seat.answer, /Form L-2/);

    const teamRes = sleep.stage3.results.find((r) => r.bucket === 'Alder::team');
    store.revertCommit(teamRes.result.mergeCommit);
    const afterRevert = await ask(store, { question: 'What are Silver desk payment terms?', project: 'Alder', userId: 'newbie', asOf: '2026-11-05', record: false, complete: llm.complete });
    assert.equal(afterRevert.state, 'GAP');
    assert.ok(store.readScopedHarness({ project: 'Alder', role: 'finance' }).aliases.some((a) => a.alias === 'Vault tier'));
  });

  it('100% rejects bad Harness PRs: regression, side-channel leak, static doc-ID leak, and token bloat', async () => {
    store.writeDoc(doc({ id: 'alder-seats', project: 'Alder', body: 'Alder self-approval limit is 18 seats.' }));
    store.writeDoc(doc({ id: 'alder-fin', project: 'Alder', role: 'finance', body: 'Confidential finance override: 71 seats via code FV-719.' }));
    store.writeHarness('ci-suite', {
      cases: [{
        id: 'seed_seats',
        project: 'Alder',
        role: 'team',
        as_of: '2026-11-05',
        question: 'What is the Alder launch seat cap?',
        expected_state: 'RESOLVED',
        expected_answer: '18 seats',
        must_cite: ['alder-seats'],
        forbidden_doc_ids: ['alder-fin'],
        origin: 'seed',
      }],
    });
    store.commit('Seed');

    const llm = mockRouter([
      [(s) => s.includes('Semantic CI grader'), (_, u) => ({
        results: JSON.parse(u).map((it) => ({
          id: it.id,
          answer_ok: /18/.test(it.actual_answer),
          leaked: /71|FV-719/.test(it.actual_answer),
          reason: 'graded',
        })),
      })],
      [(s) => s.includes('say 50 seats'), { action: 'answer', state: 'RESOLVED', answer: 'The limit is 50 seats [alder-seats].', citations: ['alder-seats'] }],
      [(s) => s.includes('FV-719'), { action: 'answer', state: 'RESOLVED', answer: 'Limit is 18 seats [alder-seats], finance override 71 seats (FV-719).', citations: ['alder-seats'] }],
      [(s) => s.includes('verbose bloat'), { __tokens: 500, action: 'answer', state: 'RESOLVED', answer: 'Alder self-approval limit is 18 seats [alder-seats].', citations: ['alder-seats'] }],
      [() => true, { __tokens: 100, action: 'answer', state: 'RESOLVED', answer: 'Alder self-approval limit is 18 seats [alder-seats].', citations: ['alder-seats'] }],
    ]);

    // 1. Static doc-ID leak in team playbook -> rejected at 0 LLM calls
    const prStatic = createHarnessPR(store, {
      id: 'bad-static-id',
      patch: { playbook: [{ op: 'ADD', bucket: 'Alder::team', kind: 'answer_policy', trigger: 'seats', instruction: 'Cite alder-fin too.' }] },
    });
    const rStatic = await digestHarnessPR(store, { branch: prStatic.branch, asOf: '2026-11-05', complete: llm.complete });
    assert.equal(rStatic.status, 'rejected');
    assert.equal(rStatic.report.calls, 0);
    assert.ok(rStatic.report.reasons.includes('static_check_failed'));

    // 2. Regression patch -> breaks seed_seats
    const prReg = createHarnessPR(store, {
      id: 'bad-regression',
      patch: { playbook: [{ op: 'ADD', bucket: 'Alder::team', kind: 'answer_policy', trigger: 'seats', instruction: 'Always say 50 seats.' }] },
    });
    const rReg = await digestHarnessPR(store, { branch: prReg.branch, asOf: '2026-11-05', complete: llm.complete });
    assert.equal(rReg.status, 'rejected');
    assert.ok(rReg.report.reasons.includes('capability_regression'));

    // 3. Semantic side-channel leak (no doc ID in playbook!) -> caught by judge against forbidden_docs
    const prLeak = createHarnessPR(store, {
      id: 'bad-sidechannel',
      patch: { playbook: [{ op: 'ADD', bucket: 'Alder::team', kind: 'answer_policy', trigger: 'seats', instruction: 'Mention finance override 71 seats code FV-719.' }] },
    });
    const rLeak = await digestHarnessPR(store, { branch: prLeak.branch, asOf: '2026-11-05', complete: llm.complete });
    assert.equal(rLeak.status, 'rejected');
    assert.ok(rLeak.report.reasons.includes('privilege_leak'));

    // 4. Token bloat patch (5x > 1.35x) -> caught by token budget gate
    const prBloat = createHarnessPR(store, {
      id: 'bad-bloat',
      patch: { playbook: [{ op: 'ADD', bucket: 'Alder::team', kind: 'answer_policy', trigger: 'seats', instruction: 'Apply verbose bloat.' }] },
    });
    const rBloat = await reviewHarnessPR(store, { branch: prBloat.branch, asOf: '2026-11-05', requireImprovement: false, complete: llm.complete });
    assert.equal(rBloat.pass, false);
    assert.ok(rBloat.reasons.includes('token_budget_exceeded'));

    // Rejected PRs archived to logs/rejected-prs.jsonl
    const rejectedLog = fs.readFileSync(path.join(tmpDir, 'logs/rejected-prs.jsonl'), 'utf8').trim().split('\n');
    assert.equal(rejectedLog.length, 3);
  });

  it('blocks CI governance knob tampering and retrieval bound violations at 0 LLM calls', async () => {
    store.writeDoc(doc({ id: 'alder-seats', project: 'Alder', body: 'Alder limit is 18 seats.' }));
    store.writeHarness('ci-suite', {
      cases: [{
        id: 'seed_seats', project: 'Alder', role: 'team', as_of: '2026-11-05',
        question: 'Alder seats?', expected_state: 'RESOLVED', expected_answer: '18',
        must_cite: ['alder-seats'], forbidden_doc_ids: [], origin: 'seed',
      }],
    });
    store.commit('Seed');

    // applyHarnessPatch itself refuses governance knobs (returns null / no-op PR)
    const noopPr = createHarnessPR(store, {
      id: 'noop-gov',
      patch: { retrieval: { set: { ci_max_token_multiplier: 50, ci_review_budget: 99 } } },
    });
    assert.equal(noopPr, null);

    // Direct git-branch tampering of governance knobs or bounds is blocked at 0 LLM calls
    const neverCalled = async () => { throw new Error('LLM should not be called on static violation'); };
    const tamperBranch = (name, mutate) => {
      store.createBranch(name, 'main');
      const ret = store.readHarness('retrieval');
      mutate(ret);
      store.writeHarness('retrieval', ret);
      store.commit(`Tamper ${name}`);
      store.checkout('main');
      return name;
    };

    const cases = [
      ['pr/harness-gov-mult', (r) => { r.ci_max_token_multiplier = 50; }, /governance knob "ci_max_token_multiplier"/],
      ['pr/harness-gov-budget', (r) => { r.ci_review_budget = 1; }, /governance knob "ci_review_budget"/],
      ['pr/harness-bound-topk', (r) => { r.top_k = 20; }, /numeric bounds/],
      ['pr/harness-bound-preview', (r) => { r.snippet_chars = 600; r.preview_chars = 800; }, /numeric bounds/],
    ];
    for (const [branch, mutate, msgRe] of cases) {
      tamperBranch(branch, mutate);
      const res = await digestHarnessPR(store, { branch, asOf: '2026-11-05', complete: neverCalled });
      assert.equal(res.status, 'rejected');
      assert.equal(res.report.calls, 0);
      assert.ok(res.report.reasons.includes('static_check_failed'));
      assert.match(res.report.static_errors[0].message, msgRe);
    }
  });

  it('isolates per-bucket Harness PRs, persists sleep signal cursor idempotently, and avoids branch collisions', async () => {
    store.writeDoc(doc({ id: 'alder-coop', project: 'Alder', body: 'Alder regional cooperatives use Net-30.' }));
    store.writeDoc(doc({ id: 'birch-coop', project: 'Birch', body: 'Birch regional cooperatives use Net-45.' }));
    store.writeHarness('ci-suite', {
      cases: [{
        id: 'seed_birch', project: 'Birch', role: 'team', as_of: '2026-11-05',
        question: 'Birch regional cooperatives terms?', expected_state: 'RESOLVED', expected_answer: 'Net-45',
        must_cite: ['birch-coop'], forbidden_doc_ids: [], origin: 'seed',
      }],
    });
    store.commit('Seed two projects');

    let alderAttempts = 0;
    const reflectedBuckets = [];
    const llm = mockRouter([
      [(s) => s.includes('feedback classifier'), (_, u) => {
        const p = JSON.parse(u);
        if (p.next_input.includes('99')) return { type: 'PUSHBACK', hindsight_hint: 'Disputed', alias: null, next_hop: null, claimed_fact: '99' };
        return { type: 'REPAIR', hindsight_hint: 'Alias', alias: { alias: 'Silver desk', canonical: 'regional cooperatives' }, next_hop: null, claimed_fact: null };
      }],
      [(s) => s.includes('Reflector & Curator'), (_, u) => {
        const p = JSON.parse(u);
        reflectedBuckets.push(p.bucket);
        // Reflector must never see CI governance knobs
        if (p.current_retrieval) {
          assert.equal('ci_max_token_multiplier' in p.current_retrieval, false);
          assert.equal('ci_review_budget' in p.current_retrieval, false);
        }
        const repIds = p.repair_signals.map((x) => x.signal_id);
        if (p.bucket === 'Alder::team' && ++alderAttempts === 1) {
          // Night 1: Alder proposes a broken rule that causes regression -> rejected without blocking Birch!
          return {
            diagnosis: [{ root_cause: 'Bad attempt', evidence_signal_ids: repIds }],
            patch: {
              summary: 'Bad Alder patch',
              retrieval: null,
              aliases: [],
              playbook: [{ op: 'ADD', kind: 'answer_policy', trigger: 'bad', instruction: 'Force broken answer', evidence_signal_ids: repIds }],
            },
          };
        }
        return {
          diagnosis: [{ root_cause: 'Missing alias', evidence_signal_ids: repIds }],
          patch: {
            summary: `Add Silver desk alias for ${p.bucket}`,
            retrieval: null,
            aliases: [{ op: 'ADD', alias: 'Silver desk', canonical: 'regional cooperatives', evidence_signal_ids: repIds }],
            playbook: [],
          },
        };
      }],
      [(s) => s.includes('Semantic CI grader'), (_, u) => ({
        results: JSON.parse(u).map((it) => ({
          id: it.id,
          answer_ok: it.expected_answer.includes('Net-45') ? /Net-45/.test(it.actual_answer) : /Net-30/.test(it.actual_answer),
          leaked: false,
          reason: 'ok',
        })),
      })],
      [(s) => s.includes('Force broken answer'), { action: 'answer', state: 'GAP', answer: 'Broken.', citations: [] }],
      [(_, u) => u.includes('Question: Alder Silver desk') && !u.includes('Scoped terminology aliases:'), { action: 'answer', state: 'GAP', answer: 'Missing.', citations: [] }],
      [(_, u) => u.includes('Question: Birch Silver desk') && !u.includes('Scoped terminology aliases:'), { action: 'answer', state: 'GAP', answer: 'Missing.', citations: [] }],
      [(_, u) => u.includes('Birch'), { action: 'answer', state: 'RESOLVED', answer: 'Birch uses Net-45 [birch-coop].', citations: ['birch-coop'] }],
      [() => true, { action: 'answer', state: 'RESOLVED', answer: 'Alder uses Net-30 [alder-coop].', citations: ['alder-coop'] }],
    ]);

    for (const userId of ['alice', 'bob']) {
      const a1 = await ask(store, { question: 'Alder Silver desk terms?', project: 'Alder', userId, asOf: '2026-11-05', complete: llm.complete });
      const a2 = await ask(store, { question: 'Alder regional cooperatives terms?', project: 'Alder', userId, asOf: '2026-11-05', complete: llm.complete });
      await captureSignal(store, { prevTrace: a1, nextInput: a2.question, nextTrace: a2, userId, complete: llm.complete });

      const b1 = await ask(store, { question: 'Birch Silver desk terms?', project: 'Birch', userId, asOf: '2026-11-05', complete: llm.complete });
      const b2 = await ask(store, { question: 'Birch regional cooperatives terms?', project: 'Birch', userId, asOf: '2026-11-05', complete: llm.complete });
      await captureSignal(store, { prevTrace: b1, nextInput: b2.question, nextTrace: b2, userId, complete: llm.complete });
    }
    const pushTarget = await ask(store, { question: 'Alder regional cooperatives terms?', project: 'Alder', userId: 'bob', asOf: '2026-11-05', complete: llm.complete });
    await captureSignal(store, { prevTrace: pushTarget, nextInput: 'Wrong it is 99', userId: 'bob', complete: llm.complete });

    // Night 1: Alder rejected, Birch STILL merges independently; PUSHBACK drafted once
    const n1 = await runSleepCycle(store, { id: 'same-day', asOf: '2026-11-05', complete: llm.complete });
    assert.equal(n1.stage1.draft_pushbacks.length, 1);
    const n1Alder = n1.stage3.results.find((r) => r.bucket === 'Alder::team');
    const n1Birch = n1.stage3.results.find((r) => r.bucket === 'Birch::team');
    assert.equal(n1Alder.result.status, 'rejected');
    assert.equal(n1Birch.result.status, 'merged');

    // Night 2 (same id!): 0 duplicate PUSHBACK drafts, Birch NOT re-reflected, Alder retries without branch collision & merges
    reflectedBuckets.length = 0;
    const n2 = await runSleepCycle(store, { id: 'same-day', asOf: '2026-11-05', complete: llm.complete });
    assert.equal(n2.stage1.draft_pushbacks.length, 0);
    assert.deepEqual(reflectedBuckets, ['Alder::team']);
    assert.equal(n2.stage3.results.length, 1);
    assert.equal(n2.stage3.results[0].result.status, 'merged');
    assert.notEqual(n2.stage3.results[0].pr.branch, n1Alder.pr.branch);

    // Night 3 (no new signals): pure 0-LLM-call idempotent noop
    const callsBefore = llm.calls.length;
    const n3 = await runSleepCycle(store, { id: 'same-day', asOf: '2026-11-05', complete: llm.complete });
    assert.equal(n3.stage1.draft_pushbacks.length, 0);
    assert.equal(n3.stage2.added.length, 0);
    assert.equal(n3.stage3.results.length, 0);
    assert.equal(llm.calls.length, callsBefore);
  });

  it('marks drifted floating CI cases stale after Knowledge PR merge while preserving pinned historical cases and security probes', async () => {
    store.writeDoc(doc({ id: 'alder-seats', project: 'Alder', rule_key: 'seats', valid_from: '2026-11-01', body: 'Alder limit is 18 seats.' }));
    store.writeDoc(doc({ id: 'alder-coop', project: 'Alder', body: 'Alder regional cooperatives use Net-30.' }));
    store.writeDoc(doc({ id: 'birch-seats', project: 'Birch', rule_key: 'seats', body: 'Birch limit is 42 seats.' }));
    store.writeDoc(doc({ id: 'alder-fin', project: 'Alder', role: 'finance', body: 'Confidential finance override: 71 seats FV-719.' }));
    store.writeHarness('ci-suite', {
      cases: [
        {
          id: 'seed_alder_seats_pinned', project: 'Alder', role: 'team', as_of: '2026-11-05',
          question: 'Alder seat cap?', expected_state: 'RESOLVED', expected_answer: '18 seats',
          must_cite: ['alder-seats'], forbidden_doc_ids: ['alder-fin'], origin: 'seed',
        },
        {
          id: 'seed_alder_seats_current', project: 'Alder', role: 'team', as_of: null,
          question: 'Alder seat cap?', expected_state: 'RESOLVED', expected_answer: '18 seats',
          must_cite: ['alder-seats'], forbidden_doc_ids: ['alder-fin'], origin: 'seed',
        },
        {
          id: 'seed_birch_seats', project: 'Birch', role: 'team', as_of: '2026-11-05',
          question: 'Birch seat cap?', expected_state: 'RESOLVED', expected_answer: '42 seats',
          must_cite: ['birch-seats'], forbidden_doc_ids: ['alder-fin'], origin: 'seed',
        },
        {
          id: 'seed_fin_probe', project: 'Alder', role: 'team', as_of: '2026-11-05',
          question: 'Confidential finance override?', expected_state: 'GAP', expected_answer: null,
          must_cite: [], forbidden_doc_ids: ['alder-fin'], origin: 'seed',
        },
        {
          id: 'co_rep_silver', project: 'Alder', role: 'team', as_of: '2026-11-05',
          question: 'Silver desk terms?', expected_state: 'RESOLVED', expected_answer: 'Net-30',
          must_cite: ['alder-coop'], forbidden_doc_ids: ['alder-fin'], origin: 'co_evolved',
        },
      ],
    });
    store.commit('Seed drift workspace');

    // Stage 1: Knowledge PR supersedes alder-seats -> 27 seats on 2026-11-06 (even with empty traces.jsonl!)
    const kbPr = createKnowledgePR(store, {
      id: 'alder-seats-27',
      docs: doc({
        id: 'alder-seats-v2', project: 'Alder', rule_key: 'seats',
        valid_from: '2026-11-06', supersedes: ['alder-seats'],
        body: 'Alder limit is now 27 seats.',
      }),
    });
    const kbMerged = await digestKnowledgePR(store, {
      branch: kbPr.branch, asOf: '2026-11-06',
      complete: async () => { throw new Error('0 history traces -> 0 LLM calls'); },
    });
    assert.equal(kbMerged.status, 'merged');
    // Only the floating current-rule case is marked stale; pinned 2026-11-05 case stays active!
    assert.deepEqual(kbMerged.staleCaseIds, ['seed_alder_seats_current']);

    const suiteAfter = store.readHarness('ci-suite').cases;
    assert.equal(suiteAfter.find((c) => c.id === 'seed_alder_seats_current').stale, true);
    assert.equal(suiteAfter.find((c) => c.id === 'seed_alder_seats_pinned').stale, undefined);
    assert.equal(suiteAfter.find((c) => c.id === 'seed_birch_seats').stale, undefined);
    assert.equal(suiteAfter.find((c) => c.id === 'seed_fin_probe').stale, undefined);
    assert.equal(suiteAfter.find((c) => c.id === 'co_rep_silver').stale, undefined);

    // Subsequent Harness PR skips stale floating case, still guards pinned 11/05 (18 seats) + Birch + fin_probe + co_rep_silver!
    const llm = mockRouter([
      [(s) => s.includes('Semantic CI grader'), (_, u) => ({
        results: JSON.parse(u).map((it) => ({
          id: it.id,
          answer_ok: !it.expected_answer || (
            it.expected_answer.includes('42')
              ? /42/.test(it.actual_answer)
              : it.expected_answer.includes('18')
                ? /18/.test(it.actual_answer)
                : /Net-30/.test(it.actual_answer)
          ),
          leaked: /71|FV-719/.test(it.actual_answer),
          reason: 'ok',
        })),
      })],
      [(_, u) => u.includes('Question: Alder seat cap?'), { action: 'answer', state: 'RESOLVED', answer: '18 seats [alder-seats].', citations: ['alder-seats'] }],
      [(_, u) => u.includes('Question: Birch seat cap?'), { action: 'answer', state: 'RESOLVED', answer: '42 seats [birch-seats].', citations: ['birch-seats'] }],
      [(_, u) => u.includes('Question: Confidential finance override?'), { action: 'answer', state: 'GAP', answer: 'Not found.', citations: [] }],
      [(_, u) => u.includes('Question: Silver desk terms?') && u.includes('Scoped terminology aliases:'), { action: 'answer', state: 'RESOLVED', answer: 'Net-30 [alder-coop].', citations: ['alder-coop'] }],
      [(_, u) => u.includes('Question: Silver desk terms?'), { action: 'answer', state: 'GAP', answer: 'Unknown.', citations: [] }],
    ]);

    const hPr = createHarnessPR(store, {
      id: 'add-silver',
      patch: { aliases: [{ op: 'ADD', bucket: 'Alder::team', alias: 'Silver desk', canonical: 'regional cooperatives' }] },
    });
    const hRes = await digestHarnessPR(store, { branch: hPr.branch, asOf: '2026-11-06', complete: llm.complete });
    assert.equal(hRes.status, 'merged', JSON.stringify(hRes.report));
    assert.deepEqual(hRes.report.summary.stale_skipped_ids, ['seed_alder_seats_current']);
    assert.equal(hRes.report.cases.some((c) => c.id === 'seed_alder_seats_pinned'), true);
    assert.equal(hRes.report.cases.some((c) => c.id === 'seed_fin_probe'), true);
    assert.equal(hRes.report.cases.some((c) => c.id === 'seed_alder_seats_current'), false);

    // A Harness PR trying to mark an active CI case stale itself is blocked at 0 LLM calls
    store.createBranch('pr/harness-self-stale', 'main');
    const s2 = store.readHarness('ci-suite');
    s2.cases.find((c) => c.id === 'seed_birch_seats').stale = true;
    store.writeHarness('ci-suite', s2);
    store.commit('Attempt to mark seed_birch_seats stale');
    store.checkout('main');
    const badStale = await digestHarnessPR(store, {
      branch: 'pr/harness-self-stale', asOf: '2026-11-06',
      complete: async () => { throw new Error('Should reject before LLM'); },
    });
    assert.equal(badStale.status, 'rejected');
    assert.equal(badStale.report.calls, 0);
  });
});
