import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectDivergences } from '../src/divergence.mjs';
import { ask } from '../src/awake.mjs';
import { loadTraces } from '../src/signals.mjs';
import { documents, draftDivergences } from '../web/operations.mjs';
import { workspaceCatalog } from '../web/workspaces.mjs';
import { beginMeter, openMeter } from './lib/collective-priors-meter.mjs';

const codeRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(process.env.COLLECTIVE_PRIORS_INPUT_DIR ?? codeRoot);
const root = resolve(process.env.COLLECTIVE_PRIORS_RUN_DIR ?? join(codeRoot, '.runtime/collective-priors'));
const artifacts = join(root, 'e4');
mkdirSync(artifacts, { recursive: true });
const save = (name, obj) => writeFileSync(join(artifacts, `${name}.json`), JSON.stringify(obj, null, 2) + '\n', { flag: 'wx', mode: 0o600 });

function offline() {
  const formal = join(repo, '.runtime/web');
  const sources = readdirSync(formal, { withFileTypes: true }).filter((entry) => entry.isDirectory())
    .map((entry) => entry.name).filter((id) => existsSync(join(formal, id, 'logs/traces.jsonl'))).sort();
  const actual = sources.map((workspace) => {
    const traces = loadTraces(join(formal, workspace));
    return { workspace, answers: traces.length, flags: detectDivergences(traces) };
  });
  const actualCount = actual.reduce((n, workspace) => n + workspace.answers, 0);
  assert.equal(actualCount, 65, 'The live 4173 trace count differs from the specified sample');

  const questions = new Map(JSON.parse(execFileSync(join(repo, '.tools/duckdb'), [
    '-noheader', '-list', '-c', "SELECT to_json(list(r)) FROM (SELECT question_id, question, expected_doc_ids, gold_answer FROM 'data/questions.parquet') r",
  ], { cwd: repo, maxBuffer: 4_000_000, encoding: 'utf8' })).map((entry) => [entry.question_id, entry]));
  const results = ['phase2-paging', 'phase2-paging-r2', 'phase2-paging-v2', 'phase5a-verify'].flatMap((dir) =>
    readdirSync(join(repo, 'results', dir)).sort().filter((name) => name.endsWith('.json')).flatMap((name) => {
      const source = join('results', dir, name);
      const row = JSON.parse(readFileSync(join(repo, source), 'utf8'));
      if (!Array.isArray(row.page_in_doc_ids)) return [];
      const question = questions.get(row.id ?? row.question_id ?? name.match(/qst_\d+/)?.[0]);
      assert.ok(question, `No question record for ${source}`);
      return [{ trace_id: source, project: null, role: 'team', question: question.question, answer: row.answer,
        citations: row.citations, state: row.state, benchmark: question }];
    }));
  assert.equal(results.length, 1116);
  const benchmark = detectDivergences(results);
  const report = { actualCount, actual, benchmarkCount: results.length, benchmark, model_calls: 0, tokens: 0 };
  save('offline-raw', report);
  console.log({ actualCount, actualFlags: actual.reduce((sum, row) => sum + row.flags.length, 0),
    benchmarkCount: results.length, benchmarkFlags: benchmark.length });
}

