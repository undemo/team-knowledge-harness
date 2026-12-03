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

**第一次体验（Verbose 动态工作台）**

1. **左栏实时执行流 + 右栏活体仓库树**：在左栏点击首屏 4 条快捷验真剧本（**超长周会纪要按需 Page-In 拍板**、**零模型调用跨项目歧义检测**、**财务机密物理挂载防火墙攻防**、**同层双口径规则冲突自动识别**），实时观察 `mount_knowledge → fts5_search → preview_scan → page_in_fetch → citation_ground` 的毫秒级工具调用、流式 JSON/正文与右栏 `Repo Tree` 对应文件的 `HIT #1..5` / `PAGE-IN FULL` 脉冲；切换顶栏身份（`周宁·team` ↔ `许安·finance`）或业务日期（`2026-10-20` / `2026-12-02` / `2026-12-20`），观察 200 份双轨文件锁态与生效态毫秒级重挂载。
2. **就地修订 + 实时 Semantic CI 流**：在右栏 `Repo Tree` 点开 `spark-subsidy-v2`，点击「就地发起修订」（如基础上限 12 元 → 16 元）并运行实时 Semantic CI；右栏自动切入 `Git & CI` 实时流，逐行推送 `git checkout -b pr/kb-* → ci_static_lint → ci_impact_rank → git merge --no-ff`，`HEAD` 瞬间跳号且文件树自动同步。
3. **双人黑话共振 + Sleep-Time RSI 自进化**：在 `Git & CI` →「共振与缺口」中按顺序点击双人“灰盾 = 裂变防刷灰名单”演练按钮，观察流尾异步 `signal_classify` 实时滑出 `REPAIR 1/2 → 2/2` 并点亮顶栏「睡眠进化」角标；运行睡眠周期即可实时观看 Stage 2 `ci-suite.json` 共进化、Stage 3 `sleep_reflect_curate` 流式补丁生成与双分支逐题门禁。
4. **双 SSE 通道并行对照 + 单桶原子回退**：在 `Compare` 面板用一道新题并行推流对比 `baseSha vs mergeSha`（或 `通用模型 vs EvoHarness`），两侧同时生长工具树并高亮数值差异；随后在 `Git & CI` 点击「原子 `git revert`」即可一键精准回退单桶变更。

工作区选择器支持创建带示例或空白的独立空间。示例工作区预置了贴合多项目产品与运营团队的 8 个并行项目（星火增长、青云创作者、本地团购、智能客服中台、极光电商、灵犀商业化、飞燕出海、妙笔AI助手）、通用规范层及 200 份真实 Markdown 文档（存放于 `web/sample-kb/`，涵盖产品 PRD、超长周会与商务谈判纪要、群聊转正记录、事故复盘、历史/现行/待生效/过期多版本、3 组双口径冲突、10 份未审批草案与 11 份财务机密层）以及 12 道基础回归题。每个空间有独立 Git 仓和 SQLite 运行记录，保存在 `.runtime/web/`，可用 `EVO_WEB_DATA` 指定目录。使用同一浏览器重新打开可继续自己的会话；成员菜单可生成绑定单一身份的一次性加入链接。

在「版本与对照 → 变更记录」可查看知识发布停用的策略规则、夜间自测的召回与引用命中数，以及策略 CI 复用的题数。知识发布立即停用依赖旧文档的规则，有新证据后夜间可删除或重学，可能需要多轮。夜间自测按项目与角色分别记录进度，漏引题进入 Verifier 题库。策略 CI 的「省 X token」是复用题的问答用量。实际总用量还包含裁判，倍率门禁继续按全套题的问答用量计算。

工作台的学习周期会在同一项目和角色内比较相近问题的历史回答。若引用互不重叠、同单位数值不同，且引用文档在当期可挂载并同属一个作用域，系统会生成待核实的知识冲突草案，交该文档作用域内有权限的维护者和负责人审阅。草案须人工处理。回答桶与文档作用域不同时，草案正文仅含来源文档及摘录和涉及的回答条数。离线扫描在 65 条真实问答中有 0 处误报，在 1,116 条评测问答中有 12 处误报。[E4 实测](docs/experiments/collective-priors/E4.md)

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
