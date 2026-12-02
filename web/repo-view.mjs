import { posix } from 'node:path';
import { loadTraces, parseBucket } from '../src/signals.mjs';
import { HARNESS_FILES, knowledgeMountCandidates, resolveMountedDocs } from '../src/store.mjs';
import { permits } from './access.mjs';
import { listDocuments, readChange, readEvolution } from './engine.mjs';
import { fail, today } from './workspaces.mjs';

function visibleCiCase(entry, actor) {
  const scope = { project: entry.project ?? null, role: entry.role ?? 'team' };
  if (!permits(actor, scope)) return null;
  if (entry.origin === 'co_evolved' && !actor.includeTeam) return null;
  if (entry.origin === 'verified' && !actor.includeTeam && entry.user_id !== actor.userId) return null;
  const { forbidden_doc_ids, user_id, ...rest } = entry;
  return {
    ...rest,
    ...(actor.member.permission === 'maintainer' && forbidden_doc_ids?.length ? { forbidden_doc_ids } : {}),
  };
}

function projectScopedHarness(ws, actor, revision, isMainTip = false) {
  const refArg = isMainTip ? undefined : revision;
  const retrieval = ws.store.readHarness('retrieval', refArg);
  const rawAliases = ws.store.readHarness('aliases', refArg).buckets ?? {};
  const rawRules = ws.store.readHarness('playbook', refArg).rules ?? [];
  const rawCases = ws.store.readHarness('ci-suite', refArg).cases ?? [];

  const aliasBuckets = {};
  let aliasCount = 0;
  for (const [bucket, list] of Object.entries(rawAliases)) {
    if (permits(actor, parseBucket(bucket))) {
      aliasBuckets[bucket] = list;
      aliasCount += list.length;
    }
  }

  const rules = rawRules.filter((rule) => permits(actor, parseBucket(rule.bucket)));
  const cases = rawCases.map((entry) => visibleCiCase(entry, actor)).filter(Boolean);

  return {
    retrieval,
    aliases: { buckets: aliasBuckets, count: aliasCount },
    playbook: { rules, count: rules.length },
    ciSuite: { cases, count: cases.length },
  };
}

export function buildRepoTree(ws, actor, { project = null, asOf = today(), ref = 'main' } = {}) {
  const revision = ws.store.revParse(ref);
  const allRaw = ws.store.listDocuments(revision);
  const visibleDocs = listDocuments(ws.store, {
    allowedProjects: actor.allowedProjects,
    allowedRoles: actor.allowedRoles,
    asOf,
    ref: revision,
  });
  const mountCandidates = knowledgeMountCandidates({ project, role: actor.role }, (directory) =>
    visibleDocs.filter((doc) => posix.dirname(doc.path) === directory)
  );
  const mountedCount = resolveMountedDocs(mountCandidates, asOf).docs.length;

  const publications = new Map(
    ws.log.all('change')
      .filter((c) => c.kind === 'knowledge' && c.mergeSha && c.document)
      .map((c) => [c.document.id, c.id])
  );

  const decorate = (doc) => ({
    id: doc.id,
    title: doc.title,
    path: doc.path,
    project: doc.project,
    role: doc.role,
    rule_key: doc.rule_key,
    valid_from: doc.valid_from,
    valid_to: doc.valid_to,
    supersedes: doc.supersedes,
    owner: doc.owner,
    state: doc.state,
    chars: doc.body.length,
    merged_at: doc.merged_at,
    changeId: publications.get(doc.id) ?? null,
  });

  const baseDocs = visibleDocs.filter((d) => !d.project && d.role === 'team').map(decorate);
  const projectMap = new Map(actor.allowedProjects.map((name) => [name, []]));
  for (const doc of visibleDocs) {
    if (doc.project && doc.role === 'team') {
      if (!projectMap.has(doc.project)) projectMap.set(doc.project, []);
      projectMap.get(doc.project).push(decorate(doc));
    }
  }
  const projects = [...projectMap.entries()].map(([name, docs]) => ({
    name,
    docs,
    totalCount: docs.length,
    activeCount: docs.filter((d) => d.state === 'active').length,
  }));

  const overlays = actor.allowedRoles
    .filter((r) => r !== 'team')
    .map((role) => {
      const docs = visibleDocs.filter((d) => d.role === role).map(decorate);
      return {
        role,
        docs,
        totalCount: docs.length,
        activeCount: docs.filter((d) => d.state === 'active').length,
      };
    });

  // Desensitized physical block statistics (counts only — zero filename/ID leakage)
  const draftCount = allRaw.filter((d) => d.status !== 'approved').length;
  const restrictedByRole = new Map();
  let privateProjectDocsCount = 0;
  for (const d of allRaw) {
    if (d.status !== 'approved') continue;
    if (d.role !== 'team' && !actor.allowedRoles.includes(d.role)) {
      restrictedByRole.set(d.role, (restrictedByRole.get(d.role) ?? 0) + 1);
    } else if (d.project && !actor.allowedProjects.includes(d.project)) {
      privateProjectDocsCount += 1;
    }
  }

  const isMainTip = ref === 'main' && ws.store.currentBranch() === 'main';
  const harness = projectScopedHarness(ws, actor, revision, isMainTip);
  const evo = readEvolution(ws.store, {
    ...actor,
    project: project || undefined,
    role: project ? actor.role : undefined,
  });
  const tracesCount = loadTraces(ws.store.root).filter((t) =>
    permits(actor, { project: t.project ?? null, role: t.role ?? 'team' }) &&
    (actor.includeTeam || t.user_id === actor.userId)
  ).length;
  const visibleDrafts = ws.log.all('draft').filter((d) =>
    d.status === 'draft' && permits(actor, d.scope) && (actor.includeTeam || d.userId === actor.userId)
  );

  return {
    headSha: revision,
    branch: 'main',
    asOf,
    activeScope: { project, role: actor.role },
    kb: {
      base: baseDocs,
      projects,
      overlays,
      visibleCount: visibleDocs.length,
      mountedCount,
      totalPhysicalCount: allRaw.length,
      blockedGroups: {
        draftCount,
        privateProjectDocsCount,
        restrictedOverlays: [...restrictedByRole.entries()].map(([role, count]) => ({ role, count })),
      },
    },
    harness: {
      files: [
        { path: HARNESS_FILES.retrieval, kind: 'retrieval', count: Object.keys(harness.retrieval).length },
        { path: HARNESS_FILES.aliases, kind: 'aliases', count: harness.aliases.count },
        { path: HARNESS_FILES.playbook, kind: 'playbook', count: harness.playbook.count },
        { path: HARNESS_FILES['ci-suite'], kind: 'ci-suite', count: harness.ciSuite.count },
      ],
      retrieval: harness.retrieval,
      aliases: harness.aliases.buckets,
      playbook: harness.playbook.rules,
      ciCasesCount: harness.ciSuite.count,
    },
    logs: {
      tracesCount,
      openGapsCount: evo.gaps.filter((g) => g.status === 'open').length,
      readyClustersCount: evo.groups.filter((g) => g.status === 'eligible').length,
      accumulatingClustersCount: evo.groups.filter((g) => g.status === 'accumulating').length,
      pendingVerificationCount: evo.groups.filter((g) => g.status === 'pending_verification').length,
      draftsCount: visibleDrafts.length,
    },
  };
}