async function online() {
  const review = JSON.parse(readFileSync(join(artifacts, 'offline-review.json'), 'utf8'));
  const raw = JSON.parse(readFileSync(join(artifacts, 'offline-raw.json'), 'utf8'));
  assert.equal(review.formal_4173.candidates, raw.actual.reduce((n, workspace) => n + workspace.flags.length, 0));
  assert.equal(review.benchmark.candidates, raw.benchmark.length);
  assert.equal(review.benchmark_adjudication.length, raw.benchmark.length);
  await beginMeter(root);
  const catalog = workspaceCatalog(join(artifacts, 'workspace'));
  const asOf = '2026-12-02';
  const project = '模拟退款';
  const role = 'team';
  const scope = { project, role };
  const docIds = ['sim-atlas-refunds', 'sim-harbor-refunds'];
  const questions = [
    'Atlas: what is the turnaround cutoff for reimbursement following sign-off?',
    'Harbor: what is the turnaround cutoff for reimbursement following sign-off?',
    'Atlas memo: give the turnaround cutoff for reimbursement following sign-off.',
    'Harbor sheet: confirm the turnaround cutoff for reimbursement following sign-off.',
    'Could I get the Atlas turnaround cutoff for reimbursement following sign-off?',
  ];
  const actor = { member: { name: '模拟维护者', permission: 'maintainer' }, userId: 'sim-e4-maintainer', role,
    allowedRoles: [role], allowedProjects: [project], includeTeam: true };
  try {
    const ws = catalog.create('sim-e4-visitor', { name: '模拟冲突', template: 'blank' });
    ws.log.put('project', { id: project, name: project, visibility: 'team' });
    for (const [id, name, days] of [[docIds[0], 'Atlas memo', 3], [docIds[1], 'Harbor sheet', 5]]) {
      ws.store.writeDoc({ id, ...scope, status: 'approved', valid_from: '2026-11-01', owner: '模拟负责人',
        rule_key: id, body: `# ${name}\n\nEvery payment refund must post within ${days} days of approval, regardless of payment method. This current deadline applies to all approved payment refunds.` });
    }
    ws.store.commit('Seed conflicting simulation fixtures');
    const baseSha = ws.store.head();
    const mounted = ws.store.mountKnowledge({ ...scope, asOf });
    assert.deepEqual(mounted.docs.map(({ id }) => id).sort(), docIds);
    assert.equal(mounted.conflicts.length, 0);
    const meter = await openMeter(root, 'E4', 20);
    const turns = [];
    for (const [index, question] of questions.entries()) {
      const userId = `sim-e4-${index + 1}`;
      const trace = await ask(ws.store, {
        ...scope, asOf, question, userId, sessionId: userId, traceId: `tr_${userId}`, onEvent: () => {},
        complete: (system, prompt, { purpose } = {}) => meter.complete(system, prompt, { purpose: `${userId}:${purpose ?? 'answer'}` }),
      });
      turns.push(trace);
      save(userId, trace);
    }
    const candidates = detectDivergences(turns);
    const drafted = draftDivergences(ws, { scope, asOf, userId: actor.userId });
    const visible = documents(ws, actor, project, asOf).drafts;
    const duplicateDrafts = draftDivergences(ws, { scope, asOf, userId: actor.userId });
    const detected = candidates.some((flag) => flag.conflictDocIds.join('|') === docIds.join('|') &&
      flag.differences.some(({ unit, left, right }) => unit === '天' && left.includes(3) && right.includes(5)));
    const draftCreated = drafted.some((draft) => draft.source === 'divergence' && visible.some((row) => row.id === draft.id &&
      row.status === 'draft' && row.kind === 'conflict' && row.conflictDocIds.join('|') === docIds.join('|')));
    assert.equal(ws.store.head(), baseSha);
    assert.equal(duplicateDrafts.length, 0);
    const result = { simulated: true, workspace: ws.store.root, structuredConflicts: mounted.conflicts.length,
      detected, draftCreated, visible, candidates, turns,
      gates: { online: detected && draftCreated, formalFalsePositives: review.formal_4173.false_positives <= 2 },
      pass: detected && draftCreated && review.formal_4173.false_positives <= 2 };
    save('online', result);
    console.log({ simulated: true, detected, draftCreated, falsePositives: review.formal_4173.false_positives,
      turnCalls: turns.map((row) => row.calls), drafts: visible.map(({ id, branch }) => ({ id, branch })), pass: result.pass });
    console.log(await meter.checkpoint('end'));
  } finally { await catalog.close(); }
}

if (process.argv[2] === 'offline') offline();
if (process.argv[2] === 'online') await online();
if (process.argv[2] === 'baseline') await beginMeter(root);
