import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = 'https://openrouter.ai/api/v1';
const MODEL = 'deepseek/deepseek-v4.1-flash-1017';
const ENDPOINT = 'pearl-research/fp4';
const LIMIT = { calls: 300, tokens: 2_000_000, cost: 0.50, singleCallCost: 0.01 };

async function request(path, options = {}) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OpenRouter key unavailable');
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      headers, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(90_000), ...options,
    });
  } catch { throw new Error(`OpenRouter connection failed on ${path}`); }
  if (!response.ok) throw new Error(`OpenRouter HTTP ${response.status} on ${path}`);
  try { return await response.json(); }
  catch { throw new Error(`OpenRouter JSON unavailable on ${path}`); }
}

export async function beginMeter(directory) {
  const file = join(directory, 'usage.jsonl');
  if (existsSync(file)) return;
  const { usage } = (await request('/key')).data ?? {};
  if (!Number.isFinite(usage) || usage < 0) throw new Error('OpenRouter baseline unavailable');
  const row = { phase: 'baseline', time_utc: new Date().toISOString(), endpoint: `GET ${API}/key`, usage,
    delta_usd: 0, model_calls: 0, tokens: 0 };
  mkdirSync(directory, { recursive: true });
  writeFileSync(file, JSON.stringify(row) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(row);
}

export async function openMeter(directory, phase, maxPhaseCalls = LIMIT.calls) {
  const billingFile = join(directory, 'usage.jsonl');
  const ledgerFile = join(directory, 'calls.jsonl');
  const readLines = (file) => existsSync(file)
    ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
  const append = (file, row) => appendFileSync(file, `${JSON.stringify({ time_utc: new Date().toISOString(), ...row })}\n`, { mode: 0o600 });
  const baseline = readLines(billingFile).find((row) => row.phase === 'baseline')?.usage;
  if (!Number.isFinite(baseline)) throw new Error('OpenRouter baseline unavailable');
  const ledger = readLines(ledgerFile);
  const finished = ledger.filter((row) => row.event === 'completion');
  const started = ledger.filter((row) => row.event === 'request');
  if (started.length !== finished.length || finished.some((row, i) => row.number !== started[i].number)) {
    throw new Error('An earlier call has no verified usage');
  }
  const totals = {
    calls: finished.length,
    tokens: finished.reduce((sum, row) => sum + row.usage.total_tokens, 0),
    cost: finished.reduce((sum, row) => sum + row.usage.cost, 0),
  };
  let phaseCalls = finished.filter((row) => row.phase === phase).length;

  const route = (await request(`/models/${MODEL}/endpoints`)).data?.endpoints
    ?.find((candidate) => candidate.tag === ENDPOINT);
  const inputLimit = route?.context_length;
  const inputPrice = Number(route?.pricing?.prompt);
  const outputPrice = Number(route?.pricing?.completion);
  const requestPrice = Number(route?.pricing?.request ?? 0);
  if (route?.status !== 0 || !route.supported_parameters?.includes('max_tokens') ||
      !Number.isInteger(inputLimit) || ![inputPrice, outputPrice, requestPrice].every((n) => Number.isFinite(n) && n >= 0)) {
    throw new Error('OpenRouter request cost ceiling unavailable for pinned provider');
  }

  async function usage() {
    const { usage } = (await request('/key')).data ?? {};
    const delta = Number((usage - baseline).toFixed(12));
    if (!Number.isFinite(usage) || delta < -1e-8 || delta > LIMIT.cost) {
      append(billingFile, { phase, event: 'budget_anomaly', usage, delta_usd: delta, model_calls: totals.calls, tokens: totals.tokens });
      throw new Error('OpenRouter usage outside the experiment budget');
    }
    return { usage, delta };
  }

  async function checkpoint(event) {
    const current = await usage();
    const row = {
      phase, event, endpoint: `GET ${API}/key`, usage: current.usage, delta_usd: current.delta,
      model_calls: totals.calls, tokens: totals.tokens, ledger_cost_usd: totals.cost,
      key_difference_usd: Number((current.delta - totals.cost).toFixed(12)),
    };
    append(billingFile, row);
    return row;
  }

  let active = false;
  async function complete(system, prompt, { purpose = 'answer', maxTokens = 2048 } = {}) {
    if (active) throw new Error('Model calls must be serial');
    active = true;
    try {
      const current = await usage();
      const maxCost = inputLimit * inputPrice + maxTokens * outputPrice + requestPrice;
      const maxTokensTotal = inputLimit + maxTokens;
      if (phaseCalls >= maxPhaseCalls || totals.calls >= LIMIT.calls || totals.tokens >= LIMIT.tokens ||
          Math.max(current.delta, totals.cost) >= LIMIT.cost) {
        append(ledgerFile, { phase, event: 'budget_stop', purpose, maxCost, maxTokensTotal, totals });
        throw new Error('Hard experiment budget reached');
      }
      const number = totals.calls + 1;
      append(ledgerFile, { phase, event: 'request', number, purpose, model: MODEL, provider: ENDPOINT,
        key_usage_before: current.usage, maxCost, maxTokensTotal, maxTokens,
        messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] });
      const result = await request('/chat/completions', {
        method: 'POST', body: JSON.stringify({ model: MODEL,
          provider: { only: [ENDPOINT], allow_fallbacks: false, require_parameters: true },
          temperature: 0, max_tokens: maxTokens, reasoning: { effort: 'none' }, usage: { include: true },
          messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
        }),
      });
      const { usage: measured } = result;
      if (!Number.isInteger(measured?.total_tokens) || measured.total_tokens <= 0 ||
          !Number.isFinite(measured?.cost) || measured.cost < 0) {
        append(ledgerFile, { phase, event: 'unverified_response', number, purpose, response: result });
        throw new Error('OpenRouter response has no verified token and cost usage');
      }
      const choice = result.choices?.[0];
      totals.calls++;
      phaseCalls++;
      totals.tokens += measured.total_tokens;
      totals.cost += measured.cost;
      append(ledgerFile, { phase, event: 'completion', number, purpose, usage: measured, response: result });
      if (measured.cost > LIMIT.singleCallCost || totals.cost > LIMIT.cost || totals.tokens > LIMIT.tokens) {
        throw new Error('OpenRouter completion exceeded the hard call or experiment budget');
      }
      if (measured.total_tokens > maxTokensTotal || measured.cost > maxCost || !/Pearl Research/i.test(result.provider ?? '')) {
        throw new Error('OpenRouter completion violated the reserved route or usage');
      }
      if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string') {
        throw new Error(`Incomplete ${purpose} completion (${choice?.finish_reason ?? 'unknown'})`);
      }
      return { text: choice.message.content, tokens: measured.total_tokens };
    } finally {
      active = false;
    }
  }

  return { checkpoint, complete };
}