export function readRepoFile(ws, actor, { filePath, docId = null, ref = 'main', asOf = today() } = {}) {
  const revision = ws.store.revParse(ref);
  if (docId || (filePath?.startsWith('kb/') && filePath.endsWith('.md'))) {
    const visibleDocs = listDocuments(ws.store, {
      allowedProjects: actor.allowedProjects,
      allowedRoles: actor.allowedRoles,
      asOf,
      ref: revision,
    });
    const doc = visibleDocs.find((d) => (docId ? d.id === docId : d.path === filePath));
    if (!doc) fail(404, '找不到可查阅的文档。');
    const publication = ws.log.all('change')
      .findLast((c) => c.kind === 'knowledge' && c.mergeSha && c.document?.id === doc.id);
    return {
      kind: 'markdown',
      path: doc.path,
      sha: revision,
      document: {
        ...doc,
        sha: revision,
        changeId: publication?.id ?? null,
      },
    };
  }

  if (Object.values(HARNESS_FILES).includes(filePath)) {
    const isMainTip = ref === 'main' && ws.store.currentBranch() === 'main';
  const harness = projectScopedHarness(ws, actor, revision, isMainTip);
    const contentByPath = {
      [HARNESS_FILES.retrieval]: harness.retrieval,
      [HARNESS_FILES.aliases]: { buckets: harness.aliases.buckets },
      [HARNESS_FILES.playbook]: { rules: harness.playbook.rules },
      [HARNESS_FILES['ci-suite']]: { cases: harness.ciSuite.cases },
    };
    return {
      kind: 'json',
      path: filePath,
      sha: revision,
      content: contentByPath[filePath],
    };
  }

  if (filePath === 'logs/gaps.json') {
    const evo = readEvolution(ws.store, { ...actor });
    return {
      kind: 'json',
      path: filePath,
      sha: revision,
      content: { gaps: evo.gaps },
    };
  }

  fail(404, '不支持读取该路径。');
}

export function buildRepoMutationPayload(ws, { beforeSha, afterSha, reason, change = null }) {
  return {
    headSha: afterSha,
    beforeSha,
    reason,
    changeId: change?.id ?? null,
    buildForActor(actor) {
      let changedFiles = [];
      let diff = '';
      if (change) {
        const detail = readChange(ws.store, {
          change,
          allowedProjects: actor.allowedProjects,
          allowedRoles: actor.allowedRoles,
          includeTeam: actor.includeTeam,
          userId: actor.userId,
        });
        if (detail) {
          diff = detail.diff ?? '';
          if (detail.document?.path) changedFiles = [{ path: detail.document.path, status: 'M' }];
          else if (detail.report?.changed_files?.length) {
            changedFiles = detail.report.changed_files.map((p) => ({ path: p, status: 'M' }));
          } else if (change.kind === 'verifier') {
            changedFiles = [{ path: HARNESS_FILES['ci-suite'], status: 'M' }];
          }
        }
      }
      const evo = readEvolution(ws.store, { ...actor });
      return {
        headSha: afterSha,
        beforeSha,
        reason,
        changeId: changedFiles.length || !change ? (change?.id ?? null) : null,
        changedFiles,
        diff,
        openGapsCount: evo.gaps.filter((g) => g.status === 'open').length,
        readyClustersCount: evo.groups.filter((g) => g.status === 'eligible').length,
        accumulatingClustersCount: evo.groups.filter((g) => g.status === 'accumulating').length,
      };
    },
  };
}
