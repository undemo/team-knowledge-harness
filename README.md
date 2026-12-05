# 知序 EvoHarness

面向多项目团队的知识问答 Agent。成员用自己的话提问，系统只在提问者有权查看、且在所选日期有效的文档里找依据，每条结论都能点开原文。文档和回答策略都存放在 Git 中，每次变更先过回归测试再合入，也可以单独回退。

**在线体验**：{{ONLINE_LINK}} · **产品介绍 PDF**：[docs/知序产品介绍.pdf](docs/知序产品介绍.pdf) · **完整技术报告**：[docs/submission/challenge05-report.md](docs/submission/challenge05-report.md)

![知序工作台首页](docs/product-intro/hero.png)

## 四大亮点

| 亮点 | 做法 | 实测 |
| --- | --- | --- |
| **权限与时效在挂载层隔离** | 草案、其他项目、超出角色的文档在建索引前就被排除，不进入模型上下文。文档带生效日期，同一主干可按任意业务日期回答。 | 财务受限文档进入上下文：平铺 BM25 5/5 次 → 知序 0 次；同一主干按 11-01 / 11-05 分别答 18 / 27 席 |
| **长文档按需展开** | 首轮只给 800 字预览并提示尾部风险词，模型决定展开哪 1–2 篇全文，证据不足时补搜一次，最多三步。 | 126 题：Token 比全文阅读少 36.4%，答对 84 题（全文 87 题），比固定截断多答对 35 题 |
| **知识变更走语义 CI** | 按挂载差异找出受影响的旧答案（含无显式引用的和过去拒答的），影响排序后只在预算内复答。 | 24 条历史问答只复核 4 条，4 条全改对，0/20 误改，Token 比全量重答少 62.5% |
| **团队反馈驱动的夜间自进化** | 从用户的下一句话判断上一轮效果；同一话题至少 2 位成员出现相同信号才学习；事实反驳只进草案；按“项目 × 角色”分桶，单独合入、单独回退。 | 席位审批题从平均 2.0 轮降到 1.0 轮；4/4 个坏补丁被拦截；分桶后财务别名 0 泄漏 |

## 对比实验摘要

主模型为 DeepSeek V4.1 Flash 1017（temperature 0），题目取自公开基准 EnterpriseRAG-Bench，逐题记录在 [docs/experiments/](docs/experiments/)。

**阅读策略（126 题，覆盖全部 10 类题型）**

| 配置 | 整体正确 | 引用支撑 | 平均 Token | 较全文 |
| --- | ---: | ---: | ---: | ---: |
| 固定截断（前 5 篇，各 2,400 字） | 49/126 | 68.4% | 3,649 | −58.0% |
| 全文阅读（前 5 篇） | 87/126 | 86.0% | 8,679 | 0.0% |
| **知序默认（5 篇候选，最多展开 2 篇）** | **84/126** | **79.8%** | **5,521** | **−36.4%** |
| 知序可选（8 篇候选，展开 3 篇 + 压缩） | 90/126 | 86.8% | 6,454 | −25.6% |

**知识变更回归（24 条历史问答，跨 5 个项目与角色）**

| 方法 | 实际复核 | 改对 | 稳态误改 | 总 Token | 较全量 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 沿旧引用传播 | 8 | 2/4 | 0/20 | 16,752 | −42.2% |
| 全量重答 | 24 | 4/4 | 0/20 | 28,991 | 0.0% |
| **知序语义 CI** | **4** | **4/4** | **0/20** | **10,868** | **−62.5%** |

