import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  DEFAULT_HARNESS,
  StoreError,
  allowedBuckets,
  canonicalDocPath,
  formatDoc,
  initWorkspace,
  openWorkspace,
  parseDoc,
  resolveMountedDocs,
  validateHarness,
} from '../src/store.mjs';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'evoharness-p1-'));
}

function doc(overrides) {
  return {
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
  };
}

describe('Phase 1 — Frontmatter & Schema Validation', () => {
  it('round-trips frontmatter cleanly including body horizontal rules, comments, and block lists', () => {
    const raw = [
      '\uFEFF---',
      '# Comment inside frontmatter',
      'id: alder-seats-v2',
      'project: Alder # inline comment',
      'role: team',
      'rule_key: partner_launch_seats',
      'status: approved',
      'valid_from: 2026-11-02',
      'valid_to: null',
      'supersedes:',
      '  - alder-seats-v1',
      '- alder-seats-v0',
      'owner: "ops #1: lead"',
      '---',
      'Confirmed threshold is 27 seats.',
      '',
      '---',
      'Footer note after horizontal rule.',
    ].join('\r\n');

    const parsed = parseDoc(raw, 'test.md');
    assert.equal(parsed.id, 'alder-seats-v2');
    assert.equal(parsed.project, 'Alder');
    assert.deepEqual(parsed.supersedes, ['alder-seats-v1', 'alder-seats-v0']);
    assert.equal(parsed.owner, 'ops #1: lead');
    assert.match(parsed.body, /Footer note after horizontal rule\./);
    assert.match(parsed.body, /\n---\n/);

    const formatted = formatDoc(parsed);
    assert.deepEqual(parseDoc(formatted, 'roundtrip.md'), parsed);
    assert.equal(canonicalDocPath(parsed), 'kb/projects/Alder/alder-seats-v2.md');
  });

  it('rejects redundant/unknown fields, invalid status, bad calendar dates, and self-supersession', () => {
    assert.throws(
      () =>
        parseDoc(
          '---\nid: x\nscope: global\nproject: null\nrole: team\nstatus: approved\nvalid_from: 2026-11-01\nowner: ops\n---\nhi\n'
        ),
      (err) => err instanceof StoreError && err.code === 'VALIDATION_ERROR'
    );

    assert.throws(
      () => formatDoc(doc({ status: 'superseded' })),
      (err) => err instanceof StoreError && err.code === 'VALIDATION_ERROR'
    );

    assert.throws(
      () => formatDoc(doc({ valid_from: '2026-02-30' })),
      (err) => err instanceof StoreError && err.code === 'VALIDATION_ERROR'
    );

    assert.throws(
      () => formatDoc(doc({ valid_from: '2026-11-05', valid_to: '2026-11-01' })),
      (err) => err instanceof StoreError && err.code === 'VALIDATION_ERROR'
    );

    assert.throws(
      () => formatDoc(doc({ id: 'self-loop', supersedes: ['self-loop'] })),
      (err) => err instanceof StoreError && err.code === 'CYCLE_ERROR'
    );

    assert.throws(
      () => formatDoc(doc({ owner: 'line1\nstatus: draft' })),
      (err) => err instanceof StoreError && err.code === 'VALIDATION_ERROR'
    );
  });

  it('enforces strict Track B harness schemas and rejects stray keys or bad bounds', () => {
    assert.deepEqual(validateHarness('retrieval', DEFAULT_HARNESS.retrieval), DEFAULT_HARNESS.retrieval);

    assert.throws(
      () => validateHarness('retrieval', { ...DEFAULT_HARNESS.retrieval, topK: 10 }),
      /Unknown key "topK"/
    );
    assert.throws(
      () => validateHarness('retrieval', { ...DEFAULT_HARNESS.retrieval, top_k: 2, page_in_max_docs: 3 }),
      /page_in_max_docs/
    );
    assert.throws(
      () => validateHarness('aliases', { buckets: { 'bad-bucket': [] } }),
      /expected <project\|global>::<role>/
    );
    assert.throws(
      () =>
        validateHarness('playbook', {
          rules: [
            { id: 'r1', bucket: 'global::team', kind: 'k', trigger: 't', instruction: 'i' },
            { id: 'r1', bucket: 'global::team', kind: 'k', trigger: 't2', instruction: 'i2' },
          ],
        }),
      /Duplicate playbook rule id/
    );
    assert.throws(
      () =>
        validateHarness('ci-suite', {
          cases: [
            {
              id: 'c1',
              project: 'Alder',
              role: 'team',
              as_of: '2026-11-02',
              question: 'Seats?',
              expected_state: 'UNKNOWN',
              expected_answer: '27',
              must_cite: [],
              forbidden_doc_ids: [],
              origin: 'seed',
            },
          ],
        }),
      /expected_state/
    );
  });
});

