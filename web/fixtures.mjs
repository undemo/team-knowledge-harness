import {
  sampleCases,
  sampleDocuments,
  sampleProject,
  sampleProjects,
  sampleRevisionDocId,
} from './sample-corpus.mjs';

export { sampleCases, sampleDocuments, sampleProject, sampleProjects, sampleRevisionDocId };

export const members = [
  { id: 'lin', name: '林澈', role: 'team', roles: ['team', 'finance'], permission: 'maintainer' },
  { id: 'zhou', name: '周宁', role: 'team', permission: 'member' },
  { id: 'chen', name: '陈禾', role: 'team', permission: 'owner' },
  { id: 'xu', name: '许安', role: 'finance', permission: 'owner' },
];

export function seedSample(store) {
  for (const doc of sampleDocuments) {
    store.writeDoc({
      id: doc.id,
      project: doc.project,
      role: doc.role ?? 'team',
      status: doc.status ?? 'approved',
      rule_key: doc.rule_key ?? null,
      owner: doc.owner,
      valid_from: doc.valid_from,
      valid_to: doc.valid_to ?? null,
      supersedes: doc.supersedes ?? [],
      body: doc.body,
    });
  }
  store.writeHarness('ci-suite', { cases: sampleCases });
  store.commit('初始化多项目产品与运营示例知识库与基础回归题');
}
