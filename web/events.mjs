import { permits } from './access.mjs';

const RING_LIMIT = 500;

export function workspaceBus(ws) {
  if (ws.bus) return ws.bus;
  let seq = ws.log.maxEventSeq();
  const ring = [];
  const listeners = new Set();

  function emit(event, payload = {}, { jobId = null, persist = Boolean(jobId) } = {}) {
    seq += 1;
    const ts = new Date().toISOString();
    const { buildForActor, ...serializable } = payload;
    const data = {
      ...serializable,
      seq,
      ts,
      ...(jobId ? { runId: jobId } : {}),
    };
    if (persist && jobId) {
      ws.log.appendJobEvent(jobId, seq, event, data);
    }
    const envelope = { seq, ts, event, data, buildForActor: typeof buildForActor === 'function' ? buildForActor : null, jobId };
    ring.push(envelope);
    if (ring.length > RING_LIMIT) ring.shift();
    for (const listener of listeners) {
      try { listener(envelope); } catch { /* ignore subscriber error */ }
    }
    return envelope;
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function replayWorkspace(afterSeq = 0) {
    return ring.filter((item) => item.seq > afterSeq);
  }

  function replayJob(jobId, afterSeq = 0) {
    return ws.log.listJobEvents(jobId, afterSeq);
  }

  ws.bus = { emit, subscribe, replayWorkspace, replayJob, currentSeq: () => seq };
  return ws.bus;
}

export function sanitizeEventForActor(event, rawData, actor, buildForActor = null) {
  if (typeof buildForActor === 'function') {
    const built = buildForActor(actor);
    return built ? { ...built, seq: rawData.seq, ts: rawData.ts } : null;
  }
  if (!rawData || typeof rawData !== 'object') return rawData;

  if (rawData.scope && !permits(actor, rawData.scope)) {
    return null;
  }
  if ((rawData.project !== undefined || rawData.role !== undefined) &&
      !permits(actor, { project: rawData.project ?? null, role: rawData.role ?? 'team' })) {
    return null;
  }

  if (event === 'ci.case_result') {
    if (!actor.includeTeam && rawData.origin && rawData.origin !== 'seed') {
      return null;
    }
    if (!actor.includeTeam && rawData.kind === 'knowledge_recheck' && rawData.userId && rawData.userId !== actor.userId) {
      return null;
    }
    const cleaned = { ...rawData };
    delete cleaned.userId;
    if (!actor.includeTeam && cleaned.securityChecked) {
      delete cleaned.reason;
    }
    return cleaned;
  }

  if (event === 'job.stage' && rawData.summary?.reused_case_ids) {
    const summary = { ...rawData.summary };
    delete summary.reused_case_ids;
    delete summary.saved_tokens;
    return { ...rawData, summary };
  }

  if (rawData.purpose === 'sleep_reflect_curate' && !actor.includeTeam) {
    return null;
  }

  if (event === 'tool.end' && rawData.tool === 'ci_static_lint' && rawData.result?.changedDocs) {
    return {
      ...rawData,
      result: {
        ...rawData.result,
        changedDocs: rawData.result.changedDocs.filter((d) =>
          d.status === 'approved' && permits(actor, { project: d.project ?? null, role: d.role ?? 'team' })
        ),
      },
    };
  }

  if (event === 'repo.file_touched' && Array.isArray(rawData.files)) {
    const files = rawData.files.filter((f) => {
      if (!f.path) return true;
      if (f.path.startsWith('kb/overlays/')) {
        const role = f.path.split('/')[2];
        return actor.allowedRoles.includes(role);
      }
      if (f.path.startsWith('kb/projects/')) {
        const proj = f.path.split('/')[2];
        return actor.allowedProjects.includes(proj);
      }
      return true;
    });
    return files.length ? { ...rawData, files } : null;
  }

  return rawData;
}

export function parseLastEventId(req, url) {
  const raw = req.headers['last-event-id'] ?? url?.searchParams?.get('after') ?? '0';
  const n = Number.parseInt(String(raw), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function openSseStream(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff',
  });
  res.flushHeaders?.();
  res.write(': connected\n\n');

  let closed = false;
  const cleanupCallbacks = new Set();

  const pingTimer = setInterval(() => {
    if (!closed) {
      res.write(`event: ping\ndata: {"ts":"${new Date().toISOString()}"}\n\n`);
    }
  }, 15000);
  pingTimer.unref?.();

  function cleanup() {
    if (closed) return;
    closed = true;
    clearInterval(pingTimer);
    for (const fn of cleanupCallbacks) {
      try { fn(); } catch { /* ignore */ }
    }
    cleanupCallbacks.clear();
  }

  req.on('close', cleanup);
  res.on('close', cleanup);

  return {
    get closed() { return closed; },
    onClose(fn) {
      if (closed) fn();
      else cleanupCallbacks.add(fn);
    },
    send(event, data, id = data?.seq) {
      if (closed) return false;
      const prefix = id != null ? `id: ${id}\n` : '';
      res.write(`${prefix}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      return true;
    },
    close() {
      if (closed) return;
      cleanup();
      res.end();
    },
  };
}
