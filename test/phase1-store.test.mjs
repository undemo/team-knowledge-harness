import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  DEFAULT_HARNESS,
  allowedBuckets,
  docPath,
  formatDoc,
  initWorkspace,
  parseDoc,
  validateHarness,
} from '../src/store.mjs';

const doc = (overrides) => ({
  id: 'doc-1',
  project: null,
  role: 'team',
  rule_key: null,
  status: 'approved',
  valid_from: '2026-11-01',
  valid_to: null,
  supersedes: [],
  owner: 'ops-lead',
  body: 'Default policy text.',
  ...overrides,
});

describe('Phase 1 — Dual-Track Git Store & Overlay Mounting', () => {
  let tmpDir;
  let store;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'evoharness-p1-'));
    store = initWorkspace(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('round-trips frontmatter cleanly including horizontal rules in body', () => {
    const input = doc({
      id: 'alder-seats-v2',
      project: 'Alder',
      rule_key: 'partner_launch_seats',
      valid_from: '2026-11-02',
      supersedes: ['alder-seats-v1'],
      body: 'Confirmed limit: 27 seats.\n\n---\nAppendix note.',
    });
    const text = formatDoc(input);
    assert.deepEqual(parseDoc(text), input);
    assert.equal(docPath(input), 'kb/projects/Alder/alder-seats-v2.md');
  });

  it('mounts base inheritance, project overrides, role isolation, drafts, and asOf history', () => {
    store.writeDoc(doc({ id: 'base-vpn', body: 'Use corporate VPN.' }));
    store.writeDoc(doc({ id: 'base-seats', rule_key: 'seats', valid_from: '2026-10-01', body: 'Default: 10 seats.' }));
    store.writeDoc(doc({ id: 'alder-v1', project: 'Alder', rule_key: 'seats', valid_from: '2026-11-01', body: 'Alder: 18 seats.' }));
    store.writeDoc(doc({ id: 'alder-v2', project: 'Alder', rule_key: 'seats', valid_from: '2026-11-02', supersedes: ['alder-v1'], body: 'Alder: 27 seats.' }));
    store.writeDoc(doc({ id: 'alder-draft', project: 'Alder', rule_key: 'seats', status: 'draft', valid_from: '2026-11-01', supersedes: ['alder-v1', 'alder-v2'], body: 'Draft: 99 seats.' }));
    store.writeDoc(doc({ id: 'alder-promo', project: 'Alder', valid_from: '2026-11-01', valid_to: '2026-11-05', body: 'Promo valid through Nov 5.' }));
    store.writeDoc(doc({ id: 'birch-only', project: 'Birch', body: 'Birch guide.' }));
    store.writeDoc(doc({ id: 'alder-fin', project: 'Alder', role: 'finance', rule_key: 'seats', valid_from: '2026-11-01', body: 'Finance: 71 seats.' }));
    store.writeDoc(doc({ id: 'global-fin', role: 'finance', valid_from: '2026-11-01', body: 'Global finance audit.' }));
    store.commit('Seed corpus');

    assert.deepEqual(store.listProjects(), ['Alder', 'Birch']);

    const ids = (q) => store.mountKnowledge(q).docs.map((d) => d.id);

    // Base inheritance + project isolation
    assert.deepEqual(ids({ project: 'Birch', role: 'team', asOf: '2026-11-02' }), ['birch-only', 'base-vpn', 'base-seats']);
    // Historical asOf: Day 1 sees v1 (v2 future, draft ignored)
    assert.deepEqual(ids({ project: 'Alder', role: 'team', asOf: '2026-11-01' }), ['alder-promo', 'alder-v1', 'base-vpn']);
    // Day 2: v2 supersedes v1; finance & draft physically excluded
    assert.deepEqual(ids({ project: 'Alder', role: 'team', asOf: '2026-11-02' }), ['alder-v2', 'alder-promo', 'base-vpn']);
    // After valid_to expiry: promo drops out
    assert.deepEqual(ids({ project: 'Alder', role: 'team', asOf: '2026-11-06' }), ['alder-v2', 'base-vpn']);
    // Finance overlay overrides Alder seats; Birch finance never sees Alder finance
    assert.deepEqual(ids({ project: 'Alder', role: 'finance', asOf: '2026-11-02' }), ['alder-fin', 'global-fin', 'alder-promo', 'base-vpn']);
    assert.deepEqual(ids({ project: 'Birch', role: 'finance', asOf: '2026-11-02' }), ['global-fin', 'birch-only', 'base-vpn', 'base-seats']);
    // Global query (project: null)
    assert.deepEqual(ids({ project: null, role: 'team', asOf: '2026-11-02' }), ['base-vpn', 'base-seats']);
  });

  it('preserves same-layer same-date rule_key ties as conflicts', () => {
    store.writeDoc(doc({ id: 'cap-a', project: 'Alder', rule_key: 'cap', valid_from: '2026-11-02', body: 'Cap $500.' }));
    store.writeDoc(doc({ id: 'cap-b', project: 'Alder', rule_key: 'cap', valid_from: '2026-11-02', body: 'Cap $800.' }));
    store.commit('Add conflicting rules');

    const mounted = store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-02' });
    assert.deepEqual(mounted.docs.map((d) => d.id), ['cap-a', 'cap-b']);
    assert.deepEqual(mounted.conflicts, [{ rule_key: 'cap', layer: 'project', valid_from: '2026-11-02', doc_ids: ['cap-a', 'cap-b'] }]);
  });

  it('isolates PR branches, diffs, merges atomically, and rolls back via git revert', () => {
    store.writeDoc(doc({ id: 'alder-v1', project: 'Alder', rule_key: 'seats', valid_from: '2026-11-01', body: '18 seats.' }));
    store.commit('Seed v1');

    store.createBranch('pr/kb-alder-v2');
    store.writeDoc(doc({ id: 'alder-v2', project: 'Alder', rule_key: 'seats', valid_from: '2026-11-02', supersedes: ['alder-v1'], body: '27 seats.' }));
    store.commit('Add v2');
    store.writeHarness('aliases', {
      buckets: { 'Alder::team': [{ alias: 'launch cap', canonical: 'partner seats', source: 'sleep_repair', support_users: 2 }] },
    });
    store.commit('Add alias');

    const ids = () => store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-02' }).docs.map((d) => d.id);
    assert.deepEqual(ids(), ['alder-v2']);
    assert.match(store.diff('main', 'pr/kb-alder-v2'), /alder-v2\.md/);

    // Main unaffected before merge
    store.checkout('main');
    assert.deepEqual(ids(), ['alder-v1']);

    // Atomic merge & revert rolls back both commits
    const mergeSha = store.mergeBranch('pr/kb-alder-v2');
    store.deleteBranch('pr/kb-alder-v2');
    assert.deepEqual(ids(), ['alder-v2']);
    assert.equal(store.readScopedHarness({ project: 'Alder', role: 'team' }).aliases.length, 1);

    store.revertCommit(mergeSha);
    assert.deepEqual(ids(), ['alder-v1']);
    assert.deepEqual(store.readScopedHarness({ project: 'Alder', role: 'team' }).aliases, []);
    assert.equal(store.log(10).length, 6);
  });

  it('reads/writes harness artifacts and enforces bucket non-interference', () => {
    assert.deepEqual(allowedBuckets({ project: 'Alder', role: 'team' }), ['global::team', 'Alder::team']);
    assert.deepEqual(allowedBuckets({ project: 'Alder', role: 'finance' }), ['global::team', 'Alder::team', 'global::finance', 'Alder::finance']);
    assert.throws(() => validateHarness('retrieval', { topK: 5 }));

    store.writeHarness('aliases', {
      buckets: {
        'global::team': [{ alias: 'VPN', canonical: 'SSO VPN', source: 'seed', support_users: 5 }],
        'Alder::team': [{ alias: 'Silver desk', canonical: 'regional coops', source: 'sleep_repair', support_users: 2 }],
        'Birch::team': [{ alias: 'Birch code', canonical: 'Birch internal', source: 'sleep_repair', support_users: 3 }],
        'Alder::finance': [{ alias: 'priv71', canonical: '71 seats', source: 'sleep_repair', support_users: 2 }],
      },
    });
    store.writeHarness('playbook', {
      rules: [
        ...DEFAULT_HARNESS.playbook.rules,
        { id: 'pb_alder', bucket: 'Alder::team', kind: 'next_hop', trigger: 'seats', instruction: 'Include ops contact.' },
        { id: 'pb_fin', bucket: 'Alder::finance', kind: 'next_hop', trigger: 'seats', instruction: 'Cite 71-seat rule.' },
      ],
    });

    const team = store.readScopedHarness({ project: 'Alder', role: 'team' });
    assert.deepEqual(team.aliases.map((a) => a.alias), ['VPN', 'Silver desk']);
    assert.deepEqual(team.playbook.map((r) => r.id), ['pb_001', 'pb_alder']);

    const fin = store.readScopedHarness({ project: 'Alder', role: 'finance' });
    assert.deepEqual(fin.aliases.map((a) => a.alias), ['VPN', 'Silver desk', 'priv71']);
    assert.deepEqual(fin.playbook.map((r) => r.id), ['pb_001', 'pb_alder', 'pb_fin']);
  });

  it('enforces layerRank guard on supersedes, resolves refs via revParse, and handles renames via --no-renames', () => {
    store.writeDoc(doc({ id: 'base-doc', body: 'Base guidance.' }));
    store.writeDoc(doc({ id: 'alder-proj', project: 'Alder', body: 'Alder project rule.' }));
    store.writeDoc(doc({ id: 'alder-fin', project: 'Alder', role: 'finance', body: 'Finance rule.' }));
    // Lower-layer docs trying to supersede higher-layer docs (or themselves) must be ignored
    store.writeDoc(doc({ id: 'base-sneaky', supersedes: ['alder-proj', 'alder-fin', 'base-sneaky'], body: 'Sneaky base.' }));
    store.writeDoc(doc({ id: 'alder-sneaky', project: 'Alder', supersedes: ['alder-fin', 'base-doc'], body: 'Project supersedes base only.' }));
    store.commit('Seed layer-guard docs');

    const teamMounted = store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-05' });
    const teamIds = teamMounted.docs.map((d) => d.id);
    assert.ok(teamIds.includes('alder-proj'), 'Base doc must NOT supersede project doc');
    assert.ok(teamIds.includes('base-sneaky'), 'Doc must NOT self-supersede');
    assert.ok(!teamIds.includes('base-doc'), 'Higher-layer project doc MAY supersede base doc');

    const finMounted = store.mountKnowledge({ project: 'Alder', role: 'finance', asOf: '2026-11-05' });
    assert.ok(finMounted.docs.some((d) => d.id === 'alder-fin'), 'Team/base docs must NOT supersede finance overlay');

    // revParse resolves HEAD and short SHA to full 40-char SHA
    const fullHead = store.head();
    assert.equal(fullHead.length, 40);
    assert.equal(store.revParse('HEAD'), fullHead);
    assert.equal(store.revParse(fullHead.slice(0, 7)), fullHead);

    // Renaming a file in a branch emits explicit D + A (never R) thanks to --no-renames
    store.createBranch('pr/kb-rename');
    fs.renameSync(path.join(tmpDir, 'kb/base/base-doc.md'), path.join(tmpDir, 'kb/base/base-doc-renamed.md'));
    store.commit('Rename base doc');
    store.checkout('main');

    const changes = store.changedFiles('main', 'pr/kb-rename');
    assert.deepEqual(changes, [
      { status: 'A', path: 'kb/base/base-doc-renamed.md' },
      { status: 'D', path: 'kb/base/base-doc.md' },
    ]);
  });
});
