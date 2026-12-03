import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { actorFor, describe, permits, requireMaintainer, requireScope } from './access.mjs';
import { evidence, executeTurnStream, newSession, prepareTurn, resumeFeedback, retryFeedback, sendTurn, sessionTurns } from './conversations.mjs';
import { compareVersions } from './engine.mjs';
import { openSseStream, parseLastEventId, sanitizeEventForActor, workspaceBus } from './events.mjs';
import { addCase, documents, evolution, getChange, jobDetails, jobRunner, jobVisible, listChanges, rejectDraft, revert } from './operations.mjs';
import { buildRepoTree, readRepoFile } from './repo-view.mjs';
import { dateField, fail, field, hash, nameField, now, secret, today, uid, workspaceCatalog } from './workspaces.mjs';

const SSE_HANDLED = Symbol('SSE_HANDLED');

const repo = fileURLToPath(new URL('..', import.meta.url));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

async function parseBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) fail(415, '请使用 JSON 提交。');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) fail(413, '本次提交超过 1 MB，请缩短资料正文。');
    chunks.push(chunk);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { fail(400, '请求中的 JSON 无法读取。'); }
  if (!value || Array.isArray(value) || typeof value !== 'object') fail(400, '请求内容格式不正确。');
  return value;
}

function visitorFor(req, res) {
  const cookie = (req.headers.cookie ?? '').match(/(?:^|;\s*)zhixu_visitor=([\w-]{43})(?:;|$)/)?.[1];
  if (cookie) return hash(cookie);
  const token = secret();
  res.setHeader('Set-Cookie', `zhixu_visitor=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`);
  return hash(token);
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
}

