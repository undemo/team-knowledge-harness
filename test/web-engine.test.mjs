import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ask, loadGaps } from '../src/awake.mjs';
import { loadSignals, loadTraces } from '../src/signals.mjs';
import { loadSleepState } from '../src/sleep.mjs';
import { initWorkspace } from '../src/store.mjs';
import {
  askTurn, classifyTurn, compareVersions, createKnowledgeChange, listDocuments, publishKnowledgeChange,
  readChange, readEvidence, readEvolution, recoverEvolutionStage, recoverKnowledgeChange, revertChange, runEvolution,
} from '../web/engine.mjs';

const project = '团队运营';
const otherProject = '北岸';
const asOf = '2026-12-02';
const future = '2026-12-08';

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-web-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return initWorkspace(dir);
}

function completion(data) {
  return { text: JSON.stringify(data), tokens: 15 };
}

function answer(text, citations = [], state = 'RESOLVED') {
  return completion({ action: 'answer', state, answer: text, citations });
}

function seed(store, doc) {
  store.writeDoc({ status: 'approved', valid_from: '2026-11-01', project, role: 'team', owner: '行政组', ...doc });
}

test('publishes Chinese Git paths, compares fixed versions, and defers future gap resolution until a cited answer', async (t) => {
  const store = workspace(t);
  const question = '上海出差住宿每晚可以报销多少？';
  const complete = async (system, prompt) => {
    if (system.includes('impact ranker')) {
      return completion({ ranked: JSON.parse(prompt).candidates.map(({ id }) => ({ id, likely_changed: true })) });
    }
    return prompt.includes('[doc_travel]') ? answer('每晚 650 元 [doc_travel]。', ['doc_travel'])
      : answer('缺少上海住宿额度。', [], 'GAP');
  };

  const gap = await askTurn(store, { question, project, asOf, userId: 'first', sessionId: 's1', complete });
  assert.equal(gap.state, 'GAP');
  const pr = createKnowledgeChange(store, {
    id: 'travel', project, title: '上海住宿', body: '上海出差住宿每晚报销上限为 650 元。', owner: '财务组',
    formal: true, validFrom: future,
  });
  assert.deepEqual(store.changedFiles(pr.baseSha, pr.proposalSha), [{ status: 'A', path: 'kb/projects/团队运营/doc_travel.md' }]);
  let review;
  const release = await publishKnowledgeChange(store, { branch: pr.branch, asOf, complete, onReviewed(value) { review = value; } });
  assert.equal(release.status, 'merged');
  assert.equal(store.findMerge(release.proposalSha), release.mergeSha);
  assert.equal(review.report.impact.awakened[0].as_of, future);
  assert.deepEqual(release.resolvedGapIds, []);
  assert.equal(loadGaps(store.root)[0].status, 'open');
  assert.equal(recoverKnowledgeChange(store, review).mergeSha, release.mergeSha);
  assert.equal(loadGaps(store.root)[0].deferred_resolutions.length, 1);

  const access = { allowedProjects: [project], allowedRoles: ['team'] };
  assert.equal(listDocuments(store, { ...access, asOf })[0].state, 'scheduled');
  const comparison = await compareVersions(store, {
    ...access, question, project, asOf: future, baseSha: release.baseSha, proposalSha: release.mergeSha, complete,
  });
  assert.equal(comparison.left.state, 'GAP');
  assert.equal(comparison.right.documents[0].body, '# 上海住宿\n\n上海出差住宿每晚报销上限为 650 元。');
  assert.equal(comparison.right.sha, release.mergeSha);
  assert.match(comparison.changes.diff, /kb\/projects\/团队运营\/doc_travel.md/);
  assert.equal(loadTraces(store.root).length, 1);
  assert.equal(loadGaps(store.root)[0].status, 'open');
  assert.equal(store.currentBranch(), 'main');

  const resolved = await askTurn(store, { ...access, question, project, asOf: future, userId: 'first', sessionId: 's1', complete });
  assert.equal(resolved.revision, release.mergeSha);
  assert.equal(loadGaps(store.root)[0].resolved_by, release.mergeSha);
  assert.equal(readEvidence(store, { ...access, trace: resolved, docId: 'doc_travel' }).owner, '财务组');
  assert.equal(readEvidence(store, { ...access, allowedProjects: [], trace: resolved, docId: 'doc_travel' }), null);
  const revert = revertChange(store, { mergeSha: release.mergeSha });
  assert.equal(revert.reopenedGapIds[0], loadGaps(store.root)[0].gap_id);
  assert.equal(loadGaps(store.root)[0].status, 'open');
  assert.deepEqual(listDocuments(store, { ...access, asOf: future }), []);
  assert.equal(readEvidence(store, { ...access, trace: resolved, docId: 'doc_travel' }).revision, release.mergeSha);
});

