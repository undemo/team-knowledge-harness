import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { initWorkspace } from '../src/store.mjs';
import { ask, expandQuery, readAndAnswer, searchDocs } from '../src/awake.mjs';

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
      retrieval: { snippet_chars: 2400, top_k: 5, page_in_max_docs: 2, page_in_triggers: ['approval', 'exception'] },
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
});
