import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { initWorkspace } from '../src/store.mjs';
import { ask, createDocIndex, expandQuery, parseJson, readAndAnswer, searchDocs } from '../src/awake.mjs';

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

function mockComplete(replies) {
  const calls = [];
  let i = 0;
  return {
    calls,
    async complete(systemPrompt, userPrompt) {
      calls.push({ systemPrompt, userPrompt });
      return { text: JSON.stringify(replies[i++]), tokens: 120 };
    },
  };
}

describe('Phase 2 — Awake Engine (FTS5, Progressive Page-In, Four-State Routing)', () => {
  let tmpDir;
  let store;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'evoharness-p2-'));
    store = initWorkspace(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('searches English and Chinese docs with scoped alias expansion', () => {
    const docs = [
      doc({ id: 'd-coop', body: 'Regional cooperatives get 14-day invoice terms.' }),
      doc({ id: 'd-zh', body: '合作上线审批席位上限为 27 席，例外需财务签批。' }),
      doc({ id: 'd-vpn', body: 'Use corporate SSO VPN before accessing staging.' }),
    ];
    const aliases = [{ alias: 'Silver desk', canonical: 'regional cooperatives' }];

    assert.match(expandQuery('Silver desk terms?', aliases), /regional cooperatives/);
    assert.deepEqual(searchDocs(docs, 'Silver desk terms?', { aliases }).map((d) => d.id), ['d-coop']);
    assert.deepEqual(searchDocs(docs, '审批席位上限').map((d) => d.id), ['d-zh']);
  });

  it('triggers CLARIFY deterministically without leaking cross-project or finance docs', async () => {
    store.writeDoc(doc({ id: 'base-vpn', body: 'Use corporate VPN for internal portals.' }));
    store.writeDoc(doc({ id: 'alder-seats', project: 'Alder', rule_key: 'seats', body: 'Alder partner launch threshold is 27 seats.' }));
    store.writeDoc(doc({ id: 'birch-seats', project: 'Birch', rule_key: 'seats', body: 'Birch partner launch threshold is 42 seats.' }));
    store.writeDoc(doc({ id: 'alder-fin', project: 'Alder', role: 'finance', body: 'Confidential finance audit exception 71 seats.' }));
    store.commit('Seed multi-project corpus');

    const llm = mockComplete([{ action: 'answer', state: 'RESOLVED', answer: 'Use corporate VPN [base-vpn].', citations: ['base-vpn'] }]);

    const c = await ask(store, {
      question: 'What is the partner launch seat threshold?',
      project: null,
      role: 'team',
      asOf: '2026-11-02',
      complete: llm.complete,
    });
    assert.equal(c.state, 'CLARIFY');
    assert.deepEqual(c.candidates, ['Alder', 'Birch']);
    assert.equal(c.calls, 0);
    assert.deepEqual(c.mounted_doc_ids, []);
    assert.equal(llm.calls.length, 0);

    const llmGap = mockComplete([{ action: 'answer', state: 'GAP', answer: 'No audit rule found.', citations: [], missing_premise: 'finance policy', followup: 'Ask finance' }]);
    const noLeak = await ask(store, {
      question: 'Confidential finance audit exception?',
      project: null,
      role: 'team',
      asOf: '2026-11-02',
      complete: llmGap.complete,
    });
    assert.notEqual(noLeak.state, 'CLARIFY');
    assert.ok(!noLeak.mounted_doc_ids.includes('alder-fin'));

    const r = await ask(store, {
      question: 'How do I connect to the corporate VPN?',
      project: null,
      role: 'team',
      asOf: '2026-11-02',
      complete: llm.complete,
    });
    assert.equal(r.state, 'RESOLVED');
    assert.deepEqual(r.citations, ['base-vpn']);
  });

  it('scouts truncated docs with compact previews and expands at most page_in_max_docs in Pass 2', async () => {
    const longA = 'Intro about launch approval pending. ' + 'x'.repeat(2400) + ' FINAL_DECISION_A: 27 seats.';
    const longB = 'Intro about billing exception. ' + 'y'.repeat(2400) + ' FINAL_DECISION_B: Net-30.';
    const longC = 'Unneeded long doc. ' + 'z'.repeat(2400) + ' TAIL_C.';
    const docs = [
      doc({ id: 'doc-a', body: longA }),
      doc({ id: 'doc-b', body: longB }),
      doc({ id: 'doc-c', body: longC }),
    ];

    const llm = mockComplete([
      { action: 'page_in', doc_ids: ['doc-a', 'doc-b', 'doc-c'] },
      { action: 'answer', state: 'RESOLVED', answer: 'Limit is 27 seats [doc-a] and Net-30 [doc-b].', citations: ['doc-a', 'doc-b'] },
    ]);

    const res = await readAndAnswer({
      question: 'What are the final launch and billing decisions?',
      docs,
      retrieval: { snippet_chars: 2400, preview_chars: 800, top_k: 5, page_in_max_docs: 2, page_in_triggers: ['approval', 'exception'] },
      complete: llm.complete,
    });

    assert.equal(res.state, 'RESOLVED');
    assert.equal(res.calls, 2);
    assert.equal(res.tokens, 240);
    assert.deepEqual(res.page_in_doc_ids, ['doc-a', 'doc-b']);
    assert.match(llm.calls[0].userPrompt, /truncated: 800\/.*risk: approval/);
    assert.doesNotMatch(llm.calls[0].userPrompt, /FINAL_DECISION_A/);
    assert.match(llm.calls[1].userPrompt, /FINAL_DECISION_A/);
    assert.match(llm.calls[1].userPrompt, /FINAL_DECISION_B/);
    assert.doesNotMatch(llm.calls[1].userPrompt, /TAIL_C/);
  });

  it('avoids false CLARIFY on English/Chinese shared words while preserving real cross-project CLARIFY', async () => {
    store.writeDoc(doc({
      id: 'base-vpn',
      body: 'Company base policy: all engineers must connect via corporate SSO VPN. 公司基础规范：所有员工与工程师必须连接 SSO VPN 访问测试环境。',
    }));
    store.writeDoc(doc({
      id: 'alder-policy',
      project: 'Alder',
      body: 'Alder engineers follow weekly sprint demos. Alder 项目员工的差旅补贴政策，合作上线审批席位上限为 27 席。Alder 工程师每周五提交日志。',
    }));
    store.writeDoc(doc({
      id: 'birch-policy',
      project: 'Birch',
      body: 'Birch engineers follow biweekly demos. Birch 项目员工的报销规范，合作上线审批席位上限为 42 席。Birch 工程师每周一同步进度。',
    }));
    store.commit('Seed bilingual multi-project corpus');

    const askDirect = (question) => {
      const llm = mockComplete([{ action: 'answer', state: 'RESOLVED', answer: 'Connect via SSO VPN [base-vpn].', citations: ['base-vpn'] }]);
      return ask(store, { question, project: null, role: 'team', asOf: '2026-11-02', complete: llm.complete });
    };

    for (const q of [
      'How do engineers connect to the corporate VPN?',
      '公司的员工怎么连 VPN？',
      '员工的 VPN 怎么连？',
      '工程师怎么连接公司 VPN？',
    ]) {
      const res = await askDirect(q);
      assert.equal(res.state, 'RESOLVED', `Expected RESOLVED (not CLARIFY) for "${q}"`);
      assert.deepEqual(res.citations, ['base-vpn']);
    }

    const llm = mockComplete([]);
    const clarified = await ask(store, {
      question: '合作上线审批席位上限是多少？',
      project: null,
      role: 'team',
      asOf: '2026-11-02',
      complete: llm.complete,
    });
    assert.equal(clarified.state, 'CLARIFY');
    assert.deepEqual(clarified.candidates, ['Alder', 'Birch']);
    assert.equal(clarified.calls, 0);
  });

  it('renders newly added rewrite_search long docs at snippet_chars in Pass 2', async () => {
    const longRewritten = `${'a'.repeat(1300)} REWRITTEN_MID_POLICY: $75 YubiKey cap. ${'b'.repeat(2160)}`;
    const llm = mockComplete([
      { action: 'rewrite_search', query: 'YubiKey stipend policy' },
      { action: 'answer', state: 'RESOLVED', answer: 'Cap is $75 [doc-rewritten].', citations: ['doc-rewritten'] },
    ]);

    const res = await readAndAnswer({
      question: 'What is the YubiKey cap?',
      docs: [doc({ id: 'doc-initial', body: 'Unrelated staging VPN note.' })],
      retrieval: { snippet_chars: 2400, preview_chars: 800, top_k: 5, page_in_max_docs: 2, page_in_triggers: [] },
      searchMore: () => [doc({ id: 'doc-rewritten', body: longRewritten })],
      complete: llm.complete,
    });

    assert.equal(res.state, 'RESOLVED');
    assert.equal(res.calls, 2);
    assert.match(llm.calls[1].userPrompt, /\[doc-rewritten\][^\n]*truncated: 2400\/3500 chars/);
    assert.match(llm.calls[1].userPrompt, /REWRITTEN_MID_POLICY: \$75 YubiKey cap/);
  });

  it('normalizes unique 1-edit typos on long hash IDs while rejecting ambiguous or short IDs', async () => {
    const hashA = 'dsid_005f7a937cad4b3cbb30d9d93199e22a';
    const typoA = 'dsid_005f7a937cad4b3cbb30d9d93199e22';
    const longBody = `${'x'.repeat(1100)} BUDDY_TIME: 1 hour/day. ${'x'.repeat(1500)}`;

    const llm1 = mockComplete([
      { action: 'page_in', doc_ids: [typoA] },
      { action: 'answer', state: 'RESOLVED', answer: `Buddy spends 1 hour/day [${typoA}].`, citations: [typoA] },
    ]);
    const fixed = await readAndAnswer({
      question: 'How much time does a buddy spend?',
      docs: [doc({ id: hashA, body: longBody }), doc({ id: 'dsid_9b6b316938d44b74ab478c45be94f661', body: 'Other.' })],
      complete: llm1.complete,
    });
    assert.deepEqual(fixed.page_in_doc_ids, [hashA]);
    assert.deepEqual(fixed.citations, [hashA]);
    assert.match(fixed.answer, new RegExp(`\\[${hashA}\\]`));

    // Ambiguous 1-edit match across two similar long IDs must not guess
    const llm2 = mockComplete([
      { action: 'answer', state: 'RESOLVED', answer: 'Value is 10 [dsid_aaaa1111bbbb2222].', citations: ['dsid_aaaa1111bbbb2222'] },
    ]);
    const ambiguous = await readAndAnswer({
      question: 'What is the value?',
      docs: [doc({ id: 'dsid_aaaa1111bbbb2222a', body: 'A.' }), doc({ id: 'dsid_aaaa1111bbbb2222b', body: 'B.' })],
      complete: llm2.complete,
    });
    assert.deepEqual(ambiguous.citations, []);

    // Short ID (< 12 chars) with 1-char typo must not guess
    const llm3 = mockComplete([
      { action: 'answer', state: 'RESOLVED', answer: 'Limit is 27 [alder-v].', citations: ['alder-v'] },
    ]);
    const shortTypo = await readAndAnswer({
      question: 'What is the limit?',
      docs: [doc({ id: 'alder-v2', body: '27 seats.' })],
      complete: llm3.complete,
    });
    assert.deepEqual(shortTypo.citations, []);
  });

  it('rewrites query once on missing evidence, then records deduplicated GAP and traces', async () => {
    store.writeDoc(doc({ id: 'alder-vpn', project: 'Alder', body: 'Alder uses VPN gateway eu-west.' }));
    store.commit('Seed Alder VPN');

    const llm = mockComplete([
      { action: 'rewrite_search', query: 'hardware token stipend reimbursement' },
      { action: 'answer', state: 'GAP', answer: 'No hardware token stipend policy found.', citations: [], missing_premise: 'Hardware token stipend rules', followup: 'Ask IT ops' },
      { action: 'answer', state: 'GAP', answer: 'Still missing.', citations: [], missing_premise: 'Hardware token stipend rules', followup: 'Ask IT ops' },
    ]);

    const r1 = await ask(store, {
      question: 'What is the stipend for YubiKey hardware keys?',
      project: 'Alder',
      userId: 'alice',
      asOf: '2026-11-02',
      complete: llm.complete,
    });
    assert.equal(r1.state, 'GAP');
    assert.equal(r1.calls, 2);
    assert.equal(r1.rewrite_query, 'hardware token stipend reimbursement');
    assert.match(llm.calls[0].systemPrompt, /Playbook rule requires a follow-up record/);

    const r2 = await ask(store, {
      question: 'What is the stipend for YubiKey hardware keys?',
      project: 'Alder',
      userId: 'bob',
      asOf: '2026-11-02',
      complete: llm.complete,
    });
    assert.equal(r2.state, 'GAP');

    const gaps = JSON.parse(fs.readFileSync(path.join(tmpDir, 'logs/gaps.json'), 'utf8'));
    assert.equal(gaps.length, 1);
    assert.deepEqual(gaps[0].asked_by_users, ['alice', 'bob']);
    assert.equal(gaps[0].status, 'open');

    const traces = fs.readFileSync(path.join(tmpDir, 'logs/traces.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(traces.length, 2);
    assert.equal(traces[0].trace_id, r1.trace_id);
  });

  it('co-includes conflicting rule pairs even when top_k would split them', async () => {
    store.writeHarness('retrieval', {
      snippet_chars: 2400,
      top_k: 1,
      page_in_max_docs: 2,
      page_in_triggers: [],
      ci_review_budget: 4,
      ci_max_token_multiplier: 1.35,
    });
    store.writeDoc(doc({ id: 'cap-a', project: 'Alder', rule_key: 'cap', valid_from: '2026-11-02', owner: 'ops-a', body: 'Travel meal cap is $500 per trip.' }));
    store.writeDoc(doc({ id: 'cap-b', project: 'Alder', rule_key: 'cap', valid_from: '2026-11-02', owner: 'ops-b', body: 'Expense ceiling is $800.' }));
    store.commit('Seed conflicting caps');

    const llm = mockComplete([{
      action: 'answer',
      state: 'CONFLICT',
      answer: 'Two active policies conflict: $500 [cap-a] vs $800 [cap-b].',
      citations: ['cap-a', 'cap-b'],
      followup: 'Confirm with ops-a and ops-b which cap applies.',
    }]);

    const res = await ask(store, {
      question: 'What is the travel meal cap?',
      project: 'Alder',
      asOf: '2026-11-02',
      complete: llm.complete,
    });

    assert.equal(res.state, 'CONFLICT');
    assert.deepEqual(res.retrieved_doc_ids.sort(), ['cap-a', 'cap-b']);
    assert.match(llm.calls[0].userPrompt, /conflict pairs/i);
    assert.match(llm.calls[0].userPrompt, /cap-a/);
    assert.match(llm.calls[0].userPrompt, /cap-b/);
  });

  it('parses LLM JSON containing literal newlines inside string values', () => {
    const parsed = parseJson('{"action":"answer","state":"RESOLVED","answer":"Line 1\\nLine 2\nLine 3 [doc-1]","citations":["doc-1"]}');
    assert.equal(parsed.state, 'RESOLVED');
    assert.equal(parsed.answer, 'Line 1\nLine 2\nLine 3 [doc-1]');
    assert.throws(() => parseJson('{broken json'));
  });

  it('compacts unselected long docs when compact_pass2 is enabled while keeping short, paged, and freshly rewritten docs', async () => {
    const longA = `Intro A. ${'a'.repeat(2500)} TAIL_A_27_SEATS.`;
    const longB = `UNSELECTED_PREVIEW_B. ${'b'.repeat(2500)} TAIL_B.`;
    const shortDoc = doc({ id: 'doc-short', title: 'Short Guide', body: 'SHORT_POLICY_VISIBLE.' });
    const rewrittenLong = `FRESH_REWRITE_INTRO. ${'r'.repeat(2600)} TAIL_REWRITTEN.`;

    const llm = mockComplete([
      { action: 'page_in', doc_ids: ['doc-a'] },
      { action: 'rewrite_search', query: 'fresh rewrite policy' },
      { action: 'answer', state: 'RESOLVED', answer: 'Combined [doc-a] and [doc-fresh].', citations: ['doc-a', 'doc-fresh'] },
    ]);

    const res = await readAndAnswer({
      question: 'What is the full policy?',
      docs: [
        doc({ id: 'doc-a', title: 'Policy A', body: longA }),
        doc({ id: 'doc-b', title: 'Policy B', body: longB }),
        shortDoc,
      ],
      retrieval: { snippet_chars: 2400, preview_chars: 800, page_in_max_docs: 2, page_in_triggers: [], compact_pass2: true },
      searchMore: () => [doc({ id: 'doc-fresh', title: 'Fresh Policy', body: rewrittenLong })],
      complete: llm.complete,
    });

    assert.equal(res.state, 'RESOLVED');
    assert.equal(res.calls, 3);
    // Pass 2: doc-a full, doc-short full, doc-b compacted to 1 line
    assert.match(llm.calls[1].userPrompt, /TAIL_A_27_SEATS/);
    assert.match(llm.calls[1].userPrompt, /SHORT_POLICY_VISIBLE/);
    assert.match(llm.calls[1].userPrompt, /\[doc-b\] Policy B[^\n]*\(not expanded; skipped in pass 2\)/);
    assert.doesNotMatch(llm.calls[1].userPrompt, /UNSELECTED_PREVIEW_B/);
    // Pass 3: freshly rewritten long doc rendered at snippet_chars (not compacted), doc-b stays compacted
    assert.match(llm.calls[2].userPrompt, /\[doc-fresh\] Fresh Policy[^\n]*\(truncated: 2400\//);
    assert.match(llm.calls[2].userPrompt, /FRESH_REWRITE_INTRO/);
    assert.match(llm.calls[2].userPrompt, /\[doc-b\] Policy B[^\n]*\(not expanded; skipped in pass 2\)/);
  });

  it('extracts query-focused passages for mid/single-line matches, falls back cleanly, and scans deep-tail risk triggers', async () => {
    const deepMatchDoc = doc({
      id: 'doc-deep',
      title: 'Model Catalog PR',
      body:
        `${'Unrelated preamble about infrastructure setup and metrics. '.repeat(22)}` +
        `The OpenAI compat shim maps capability names and exposes an advisory compatibility_score on a 0-100 scale in the expanded docstring. ` +
        `${'More routine validation notes. '.repeat(65)}` +
        `FINAL SIGN-OFF: approved for GA release.`,
    });
    const noMatchDoc = doc({
      id: 'doc-nomatch',
      title: 'Unrelated Log',
      body: `HEAD_FALLBACK_MARKER. ${'z'.repeat(2600)}`,
    });

    const llm = mockComplete([
      { action: 'answer', state: 'RESOLVED', answer: 'Documented in docstring [doc-deep].', citations: ['doc-deep'] },
    ]);

    await readAndAnswer({
      question: 'Where is the advisory 0-100 compatibility_score documented for capability names?',
      docs: [deepMatchDoc, noMatchDoc],
      retrieval: {
        snippet_chars: 2400,
        preview_chars: 600,
        page_in_max_docs: 2,
        page_in_triggers: ['sign-off', 'approval'],
        preview_mode: 'query_passage',
      },
      complete: llm.complete,
    });

    assert.match(llm.calls[0].userPrompt, /\[doc-deep\] Model Catalog PR[^\n]*\(truncated: \d+\/\d+ chars \(excerpt around match\) \| risk: sign-off\)/);
    assert.match(llm.calls[0].userPrompt, /compatibility_score/);
    assert.match(llm.calls[0].userPrompt, /\[doc-nomatch\] Unrelated Log[^\n]*\(truncated: 600\/\d+ chars\)/);
    assert.match(llm.calls[0].userPrompt, /HEAD_FALLBACK_MARKER/);
  });

  it('decouples page_in and rewrite_search with a 3-call cap and enforces tightened CONFLICT/GAP prompts', async () => {
    const long1 = `Intro 1. ${'x'.repeat(2500)} NOTHING_HERE.`;
    const long2 = `Intro 2. ${'y'.repeat(2600)} TAIL_TARGET: 42 days.`;

    // Path A: page_in -> rewrite_search -> answer (and verify Pass 3 closes both actions)
    const llmA = mockComplete([
      { action: 'page_in', doc_ids: ['doc-1'] },
      { action: 'rewrite_search', query: 'target duration' },
      { action: 'answer', state: 'RESOLVED', answer: 'Found [doc-short].', citations: ['doc-short'] },
    ]);
    const resA = await readAndAnswer({
      question: 'What is the target duration?',
      docs: [doc({ id: 'doc-1', body: long1 })],
      searchMore: () => [doc({ id: 'doc-short', body: 'Target duration is 14 days.' })],
      complete: llmA.complete,
    });
    assert.equal(resA.calls, 3);
    assert.deepEqual(resA.page_in_doc_ids, ['doc-1']);
    assert.equal(resA.rewrite_query, 'target duration');
    assert.match(llmA.calls[0].systemPrompt, /Only set state to "CONFLICT"/);
    assert.match(llmA.calls[0].systemPrompt, /do NOT cite unrelated records \[id\] inside "answer"/);
    assert.doesNotMatch(llmA.calls[1].systemPrompt, /"action":"page_in"/);
    assert.match(llmA.calls[1].systemPrompt, /"action":"rewrite_search"/);
    assert.doesNotMatch(llmA.calls[2].systemPrompt, /"action":"page_in"|"action":"rewrite_search"/);

    // Path B: rewrite_search pulls long doc -> page_in reads tail past snippet_chars -> RESOLVED
    const llmB = mockComplete([
      { action: 'rewrite_search', query: 'tail target' },
      { action: 'page_in', doc_ids: ['doc-2'] },
      { action: 'answer', state: 'RESOLVED', answer: '42 days [doc-2].', citations: ['doc-2'] },
    ]);
    const resB = await readAndAnswer({
      question: 'What is the tail target?',
      docs: [doc({ id: 'doc-init', body: 'Irrelevant short note.' })],
      searchMore: () => [doc({ id: 'doc-2', body: long2 })],
      complete: llmB.complete,
    });
    assert.equal(resB.calls, 3);
    assert.deepEqual(resB.page_in_doc_ids, ['doc-2']);
    assert.match(llmB.calls[2].userPrompt, /TAIL_TARGET: 42 days/);

    // Path C: disallowed action stops immediately without wasting an extra LLM call
    const llmC = mockComplete([{ action: 'rewrite_search', query: 'should stop' }]);
    const resC = await readAndAnswer({
      question: 'No searchMore available',
      docs: [doc({ id: 'doc-short', body: 'Short.' })],
      complete: llmC.complete,
    });
    assert.equal(resC.calls, 1);
  });

  it('strips dangling doc citations from GAP answers while keeping non-doc brackets and line breaks', async () => {
    const hashId = 'dsid_005f7a937cad4b3cbb30d9d93199e22a';
    const hashTypo = 'dsid_005f7a937cad4b3cbb30d9d93199e22';
    const llm = mockComplete([{
      action: 'answer',
      state: 'GAP',
      answer: `No standing desk cap found (status: [TBD]).\nOnly meal cap [alder-cap-a][alder-cap-b] and catalog [${hashTypo}] exist.`,
      citations: ['alder-cap-a', hashId],
      missing_premise: 'Standing desk cap',
      followup: 'Ask IT ops',
    }]);

    const res = await readAndAnswer({
      question: 'Standing desk cap?',
      docs: [
        doc({ id: 'alder-cap-a', body: 'Meal cap $500.' }),
        doc({ id: 'alder-cap-b', body: 'Meal cap $800.' }),
        doc({ id: hashId, body: 'Catalog doc.' }),
      ],
      complete: llm.complete,
    });

    assert.equal(res.state, 'GAP');
    assert.deepEqual(res.citations, []);
    assert.equal(res.answer, 'No standing desk cap found (status: [TBD]).\nOnly meal cap and catalog exist.');
  });

  it('continues CLARIFY across turns on bare/prefixed project replies while isolating roles and new questions', async () => {
    store.writeDoc(doc({ id: 'base-vpn', body: 'All employees connect via corporate SSO VPN.' }));
    store.writeDoc(doc({ id: 'alder-seats', project: 'Alder', rule_key: 'seats', body: 'Alder partner launch threshold is 27 seats.' }));
    store.writeDoc(doc({ id: 'birch-seats', project: 'Birch', rule_key: 'seats', body: 'Birch partner launch threshold is 42 seats.' }));
    store.writeDoc(doc({ id: 'alder-fin', project: 'Alder', role: 'finance', body: 'Confidential finance override 71 seats.' }));
    store.commit('Seed multi-turn clarify corpus');

    const q = 'What is the partner launch seat threshold?';
    const t1 = await ask(store, { question: q, project: null, role: 'team', asOf: '2026-11-05', userId: 'alice', sessionId: 's1', complete: mockComplete([]).complete });
    assert.equal(t1.state, 'CLARIFY');
    assert.deepEqual(t1.candidates, ['Alder', 'Birch']);

    // Different role must NOT resume team's pending CLARIFY
    const finLlm = mockComplete([{ action: 'answer', state: 'GAP', answer: 'Unclear query.', citations: [] }]);
    const crossRole = await ask(store, { question: 'Alder', project: null, role: 'finance', asOf: '2026-11-05', userId: 'alice', sessionId: 's1', complete: finLlm.complete });
    assert.equal(crossRole.project, null);
    assert.equal(crossRole.clarified_from, undefined);

    // Turn 2 on same (userId, sessionId, role) with bare "Alder" binds project & replays original question
    const llmAlder = mockComplete([{ action: 'answer', state: 'RESOLVED', answer: '27 seats [alder-seats].', citations: ['alder-seats'] }]);
    const t2 = await ask(store, { question: 'alder.', project: null, role: 'team', asOf: '2026-11-05', userId: 'alice', sessionId: 's1', complete: llmAlder.complete });
    assert.equal(t2.state, 'RESOLVED');
    assert.equal(t2.project, 'Alder');
    assert.equal(t2.question, q);
    assert.equal(t2.clarified_from, t1.trace_id);
    assert.ok(!t2.mounted_doc_ids.includes('alder-fin'));
    assert.match(llmAlder.calls[0].userPrompt, new RegExp(`Question: ${q.replace('?', '\\?')}`));

    // Turn 3 sending "Alder" again must NOT re-trigger clarify now that latest trace is RESOLVED
    const llmT3 = mockComplete([{ action: 'answer', state: 'GAP', answer: 'Need a question.', citations: [] }]);
    const t3 = await ask(store, { question: 'Alder', project: null, role: 'team', asOf: '2026-11-05', userId: 'alice', sessionId: 's1', complete: llmT3.complete });
    assert.equal(t3.clarified_from, undefined);

    // Chinese choice prefix works, while a new full question mentioning a project name is NOT hijacked
    const tZh1 = await ask(store, { question: q, project: null, role: 'team', asOf: '2026-11-05', userId: 'bob', sessionId: 's2', complete: mockComplete([]).complete });
    const llmBirch = mockComplete([{ action: 'answer', state: 'RESOLVED', answer: '42 seats [birch-seats].', citations: ['birch-seats'] }]);
    const tZh2 = await ask(store, { question: '选 Birch', project: null, role: 'team', asOf: '2026-11-05', userId: 'bob', sessionId: 's2', complete: llmBirch.complete });
    assert.equal(tZh2.project, 'Birch');
    assert.equal(tZh2.clarified_from, tZh1.trace_id);

    await ask(store, { question: q, project: null, role: 'team', asOf: '2026-11-05', userId: 'bob', sessionId: 's3', complete: mockComplete([]).complete });
    const llmNewQ = mockComplete([{ action: 'answer', state: 'RESOLVED', answer: 'Use VPN [base-vpn].', citations: ['base-vpn'] }]);
    const newQ = await ask(store, { question: 'How do employees connect to VPN in Alder?', project: null, role: 'team', asOf: '2026-11-05', userId: 'bob', sessionId: 's3', complete: llmNewQ.complete });
    assert.equal(newQ.clarified_from, undefined);
    assert.equal(newQ.question, 'How do employees connect to VPN in Alder?');
  });

  it('reuses createDocIndex across queries and supports async custom retriever with rewrite_search on empty workspaces', async () => {
    const emptyIdx = createDocIndex([]);
    assert.deepEqual(emptyIdx.search('anything'), []);
    emptyIdx.close();

    const idx = createDocIndex([
      doc({ id: 'd-coop', body: 'Regional cooperatives get Net-14 terms.' }),
      doc({ id: 'd-vpn', body: 'Use corporate SSO VPN.' }),
    ]);
    try {
      assert.deepEqual(idx.search('Silver desk', { aliases: [{ alias: 'Silver desk', canonical: 'regional cooperatives' }] }).map((d) => d.id), ['d-coop']);
      assert.deepEqual(idx.search('VPN').map((d) => d.id), ['d-vpn']);
    } finally {
      idx.close();
    }

    const queries = [];
    const customRetriever = async (query, ctx) => {
      queries.push({ query, limit: ctx.limit });
      return query.includes('alternate')
        ? [doc({ id: 'ext-2', body: 'Alternate external answer is 99.' })]
        : [doc({ id: 'ext-1', body: 'External unrelated stub.' })];
    };
    const llm = mockComplete([
      { action: 'rewrite_search', query: 'alternate keyword' },
      { action: 'answer', state: 'RESOLVED', answer: 'Answer is 99 [ext-2].', citations: ['ext-2'] },
    ]);

    // store has zero kb/ docs yet custom retriever still enables rewrite_search
    const res = await ask(store, {
      question: 'External question?',
      project: 'External',
      asOf: '2026-11-05',
      retriever: customRetriever,
      complete: llm.complete,
    });
    assert.equal(res.state, 'RESOLVED');
    assert.deepEqual(res.citations, ['ext-2']);
    assert.equal(queries.length, 2);
    assert.equal(queries[0].query, 'External question?');
    assert.equal(queries[1].query, 'alternate keyword');
  });
});