test('clarifies within authorized projects, keeps the original date, and resolves a same-context reference', async (t) => {
  const store = workspace(t);
  seed(store, { id: 'purchase-first', project, body: '供应商采购申请必须经行政审核。' });
  seed(store, { id: 'purchase-other', project: otherProject, body: '供应商采购申请必须经财务审核。' });
  seed(store, {
    id: 'purchase-future', project, body: '供应商采购申请必须经负责人签字。', valid_from: future, supersedes: ['purchase-first'],
  });
  store.commit('Seed procurement policies');
  const context = { role: 'team', userId: 'a', sessionId: 's', allowedProjects: [project] };
  const question = '供应商采购申请的审核规则是什么？';
  const never = async () => { throw new Error('CLARIFY should not call the model'); };
  const first = await askTurn(store, { ...context, question, asOf, complete: never });
  assert.equal(first.state, 'CLARIFY');
  assert.deepEqual(first.candidates, [project]);
  assert.doesNotMatch(first.answer, /北岸/);

  const complete = async (system, prompt) => {
    if (system.includes('Rewrite a follow-up')) {
      assert.deepEqual(JSON.parse(prompt), {
        requested_as_of: asOf, input: '那下周一之后呢？', conversation: [{
          turn: 1, project, date: asOf, question, answer_reference: '由行政审核 [purchase-first]。',
        }],
      });
      return { text: JSON.stringify({
        action: 'followup', source_turn: 1, question: '下周一之后供应商采购申请怎么审核？',
        date: '2026-12-07', date_expression: '下周一', relation: 'after',
      }), tokens: 7 };
    }
    if (prompt.includes(`Business date for this answer: ${future}`)) {
      assert.match(prompt, /Question: 那 2026-12-08 呢？/);
      assert.match(prompt, /\[purchase-future\]/);
      assert.doesNotMatch(prompt, /purchase-first|purchase-other/);
      return answer('由负责人签字 [purchase-future]。', ['purchase-future']);
    }
    assert.doesNotMatch(prompt, /purchase-future|purchase-other/);
    return answer('由行政审核 [purchase-first]。', ['purchase-first']);
  };
  const second = await ask(store, { ...context, asOf: future, question: project, previousTrace: first, complete });
  assert.equal(second.as_of, asOf);
  assert.equal(second.clarified_from, first.trace_id);
  assert.equal(second.question, question);
  assert.equal(second.original_input, project);
  const third = await askTurn(store, { ...context, asOf, question: '那下周一之后呢？', previousTrace: second, complete });
  assert.equal(third.original_input, '那下周一之后呢？');
  assert.equal(third.question, `${question} 那下周一之后呢？`);
  assert.equal(third.project, project);
  assert.equal(third.as_of, future);
  assert.equal(third.requested_as_of, asOf);
  assert.equal(third.topic_question, question);
  assert.deepEqual(third.calendar_reference, { expression: '下周一', date: '2026-12-07' });
  assert.equal(third.parent_trace_id, second.trace_id);
  assert.deepEqual(third.citations, ['purchase-future']);
  assert.equal(third.calls, 2);
  assert.equal(third.tokens, 22);

  const again = await askTurn(store, {
    ...context, project, asOf, question: '下周一之后需要准备什么？', previousTraces: [second, third],
    complete: async (system) => system.includes('Rewrite a follow-up')
      ? completion({ action: 'followup', source_turn: 2, question: '下周一之后采购申请需要准备什么？',
          date: future, date_expression: '下周一之后', relation: 'after' })
      : answer('由负责人签字 [purchase-future]。', ['purchase-future']),
  });
  assert.equal(again.as_of, future);

  const newTopic = await askTurn(store, {
    ...context, project, asOf, question: '那报销标准呢？', previousTrace: third,
    complete: async (system) => system.includes('Rewrite a follow-up')
      ? completion({ action: 'followup', source_turn: 1, question: `${project}的报销标准是什么？`, date: null })
      : answer('缺少报销标准。', [], 'GAP'),
  });
  assert.equal(newTopic.question, newTopic.original_input);
  assert.equal(newTopic.as_of, asOf);
  assert.equal(newTopic.parent_trace_id, undefined);
});

