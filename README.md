# EvoHarness — Team Knowledge Harness

知序是面向多项目团队的知识问答工作台。成员可以提问、查阅回答所引用的原文，并用同一道题核验制度修订前后的答案。系统按项目和角色归集反馈，用回归测试校验知识和回答策略的变更，再写入 Git。

前端采用 React 和 Vite。后端使用 Node.js、SQLite FTS5 和 Git，通过 Pi Agent Core 调用 DeepSeek V4.1 Flash 1017。

## 快速开始

需要 Node.js 22.19+ 和 Git。仓库根目录的 `.env` 提供 `OPENROUTER_API_KEY`，由服务端读取。

```sh
npm ci
npm run dev
```

打开[知序工作台](http://127.0.0.1:4173/)。正式构建可运行 `npm run build`，再用 `npm start` 启动同源服务。默认监听本机 4173 端口，`PORT` 可指定其他端口。

**第一次体验**

1. 在「团队问答」点击「现行补贴与版本演进」，打开回答下方的《星火增长｜11 月新客首单补贴策略（现行版）》，查看基础上限 12 元（高线城市叠加至 15 元）的原文；也可以把查询日期拨到 `2026-10-20` 或 `2026-12-20` 核对历史版（18 元）与双旦预案（20 元），或点击「长会纪要终审拍板」「跨项目同名策略澄清」「双口径规则冲突识别」体验 Page-In、0-LLM 澄清与冲突检测。
2. 从原文起草示例修订，把基础补贴上限调整至 16 元（高线城市最高 19 元），核对正文、生效日后点击「校验并发布」。
3. 在变更详情点击「在此版本提问」，自己输入一道新题，例如“星火增长一线城市新客首单最多能立减多少？”，为两侧选择同一项目和业务日期。点开引用即可检查每个版本的原文。也可以切换为通用模型对比，或回退该次发布后复查。
4. 要体验权限隔离，可切换普通成员（周宁）与财务负责人（许安），对比查询星火增长 Q4 真实获客底价与应急储备金代号的结果。要体验团队学习，可在「团队进化」跟随“灰盾”别名示例，让两位模拟成员在各自会话中澄清同一个叫法，再运行学习周期。反馈、独立成员数、逐题校验和合入结果均来自该工作区实际运行。

工作区选择器支持创建带示例或空白的独立空间。示例工作区预置了贴合多项目产品与运营团队的 8 个并行项目（星火增长、青云创作者、本地团购、智能客服中台、极光电商、灵犀商业化、飞燕出海、妙笔AI助手）、通用规范层及 200 份真实 Markdown 文档（存放于 `web/sample-kb/`，涵盖产品 PRD、超长周会与商务谈判纪要、群聊转正记录、事故复盘、历史/现行/待生效/过期多版本、3 组双口径冲突、10 份未审批草案与 11 份财务机密层）以及 12 道基础回归题。每个空间有独立 Git 仓和 SQLite 运行记录，保存在 `.runtime/web/`，可用 `EVO_WEB_DATA` 指定目录。使用同一浏览器重新打开可继续自己的会话；成员菜单可生成绑定单一身份的一次性加入链接。

### 统一 CLI 命令

```sh
npm test
npm run harness -- demo
npm run harness -- init
npm run harness -- ingest --id alder-v1 --project Alder --rule-key seats --valid-from 2026-11-01 --body "Up to 18 seats."
npm run harness -- ask --project Alder "What is the partner launch seat limit?"
npm run harness -- feedback --user alice "How do I submit a VP sign-off request?"
npm run harness -- sleep
npm run harness -- revert <commit>
```

## 文档与归档索引

| 入口 | 说明 |
| --- | --- |
| [赛题 5 交付总报告](docs/submission/challenge05-report.md) | 对照赛题 5 五项要求的一体化技术报告（架构、Prompt/按桶 diff、126 题 10/10 全题型与校准双裁判、24 条 CI 与多日漂移/跨日共振消融、成本与贡献声明） |
| [架构与分阶段开发 Spec](docs/spec/evo-harness.md) | Phase 0–5 实现契约、四条架构不变量、C1–C6 验收门禁与 Phase 6–8 科研延展 |
| [一轮精调与加固 Spec](docs/spec/evo-harness-refinement.md) | Phase 5A–5E 首轮审核精简、证伪回退纪律与量化门禁归档 |
| [二轮深度精调与补全 Spec](docs/spec/evo-harness-refinement-r2.md) | Phase 5F–5J 二轮缺陷闭环、126 题全题型消融与异构双裁判 Schema 校准归档 |
| [核心源码 `src/`](src/) | 双轨 Git 工作区、问答、反馈、CI、Sleep 与 CLI |
| [知序工作台 `web/`](web/) | React、Vite 与 Node 同源服务，会话、知识发布、学习周期和版本比较 |
| [测试 `test/`](test/) | 引擎、CLI、Web 接入、工作区隔离、历史证据与可重试发布 |
| [实测脚本 `eval/`](eval/) | Phase 2 48/96/126 题分页消融与校准双裁判（`phase2-paging*.mjs`）、Phase 3 24 条 Semantic CI、Phase 4 双消融与跨日共振 |
| [实验证据 `docs/experiments/`](docs/experiments/) | Phase 0（OpenSearch 500 题 68.409% / 11 范式横评 / `semantic-revision` 负结果与曲线）及 Phase 2–4 / `phase2-paging-v2` / `phase2-paging-r2` 全部归档指标 |
| [Phase 0 基线脚本 `baseline/`](baseline/) | 数据准备、SQLite/OpenSearch 复现与历史对照脚本 |
