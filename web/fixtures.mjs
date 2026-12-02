import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDoc } from '../src/store.mjs';

const sampleRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), 'sample-kb');
const sampleKbDir = path.join(sampleRoot, 'kb');
const sampleCiSuitePath = path.join(sampleRoot, 'harness', 'ci-suite.json');

export const sampleProjects = [
  '星火增长',
  '青云创作者',
  '本地团购',
  '智能客服中台',
  '极光电商',
  '灵犀商业化',
  '飞燕出海',
  '妙笔AI助手',
];

export const sampleProject = sampleProjects[0];
export const sampleRevisionDocId = 'spark-subsidy-v2';

export const members = [
  { id: 'lin', name: '林澈', role: 'team', roles: ['team', 'finance'], permission: 'maintainer' },
  { id: 'zhou', name: '周宁', role: 'team', permission: 'member' },
  { id: 'chen', name: '陈禾', role: 'team', permission: 'owner' },
  { id: 'xu', name: '许安', role: 'finance', permission: 'owner' },
];

function listMarkdownFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listMarkdownFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.md')) files.push(full);
  }
  return files;
}

export function loadSampleDocuments() {
  return listMarkdownFiles(sampleKbDir).map((file) => parseDoc(fs.readFileSync(file, 'utf8')));
}

export function loadSampleCases() {
  return JSON.parse(fs.readFileSync(sampleCiSuitePath, 'utf8')).cases ?? [];
}

export function seedSample(store) {
  for (const doc of loadSampleDocuments()) {
    store.writeDoc(doc);
  }
  store.writeHarness('ci-suite', { cases: loadSampleCases() });
  store.commit('初始化多项目产品与运营示例知识库与基础回归题');
}