test('scoped Sleep only consumes matching approved knowledge and fact disputes', async (t) => {
  const store = workspace(t);
  const askComplete = async () => answer('没有采购材料。', [], 'GAP');
  const pushback = async () => completion({ type: 'PUSHBACK', claimed_fact: '采购阈值已变更' });
  const repair = async () => completion({ type: 'REPAIR', alias: { alias: '蓝环', canonical: '采购审批' } });
  const interaction = async (project, userId, classify) => {
    const context = { userId, sessionId: userId, project, asOf, complete: askComplete };
    const first = await askTurn(store, { ...context, question: '采购原有的规则？' });
    const second = await askTurn(store, { ...context, question: '我觉得分级规则变了' });
    return classifyTurn(store, { previousTrace: first, trace: second, complete: classify });
  };
  const ownFact = await interaction(project, 'a', pushback);
  const otherFact = await interaction(otherProject, 'b', pushback);
  const ownAlias = await interaction(project, 'a', repair);
  assert.equal(loadSignals(store.root).length, 3);

  const create = (id, project, formal = true) => createKnowledgeChange(store, {
    id, project, formal, title: '采购标准', body: '采购需经行政审批。', owner: '行政组', validFrom: asOf,
  });
  const first = create('first', project);
  const second = create('second', otherProject);
  const draft = create('draft', project, false);
  const events = [];
  const complete = async (system, prompt) => {
    if (system.includes('retrieval self-test')) return completion({ questions: [] });
    assert.match(system, /impact ranker/);
    return completion({ ranked: JSON.parse(prompt).candidates.map(({ id }) => ({ id, likely_changed: false })) });
  };
  const result = await runEvolution(store, {
    id: 'night', scope: { project, role: 'team' }, knowledgeBranches: [first.branch, second.branch, draft.branch],
    asOf, complete, onEvent: (event) => { events.push(event); },
  });
  assert.equal(result.stage1.digested.length, 1);
  assert.equal(result.stage1.digested[0].branch, first.branch);
  assert.deepEqual(result.stage1.draft_pushbacks[0].signal_ids, [ownFact.signal_id]);
  assert.deepEqual(loadSleepState(store.root).processed_signal_ids, [ownFact.signal_id]);
  assert.deepEqual(events.map(({ stage }) => stage), ['knowledge', 'draft', 'verifier', 'strategy']);
  assert.equal(events[3].artifact.status, 'noop');
  assert.ok(store.listBranches().includes(draft.branch));

  const personal = readEvolution(store, { project, userId: 'a', allowedProjects: [project], allowedRoles: ['team'] });
  assert.deepEqual(new Set(personal.groups.flatMap((group) => group.signals.map((s) => s.signal_id))),
    new Set([ownFact.signal_id, ownAlias.signal_id]));
  assert.equal(personal.groups.find((row) => row.kind === 'REPAIR').status, 'accumulating');
  assert.match(events[1].artifact.document.body, /采购阈值已变更/);
  const detail = readChange(store, { change: events[0].artifact, ...{ allowedProjects: [project], allowedRoles: ['team'] }, userId: 'b' });
  assert.deepEqual(detail.report.impact.preserved, []);
  const next = await runEvolution(store, {
    id: 'later', scope: { project: otherProject, role: 'team' }, knowledgeBranches: [second.branch], asOf, complete,
  });
  assert.equal(next.stage1.digested[0].status, 'merged');
  assert.notEqual(next.stage1.digested[0].proposalSha, second.proposalSha);
  assert.ok(loadSleepState(store.root).processed_signal_ids.includes(otherFact.signal_id));
});