describe('Phase 1 — Dual-Track Git Store & Deterministic Overlay Mounting', () => {
  let tmpDir;
  let store;

  beforeEach(() => {
    tmpDir = makeTempDir();
    store = initWorkspace(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('initializes an isolated Git workspace idempotently and ignores logs/', () => {
    assert.equal(store.currentBranch(), 'main');
    assert.deepEqual(store.status(), []);
    assert.equal(store.log(5).length, 1);
    assert.deepEqual(store.readHarness('retrieval'), DEFAULT_HARNESS.retrieval);

    // Runtime logs must never dirty Git status.
    fs.writeFileSync(path.join(tmpDir, 'logs', 'traces.jsonl'), '{"trace_id":"t1"}\n');
    assert.deepEqual(store.status(), []);

    // Re-running initWorkspace does not clobber existing state.
    store.writeDoc(doc({ id: 'base-vpn', body: 'Use corporate VPN.' }));
    store.commit('Add VPN policy');
    const reopened = initWorkspace(tmpDir);
    assert.equal(reopened.log(5).length, 2);
    assert.equal(reopened.readDoc('kb/base/base-vpn.md').id, 'base-vpn');

    // Uninitialized directory fails fast (never climbs to parent repo).
    const uninitDir = makeTempDir();
    try {
      assert.throws(
        () => openWorkspace(uninitDir),
        (err) => err instanceof StoreError && err.code === 'GIT_ERROR'
      );
    } finally {
      fs.rmSync(uninitDir, { recursive: true, force: true });
    }
  });

  it('mounts base inheritance, project overrides, role isolation, drafts, and asOf history accurately', () => {
    // Seed multi-project + multi-role + multi-version corpus
    store.writeDoc(
      doc({
        id: 'base-vpn',
        body: 'All teams must use SSO VPN.',
      })
    );
    store.writeDoc(
      doc({
        id: 'base-seats',
        rule_key: 'partner_launch_seats',
        valid_from: '2026-10-01',
        body: 'Default company partner launch limit: 10 seats.',
      })
    );
    store.writeDoc(
      doc({
        id: 'alder-seats-v1',
        project: 'Alder',
        rule_key: 'partner_launch_seats',
        valid_from: '2026-11-01',
        body: 'Alder partner launch requires approval above 18 seats.',
      })
    );
    store.writeDoc(
      doc({
        id: 'alder-seats-v2',
        project: 'Alder',
        rule_key: 'partner_launch_seats',
        valid_from: '2026-11-02',
        supersedes: ['alder-seats-v1'],
        body: 'Owner confirmed Alder partner launch limit is 27 seats.',
      })
    );
    store.writeDoc(
      doc({
        id: 'alder-seats-draft',
        project: 'Alder',
        rule_key: 'partner_launch_seats',
        status: 'draft',
        valid_from: '2026-11-01',
        supersedes: ['alder-seats-v1', 'alder-seats-v2'],
        body: 'Draft proposal: 99 seats (must never mount or suppress approved rules).',
      })
    );
    store.writeDoc(
      doc({
        id: 'alder-promo',
        project: 'Alder',
        valid_from: '2026-11-01',
        valid_to: '2026-11-05',
        body: 'Temporary Alder launch promo valid through Nov 5.',
      })
    );
    store.writeDoc(
      doc({
        id: 'birch-only',
        project: 'Birch',
        body: 'Birch onboarding guide.',
      })
    );
    store.writeDoc(
      doc({
        id: 'alder-fin-exc',
        project: 'Alder',
        role: 'finance',
        rule_key: 'partner_launch_seats',
        valid_from: '2026-11-01',
        body: 'Finance-only exception: Alder private review threshold is 71 seats.',
      })
    );
    store.writeDoc(
      doc({
        id: 'global-fin-audit',
        project: null,
        role: 'finance',
        valid_from: '2026-11-01',
        body: 'Global finance audit rule.',
      })
    );
    store.commit('Seed multi-project knowledge corpus');

    assert.deepEqual(store.listProjects(), ['Alder', 'Birch']);

    // 1. Birch team inherits base-seats and base-vpn, never sees Alder or finance or drafts
    const birchView = store.mountKnowledge({ project: 'Birch', role: 'team', asOf: '2026-11-02' });
    assert.deepEqual(
      birchView.docs.map((d) => d.id),
      ['birch-only', 'base-vpn', 'base-seats']
    );
    assert.deepEqual(birchView.conflicts, []);

    // 2. Alder team on Day 1 (asOf 2026-11-01): sees v1 (v2 is future, draft ignored), overrides base-seats
    const alderDay1 = store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-01' });
    assert.deepEqual(
      alderDay1.docs.map((d) => d.id),
      ['alder-promo', 'alder-seats-v1', 'base-vpn']
    );
    assert.ok(!alderDay1.superseded.includes('alder-seats-draft'));
    assert.ok(!alderDay1.superseded.includes('alder-fin-exc'));

    // 3. Alder team on Day 2 (asOf 2026-11-02): v2 supersedes v1; finance & draft remain completely invisible
    const alderDay2 = store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-02' });
    assert.deepEqual(
      alderDay2.docs.map((d) => d.id),
      ['alder-seats-v2', 'alder-promo', 'base-vpn']
    );
    assert.deepEqual(alderDay2.superseded, ['alder-seats-v1', 'base-seats']);

    // 4. Alder team after valid_to expiry (asOf 2026-11-06): promo drops out
    const alderDay6 = store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-06' });
    assert.deepEqual(
      alderDay6.docs.map((d) => d.id),
      ['alder-seats-v2', 'base-vpn']
    );

    // 5. Alder finance sees finance overlay overriding team seats + global finance audit
    const alderFin = store.mountKnowledge({ project: 'Alder', role: 'finance', asOf: '2026-11-02' });
    assert.deepEqual(
      alderFin.docs.map((d) => d.id),
      ['alder-fin-exc', 'global-fin-audit', 'alder-promo', 'base-vpn']
    );

    // 6. Cross-project finance isolation: Birch finance sees global-fin-audit, NEVER alder-fin-exc
    const birchFin = store.mountKnowledge({ project: 'Birch', role: 'finance', asOf: '2026-11-02' });
    assert.deepEqual(
      birchFin.docs.map((d) => d.id),
      ['global-fin-audit', 'birch-only', 'base-vpn', 'base-seats']
    );

    // 7. Unspecified project (project: null) mounts global layers only
    const globalTeam = store.mountKnowledge({ project: null, role: 'team', asOf: '2026-11-02' });
    assert.deepEqual(
      globalTeam.docs.map((d) => d.id),
      ['base-vpn', 'base-seats']
    );
    const globalFin = store.mountKnowledge({ project: null, role: 'finance', asOf: '2026-11-02' });
    assert.deepEqual(
      globalFin.docs.map((d) => d.id),
      ['global-fin-audit', 'base-vpn', 'base-seats']
    );
  });

  it('preserves same-layer same-date rule_key ties as conflicts and rejects supersedes cycles', () => {
    store.writeDoc(
      doc({
        id: 'alder-cap-a',
        project: 'Alder',
        rule_key: 'expense_cap',
        valid_from: '2026-11-02',
        body: 'Expense cap is $500.',
      })
    );
    store.writeDoc(
      doc({
        id: 'alder-cap-b',
        project: 'Alder',
        rule_key: 'expense_cap',
        valid_from: '2026-11-02',
        body: 'Expense cap is $800.',
      })
    );
    store.commit('Add conflicting same-date rules');

    const mounted = store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-02' });
    assert.deepEqual(
      mounted.docs.map((d) => d.id),
      ['alder-cap-a', 'alder-cap-b']
    );
    assert.deepEqual(mounted.conflicts, [
      {
        rule_key: 'expense_cap',
        layer: 'project',
        valid_from: '2026-11-02',
        doc_ids: ['alder-cap-a', 'alder-cap-b'],
      },
    ]);

    // Circular supersedes chain detected deterministically
    assert.throws(
      () =>
        resolveMountedDocs(
          [
            { ...doc({ id: 'cyc-a', supersedes: ['cyc-b'] }), layer: 'base', layerRank: 0 },
            { ...doc({ id: 'cyc-b', supersedes: ['cyc-a'] }), layer: 'base', layerRank: 0 },
          ],
          { asOf: '2026-11-02' }
        ),
      (err) => err instanceof StoreError && err.code === 'CYCLE_ERROR'
    );
  });

  it('isolates PR branches, diffs cleanly, merges atomically (--no-ff), and reverts completely', () => {
    store.writeDoc(
      doc({
        id: 'alder-seats-v1',
        project: 'Alder',
        rule_key: 'partner_launch_seats',
        valid_from: '2026-11-01',
        body: 'Alder limit: 18 seats.',
      })
    );
    store.commit('Seed v1');

    // Create sandbox PR branch with two commits (Track A + Track B)
    store.createBranch('pr/kb-alder-v2');
    store.writeDoc(
      doc({
        id: 'alder-seats-v2',
        project: 'Alder',
        rule_key: 'partner_launch_seats',
        valid_from: '2026-11-02',
        supersedes: ['alder-seats-v1'],
        body: 'Alder limit: 27 seats.',
      })
    );
    store.commit('Add alder-seats-v2');

    store.writeHarness('aliases', {
      buckets: {
        'Alder::team': [
          { alias: 'launch cap', canonical: 'partner launch seats', source: 'sleep_repair', support_users: 2 },
        ],
      },
    });
    store.commit('Add Alder team alias');

    // Sandbox branch sees v2; main still sees v1
    assert.deepEqual(
      store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-02' }).docs.map((d) => d.id),
      ['alder-seats-v2']
    );
    const prDiff = store.diff('main', 'pr/kb-alder-v2');
    assert.match(prDiff, /alder-seats-v2\.md/);
    assert.match(prDiff, /launch cap/);

    store.checkout('main');
    assert.deepEqual(
      store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-02' }).docs.map((d) => d.id),
      ['alder-seats-v1']
    );
    assert.deepEqual(store.readScopedHarness({ project: 'Alder', role: 'team' }).aliases, []);

    // Atomic merge into main
    const mergeSha = store.mergeBranch('pr/kb-alder-v2', { into: 'main' });
    store.deleteBranch('pr/kb-alder-v2');
    assert.deepEqual(
      store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-02' }).docs.map((d) => d.id),
      ['alder-seats-v2']
    );
    assert.equal(store.readScopedHarness({ project: 'Alder', role: 'team' }).aliases.length, 1);

    // Atomic revert of merge commit rolls back BOTH commits cleanly
    store.revertCommit(mergeSha);
    assert.deepEqual(
      store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-02' }).docs.map((d) => d.id),
      ['alder-seats-v1']
    );
    assert.deepEqual(store.readScopedHarness({ project: 'Alder', role: 'team' }).aliases, []);
    assert.deepEqual(store.status(), []);

    // Single non-merge commit revert & deleteDoc round-trip
    const singlePath = store.writeDoc(doc({ id: 'temp-note', body: 'Temporary note.' }));
    const singleSha = store.commit('Add temp-note');
    assert.equal(store.readDoc(singlePath).id, 'temp-note');
    store.revertCommit(singleSha);
    assert.throws(() => store.readDoc(singlePath));

    const delPath = store.writeDoc(doc({ id: 'to-delete', body: 'Delete me.' }));
    store.commit('Add to-delete');
    store.deleteDoc(delPath);
    store.commit('Delete to-delete');
    assert.throws(() => store.readDoc(delPath));
  });

  it('aborts conflicting merges cleanly without leaving workspace dirty', () => {
    store.writeDoc(doc({ id: 'shared-policy', body: 'Version A' }));
    store.commit('Initial policy');

    store.createBranch('pr/branch-b');
    store.writeDoc(doc({ id: 'shared-policy', body: 'Version B' }));
    store.commit('Update on branch B');

    store.checkout('main');
    store.writeDoc(doc({ id: 'shared-policy', body: 'Version C' }));
    store.commit('Conflicting update on main');

    assert.throws(
      () => store.mergeBranch('pr/branch-b', { into: 'main' }),
      (err) => err instanceof StoreError && err.code === 'CONFLICT_ERROR'
    );
    assert.equal(store.currentBranch(), 'main');
    assert.deepEqual(store.status(), []);
    assert.equal(store.readDoc('kb/base/shared-policy.md').body, 'Version C');
  });

  it('enforces scoped harness non-interference (Invariant #3)', () => {
    assert.deepEqual(allowedBuckets({ project: 'Alder', role: 'team' }), [
      'global::team',
      'Alder::team',
    ]);
    assert.deepEqual(allowedBuckets({ project: 'Alder', role: 'finance' }), [
      'global::team',
      'Alder::team',
      'global::finance',
      'Alder::finance',
    ]);

    store.writeHarness('aliases', {
      buckets: {
        'global::team': [{ alias: 'VPN', canonical: 'SSO VPN', source: 'seed', support_users: 5 }],
        'Alder::team': [{ alias: 'Silver desk', canonical: 'regional coops', source: 'sleep_repair', support_users: 2 }],
        'Birch::team': [{ alias: 'Birch code', canonical: 'Birch internal', source: 'sleep_repair', support_users: 3 }],
        'Alder::finance': [{ alias: 'priv71', canonical: '71 seats finance exception', source: 'sleep_repair', support_users: 2 }],
      },
    });
    store.writeHarness('playbook', {
      rules: [
        ...DEFAULT_HARNESS.playbook.rules,
        { id: 'pb_fin', bucket: 'Alder::finance', kind: 'next_hop', trigger: 'seats', instruction: 'Cite 71-seat private review.' },
        { id: 'pb_alder', bucket: 'Alder::team', kind: 'next_hop', trigger: 'seats', instruction: 'Include ops-lead contact.' },
      ],
    });

    const teamView = store.readScopedHarness({ project: 'Alder', role: 'team' });
    assert.deepEqual(
      teamView.aliases.map((a) => a.alias),
      ['VPN', 'Silver desk']
    );
    assert.deepEqual(
      teamView.playbook.map((r) => r.id),
      ['pb_001', 'pb_alder']
    );

    const finView = store.readScopedHarness({ project: 'Alder', role: 'finance' });
    assert.deepEqual(
      finView.aliases.map((a) => a.alias),
      ['VPN', 'Silver desk', 'priv71']
    );
    assert.deepEqual(
      finView.playbook.map((r) => r.id),
      ['pb_001', 'pb_alder', 'pb_fin']
    );

    // Valid ci-suite persistence round-trip
    const suite = {
      cases: [
        {
          id: 'ci-alder-01',
          project: 'Alder',
          role: 'team',
          as_of: '2026-11-02',
          question: 'What is the approved Alder partner launch seat limit?',
          expected_state: 'RESOLVED',
          expected_answer: '27 seats',
          must_cite: ['alder-seats-v2'],
          forbidden_doc_ids: ['alder-fin-exc', 'alder-seats-draft'],
          origin: 'seed',
        },
      ],
    };
    store.writeHarness('ci-suite', suite);
    assert.deepEqual(store.readHarness('ci-suite'), suite);
  });

  it('defends against path traversal, git option injection, dirty tree switches, symlinks, and tampered metadata', () => {
    // Path traversal & root escape
    assert.throws(
      () => store.readDoc('../../.env'),
      (err) => err instanceof StoreError && err.code === 'PATH_ERROR'
    );
    assert.throws(
      () => store.deleteDoc('kb'),
      (err) => err instanceof StoreError && err.code === 'PATH_ERROR'
    );
    assert.throws(
      () => store.mountKnowledge({ project: '../overlays/finance', role: 'team', asOf: '2026-11-02' }),
      (err) => err instanceof StoreError && err.code === 'VALIDATION_ERROR'
    );

    // Git option injection & protected branch deletion
    assert.throws(
      () => store.createBranch('--exec=echo'),
      (err) => err instanceof StoreError && err.code === 'VALIDATION_ERROR'
    );
    assert.throws(
      () => store.deleteBranch('main'),
      (err) => err instanceof StoreError && err.code === 'VALIDATION_ERROR'
    );

    // Dirty tree guard refuses branch creation/switching
    store.writeDoc(doc({ id: 'uncommitted-doc', body: 'Not yet committed.' }));
    assert.throws(
      () => store.createBranch('pr/dirty-check'),
      (err) => err instanceof StoreError && err.code === 'GIT_ERROR'
    );
    store.commit('Commit clean state');

    // Duplicate doc id across base and project layers fails closed
    store.writeDoc(doc({ id: 'dup-id', project: null, role: 'team', body: 'Base dup.' }));
    store.writeDoc(doc({ id: 'dup-id', project: 'Alder', role: 'team', body: 'Alder dup.' }));
    assert.throws(
      () => store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-02' }),
      (err) => err instanceof StoreError && err.code === 'VALIDATION_ERROR'
    );
    store.deleteDoc('kb/base/dup-id.md');
    store.deleteDoc('kb/projects/Alder/dup-id.md');

    // Fail-closed isolation: manually planting a finance doc inside kb/projects/Alder/
    const plantedPath = path.join(tmpDir, 'kb', 'projects', 'Alder', 'tampered.md');
    fs.mkdirSync(path.dirname(plantedPath), { recursive: true });
    fs.writeFileSync(
      plantedPath,
      formatDoc(doc({ id: 'tampered', project: 'Alder', role: 'finance', body: 'Secret finance rule.' }))
    );
    assert.throws(
      () => store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-02' }),
      (err) => err instanceof StoreError && err.code === 'ISOLATION_VIOLATION'
    );
    fs.rmSync(plantedPath);

    // Fail-closed isolation: symlink planted inside kb/projects/Alder/
    store.writeDoc(doc({ id: 'fin-secret', project: 'Alder', role: 'finance', body: 'Finance secret.' }));
    const linkPath = path.join(tmpDir, 'kb', 'projects', 'Alder', 'leak-link.md');
    fs.symlinkSync(path.join(tmpDir, 'kb', 'overlays', 'finance', 'fin-secret.md'), linkPath);
    assert.throws(
      () => store.mountKnowledge({ project: 'Alder', role: 'team', asOf: '2026-11-02' }),
      (err) => err instanceof StoreError && err.code === 'ISOLATION_VIOLATION'
    );
  });
});
