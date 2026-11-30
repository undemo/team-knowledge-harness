import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { initWorkspace } from '../src/store.mjs';
import { ask } from '../src/awake.mjs';
import { lintKnowledgePR, loadHistory, reviewKnowledgePR } from '../src/ci.mjs';
import { createKnowledgePR, digestKnowledgePR } from '../src/sleep.mjs';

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
});
