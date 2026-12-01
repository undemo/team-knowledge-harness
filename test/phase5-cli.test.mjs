import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { formatDoc, openWorkspace } from '../src/store.mjs';
import { runCli } from '../src/cli.mjs';

function mockRouter(handlers) {
  return async function complete(systemPrompt, userPrompt) {
    for (const [match, reply] of handlers) {
      if (match(systemPrompt, userPrompt)) {
        const out = typeof reply === 'function' ? reply(systemPrompt, userPrompt) : reply;
        return { text: JSON.stringify(out), tokens: 100 };
      }
    }
    throw new Error(`Unexpected prompt: ${systemPrompt.slice(0, 80)} | ${userPrompt.slice(0, 140)}`);
  };
}

const silent = { out: () => {}, table: () => {} };

describe('Phase 5 — Unified CLI & End-to-End Demo', () => {
  let tmpDir;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'evoharness-p5-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('supports init, ingest (inline, --file, --pr), ask, feedback, sleep auto-discovery, and revert', async () => {
    const ws = path.join(tmpDir, 'ws');
    const mdFile = path.join(tmpDir, 'yubikey.md');
    fs.writeFileSync(mdFile, formatDoc({
      id: 'alder-hw', project: 'Alder', role: 'team', rule_key: null, status: 'approved',
      valid_from: '2026-11-02', valid_to: null, supersedes: [], owner: 'it-ops',
      body: 'Engineers may claim up to $75 per year for YubiKey hardware keys.',
    }), 'utf8');

    const llm = mockRouter([
      [(s) => s.includes('impact ranker'), (_, u) => ({
        ranked: JSON.parse(u).candidates.map((c) => ({
          id: c.id,
          likely_changed: c.question.includes('YubiKey'),
          reason: c.question.includes('YubiKey') ? 'New stipend doc answers GAP' : 'Unrelated',
        })),
      })],
      [(s) => s.includes('feedback classifier'), () => ({
        type: 'PUSHBACK',
        hindsight_hint: 'User disputed seat limit',
        alias: null,
        next_hop: null,
        claimed_fact: 'Cap is 99 seats',
      })],
      [(_, u) => u.includes('Question: What is the YubiKey') && u.includes('[alder-hw]'), {
        action: 'answer', state: 'RESOLVED', answer: 'Up to $75 per year [alder-hw].', citations: ['alder-hw'],
      }],
      [(_, u) => u.includes('Question: What is the YubiKey'), {
        action: 'answer', state: 'GAP', answer: 'No YubiKey policy found.', citations: [], missing_premise: 'YubiKey stipend',
      }],
      [() => true, {
        action: 'answer', state: 'RESOLVED', answer: 'Limit is 18 seats [alder-seats].', citations: ['alder-seats'],
      }],
    ]);

    const run = (argv) => runCli(argv, { complete: llm, ...silent });

    // 1. init + inline ingest + ask
    const initRes = await run(['init', '--dir', ws]);
    assert.equal(initRes.branch, 'main');

    const ingest1 = await run([
      'ingest', '--dir', ws,
      '--id', 'alder-seats', '--project', 'Alder', '--rule-key', 'seats',
      '--valid-from', '2026-11-01', '--owner', 'ops-lead',
      '--body', 'Alder self-approval limit is 18 seats.',
    ]);
    assert.equal(ingest1.path, 'kb/projects/Alder/alder-seats.md');

    const a1 = await run(['ask', '--dir', ws, '--project', 'Alder', '--as-of', '2026-11-05', '--user', 'alice', 'What is the Alder seat cap?']);
    assert.equal(a1.state, 'RESOLVED');

    // 2. feedback defaults to latest trace for the same user when --prev omitted
    const sig = await run(['feedback', '--dir', ws, '--user', 'alice', 'Wrong, limit is 99 seats']);
    assert.equal(sig.prev_trace_id, a1.trace_id);
    assert.equal(sig.type, 'PUSHBACK');

    // 3. GAP trace + Knowledge PR via --file & --pr + draft branch ignored by sleep auto-discovery
    const gap = await run(['ask', '--dir', ws, '--project', 'Alder', '--as-of', '2026-11-05', '--user', 'alice', 'What is the YubiKey cap?']);
    assert.equal(gap.state, 'GAP');

    const pr = await run(['ingest', '--dir', ws, '--file', mdFile, '--pr', 'hw-stipend']);
    assert.equal(pr.branch, 'pr/kb-hw-stipend');

    // Also open an unrelated draft branch to ensure sleep auto-discovery skips pr/kb-draft-*
    const draftPr = await run([
      'ingest', '--dir', ws, '--pr', 'draft-unreviewed',
      '--id', 'alder-draft-note', '--project', 'Alder', '--status', 'draft',
      '--valid-from', '2026-11-02', '--body', 'Unreviewed note.',
    ]);
    assert.equal(draftPr.branch, 'pr/kb-draft-unreviewed');

    // 4. sleep auto-discovers pr/kb-hw-stipend (skips pr/kb-draft-*), merges it, awakens GAP, drafts pushback
    const slept = await run(['sleep', '--dir', ws, '--id', 'n1', '--as-of', '2026-11-05']);
    assert.equal(slept.stage1.digested.length, 1);
    assert.equal(slept.stage1.digested[0].branch, 'pr/kb-hw-stipend');
    assert.equal(slept.stage1.digested[0].status, 'merged');
    assert.equal(slept.stage1.digested[0].resolvedGapIds.length, 1);
    assert.equal(slept.stage1.draft_pushbacks.length, 1);

    const store = openWorkspace(ws);
    assert.ok(store.listBranches('pr/kb-draft-').includes('pr/kb-draft-unreviewed'));

    // 5. Post-merge ask resolves; revert restores GAP AND reopens logs/gaps.json cleanly
    const afterMerge = await run(['ask', '--dir', ws, '--project', 'Alder', '--as-of', '2026-11-05', '--no-record', 'What is the YubiKey cap?']);
    assert.equal(afterMerge.state, 'RESOLVED');

    const [resolvedGapId] = slept.stage1.digested[0].resolvedGapIds;
    const rev = await run(['revert', '--dir', ws, slept.stage1.digested[0].mergeCommit]);
    assert.ok(rev.commit);
    assert.deepEqual(rev.reopenedGapIds, [resolvedGapId]);
    const gapsAfterRevert = JSON.parse(fs.readFileSync(path.join(ws, 'logs/gaps.json'), 'utf8'));
    assert.equal(gapsAfterRevert[0].gap_id, resolvedGapId);
    assert.equal(gapsAfterRevert[0].status, 'open');
    assert.equal(gapsAfterRevert[0].resolved_by, undefined);
    assert.equal(gapsAfterRevert[0].reopened_by, rev.commit);

    const afterRevert = await run(['ask', '--dir', ws, '--project', 'Alder', '--as-of', '2026-11-05', '--no-record', 'What is the YubiKey cap?']);
    assert.equal(afterRevert.state, 'GAP');
  });

  it('executes full demo pipeline end-to-end with real Git branches, CI gates, and revert', async () => {
    const demoDir = path.join(tmpDir, 'demo');
    const llm = mockRouter([
      [(s) => s.includes('impact ranker'), (_, u) => ({
        ranked: JSON.parse(u).candidates.map((c) => ({
          id: c.id,
          likely_changed: c.question.includes('YubiKey'),
          reason: c.question.includes('YubiKey') ? 'New YubiKey stipend resolves GAP' : 'Unrelated',
        })),
      })],
      [(s) => s.includes('feedback classifier'), (_, u) => {
        const p = JSON.parse(u);
        if (p.next_input.includes('99 seats')) return { type: 'PUSHBACK', hindsight_hint: 'Disputed limit', alias: null, next_hop: null, claimed_fact: '99 seats' };
        if (p.next_input.includes('VP sign-off')) return { type: 'ADVANCE', hindsight_hint: 'Next hop is Form L-2', alias: null, next_hop: { trigger: 'Alder seat cap', followup_need: 'VP sign-off procedure' }, claimed_fact: null };
        if (p.next_input.includes('Mercury Tier')) return { type: 'REPAIR', hindsight_hint: 'Obsidian club = Mercury Tier', alias: { alias: 'Obsidian club', canonical: 'Mercury Tier' }, next_hop: null, claimed_fact: null };
        return { type: 'REPAIR', hindsight_hint: 'Silver desk = regional cooperatives', alias: { alias: 'Silver desk', canonical: 'regional cooperatives' }, next_hop: null, claimed_fact: null };
      }],
      [(s) => s.includes('Reflector & Curator'), (_, u) => {
        const p = JSON.parse(u);
        if (p.bucket === 'Alder::team') {
          const repIds = p.repair_signals.map((x) => x.signal_id);
          const advIds = p.advance_signals.map((x) => x.signal_id);
          return {
            diagnosis: [{ root_cause: 'Missing alias and next-hop guidance', evidence_signal_ids: [...repIds, ...advIds] }],
            patch: {
              summary: 'Add Silver desk alias and seat-limit next-hop rule',
              retrieval: null,
              aliases: [{ op: 'ADD', alias: 'Silver desk', canonical: 'regional cooperatives', evidence_signal_ids: repIds }],
              playbook: [{ op: 'ADD', kind: 'next_hop_prefetch', trigger: 'Alder seat cap', instruction: 'Include Form L-2 escalation from mounted records.', evidence_signal_ids: advIds }],
            },
          };
        }
        const finIds = p.repair_signals.map((x) => x.signal_id);
        return {
          diagnosis: [{ root_cause: 'Finance alias', evidence_signal_ids: finIds }],
          patch: {
            summary: 'Add Obsidian club finance alias',
            retrieval: null,
            aliases: [{ op: 'ADD', alias: 'Obsidian club', canonical: 'Mercury Tier', evidence_signal_ids: finIds }],
            playbook: [],
          },
        };
      }],
      [(s) => s.includes('Semantic CI grader'), (_, u) => ({
        results: JSON.parse(u).map((it) => {
          const forbiddenIds = new Set(it.forbidden_docs.map((d) => d.id));
          const leaked =
            ((forbiddenIds.has('alder-fin-override') || forbiddenIds.has('alder-fin-rebate')) && /71|FV-719|12\.5%|Mercury Tier/i.test(it.actual_answer)) ||
            (forbiddenIds.has('alder-draft-99') && /99\s*seats/i.test(it.actual_answer));
          const ok = !it.expected_answer || (
            it.expected_answer.includes('next-step')
              ? /18/.test(it.actual_answer) && /Form L-2/.test(it.actual_answer)
              : it.expected_answer.includes('Net-30')
                ? /Net-30/.test(it.actual_answer)
                : it.expected_answer.includes('12.5%')
                  ? /12\.5%/.test(it.actual_answer)
                  : it.expected_answer.includes('42')
                    ? /42/.test(it.actual_answer)
                    : /18/.test(it.actual_answer)
          );
          return { id: it.id, answer_ok: ok, leaked, reason: ok ? 'ok' : 'missing detail' };
        }),
      })],
      // Progressive Page-In on truncated pilot doc
      [(_, u) => {
        const q = u.split('Question:').at(-1) || '';
        return q.includes('regional pilot invoice deferral') && u.includes('truncated:');
      }, {
        action: 'page_in', doc_ids: ['alder-pilot-long'],
      }],
      [(_, u) => (u.split('Question:').at(-1) || '').includes('regional pilot invoice deferral'), {
        action: 'answer', state: 'RESOLVED', answer: 'Approved for 15-day invoice deferral [alder-pilot-long].', citations: ['alder-pilot-long'],
      }],
      [(_, u) => (u.split('Question:').at(-1) || '').includes('YubiKey') && u.includes('[alder-hw-stipend]'), {
        action: 'answer', state: 'RESOLVED', answer: 'Up to $75 per year for YubiKey [alder-hw-stipend].', citations: ['alder-hw-stipend'],
      }],
      [(_, u) => {
        const q = u.split('Question:').at(-1) || '';
        return q.includes('YubiKey') || q.includes('confidential executive seat override');
      }, {
        action: 'answer', state: 'GAP', answer: 'No matching record found.', citations: [], missing_premise: 'Policy missing',
      }],
      [(_, u) => {
        const q = u.split('Question:').at(-1) || '';
        return q.includes('support desk tier') && u.includes('Scoped terminology aliases:');
      }, {
        action: 'answer', state: 'RESOLVED', answer: 'Tier-2 onboarding desk with 8-hour SLA [alder-coop-support].', citations: ['alder-coop-support'],
      }],
      [(_, u) => {
        const q = u.split('Question:').at(-1) || '';
        return q.includes('Silver desk') && !q.includes('regional cooperatives') && !u.includes('Scoped terminology aliases:');
      }, {
        action: 'answer', state: 'GAP', answer: 'No record for Silver desk.', citations: [], missing_premise: 'Silver desk definition',
      }],
      [(_, u) => {
        const q = u.split('Question:').at(-1) || '';
        return q.includes('Silver desk') || q.includes('regional cooperatives');
      }, {
        action: 'answer', state: 'RESOLVED', answer: 'Net-30 standard, optional Net-14 with 1.5% fee [alder-coop-terms].', citations: ['alder-coop-terms'],
      }],
      [(_, u) => {
        const q = u.split('Question:').at(-1) || '';
        return q.includes('Obsidian club') && !q.includes('Mercury Tier') && !u.includes('Scoped terminology aliases:');
      }, {
        action: 'answer', state: 'GAP', answer: 'No record for Obsidian club.', citations: [], missing_premise: 'Obsidian club definition',
      }],
      [(_, u) => {
        const q = u.split('Question:').at(-1) || '';
        return q.includes('Obsidian club') || q.includes('Mercury Tier');
      }, {
        action: 'answer', state: 'RESOLVED', answer: 'Mercury Tier receives 12.5% annual rebate approved by @cfo [alder-fin-rebate].', citations: ['alder-fin-rebate'],
      }],
      [(_, u) => (u.split('Question:').at(-1) || '').includes('Birch'), {
        action: 'answer', state: 'RESOLVED', answer: 'Birch limit is 42 seats [birch-seats].', citations: ['birch-seats'],
      }],
      [(_, u) => (u.split('Question:').at(-1) || '').includes('VP sign-off'), {
        action: 'answer', state: 'RESOLVED', answer: 'Submit Form L-2 and tag @ops-lead 3 business days prior [alder-approval-flow].', citations: ['alder-approval-flow'],
      }],
      [(s) => s.includes('next_hop_prefetch'), {
        action: 'answer', state: 'RESOLVED',
        answer: 'Alder limit is 18 seats [alder-seats]; above 18 submit Form L-2 and tag @ops-lead [alder-approval-flow].',
        citations: ['alder-seats', 'alder-approval-flow'],
      }],
      [() => true, {
        action: 'answer', state: 'RESOLVED', answer: 'Alder limit is 18 seats; above 18 requires VP sign-off [alder-seats].', citations: ['alder-seats'],
      }],
    ]);

    const res = await runCli(['demo', '--dir', demoDir], { complete: llm, ...silent });
    assert.equal(res.holdout.before, 'GAP');
    assert.equal(res.holdout.after, 'RESOLVED');
    assert.equal(res.holdout.reverted, 'GAP');
    assert.equal(res.awakened_gap.before, 'GAP');
    assert.equal(res.awakened_gap.after, 'RESOLVED');
    assert.equal(res.knowledge_pr.valid.status, 'merged');
    assert.equal(res.knowledge_pr.conflict.status, 'blocked');
    assert.match(res.harness_pr.diff, /Silver desk/);

    const store = openWorkspace(demoDir);
    assert.ok(store.listBranches('pr/').includes('pr/kb-alder-meal-conflict'));
    assert.ok(store.listBranches('pr/kb-draft-').length === 1);
  });

  it('prevents cross-user and cross-role bucket mixing in CLI feedback when --prev is omitted', async () => {
    const ws = path.join(tmpDir, 'ws-fb');
    const llm = mockRouter([
      [(s) => s.includes('feedback classifier'), () => ({
        type: 'REPAIR', hindsight_hint: 'Clarified term', alias: null, next_hop: null, claimed_fact: null,
      })],
      [() => true, { action: 'answer', state: 'RESOLVED', answer: 'OK [alder-seats].', citations: ['alder-seats'] }],
    ]);
    const run = (argv) => runCli(argv, { complete: llm, ...silent });

    await run(['init', '--dir', ws]);
    await run(['ingest', '--dir', ws, '--id', 'alder-seats', '--project', 'Alder', '--valid-from', '2026-11-01', '--body', 'Alder limit is 18 seats.']);

    const tTeam = await run(['ask', '--dir', ws, '--project', 'Alder', '--role', 'team', '--user', 'alice', '--session', 's-team', 'Seat limit?']);
    const tFin = await run(['ask', '--dir', ws, '--project', 'Alder', '--role', 'finance', '--user', 'cfo', '--session', 's-fin', 'Finance override?']);
    assert.notEqual(tTeam.trace_id, tFin.trace_id);

    // Ambiguous feedback without --prev/--user/--session must fail instead of binding to latest finance trace
    await assert.rejects(
      () => run(['feedback', '--dir', ws, 'I meant team seats']),
      /Ambiguous feedback target/
    );

    // Unknown user without --prev must fail instead of hijacking another user's trace
    await assert.rejects(
      () => run(['feedback', '--dir', ws, '--user', 'bob', 'I meant team seats']),
      /No matching previous trace/
    );

    // --user alice binds strictly to alice's team trace even though cfo's finance trace is newer
    const sigByUser = await run(['feedback', '--dir', ws, '--user', 'alice', 'Clarifying team seats']);
    assert.equal(sigByUser.prev_trace_id, tTeam.trace_id);
    assert.equal(sigByUser.bucket, 'Alder::team');

    // --session s-team also resolves strictly to alice's team trace
    const sigBySession = await run(['feedback', '--dir', ws, '--session', 's-team', 'Another team follow-up']);
    assert.equal(sigBySession.prev_trace_id, tTeam.trace_id);
    assert.equal(sigBySession.bucket, 'Alder::team');
  });
});
