// Real-time fetch + ReadableStream SSE client supporting POST bodies,
// X-Workspace-Member headers, AbortController, and Last-Event-ID replay.

export function parseSseBlock(block) {
  const lines = block.split(/\r?\n/);
  let id = null;
  let event = 'message';
  const dataLines = [];
  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('id:')) id = line.slice(3).trim();
    else if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
  }
  if (!dataLines.length) return null;
  const raw = dataLines.join('\n');
  let data = raw;
  try {
    data = JSON.parse(raw);
  } catch {
    // keep string fallback
  }
  return { id: id != null && id !== '' ? Number(id) : null, event, data };
}

export async function streamSse(path, {
  method = 'GET',
  memberId = null,
  body = undefined,
  lastEventId = null,
  signal = undefined,
  onOpen = null,
  onEvent = null,
} = {}) {
  const headers = {
    Accept: 'text/event-stream',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(memberId ? { 'X-Workspace-Member': memberId } : {}),
    ...(lastEventId != null && lastEventId > 0 ? { 'Last-Event-ID': String(lastEventId) } : {}),
  };

  const response = await fetch(path, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal,
  }).catch((error) => {
    if (error?.name === 'AbortError') throw error;
    throw new Error('SSE 网络连接中断，请检查服务状态后重试。', { cause: error });
  });

  if (!response.ok) {
    const errPayload = await response.json().catch(() => null);
    const detail = errPayload?.error;
    const err = new Error(
      detail?.message ?? (typeof detail === 'string' ? detail : errPayload?.message) ?? `请求未完成 (${response.status})`
    );
    err.status = response.status;
    throw err;
  }

  onOpen?.();

  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        const parsed = parseSseBlock(part);
        if (parsed) onEvent?.(parsed);
      }
    }
    if (buffer.trim()) {
      const parsed = parseSseBlock(buffer);
      if (parsed) onEvent?.(parsed);
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
}

export function connectWorkspaceBus({ workspaceId, memberId, onStatusChange, onEvent }) {
  let stopped = false;
  let controller = null;
  let retryTimer = null;
  let lastSeq = 0;
  let attempt = 0;

  async function loop() {
    if (stopped) return;
    controller = new AbortController();
    onStatusChange?.(attempt === 0 ? 'connecting' : 'reconnecting');
    try {
      await streamSse(`/api/workspaces/${encodeURIComponent(workspaceId)}/events`, {
        method: 'GET',
        memberId,
        lastEventId: lastSeq,
        signal: controller.signal,
        onOpen() {
          attempt = 0;
          onStatusChange?.('live');
        },
        onEvent(frame) {
          if (frame.id && frame.id > lastSeq) lastSeq = frame.id;
          if (stopped || frame.event === 'ping') return;
          onEvent?.(frame);
        },
      });
      if (!stopped) scheduleReconnect();
    } catch (err) {
      if (stopped || err?.name === 'AbortError') return;
      onStatusChange?.('reconnecting');
      scheduleReconnect();
    }
  }

  function scheduleReconnect() {
    if (stopped) return;
    attempt += 1;
    const delayMs = Math.min(5000, 800 * Math.pow(1.6, Math.min(attempt, 4)));
    retryTimer = window.setTimeout(loop, delayMs);
  }

  loop();

  return () => {
    stopped = true;
    if (retryTimer) window.clearTimeout(retryTimer);
    controller?.abort();
  };
}
