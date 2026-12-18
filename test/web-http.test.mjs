import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { createWebServer } from '../web/server.mjs';
import { today, dateField } from '../web/workspaces.mjs';
import { openWorkspace } from '../src/store.mjs';

test('workspace dates use the API format on both sides of China midnight', () => {
  assert.equal(dateField(today(new Date('2026-01-02T15:59:59Z'))), '2026-01-02');
  assert.equal(dateField(today(new Date('2026-01-02T16:00:00Z'))), '2026-01-03');
});

async function server(t, complete) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-web-http-'));
  let app;
  let url;
  async function restart(offline) {
    if (app) await app.close();
    offline?.(dataDir);
    app = await createWebServer({ dataDir, complete });
    await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${app.server.address().port}`;
  }
  await restart();
  t.after(async () => { await app.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  function visitor() {
    let cookie = '';
    return async (route, { body, member, status = 200 } = {}) => {
      const response = await fetch(url + route, {
        method: body ? 'POST' : 'GET',
        headers: { cookie, 'content-type': 'application/json', ...(member ? { 'x-workspace-member': member } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      const value = await response.json();
      assert.equal(response.status, status, route + ' ' + JSON.stringify(value));
      return value;
    };
  }
  return { visitor, restart };
}

async function waitForJob(call, id) {
  for (let i = 0; i < 300; i++) {
    const job = await call('/runs/' + id);
    if (!['queued', 'running'].includes(job.status)) return job;
    await delay(10);
  }
  assert.fail('The workspace job did not finish.');
}

test('an invitation grants one stable member in one workspace and scopes documents, versions and sessions', async (t) => {
  const app = await server(t, async () => assert.fail('Static publication should not call a model for empty history'));
  const owner = app.visitor();
  const coworker = app.visitor();
  const outsider = app.visitor();
  const first = (await owner('/api/workspaces', { body: { template: 'blank' } })).workspace;
  const second = (await owner('/api/workspaces', { body: { template: 'blank' } })).workspace;
  const base = '/api/workspaces/' + first.id;
  const call = (route, options) => owner(base + route, options);
  const invite = await call('/invitations', { body: { memberId: 'zhou' } });
  const joined = (await coworker('/api/join', { body: invite })).workspace;
  assert.deepEqual(joined.members.map((m) => m.id), ['zhou']);
  await outsider('/api/join', { body: invite, status: 403 });
  await coworker(base, { member: 'lin', status: 403 });
  await coworker('/api/workspaces/' + second.id, { status: 403 });
  await coworker(base + '/runs', { body: { kind: 'sleep' }, status: 403 });

  const project = '预算核对';
  await call('/projects', { body: { name: project, visibility: 'private' } });
  const secret = '仅财务可查看的对账约定';
  const form = { project, title: secret, body: secret, role: 'finance', owner: '财务组', valid_from: '2026-10-01', requestId: 'one-publication' };
  const receipt = await call('/knowledge-changes', { body: form });
  const run = await waitForJob(call, receipt.runId);
  assert.equal(run.status, 'done');
  assert.deepEqual(await call('/knowledge-changes', { body: form }), receipt);
  const changeId = run.result.changeIds[0];
  assert.equal((await call('/changes/' + changeId)).document.title, secret);
  assert.equal((await coworker(base + '/changes')).changes.length, 0);
  await coworker(base + '/changes/' + changeId + '/export', { status: 404 });
  await coworker(base + '/comparisons', { body: { mode: 'versions', changeId, question: '对账约定？' }, status: 404 });
  await coworker(base + '/runs/' + receipt.runId, { status: 404 });
  assert.ok(!(await coworker(base)).projects.includes(project));
  assert.equal((await coworker(base + '/documents')).documents.length, 0);
  const session = await call('/sessions', { body: {} });
  await coworker(base + '/sessions/' + session.id + '/turns', { status: 403 });
  await coworker(base + '/turns', { body: { sessionId: session.id, question: '查看资料？' }, status: 403 });
  await app.restart();
  assert.equal((await call('/changes/' + changeId)).document.title, secret);
  assert.equal((await coworker(base)).member.id, 'zhou');
});

test('turn retries, evidence and member drafts persist through publication and comparisons never enter chat history', async (t) => {
  const response = (value) => ({ text: JSON.stringify(value), tokens: 16 });
  const app = await server(t, async (system, prompt) => {
    if (system.includes('impact ranker')) return response({ ranked: [] });
    if (system.includes('通用助手')) return { text: '需要团队资料。', tokens: 9 };
    if (system.includes('implicit feedback classifier')) return response({ type: 'NEUTRAL' });
    if (prompt.includes('[spark-subsidy-v2]')) {
      return response({ action: 'answer', state: 'RESOLVED', answer: '基础上限 12 元，高线城市最高 15 元 [spark-subsidy-v2]。', citations: ['spark-subsidy-v2'] });
    }
    return response({ action: 'answer', state: 'GAP', answer: '缺少规则。', citations: [] });
  });
  const owner = app.visitor();
  const ws = (await owner('/api/workspaces', { body: { template: 'sample' } })).workspace;
  assert.deepEqual(ws.projects, ['星火增长', '青云创作者', '本地团购', '智能客服中台', '极光电商', '灵犀商业化', '飞燕出海', '妙笔AI助手']);
  const call = (route, options) => owner('/api/workspaces/' + ws.id + route, options);
  const initialDocs = (await call('/documents?asOf=2026-12-02')).documents;
  const teamDocs = (await call('/documents?asOf=2026-12-02', { member: 'zhou' })).documents;
  assert.equal(initialDocs.length, 190);
  assert.equal(teamDocs.length, 179);
  assert.equal(teamDocs.some((d) => d.role === 'finance' || d.status === 'draft'), false);
  assert.equal(initialDocs.find((d) => d.id === 'spark-subsidy-v1')?.state, 'superseded');
  assert.equal(initialDocs.find((d) => d.id === 'spark-subsidy-v2')?.state, 'active');
  assert.equal(initialDocs.find((d) => d.id === 'spark-subsidy-v3-scheduled')?.state, 'scheduled');
  assert.equal(initialDocs.find((d) => d.id === 'local-commission-v1')?.state, 'expired');
  assert.equal(initialDocs.find((d) => d.id === 'ecom-fast-refund-v2')?.state, 'active');
  assert.equal(initialDocs.find((d) => d.id === 'ai-quota-v3-scheduled')?.state, 'scheduled');

  const session = await call('/sessions', { body: {} });
  const body = { sessionId: session.id, project: '星火增长', asOf: '2026-12-02', question: '星火增长现在新客首单补贴上限是多少？', requestId: 'q1' };
  const [first, retry] = await Promise.all([call('/turns', { body }), call('/turns', { body })]);
  assert.equal(first.id, retry.id);
  assert.equal(first.trace.citation_titles['spark-subsidy-v2'], '星火增长｜11 月新客首单补贴策略（现行版）');
  const caseRecord = await call('/cases', { body: { turnId: first.id } });
  assert.deepEqual(await call('/cases', { body: { turnId: first.id } }), caseRecord);
  const evidencePath = `/traces/${first.id}/evidence/spark-subsidy-v2`;
  const source = await call(evidencePath);
  assert.match(source.body, /12 元/);
  const form = { project: '星火增长', title: '星火增长｜12 月新客首单补贴策略调整', body: '星火增长新客首单基础补贴上限上调至 16 元。',
    role: 'team', owner: '增长运营-陈禾', valid_from: '2026-12-03', supersedes: ['spark-subsidy-v2'], rule_key: 'new_user_subsidy' };
  const draft = await call('/knowledge-changes', { body: form, member: 'zhou' });
  assert.equal(draft.status, 'draft');
  assert.equal((await call('/documents?asOf=2026-12-02')).documents.length, 190);
  const receipt = await call('/knowledge-changes', { body: { ...form, source: '增长周会确认的补充通知', draftId: draft.draftId } });
  const run = await waitForJob(call, receipt.runId);
  assert.equal(run.status, 'done');
  assert.equal((await call('/documents?asOf=2026-12-02')).drafts.length, 0);
  const changeId = run.result.changeIds[0];
  const comparison = await call('/comparisons', { body: { mode: 'versions', changeId, project: form.project, question: body.question } });
  assert.equal(comparison.left.sha, (await call('/changes/' + changeId)).baseSha);
  assert.equal(comparison.right.sha, (await call('/changes/' + changeId)).mergeSha);
  assert.equal((await call('/comparisons?changeId=' + changeId)).comparison.id, comparison.id);
  assert.equal((await call('/comparisons?changeId=' + changeId, { member: 'zhou' })).comparison, null);
  const generic = await call('/comparisons', { body: { mode: 'generic', project: null, question: '全部通用资料是什么？' } });
  assert.equal(generic.left.material, 'question_only');
  assert.equal(generic.scope.project, null);
  assert.equal((await call(evidencePath)).sha, source.sha);
  assert.equal((await call('/sessions/' + session.id + '/turns')).turns.length, 1);
  const reverted = await call('/changes/' + changeId + '/revert', { body: { requestId: 'revert-once' } });
  assert.ok(reverted.mergeSha);
  assert.deepEqual(await call('/changes/' + changeId + '/revert', { body: { requestId: 'revert-once' } }), reverted);
  assert.equal((await call('/documents?asOf=2026-12-02')).documents.find((d) => d.id === 'spark-subsidy-v2').state, 'active');
});

test('a retry after an interrupted turn reuses the recorded engine answer', async (t) => {
  let calls = 0;
  const app = await server(t, async () => {
    calls++;
    return { text: JSON.stringify({ action: 'answer', state: 'GAP', answer: '缺少资料。', citations: [] }), tokens: 8 };
  });
  const visitor = app.visitor();
  const ws = (await visitor('/api/workspaces', { body: { template: 'blank' } })).workspace;
  const call = (route, options) => visitor('/api/workspaces/' + ws.id + route, options);
  const session = await call('/sessions', { body: {} });
  const body = { sessionId: session.id, question: '设备租金上限是多少？', asOf: '2026-12-02', project: '我的项目', requestId: 'lost-response' };
  const first = await call('/turns', { body });
  const firstCalls = calls;
  await app.restart((dir) => {
    // The engine has appended its trace. The SQLite turn transaction has not landed.
    const db = new DatabaseSync(path.join(dir, ws.id, 'logs/web.sqlite'));
    db.prepare("DELETE FROM records WHERE type='turn' AND id=?").run(first.id);
    db.close();
  });
  assert.equal((await call('/turns', { body })).id, first.id);
  assert.equal(calls, firstCalls);
  assert.equal((await call('/sessions/' + session.id + '/turns')).turns.length, 1);
});

test('nightly divergence creates pending conflict drafts in the cited documents’ scope', async (t) => {
  const app = await server(t, async (system) => {
    assert.match(system, /Generate exactly three retrieval self-test questions/);
    return { text: '{"questions":[]}', tokens: 0 };
  });
  const visitor = app.visitor();
  const { workspace } = await visitor('/api/workspaces', { body: { template: 'blank' } });
  const call = (route, options) => visitor(`/api/workspaces/${workspace.id}${route}`, options);
  const project = '我的项目';
  const asOf = '2026-12-02';
  const fixtures = [['refund-atlas', 'team', 3], ['refund-harbor', 'team', 5], ['refund-finance', 'finance', 9]];
  const delivery = [['delivery-atlas', 2, 21], ['delivery-harbor', 4, 49]];
  const privateQuestion = '仅财务留档：特批配送需要多久？';
  await app.restart((dir) => {
    const store = openWorkspace(path.join(dir, workspace.id));
    for (const [id, role, days] of fixtures) {
      store.writeDoc({ id, project, role, rule_key: id, valid_from: '2026-11-01', status: 'approved', owner: '售后组',
        body: `# ${id}\n\n退款审批通过后 ${days} 天内到账。` });
    }
    for (const [id, days] of delivery) {
      store.writeDoc({ id, role: 'team', rule_key: id, valid_from: '2026-11-01', status: 'approved', owner: '配送组',
        body: `# ${id}\n\n配送需要 ${days} 天。` });
    }
    const revision = store.commit('Seed refund policy fixtures');
    const traces = fixtures.map(([id, role, days], index) => ({ trace_id: `tr-sim-${index}`, user_id: `sim-${index}`,
      session_id: `sim-${index}`, project, role, as_of: asOf, revision, question: '退款审批通过后多久到账？',
      state: 'RESOLVED', answer: `退款审批通过后 ${days} 天内到账 [${id}]。`, citations: [id] }));
    traces.push(...delivery.map(([id, , days], index) => ({ trace_id: `tr-delivery-${index}`, user_id: `sim-${index}`,
      session_id: `sim-${index}`, project, role: 'finance', as_of: asOf, revision, question: privateQuestion,
      state: 'RESOLVED', answer: `仅财务留档：配送需要 ${days} 天 [${id}]。`, citations: [id] })));
    fs.writeFileSync(path.join(store.root, 'logs/traces.jsonl'), traces.map((trace) => JSON.stringify(trace)).join('\n') + '\n');
  });
  const run = () => call('/runs', { body: { kind: 'sleep', project, asOf } });
  assert.equal((await waitForJob(call, (await run()).runId)).status, 'done');
  const pending = (await call(`/documents?asOf=${asOf}`)).drafts;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].kind, 'conflict');
  assert.equal(pending[0].source, 'divergence');
  assert.deepEqual(pending[0].conflictDocIds, ['refund-atlas', 'refund-harbor']);
  assert.equal((await waitForJob(call, (await run()).runId)).status, 'done');
  assert.deepEqual((await call(`/documents?asOf=${asOf}`)).drafts.map(({ id }) => id), [pending[0].id]);

  const workspaceRun = await call('/runs', { body: { kind: 'sleep', scope: 'workspace', asOf } });
  assert.equal((await waitForJob(call, workspaceRun.runId)).status, 'done');
  const { drafts } = await call(`/documents?asOf=${asOf}`, { member: 'chen' });
  assert.equal(drafts.length, 2);
  const inherited = drafts.find(({ id }) => id !== pending[0].id);
  assert.deepEqual(inherited.scope, { project: null, role: 'team' });
  assert.deepEqual(inherited.conflictDocIds, ['delivery-atlas', 'delivery-harbor']);
  assert.match(inherited.document.body, /2 条回答[\s\S]*配送需要 2 天[\s\S]*配送需要 4 天/);
  assert.doesNotMatch(inherited.document.body, /仅财务留档|21 天|49 天/);
  assert.equal((await call(`/documents?asOf=${asOf}`, { member: 'zhou' })).drafts.length, 0);
});