另有 11 种问答范式横评、96 题异构双裁判（与 Qwen3-235B 整体正确一致率 99.3%，κ = 0.985）、192 条旧答的复核预算曲线和自进化消融，见 [PDF](docs/知序产品介绍.pdf) 与[技术报告第三节](docs/submission/challenge05-report.md#三可证伪实验消融评测与帕累托成本曲线)。已知短板：需汇总多篇文档的完备性题在 126 题中最好成绩为 5/12；本地全库端到端问答只测了 30 题。

## 快速开始

需要 Node.js 22.19+ 和 Git。在仓库根目录新建 `.env`，写入 `OPENROUTER_API_KEY=...`，密钥只由服务端读取。

```sh
npm ci
npm run dev
```

打开 <http://127.0.0.1:4173/>。正式构建运行 `npm run build`，再用 `npm start` 启动同源服务。`PORT` 指定端口，`HOST` 指定监听地址（默认 `127.0.0.1`），`EVO_WEB_DATA` 指定工作区数据目录（默认 `.runtime/web/`）。

### 第一次体验

首次进入示例工作区会自动播放「亮点导览」，之后可从首页按钮重新打开。

1. **问答与出处**：点首页四个演示场景之一，例如「从长篇周会纪要定位拍板结论」。左栏显示检索、预览、展开全文和引用核对的每一步，点回答里的角标，右栏翻到原文对应段落。
2. **身份与日期**：顶栏切换成员（`周宁 · team` ↔ `许安 · finance`）后再问财务问题，普通成员看不到财务文档；输入框下方切换规则查询日期，可看到旧版、现行和待生效规则的不同答案。
3. **规则冲突与审批**：右栏「待审 PR」处理同一事项的双口径规则，负责人选定或合并后过 CI 生效。
4. **团队进化与版本对照**：「进化与缺口」查看成员反馈的积累和学习门槛，可手动运行学习周期；「版本与对照」查看变更记录，用同一道新问题在两个版本上各答一次，或回退某次合入。

示例工作区预置 8 个并行项目（星火增长、青云创作者、本地团购、智能客服中台、极光电商、灵犀商业化、飞燕出海、妙笔AI助手）、通用规范层、200 份 Markdown 文档（[web/sample-kb/](web/sample-kb/)，含多版本规则、3 组双口径冲突、10 份未审批草案和 11 份财务机密文档）及 12 道基础回归题。每个工作区有独立的 Git 仓库和 SQLite 运行记录；成员菜单可生成绑定单一身份的一次性加入链接。

### 命令行

```sh
npm test
npm run harness -- demo        # 端到端跑一遍：问答 → 反馈 → 夜间学习 → 复测 → 单桶回退
npm run harness -- init
npm run harness -- ingest --id alder-v1 --project Alder --rule-key seats --valid-from 2026-11-01 --body "Up to 18 seats."
npm run harness -- ask --user alice --project Alder "What is the partner launch seat limit?"
npm run harness -- feedback --user alice "How do I submit a VP sign-off request?"
npm run harness -- sleep
npm run harness -- revert <commit>
```

## 技术栈

后端 Node.js、SQLite FTS5（`node:sqlite`）和 Git，通过 Pi Agent Core 调用 DeepSeek V4.1 Flash 1017；前端 React 和 Vite。核心引擎在 [src/](src/)，共 7 个 ESM 模块。

## 文档与归档索引

| 入口 | 说明 |
| --- | --- |
| [赛题 5 交付总报告](docs/submission/challenge05-report.md) | 对照赛题 5 五项要求的一体化技术报告（架构、Prompt/按桶 diff、126 题 10/10 全题型与校准双裁判、24 条 CI 与多日漂移/跨日共振消融、成本与贡献声明） |
| [架构与分阶段开发 Spec](docs/spec/evo-harness.md) | Phase 0–5 实现契约、四条架构不变量、C1–C6 验收门禁与 Phase 6–8 科研延展 |
| [知识漂移下的策略失效、差分 CI 与夜间自测 Spec](docs/spec/decisions-and-drift.md) | 规则观察态、差分复用与夜间自测的设计和验收 |
| [一轮精调与加固 Spec](docs/spec/evo-harness-refinement.md) | Phase 5A–5E 首轮审核精简、证伪回退纪律与量化门禁归档 |
| [二轮深度精调与补全 Spec](docs/spec/evo-harness-refinement-r2.md) | Phase 5F–5J 二轮缺陷闭环、126 题全题型消融与异构双裁判 Schema 校准归档 |
| [Verbose 动态交互工作台 Spec](docs/spec/evo-harness-verbose-ui.md) | 全链路真实 SSE 推流协议、嵌套执行树、活体双轨仓库树与双流对照控制台设计 |
| [核心源码 `src/`](src/) | 双轨 Git 工作区、问答、反馈、CI、Sleep 与 CLI |
| [知序工作台 `web/`](web/) | React、Vite 与 Node 同源服务，会话、知识发布、学习周期和版本比较 |
| [测试 `test/`](test/) | 引擎、CLI、Web 接入、工作区隔离、历史证据与可重试发布 |
| [实测脚本 `eval/`](eval/) | Phase 2 48/96/126 题分页消融与校准双裁判（`phase2-paging*.mjs`）、Phase 3 24 条 Semantic CI、Phase 4 双消融与跨日共振 |
| [实验证据 `docs/experiments/`](docs/experiments/) | Phase 0（OpenSearch 500 题 68.409% / 11 范式横评 / `semantic-revision` 负结果与曲线）及 Phase 2–4 / `phase2-paging-v2` / `phase2-paging-r2` 全部归档指标 |
| [Phase 0 基线脚本 `baseline/`](baseline/) | 数据准备、SQLite/OpenSearch 复现与历史对照脚本 |

## 许可证

[MIT](LICENSE)
