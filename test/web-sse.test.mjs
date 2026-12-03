import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWebServer } from '../web/server.mjs';

function parseSseFrames(raw) {
  const frames = [];
  for (const block of raw.split('\n\n')) {
    const lines = block.split('\n').filter(Boolean);
    if (!lines.length || lines.every((l) => l.startsWith(':'))) continue;
    let id = null;
    let event = 'message';
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('id:')) id = line.slice(3).trim();
      else if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) continue;
    frames.push({ id: id ? Number(id) : null, event, data: JSON.parse(dataLines.join('\n')) });
  }
  return frames;
}

async function createTestApp(t, complete) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-web-sse-'));
  const app = await createWebServer({ dataDir, complete });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  t.after(async () => {
    await app.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  function createClient() {
    let cookie = '';
    async function jsonCall(route, { body, member, status = 200 } = {}) {
      const res = await fetch(url + route, {
        method: body ? 'POST' : 'GET',
        headers: {
          cookie,
          'content-type': 'application/json',
          ...(member ? { 'x-workspace-member': member } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      const val = await res.json();
      assert.equal(res.status, status, `${route} -> ${JSON.stringify(val)}`);
      return val;
    }

    async function sseCall(route, { body, member, lastEventId } = {}) {
      const res = await fetch(url + route, {
        method: body ? 'POST' : 'GET',
        headers: {
          cookie,
          ...(body ? { 'content-type': 'application/json' } : {}),
          ...(member ? { 'x-workspace-member': member } : {}),
          ...(lastEventId != null ? { 'Last-Event-ID': String(lastEventId) } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type') ?? '', /^text\/event-stream/);
      const text = await res.text();
      return parseSseFrames(text);
    }

    async function openLiveSse(route, { member, lastEventId } = {}) {
      const controller = new AbortController();
      const res = await fetch(url + route, {
        headers: {
          cookie,
          ...(member ? { 'x-workspace-member': member } : {}),
          ...(lastEventId != null ? { 'Last-Event-ID': String(lastEventId) } : {}),
        },
        signal: controller.signal,
      });
      cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      assert.equal(res.status, 200);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const collected = [];
      const pump = (async () => {
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const parts = buffer.split('\n\n');
            buffer = parts.pop() ?? '';
            for (const part of parts) {
              collected.push(...parseSseFrames(part));
            }
          }
        } catch (err) {
          if (err?.name !== 'AbortError') throw err;
        }
      })();
      return {
        collected,
        async waitFor(predicate, timeoutMs = 4000) {
          const deadline = Date.now() + timeoutMs;
          while (Date.now() < deadline) {
            const match = collected.find(predicate);
            if (match) return match;
            await new Promise((r) => setTimeout(r, 15));
          }
          assert.fail(`Timed out waiting for SSE event. Saw: ${collected.map((f) => f.event).join(', ')}`);
        },
        async close() {
          controller.abort();
          await pump;
        },
      };
    }

    return { jsonCall, sseCall, openLiveSse };
  }

  return { createClient };
}

function streamText(text, onDelta, chunkSize = 7) {
  if (typeof onDelta === 'function') {
    for (let i = 0; i < text.length; i += chunkSize) {
      onDelta(text.slice(i, i + chunkSize));
    }
  }
}

test('repo-tree and repo-file enforce strict physical role/draft desensitization on 200-doc corpus', async (t) => {
  const app = await createTestApp(t, async () => ({ text: '{}', tokens: 1 }));
  const client = app.createClient();
  const ws = (await client.jsonCall('/api/workspaces', { body: { template: 'sample' } })).workspace;
  const base = `/api/workspaces/${ws.id}`;

  // Cold build populates SHA cache; warm call must be fast on 200 docs
  await client.jsonCall(`${base}/repo-tree?asOf=2026-12-02`, { member: 'zhou' });
  const t0 = performance.now();
  const zhouTree = await client.jsonCall(`${base}/repo-tree?asOf=2026-12-02`, { member: 'zhou' });
  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 400, `Expected fast warm repo-tree build (<400ms), got ${elapsedMs}ms`);

  assert.equal(zhouTree.kb.totalPhysicalCount, 200);
  assert.equal(zhouTree.kb.visibleCount, 179);
  assert.equal(zhouTree.kb.overlays.length, 0);
  assert.equal(zhouTree.kb.blockedGroups.draftCount, 10);
  assert.deepEqual(zhouTree.kb.blockedGroups.restrictedOverlays, [{ role: 'finance', count: 11 }]);

  // Ensure zero restricted doc IDs or filenames appear anywhere in zhou's serialized tree
  const zhouSerialized = JSON.stringify(zhouTree);
  assert.equal(zhouSerialized.includes('spark-finance-margin-overlay'), false);
  assert.equal(zhouSerialized.includes('BUD-SPARK-409'), false);
  assert.equal(zhouSerialized.includes('draft'), true); // only key name draftCount/draftsCount

  // zhou gets 404 when probing finance overlay or draft markdown via repo-file
  await client.jsonCall(`${base}/repo-file?docId=spark-finance-margin-overlay&asOf=2026-12-02`, { member: 'zhou', status: 404 });
  await client.jsonCall(`${base}/repo-file?path=kb/overlays/finance/spark-finance-margin-overlay.md&asOf=2026-12-02`, { member: 'zhou', status: 404 });

  // xu (finance) unlocks all 11 finance overlay documents
  const xuTree = await client.jsonCall(`${base}/repo-tree?asOf=2026-12-02`, { member: 'xu' });
  assert.equal(xuTree.kb.visibleCount, 190);
  assert.equal(xuTree.kb.overlays.length, 1);
  assert.equal(xuTree.kb.overlays[0].role, 'finance');
  assert.equal(xuTree.kb.overlays[0].totalCount, 11);

  const finDoc = await client.jsonCall(`${base}/repo-file?docId=spark-finance-margin-overlay&asOf=2026-12-02`, { member: 'xu' });
  assert.equal(finDoc.kind, 'markdown');
  assert.match(finDoc.document.body, /BUD-SPARK-409/);

  const ciFileForZhou = await client.jsonCall(`${base}/repo-file?path=harness/ci-suite.json`, { member: 'zhou' });
  assert.equal(ciFileForZhou.kind, 'json');
  assert.equal(ciFileForZhou.content.cases.some((c) => c.role === 'finance' || c.forbidden_doc_ids), false);
});

test('follows older topics and named answer references through persisted Web turns', async (t) => {
  const signIn = '日常签到有什么奖励？';
  const subsidy = '首单补贴上限是多少？';
  const callback = '回到刚才的签到，那张卡怎么用？';
  const ambiguous = '前面这两项里的其中一项，上限是多少？';
  const app = await createTestApp(t, async (system, prompt) => {
    let reply;
    if (system.includes('Rewrite a follow-up')) {
      const { input, conversation, pending_selection } = JSON.parse(prompt);
      const first = conversation.find((turn) => turn.question === signIn);
      if (input === callback) {
        assert.match(first.answer_reference, /免费补签卡/);
        assert.equal(conversation.at(-1).question, subsidy);
        reply = { action: 'followup', source_turn: first.turn, question: '日常签到仅用于验证历史传递的免费补签卡怎么用？',
          references: ['免费补签卡'], date: null };
      } else if (input === ambiguous) {
        reply = { action: 'clarify', question: '想问哪一项？', choices: ['签到', '首单补贴'] };
      } else if (input === '首单补贴') {
        assert.deepEqual(pending_selection, { question: ambiguous, choice: input });
        reply = { action: 'standalone' };
      } else {
        reply = { action: 'standalone' };
      }
    } else if (system.includes('implicit feedback classifier')) {
      reply = { type: 'NEUTRAL' };
    } else {
      assert.doesNotMatch(prompt, /仅用于验证历史传递/);
      if (prompt.includes('Question: ' + callback)) assert.match(prompt, /Names of referenced objects: 免费补签卡/);
      const cite = prompt.includes('Question: ' + subsidy) || prompt.includes('Selected subject: 首单补贴')
        ? 'spark-subsidy-v2' : 'spark-checkin-coin-v2';
      assert(prompt.includes('[' + cite + ']'));
      reply = { action: 'answer', state: 'RESOLVED', citations: [cite],
        answer: prompt.includes('Question: ' + signIn) ? '包括免费补签卡。仅用于验证历史传递。' : '已查到规则。' };
    }
    return { text: JSON.stringify(reply), tokens: 8 };
  });
  const client = app.createClient();
  const { workspace } = await client.jsonCall('/api/workspaces', { body: { template: 'sample' } });
  const root = '/api/workspaces/' + workspace.id;
  const { id: sessionId } = await client.jsonCall(root + '/sessions', { body: {}, member: 'zhou' });
  const scope = { sessionId, project: '星火增长', asOf: '2026-12-03' };
  const json = (question) => client.jsonCall(root + '/turns', { body: { ...scope, question }, member: 'zhou' });
  const stream = (question) => client.sseCall(root + '/turns/stream', { body: { ...scope, question }, member: 'zhou' });
  const first = await json(signIn);
  const second = await json(subsidy);
  const reloaded = await client.jsonCall(`${root}/sessions/${sessionId}/turns`, { member: 'zhou' });
  assert.equal(reloaded.turns.length, 2);
  const continued = (await stream(callback)).find(({ event }) => event === 'turn.done').data.turn.trace;
  assert.equal(continued.parent_trace_id, first.id);
  assert.deepEqual(continued.citations, ['spark-checkin-coin-v2']);
  const choices = await stream(ambiguous);
  const clarification = choices.find(({ event }) => event === 'turn.done').data.turn.trace;
  assert.equal(clarification.context_clarification, true);
  assert.match(clarification.answer, /签到.*首单补贴/);
  assert(!choices.some(({ event }) => event === 'repo.mount'));
  assert.equal((await json('首单补贴')).trace.parent_trace_id, second.id);
});

test('POST /turns/stream streams real Page-In spans, incremental answer deltas, 0-LLM clarify, and async signal capture', async (t) => {
  let passCount = 0;
  const app = await createTestApp(t, async (system, prompt, opts) => {
    if (system.includes('implicit feedback classifier')) {
      return {
        text: JSON.stringify({
          type: 'REPAIR',
          confidence: 0.95,
          hindsight_hint: '用户所称灰盾指裂变防刷灰名单',
          alias: { alias: '灰盾', canonical: '裂变防刷灰名单' },
        }),
        tokens: 24,
      };
    }
    if (prompt.includes('灰盾是什么')) {
      const raw = JSON.stringify({ action: 'answer', state: 'GAP', answer: '未检索到“灰盾”定义。', citations: [] });
      streamText(raw, opts?.onDelta);
      return { text: raw, tokens: 30 };
    }
    if (prompt.includes('灰盾就是裂变防刷灰名单')) {
      const raw = JSON.stringify({
        action: 'answer',
        state: 'RESOLVED',
        answer: '裂变防刷灰名单命中后冻结提现 72 小时 [spark-antifraud-graylist]。',
        citations: ['spark-antifraud-graylist'],
      });
      streamText(raw, opts?.onDelta);
      return { text: raw, tokens: 42 };
    }
    // Page-In 2-pass scenario on spark-q4-review-meeting-long
    passCount += 1;
    if (passCount === 1) {
      const raw = JSON.stringify({ action: 'page_in', doc_ids: ['spark-q4-review-meeting-long'], reason: '需展开文末 FINAL SIGN-OFF 核实上限' });
      streamText(raw, opts?.onDelta);
      return { text: raw, tokens: 51 };
    }
    const raw = JSON.stringify({
      action: 'answer',
      state: 'RESOLVED',
      answer: '常规用户每日硬上限 1 次，沉默 14 天回流首日最多 2 次 [spark-q4-review-meeting-long]。',
      citations: ['spark-q4-review-meeting-long'],
    });
    streamText(raw, opts?.onDelta);
    return { text: raw, tokens: 68 };
  });

  const client = app.createClient();
  const ws = (await client.jsonCall('/api/workspaces', { body: { template: 'sample' } })).workspace;
  const base = `/api/workspaces/${ws.id}`;
  const session = await client.jsonCall(`${base}/sessions`, { body: {}, member: 'zhou' });

  // 1. Page-In streaming turn
  const pageInFrames = await client.sseCall(`${base}/turns/stream`, {
    member: 'zhou',
    body: {
      sessionId: session.id,
      project: '星火增长',
      asOf: '2026-12-02',
      question: '星火增长 Q4 端内营销弹窗每天最多弹几次？有没有例外？',
    },
  });

  const events = pageInFrames.map((f) => f.event);
  assert.ok(events.includes('turn.queued'));
  assert.ok(events.includes('turn.started'));
  assert.ok(events.includes('repo.mount'));
  assert.ok(events.includes('turn.done'));

  const mountEv = pageInFrames.find((f) => f.event === 'repo.mount').data;
  assert.equal(mountEv.blockedSummary.draft, 10);
  assert.equal(mountEv.blockedSummary.restrictedRole, 11);
  assert.ok(mountEv.mountedCount > 20);

  const toolEnds = pageInFrames.filter((f) => f.event === 'tool.end').map((f) => f.data.tool);
  assert.deepEqual(toolEnds, ['mount_knowledge', 'fts5_search', 'preview_scan', 'page_in_fetch', 'preview_scan', 'citation_ground', 'ledger_write']);

  const ftsEnd = pageInFrames.find((f) => f.event === 'tool.end' && f.data.tool === 'fts5_search').data;
  assert.ok(ftsEnd.result.hits.some((h) => h.docId === 'spark-q4-review-meeting-long' && typeof h.score === 'number'));

  const pageInTouch = pageInFrames.find((f) => f.event === 'repo.file_touched' && f.data.op === 'page_in').data;
  assert.equal(pageInTouch.files[0].docId, 'spark-q4-review-meeting-long');

  const answerDeltas = pageInFrames
    .filter((f) => f.event === 'llm.delta' && f.data.answerDelta)
    .map((f) => f.data.answerDelta)
    .join('');
  assert.match(answerDeltas, /常规用户每日硬上限 1 次/);

  const doneTurn = pageInFrames.find((f) => f.event === 'turn.done').data.turn;
  assert.equal(doneTurn.trace.state, 'RESOLVED');
  assert.deepEqual(doneTurn.trace.page_in_doc_ids, ['spark-q4-review-meeting-long']);

  // 2. 0-LLM cross-project CLARIFY turn
  const clarifySession = await client.jsonCall(`${base}/sessions`, { body: {}, member: 'zhou' });
  const clarifyFrames = await client.sseCall(`${base}/turns/stream`, {
    member: 'zhou',
    body: {
      sessionId: clarifySession.id,
      project: null,
      asOf: '2026-12-02',
      question: '新客首单补贴上限与结算规则是怎么规定的？',
    },
  });
  const clarifyDone = clarifyFrames.find((f) => f.event === 'turn.done').data.turn;
  assert.equal(clarifyDone.trace.state, 'CLARIFY');
  assert.equal(clarifyDone.trace.calls, 0);
  assert.equal(clarifyFrames.some((f) => f.event === 'llm.start'), false);

  // 3. Two-turn REPAIR sequence emitting signal_classify + signal.captured after turn.done
  const sigSession = await client.jsonCall(`${base}/sessions`, { body: {}, member: 'zhou' });
  await client.sseCall(`${base}/turns/stream`, {
    member: 'zhou',
    body: { sessionId: sigSession.id, project: '星火增长', asOf: '2026-12-02', question: '星火增长里灰盾是什么？' },
  });
  const secondFrames = await client.sseCall(`${base}/turns/stream`, {
    member: 'zhou',
    body: { sessionId: sigSession.id, project: '星火增长', asOf: '2026-12-02', question: '灰盾就是裂变防刷灰名单，命中后冻结提现多久？' },
  });
  const doneIdx = secondFrames.findIndex((f) => f.event === 'turn.done');
  const sigIdx = secondFrames.findIndex((f) => f.event === 'signal.captured');
  assert.ok(doneIdx > 0 && sigIdx > doneIdx, 'signal.captured must stream after turn.done without blocking');
  assert.equal(secondFrames[sigIdx].data.feedback.type, 'REPAIR');
});

test('workspace /events bus, /runs/:id/stream Last-Event-ID replay, and /comparisons/stream preserve zero-leakage', async (t) => {
  const response = (v) => ({ text: JSON.stringify(v), tokens: 15 });
  const app = await createTestApp(t, async (system, prompt, opts) => {
    if (system.includes('impact ranker')) return response({ ranked: [] });
    if (system.includes('通用助手')) {
      const txt = '无内部上下文，无法回答具体补贴金额。';
      streamText(txt, opts?.onDelta);
      return { text: txt, tokens: 12 };
    }
    if (prompt.includes('上调至 16 元')) {
      const raw = JSON.stringify({ action: 'answer', state: 'RESOLVED', answer: '新客补贴上限已上调至 16 元 [doc_pub16]。', citations: [] });
      streamText(raw, opts?.onDelta);
      return { text: raw, tokens: 20 };
    }
    const raw = JSON.stringify({ action: 'answer', state: 'RESOLVED', answer: '基础上限 12 元 [spark-subsidy-v2]。', citations: ['spark-subsidy-v2'] });
    streamText(raw, opts?.onDelta);
    return { text: raw, tokens: 18 };
  });

  const owner = app.createClient();
  const ws = (await owner.jsonCall('/api/workspaces', { body: { template: 'sample' } })).workspace;
  const base = `/api/workspaces/${ws.id}`;
  const invite = await owner.jsonCall(`${base}/invitations`, { body: { memberId: 'zhou' } });
  const zhouClient = app.createClient();
  await zhouClient.jsonCall('/api/join', { body: invite });

  // Open live workspace SSE bus as ordinary member zhou
  const zhouBus = await zhouClient.openLiveSse(`${base}/events`);
  await zhouBus.waitFor((f) => f.event === 'workspace.snapshot');

  // 1. Publish a RESTRICTED finance doc as maintainer lin — zhou must NOT see secret title/diff on /events or /runs/:id/stream
  const finReceipt = await owner.jsonCall(`${base}/knowledge-changes`, {
    body: {
      project: '星火增长',
      role: 'finance',
      title: '机密财务底线补充协议-991',
      body: '内部结算暗号 SEC-FIN-991，严禁外传。',
      owner: '财务控制-许安',
      valid_from: '2026-12-02',
    },
  });
  const finRunFrames = await owner.sseCall(`${base}/runs/${finReceipt.runId}/stream`);
  assert.ok(finRunFrames.some((f) => f.event === 'run.completed'));
  await zhouClient.jsonCall(`${base}/runs/${finReceipt.runId}`, { status: 404 });

  // Wait for repo.mutated on zhou's live bus and verify zero secret leakage
  const zhouMutatedFin = await zhouBus.waitFor((f) => f.event === 'repo.mutated');
  const finBusDump = JSON.stringify(zhouBus.collected);
  assert.equal(finBusDump.includes('机密财务底线补充协议-991'), false);
  assert.equal(finBusDump.includes('SEC-FIN-991'), false);
  assert.deepEqual(zhouMutatedFin.data.changedFiles, []);
  assert.equal(zhouMutatedFin.data.diff, '');

  // 2. Publish a team knowledge update and verify SQLite Last-Event-ID replay + live repo.mutated diff for zhou
  const teamReceipt = await owner.jsonCall(`${base}/knowledge-changes`, {
    body: {
      project: '星火增长',
      role: 'team',
      title: '星火增长｜12 月新客补贴调整为 16 元',
      body: '自 2026-12-02 起，星火增长新客首单基础补贴上调至 16 元。',
      owner: '增长运营-陈禾',
      valid_from: '2026-12-02',
      rule_key: 'new_user_subsidy',
      supersedes: ['spark-subsidy-v2'],
    },
  });
  const fullTeamRun = await owner.sseCall(`${base}/runs/${teamReceipt.runId}/stream`);
  assert.ok(fullTeamRun.some((f) => f.event === 'tool.end' && f.data.tool === 'ci_static_lint'));
  assert.ok(fullTeamRun.some((f) => f.event === 'git.op' && f.data.op === 'merge'));
  const completedFrame = fullTeamRun.find((f) => f.event === 'run.completed');
  assert.ok(completedFrame);

  // Replay using Last-Event-ID after the first event
  const firstSeq = fullTeamRun[0].id;
  const replayed = await owner.sseCall(`${base}/runs/${teamReceipt.runId}/stream`, { lastEventId: firstSeq });
  assert.equal(replayed.every((f) => f.id > firstSeq), true);
  assert.ok(replayed.some((f) => f.event === 'run.completed'));

  const zhouTeamMutated = await zhouBus.waitFor((f) => f.event === 'repo.mutated' && f.data.changedFiles?.length > 0);
  assert.match(zhouTeamMutated.data.diff, /16 元/);
  await zhouBus.close();

  // 3. Dual-channel parallel /comparisons/stream (versions & generic)
  const changeId = completedFrame.data.result.changeIds[0];
  const cmpFrames = await owner.sseCall(`${base}/comparisons/stream`, {
    body: {
      mode: 'versions',
      changeId,
      project: '星火增长',
      asOf: '2026-12-02',
      question: '星火增长新客首单补贴上限是多少？',
    },
  });
  assert.ok(cmpFrames.some((f) => f.data.side === 'left' && f.event === 'repo.mount'));
  assert.ok(cmpFrames.some((f) => f.data.side === 'right' && f.event === 'repo.mount'));
  assert.ok(cmpFrames.some((f) => f.data.side === 'left' && f.event === 'llm.delta'));
  assert.ok(cmpFrames.some((f) => f.data.side === 'right' && f.event === 'llm.delta'));
  const cmpDone = cmpFrames.find((f) => f.event === 'comparison.done').data.comparison;
  assert.match(cmpDone.left.answer, /12 元/);
  assert.match(cmpDone.right.answer, /16 元/);
  assert.ok(cmpDone.changes.files.length >= 1);

  const genericFrames = await owner.sseCall(`${base}/comparisons/stream`, {
    body: {
      mode: 'generic',
      project: '星火增长',
      asOf: '2026-12-02',
      question: '星火增长新客首单补贴上限是多少？',
    },
  });
  const genDone = genericFrames.find((f) => f.event === 'comparison.done').data.comparison;
  assert.equal(genDone.left.material, 'question_only');
  assert.match(genDone.right.answer, /16 元/);
});

test('Sleep-Time RSI /runs/:id/stream streams verifier git.op, sleep_reflect_curate deltas, and ci.case_result', async (t) => {
  const app = await createTestApp(t, async (system, prompt, opts) => {
    if (system.includes('impact ranker')) return { text: JSON.stringify({ ranked: [] }), tokens: 10 };
    if (system.includes('implicit feedback classifier')) {
      return {
        text: JSON.stringify({
          type: 'REPAIR',
          confidence: 0.96,
          hindsight_hint: '灰盾指裂变防刷灰名单',
          alias: { alias: '灰盾', canonical: '裂变防刷灰名单' },
        }),
        tokens: 20,
      };
    }
    if (system.includes('Reflector & Curator')) {
      const parsed = JSON.parse(prompt);
      const sigIds = parsed.repair_signals.map((s) => s.signal_id);
      const raw = JSON.stringify({
        diagnosis: [{ root_cause: 'Missing alias 灰盾', evidence_signal_ids: sigIds }],
        patch: {
          summary: 'Add alias 灰盾 -> 裂变防刷灰名单',
          retrieval: null,
          aliases: [{ op: 'ADD', alias: '灰盾', canonical: '裂变防刷灰名单', evidence_signal_ids: sigIds }],
          playbook: [],
        },
      });
      streamText(raw, opts?.onDelta);
      return { text: raw, tokens: 35 };
    }
    if (system.includes('Semantic CI grader')) {
      const items = JSON.parse(prompt);
      return {
        text: JSON.stringify({
          results: items.map((it) => ({ id: it.id, answer_ok: true, leaked: false, reason: 'ok' })),
        }),
        tokens: 25,
      };
    }
    const idMatch = prompt.match(/\[(doc_[A-Za-z0-9_-]+)\]/);
    if (idMatch) {
      return {
        text: JSON.stringify({
          action: 'answer',
          state: 'RESOLVED',
          answer: `裂变防刷灰名单冻结提现 72 小时 [${idMatch[1]}]。`,
          citations: [idMatch[1]],
        }),
        tokens: 22,
      };
    }
    return {
      text: JSON.stringify({ action: 'answer', state: 'GAP', answer: '未找到灰盾说明。', citations: [] }),
      tokens: 18,
    };
  });

  const c = app.createClient();
  const ws2 = (await c.jsonCall('/api/workspaces', { body: { template: 'blank' } })).workspace;
  const b2 = `/api/workspaces/${ws2.id}`;
  const pub2 = await c.jsonCall(`${b2}/knowledge-changes`, {
    body: {
      project: '我的项目',
      role: 'team',
      title: '裂变防刷灰名单管理规则',
      body: '命中裂变防刷灰名单后，账号提现冻结 72 小时。',
      owner: '林澈',
      valid_from: '2026-12-01',
    },
  });
  await c.sseCall(`${b2}/runs/${pub2.runId}/stream`);

  for (const member of ['zhou', 'chen']) {
    const s = await c.jsonCall(`${b2}/sessions`, { body: {}, member });
    await c.sseCall(`${b2}/turns/stream`, {
      member,
      body: { sessionId: s.id, project: '我的项目', asOf: '2026-12-02', question: '灰盾触发条件是什么？' },
    });
    await c.sseCall(`${b2}/turns/stream`, {
      member,
      body: { sessionId: s.id, project: '我的项目', asOf: '2026-12-02', question: '灰盾就是裂变防刷灰名单，触发后冻结多久？' },
    });
  }

  const sleepReceipt = await c.jsonCall(`${b2}/runs`, {
    body: { kind: 'sleep', scope: 'project', project: '我的项目', asOf: '2026-12-02' },
  });
  const sleepFrames = await c.sseCall(`${b2}/runs/${sleepReceipt.runId}/stream`);
  assert.ok(sleepFrames.some((f) => f.event === 'tool.end' && f.data.tool === 'sleep_reflect_curate'));
  assert.ok(sleepFrames.some((f) => f.event === 'llm.delta' && f.data.purpose === 'sleep_reflect_curate'));
  assert.ok(sleepFrames.some((f) => f.event === 'ci.case_result' && f.data.kind === 'harness_case' && f.data.prPassed === true));
  assert.ok(sleepFrames.some((f) => f.event === 'git.op' && f.data.op === 'merge'));
  assert.ok(sleepFrames.some((f) => f.event === 'run.completed' && f.data.status === 'done'));
});