test('checks newly published documents in scope and turns grounded misses into verifier cases', async (t) => {
  const store = workspace(t);
  const scope = { project, role: 'team' };
  const body = '仓库盘点表单编号为 A23。\n文末：保留原件。';
  const otherBody = '北岸交接表单编号为 B42。';
  seed(store, { id: 'warehouse', body, valid_from: future });
  seed(store, { id: 'other', project: otherProject, body: otherBody });
  seed(store, { id: 'draft', status: 'draft', body: '尚未发布的规则。' });
  const published = store.commit('Publish the warehouse and control documents');
  const stateFile = path.join(store.root, 'logs/sleep-state.json');
  fs.writeFileSync(stateFile, JSON.stringify({ processed_signal_ids: [], self_test_head: published }));
  const events = [];
  const generated = [];
  const complete = async (system, prompt) => {
    if (system.includes('retrieval self-test')) {
      generated.push(prompt);
      if (prompt === otherBody) return completion({ questions: [
        { style: 'colloquial', question: '北岸交接用哪张表？', evidence: '表单编号为 B42' },
      ] });
      return completion({ questions: [
        { style: 'colloquial', question: '仓库盘点表单用哪张？', evidence: '表单编号为 A23' },
        { style: 'omitted_premise', question: '要留什么？', evidence: '文末：\n保留原件' },
        { style: 'tail_detail', question: '留多久？', evidence: '十年' },
      ] });
    }
    return prompt.includes('仓库盘点表单用哪张') ? answer('使用 A23 [warehouse]。', ['warehouse']) : answer('需要更多信息。', [], 'GAP');
  };
  const options = { scope, asOf, complete, onEvent: (event) => events.push(event) };
  const first = await runEvolution(store, options);
  const artifact = events.find((event) => event.stage === 'verifier').artifact;
  assert.deepEqual(readChange(store, { change: artifact }).selfTest, { tested: 2, cited: 1, recalled: 1 });
  const [miss] = first.stage2.added;
  assert.equal(miss.origin, 'self_test');
  assert.equal(miss.as_of, future);
  assert.deepEqual(miss.must_cite, ['warehouse']);
  assert.equal(miss.expected_answer, '文末：\n保留原件');
  assert.deepEqual(store.readHarness('ci-suite').cases, [miss]);
  const rows = fs.readFileSync(path.join(store.root, 'logs/self-tests.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(rows.map((row) => [row.doc_id, row.cited]), [['warehouse', true], ['warehouse', false]]);
  assert.deepEqual(loadTraces(store.root), []);
  assert.deepEqual(loadSleepState(store.root).self_test_heads, { [`${project}::team`]: published });
  const second = await runEvolution(store, options);
  assert.equal(second.stage2.selfTest.calls, 0);
  assert.deepEqual(generated, [body]);
  const otherHead = store.head();
  const other = await runEvolution(store, { ...options, scope: { ...scope, project: otherProject } });
  assert.deepEqual(generated, [body, otherBody]);
  assert.deepEqual(other.stage2.added.map(({ project, must_cite }) => [project, must_cite]), [[otherProject, ['other']]]);
  assert.deepEqual(loadSleepState(store.root).self_test_heads, {
    [`${project}::team`]: otherHead,
    [`${otherProject}::team`]: otherHead,
  });
});

test('filters disallowed cases, IDs and diff context in shared verifier history', (t) => {
  const store = workspace(t);
  seed(store, { id: 'secret-doc', role: 'finance', body: '保密财务合同。' });
  store.commit('Seed finance document');
  const baseSha = store.head();
  const visible = { id: 'visible', project, role: 'team', origin: 'seed', question: '公开回归题', forbidden_doc_ids: ['secret-doc'] };
  const privateCase = { id: 'private', project, role: 'finance', origin: 'seed', question: '财务秘密回归题' };
  const manual = {
    ...visible, id: 'manual', origin: 'verified', source_trace_id: 'hidden-trace', user_id: 'colleague', question: '同事的人工回归题',
  };
  const cases = [visible, privateCase, manual];
  store.writeHarness('ci-suite', { cases });
  const proposalSha = store.commit('Add a shared suite');
  const allowed = { allowedProjects: [project], allowedRoles: ['team'], userId: 'reader' };
  const change = { kind: 'verifier', baseSha, proposalSha, cases };
  const view = readChange(store, { ...allowed, change });
  assert.deepEqual(view.cases.map(({ id }) => id), ['visible']);
  const record = JSON.stringify(view);
  for (const secret of ['secret-doc', '财务秘密回归题', '同事的人工回归题', 'hidden-trace', 'colleague']) {
    assert.ok(!record.includes(secret));
  }
  const ownerView = readChange(store, { ...allowed, userId: 'colleague', change });
  assert.deepEqual(ownerView.cases.map(({ id }) => id), ['visible', 'manual']);
  assert.equal(ownerView.cases[1].source_trace_id, 'hidden-trace');
  assert.equal(ownerView.cases[1].user_id, undefined);
});

test('recovers a prepared verifier and a merged strategy when their completion events are interrupted', async (t) => {
  const store = workspace(t);
  seed(store, { id: 'purchase-rule', body: '采购审批需由行政组审核。' });
  const baseSha = store.commit('Seed procurement material');
  const scope = { project, role: 'team' };
  const complete = async (system, prompt) => {
    if (system.includes('feedback classifier')) {
      return completion({ type: 'REPAIR', alias: { alias: '蓝环', canonical: '采购审批' } });
    }
    if (system.includes('Sleep-Time Reflector')) {
      const ids = JSON.parse(prompt).repair_signals.map((signal) => signal.signal_id);
      return completion({ patch: { aliases: [{ op: 'ADD', alias: '蓝环', canonical: '采购审批', evidence_signal_ids: ids }] } });
    }
    if (system.includes('Semantic CI grader')) {
      return completion({ results: JSON.parse(prompt).map(({ id }) => ({ id, answer_ok: true, leaked: false })) });
    }
    return prompt.includes('[purchase-rule]') ? answer('由行政组审核 [purchase-rule]。', ['purchase-rule'])
      : answer('缺少采购流程资料。', [], 'GAP');
  };
  for (const userId of ['first', 'second']) {
    const context = { ...scope, userId, sessionId: userId, asOf, complete };
    const prev = await askTurn(store, { ...context, question: '蓝环怎么走？' });
    const next = await askTurn(store, { ...context, question: '我指采购审批。', previousTrace: prev });
    await classifyTurn(store, { previousTrace: prev, trace: next, complete });
  }
  const untracked = path.join(store.root, 'unrelated.txt');
  fs.writeFileSync(untracked, 'A separate local file.');
  let preparedVerifier;
  await assert.rejects(runEvolution(store, {
    id: 'recovery', scope, asOf, complete,
    onPrepared(event) {
      assert.equal(event.stage, 'verifier');
      assert.equal(store.head(), baseSha);
      assert.equal(event.artifact.status, 'prepared');
      preparedVerifier = event;
      throw new Error('interrupted before committing verifier');
    },
  }), /interrupted before committing verifier/);
  assert.deepEqual(store.readHarness('ci-suite').cases, []);
  const verifier = recoverEvolutionStage(store, preparedVerifier);
  assert.equal(verifier.status, 'committed');
  assert.equal(verifier.mergeSha, store.head());
  assert.deepEqual(store.changedFiles(baseSha, verifier.mergeSha), [{ path: 'harness/ci-suite.json', status: 'M' }]);
  assert.deepEqual(verifier.cases, store.readHarness('ci-suite').cases);
  assert.deepEqual(recoverEvolutionStage(store, preparedVerifier), verifier);
  assert.equal(fs.readFileSync(untracked, 'utf8'), 'A separate local file.');
  fs.unlinkSync(untracked);

  let preparedStrategy;
  await assert.rejects(runEvolution(store, {
    id: 'recovery', scope, asOf, complete,
    onPrepared(event) {
      assert.equal(event.stage, 'strategy');
      assert.equal(event.artifact.status, 'prepared');
      assert.equal(event.artifact.baseSha, verifier.mergeSha);
      assert.equal(recoverEvolutionStage(store, event), null);
      preparedStrategy = event;
    },
    onEvent(event) {
      if (event.stage === 'strategy') throw new Error('interrupted after merging strategy');
    },
  }), /interrupted after merging strategy/);
  const strategy = recoverEvolutionStage(store, preparedStrategy);
  assert.equal(strategy.status, 'merged');
  assert.equal(strategy.mergeSha, store.head());
  assert.deepEqual(store.commitParents(strategy.mergeSha), [verifier.mergeSha, strategy.proposalSha]);
  assert.deepEqual(strategy.report.summary.fixed_ids, verifier.cases.map(({ id }) => id));
  assert.deepEqual(recoverEvolutionStage(store, preparedVerifier), verifier);
});
