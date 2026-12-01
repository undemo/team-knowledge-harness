import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { createWebServer } from '../web/server.mjs';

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
    if (prompt.includes('[travel-stay-v1]')) {
      return response({ action: 'answer', state: 'RESOLVED', answer: '每晚 500 元 [travel-stay-v1]。', citations: ['travel-stay-v1'] });
    }
    return response({ action: 'answer', state: 'GAP', answer: '缺少规则。', citations: [] });
  });
  const owner = app.visitor();
  const ws = (await owner('/api/workspaces', { body: { template: 'sample' } })).workspace;
  const call = (route, options) => owner('/api/workspaces/' + ws.id + route, options);
  const session = await call('/sessions', { body: {} });
  const body = { sessionId: session.id, project: '团队运营', asOf: '2026-12-02', question: '上海酒店住宿费可以报销多少？', requestId: 'q1' };
  const [first, retry] = await Promise.all([call('/turns', { body }), call('/turns', { body })]);
  assert.equal(first.id, retry.id);
  assert.equal(first.trace.citation_titles['travel-stay-v1'], '差旅住宿报销标准');
  const caseRecord = await call('/cases', { body: { turnId: first.id } });
  assert.deepEqual(await call('/cases', { body: { turnId: first.id } }), caseRecord);
  const evidencePath = `/traces/${first.id}/evidence/travel-stay-v1`;
  const source = await call(evidencePath);
  assert.match(source.body, /500 元/);
  const form = { project: '团队运营', title: '差旅住宿报销标准', body: '上海酒店住宿每人每晚上限 650 元。',
    role: 'team', owner: '财务组', valid_from: '2026-12-01', supersedes: ['travel-stay-v1'], rule_key: 'travel-hotel' };
  const draft = await call('/knowledge-changes', { body: form, member: 'zhou' });
  assert.equal(draft.status, 'draft');
  assert.equal((await call('/documents')).documents.length, 3);
  const receipt = await call('/knowledge-changes', { body: { ...form, source: '财务组确认的补充通知', draftId: draft.draftId } });
  const run = await waitForJob(call, receipt.runId);
  assert.equal(run.status, 'done');
  assert.equal((await call('/documents')).drafts.length, 0);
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
  assert.equal((await call('/documents')).documents.find((d) => d.id === 'travel-stay-v1').state, 'active');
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