function serveBuild(url, res, outDir) {
  const relative = decodeURIComponent(url.pathname).slice(1) || 'index.html';
  const file = path.resolve(outDir, relative);
  if (!file.startsWith(outDir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('页面不存在。');
  }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream',
    'Cache-Control': relative.startsWith('assets/') ? 'public,max-age=31536000,immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(file).pipe(res);
}

export async function createWebServer({
  dataDir = process.env.EVO_WEB_DATA || path.join(repo, '.runtime/web'), outDir = path.join(repo, 'dist'),
  dev = false, complete,
} = {}) {
  const catalog = workspaceCatalog(dataDir);
  const jobs = jobRunner(catalog, complete);
  jobs.resume(resumeFeedback);
  const vite = dev ? await (await import('vite')).createServer({
    configFile: path.join(repo, 'vite.config.mjs'), server: { middlewareMode: true },
  }) : null;

  function bootstrap(visitor, id, memberId) {
    const workspaces = catalog.list(visitor);
    const selected = id ?? workspaces[0]?.id;
    if (!selected) return { workspaces, workspace: null };
    const identities = catalog.identities(visitor, selected);
    const ws = catalog.open(selected);
    return { workspaces, workspace: describe(ws, actorFor(ws, identities, memberId), identities) };
  }

  async function dispatch(req, res, url) {
    const method = req.method;
    if (method !== 'GET' && method !== 'POST') fail(405, '不支持这个操作。');
    if (method === 'POST' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) fail(403, '请从当前工作区提交。');
    const visitor = visitorFor(req, res);
    const body = method === 'POST' ? await parseBody(req) : {};
    const parts = url.pathname.split('/').slice(2).map(decodeURIComponent);
    const [root, id, resource, item, action, last] = parts;
    if (method === 'GET' && root === 'bootstrap') return bootstrap(visitor);
    if (method === 'POST' && root === 'join') {
      const join = catalog.join(visitor, field(body.token, '邀请凭据'));
      return bootstrap(visitor, join.id, join.memberId);
    }
    if (root !== 'workspaces') fail(404, '接口不存在。');
    if (!id && method === 'POST') {
      const ws = catalog.create(visitor, { name: field(body.name || '团队知识空间', '工作区名称', 60), template: body.template || 'sample' });
      return bootstrap(visitor, ws.id);
    }
    if (!id) fail(404, '请选择工作区。');
    const identities = catalog.identities(visitor, id);
    const ws = catalog.open(id);
    const actor = actorFor(ws, identities, req.headers['x-workspace-member'] || url.searchParams.get('member'));
    const project = url.searchParams.get('project') || undefined;
    if (project) requireScope(actor, project);
    if (method === 'GET' && !resource) return describe(ws, actor, identities);

    // --- Real-time SSE Workspace Bus ---
    if (method === 'GET' && resource === 'events') {
      const bus = workspaceBus(ws);
      const afterSeq = parseLastEventId(req, url);
      const stream = openSseStream(req, res);
      const tree = buildRepoTree(ws, actor, { project: project ?? null, asOf: today() });
      stream.send('workspace.snapshot', {
        headSha: tree.headSha,
        branch: tree.branch,
        logs: tree.logs,
        seq: bus.currentSeq(),
      }, bus.currentSeq());
      const forwardWorkspaceEvent = (item) => {
        if (item.jobId) {
          const job = ws.log.get('job', item.jobId);
          if (!jobVisible(job, actor)) return;
          if (!['run.queued', 'run.started', 'job.stage', 'run.completed', 'run.failed'].includes(item.event)) return;
        }
        const safe = sanitizeEventForActor(item.event, item.data, actor, item.buildForActor);
        if (safe) stream.send(item.event, safe, item.seq);
      };
      for (const item of bus.replayWorkspace(afterSeq)) forwardWorkspaceEvent(item);
      const unsub = bus.subscribe(forwardWorkspaceEvent);
      stream.onClose(unsub);
      return SSE_HANDLED;
    }

    // --- Real-time SSE Job Run Stream (with SQLite Last-Event-ID replay) ---
    if (method === 'GET' && resource === 'runs' && item && action === 'stream') {
      const job = ws.log.get('job', item);
      if (!jobVisible(job, actor)) fail(404, '找不到可查阅的运行记录。');
      const bus = workspaceBus(ws);
      const afterSeq = parseLastEventId(req, url);
      const stream = openSseStream(req, res);
      let sawTerminal = false;
      for (const entry of bus.replayJob(item, afterSeq)) {
        const safe = sanitizeEventForActor(entry.event, entry.data, actor);
        if (safe) stream.send(entry.event, safe, entry.seq);
        if (entry.event === 'run.completed' || entry.event === 'run.failed') sawTerminal = true;
      }
      const latest = ws.log.get('job', item);
      if (!['queued', 'running'].includes(latest.status)) {
        if (!sawTerminal) {
          stream.send(latest.status === 'done' ? 'run.completed' : 'run.failed', {
            runId: item,
            kind: latest.kind,
            status: latest.status,
            result: latest.result ?? null,
            error: latest.error ?? null,
          });
        }
        stream.close();
        return SSE_HANDLED;
      }
      const unsub = bus.subscribe((envelope) => {
        if (envelope.jobId !== item) return;
        const safe = sanitizeEventForActor(envelope.event, envelope.data, actor, envelope.buildForActor);
        if (safe) stream.send(envelope.event, safe, envelope.seq);
        if (envelope.event === 'run.completed' || envelope.event === 'run.failed') {
          unsub();
          stream.close();
        }
      });
      stream.onClose(unsub);
      return SSE_HANDLED;
    }

    // --- Real-time SSE Turn Stream ---
    if (method === 'POST' && resource === 'turns' && item === 'stream') {
      const prepared = prepareTurn(ws, actor, body);
      const stream = openSseStream(req, res);
      stream.send('turn.queued', { sessionId: prepared.session.id, question: prepared.question, project: prepared.project, asOf: prepared.asOf });
      catalog.enqueue(id, async () => {
        try {
          await executeTurnStream(ws, actor, prepared, complete, stream);
        } catch (error) {
          const message = error.status ? error.message : '本次操作未完成。请检查模型连接后重试。';
          stream.send('turn.error', { message });
        } finally {
          stream.close();
        }
      });
      return SSE_HANDLED;
    }

    // --- Real-time SSE Dual-Channel Comparison Stream ---
    if (method === 'POST' && resource === 'comparisons' && item === 'stream') {
      const generic = body.mode === 'generic';
      if (!generic && body.mode !== 'versions') fail(400, '请选择比较方式。');
      const change = body.changeId ? getChange(ws, actor, body.changeId) : null;
      if (!generic && !change) fail(400, '请选择要比较的变更。');
      if (change?.comparisonAvailable === false) fail(403, '此提案未通过访问权限校验，无法用于版本比较。');
      const cmpProject = body.project === undefined ? (change?.scope?.project ?? null) : (body.project || null);
      requireScope(actor, cmpProject);
      const cmpQuestion = field(body.question, '比较问题', 5000);
      const cmpDate = dateField(body.asOf ?? today());
      const stream = openSseStream(req, res);
      stream.send('comparison.queued', { mode: body.mode, question: cmpQuestion, project: cmpProject, asOf: cmpDate });
      catalog.enqueue(id, async () => {
        try {
          const result = await compareVersions(ws.store, {
            ...actor,
            mode: generic ? 'direct' : 'versions',
            project: cmpProject,
            question: cmpQuestion,
            asOf: cmpDate,
            baseSha: change?.baseSha,
            proposalSha: change?.mergeSha ?? change?.proposalSha,
            complete,
            onSideEvent: (side, ev) => stream.send(ev.type, { ...ev, side }),
          });
          const comparison = { ...result, mode: body.mode, id: uid(), created_at: now() };
          ws.log.put('comparison', { id: comparison.id, userId: actor.userId, scope: result.scope, changeId: change?.id ?? null, result: comparison });
          stream.send('comparison.done', { comparison });
        } catch (error) {
          const message = error.status ? error.message : '对比未完成。请检查模型连接后重试。';
          stream.send('comparison.error', { message });
        } finally {
          stream.close();
        }
      });
      return SSE_HANDLED;
    }

    if (method === 'GET' && resource === 'runs' && item) return jobDetails(ws, actor, item);
    if (method === 'POST' && resource === 'invitations') {
      requireMaintainer(actor);
      if (!identities.some((m) => m.id === body.memberId)) fail(403, '无法邀请该身份。');
      return { token: catalog.invite(id, body.memberId) };
    }
    if (method === 'POST' && resource === 'runs' && !item && body.kind === 'sleep') return jobs.start(ws, actor, 'sleep', body);
    if (method === 'POST' && resource === 'runs' && action === 'retry') return jobs.retry(ws, actor, item);

    return catalog.enqueue(id, async () => {
      if (method === 'GET' && resource === 'repo-tree') {
        return buildRepoTree(ws, actor, {
          project: project ?? null,
          asOf: dateField(url.searchParams.get('asOf') ?? today()),
          ref: url.searchParams.get('ref') || 'main',
        });
      }
      if (method === 'GET' && resource === 'repo-file') {
        return readRepoFile(ws, actor, {
          filePath: url.searchParams.get('path') || null,
          docId: url.searchParams.get('docId') || null,
          ref: url.searchParams.get('ref') || 'main',
          asOf: dateField(url.searchParams.get('asOf') ?? today()),
        });
      }
      if (resource === 'projects' && method === 'POST') {
        if (!actor.includeTeam) fail(403, '需要负责人或维护者创建项目。');
        const name = nameField(body.name, '项目名称');
        if (ws.log.get('project', name)) fail(409, '项目名称已被使用。');
        const created = ws.log.put('project', { id: name, name, visibility: body.visibility === 'private' ? 'private' : 'team', owner: actor.userId });
        workspaceBus(ws).emit('repo.mutated', { headSha: ws.store.head(), reason: 'project_created', project: created.visibility === 'private' ? name : null });
        return created;
      }
      if (resource === 'sessions') {
        if (method === 'POST' && !item) return newSession(ws, actor);
        if (method === 'GET' && action === 'turns') return sessionTurns(ws, actor, item);
      }
      if (method === 'POST' && resource === 'turns') {
        if (!item) return sendTurn(ws, actor, body, complete);
        if (action === 'feedback' && last === 'retry') return retryFeedback(ws, actor, item, complete);
      }
      if (method === 'GET' && resource === 'traces' && action === 'evidence') return evidence(ws, actor, item, last);
      if (method === 'GET' && resource === 'documents') return documents(ws, actor, project, dateField(url.searchParams.get('asOf') ?? today()));
      if (method === 'POST' && resource === 'knowledge-changes') return jobs.start(ws, actor, 'knowledge', body);
      if (method === 'POST' && resource === 'drafts' && action === 'reject' && !last) return rejectDraft(ws, actor, item);
      if (method === 'POST' && resource === 'cases') return addCase(ws, actor, field(body.turnId, '问答编号'));
      if (method === 'GET' && resource === 'evolution') return evolution(ws, actor, project);
      if (resource === 'changes') {
        if (method === 'GET' && !item) return { changes: listChanges(ws, actor, project), headSha: ws.store.head() };
        if (method === 'GET' && (!action || action === 'export')) return getChange(ws, actor, item);
        if (method === 'POST' && action === 'revert') return revert(ws, actor, item, body.requestId);
      }
      if (method === 'GET' && resource === 'comparisons') {
        const changeId = url.searchParams.get('changeId');
        if (changeId) getChange(ws, actor, changeId);
        const record = ws.log.latestComparison(actor.userId, changeId);
        return { comparison: record && record.scope.role === actor.role && permits(actor, record.scope) ? record.result : null };
      }
      if (method === 'POST' && resource === 'comparisons') {
        const generic = body.mode === 'generic';
        if (!generic && body.mode !== 'versions') fail(400, '请选择比较方式。');
        const change = body.changeId ? getChange(ws, actor, body.changeId) : null;
        if (!generic && !change) fail(400, '请选择要比较的变更。');
        if (change?.comparisonAvailable === false) fail(403, '此提案未通过访问权限校验，无法用于版本比较。');
        const project = body.project === undefined ? (change?.scope?.project ?? null) : body.project;
        requireScope(actor, project);
        const result = await compareVersions(ws.store, { ...actor, mode: generic ? 'direct' : 'versions', project,
          question: field(body.question, '比较问题', 5000), asOf: dateField(body.asOf ?? today()),
          baseSha: change?.baseSha, proposalSha: change?.mergeSha ?? change?.proposalSha, complete });
        const comparison = { ...result, mode: body.mode, id: uid(), created_at: now() };
        ws.log.put('comparison', { id: comparison.id, userId: actor.userId, scope: result.scope, changeId: change?.id ?? null, result: comparison });
        return comparison;
      }
      fail(404, '接口不存在。');
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        const result = await dispatch(req, res, url);
        if (result !== SSE_HANDLED) json(res, 200, result);
        return;
      }
      if (vite) return vite.middlewares(req, res, () => serveBuild(url, res, outDir));
      serveBuild(url, res, outDir);
    } catch (error) {
      if (!error.status) console.error('Workspace request failed:', error.message);
      const message = error.status ? error.message : '本次操作未完成。请检查模型连接后重试。';
      if (!res.headersSent) json(res, error.status ?? 500, { error: { message } });
    }
  });
  return { server, async close() {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await vite?.close();
    await catalog.close();
  } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dev = process.argv.includes('--dev');
  if (!dev && !fs.existsSync(path.join(repo, 'dist/index.html'))) {
    console.error('请先运行 npm run build 生成前端文件。');
    process.exit(1);
  }
  const port = Number(process.env.PORT ?? 4173);
  const host = process.env.HOST || '127.0.0.1';
  const app = await createWebServer({ dev });
  app.server.listen(port, host, () => console.log(`知序工作台已启动  http://${host}:${port}`));
  for (const event of ['SIGINT', 'SIGTERM']) process.once(event, () => app.close().then(() => process.exit(0)));
}
