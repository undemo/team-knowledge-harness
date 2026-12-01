export const members = [
  { id: 'lin', name: '林澈', role: 'team', roles: ['team', 'finance'], permission: 'maintainer' },
  { id: 'zhou', name: '周宁', role: 'team', permission: 'member' },
  { id: 'chen', name: '陈禾', role: 'team', permission: 'owner' },
  { id: 'xu', name: '许安', role: 'finance', permission: 'owner' },
];

export const sampleProject = '团队运营';

const documents = [
  {
    id: 'travel-stay-v1', title: '差旅住宿报销标准', owner: '财务组', key: 'travel-hotel',
    body: '## 上海住宿\n\n在上海出差，酒店住宿按实际支付金额报销，每人每晚最高 **500 元**。超过标准的部分由出差人自行承担。\n\n## 提交报销\n\n出差结束后 10 个工作日内，在费用申请中上传酒店发票和入住明细，由直属主管审批。',
  },
  {
    id: 'onboarding-guide', title: '新员工入职指南', owner: '人力资源组', key: 'onboarding',
    body: '## 第一天的安排\n\n新员工在入职当天上午 9:30 到一楼前台签到，向人力资源组提交身份证明，并领取工牌。\n\n## 领取电脑和开通账号\n\n凭工牌到三楼 IT 服务台领取电脑、激活工作账号。下午由入职伙伴带领熟悉团队。',
  },
  {
    id: 'purchase-approval', title: '办公采购审批流程', owner: '行政组', key: 'purchase',
    body: '## 办公采购\n\n采购办公用品前，在采购申请中填写用途、预算和供应商报价。单笔金额在 **3,000 元及以下** 由直属主管审批，超过 **3,000 元** 还需要部门负责人审批。\n\n## 到货后\n\n申请人验收物品，将验收单和发票提交给行政组归档。',
  },
];

export function seedSample(store) {
  for (const doc of documents) {
    store.writeDoc({
      id: doc.id, project: sampleProject, role: 'team', status: 'approved', rule_key: doc.key,
      owner: doc.owner, valid_from: '2026-11-01', body: `# ${doc.title}\n\n${doc.body}`,
    });
  }
  const cases = [
    ['travel', '2026-11-15', '在上海出差住宿，每晚最多可以报销多少？', '每人每晚最多报销 500 元。', 'travel-stay-v1'],
    ['onboarding', '2026-12-01', '新员工第一天几点去哪里签到？', '上午 9:30 到一楼前台签到。', 'onboarding-guide'],
    ['purchase', '2026-12-01', '采购 4,000 元办公用品需要谁审批？', '需要直属主管和部门负责人审批。', 'purchase-approval'],
  ];
  store.writeHarness('ci-suite', { cases: cases.map(([id, as_of, question, expected_answer, docId]) => ({
    id: `seed_${id}`, origin: 'seed', project: sampleProject, role: 'team', as_of, question, expected_answer,
    expected_state: 'RESOLVED', must_cite: [docId], forbidden_doc_ids: [],
  })) });
  store.commit('初始化示例资料与三道基础回归题');
}
