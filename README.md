# EvoHarness — Team Knowledge Harness

面向多项目并行团队的 **双轨 Git（`kb/` + `harness/`）+ 渐进式按需 Page-In + 权限隔离群体隐式反馈 + 夜间睡眠自进化（Sleep-Time RSI）+ Semantic CI/CD** 知识问答 Agent。零新增重依赖，纯本地 Node.js 22+（内置 `node:sqlite` FTS5）+ 原生 Git + Pi Agent Core（DeepSeek V4.1 Flash 1017）。

## 快速开始

需要 Node.js 22.19+。在仓库根目录安装依赖并配置 `.env` 中的 `OPENROUTER_API_KEY`：

```sh
npm ci
npm test                       # 19 项零 LLM 确定性单元测试（覆盖 Phase 1–5，< 2s）
npm run harness -- demo        # 一键实跑完整双轨 Git -> 日间 -> 夜间自进化 -> 复测 -> git revert
```

### 统一 CLI 命令

```sh
npm run harness -- init
npm run harness -- ingest --id alder-v1 --project Alder --rule-key seats --valid-from 2026-11-01 --body "Up to 18 seats."
npm run harness -- ask --project Alder "What is the partner launch seat limit?"
npm run harness -- feedback "How do I submit a VP sign-off request?"
npm run harness -- sleep
npm run harness -- revert <commit>
```

## 文档与归档索引

| 入口 | 说明 |
| --- | --- |
| [赛题 5 交付总报告](docs/submission/challenge05-report.md) | 对照赛题 5 五项要求的一体化技术报告（架构、Prompt/工件、消融与帕累托曲线、演进与成本、贡献声明） |
| [架构与分阶段开发 Spec](docs/spec/evo-harness.md) | Phase 0–5 实现契约、四条架构不变量、C1–C6 验收门禁与 Phase 6–8 科研延展 |
| [核心源码 `src/`](src/) | 6 个模块：`store.mjs`、`awake.mjs`、`signals.mjs`、`ci.mjs`、`sleep.mjs`、`cli.mjs` |
| [单元测试 `test/`](test/) | `phase1-store` 至 `phase5-cli` 全套确定性测试 |
| [实测脚本 `eval/`](eval/) | Phase 2 48 题分页消融、Phase 3 Semantic CI 对比、Phase 4 群体自进化与对抗测试 |
| [实验证据 `docs/experiments/`](docs/experiments/) | Phase 0（OpenSearch 500 题 68.409% / 11 范式横评 / `semantic-revision` 负结果与曲线）及 Phase 2–4 归档指标 |
| [Phase 0 基线脚本 `baseline/`](baseline/) | 数据准备、SQLite/OpenSearch 复现与历史对照脚本 |
