# 前端文案去黑话与知识库文档自然化并行润色 Spec

- 分支：`codex/evo-harness-frontend`
- 备份基线 Commit：`1726379`（R2 验收完成态，开工前无需额外改动，已具备完整本地备份）
- 编写与验收：前端优化总监
- 实施：执行者（调度多路并行 **Hydrogen Low / Mid** 润色智能体）

---

## 核心目标

解决当前前端冗余工程黑话过多、以及部分示例知识库文档内容过短或表达“AI 味过重”的问题，让界面与知识库文档都更贴近真实团队日常阅读习惯。

## 绝对不可触碰的保护边界（所有并行智能体必须遵守）

1. **禁止修改测试文件、后端逻辑与组件逻辑**：只做 UI 中文展示文案润色与 `web/sample-kb/kb/**/*.md` 文档正文润色。
2. **知识库文档严守 3 条底线**：
   - **YAML frontmatter（`--- ... ---`）一字不改**（`id`、`project`、`role`、`rule_key`、`status`、`valid_from`、`valid_to`、`supersedes`、`owner` 原封不动）；
   - **一级标题 `# ...` 一字不改**（既有测试与引用校验依赖精确标题，如 `星火增长｜11 月新客首单补贴策略（现行版）`）；
   - **所有业务事实、金额、比例、时长、日期、代号、冲突双方立场、人名与深尾触发词一字不改**（例如：`12 元 / 15 元 / 18 元`、`48 小时 vs 72 小时`、`每日最多 1 次 / 连续 14 天沉默回流 2 次`、`3.2% / 2.8%`、`50 元`、`12% / 45 天`、`30 天`、`32K / 3 份`、`冻结提现 72 小时`、`FINAL SIGN-OFF`、`pending`、`sign-off`、`例外`、`审批` 等）。
3. **禁止 AI 味与互联网黑话**：
   - 严禁出现：“值得注意的是、综上所述、旨在赋能、形成闭环、全链路、抓手、底座、矩阵、多维度、全方位、降本增效、心智、一站式、物理级（在非必要处过度重复）”；
   - 句子短而直白，像真人同事在飞书/文档里写的实用说明；规章类干脆利落讲清“什么能做、什么不能做、例外找谁”，纪要类像真实讨论整理。
4. **既有 55 项测试与 `npm run build` 必须全部通过**。

---

## 五路零重叠并行分片方案（推荐模型：Hydrogen Low / Mid）

> 5 路分片的文件路径完全互不重叠，可最大限度并行提速，最终统一合并回 `codex/evo-harness-frontend`、跑构建与 55 项测试并提交本地 commit。

### 分片 1：前端界面去黑话与精简表达（建议 `Hydrogen Mid`）
- **文件范围**：`web/client/` 下展示文案（`index.html`、`App.jsx`、`ExecutionFeed.jsx`、`TraceTree.jsx`、`DepthStrip.jsx`、`AnswerBlock.jsx`、`RepoTreePane.jsx`、`PrReviewPane.jsx`、`GitCiPane.jsx`、`ComparePane.jsx`、`WorkspaceDialog.jsx`），**不改代码逻辑、不改 CSS 类名、不改 API 路径与字段名**。
- **核心措辞替换方向（参考对齐，保持整体语气统一）**：
  - **顶部与空态**：
    - 页面标题 / 冷启动主标题：`EvoHarness Verbose Live Console` → `知序 · 团队知识台`（顶栏品牌保持简洁如 `EvoHarness` 或 `知序` 均可，副标题去掉 `mount_knowledge → fts5_search → preview_scan → page_in_fetch → citation_ground` 一长串函数名，改写为人话，如：`围绕团队最新文档直接作答，每条结论都能点回原文；长文档按需展开关键段落，权限与版本变更自动隔离。`）；
    - 4 张冷启动卡片标签去掉全大写英文黑话（`SCENARIO 01 · PAGE-IN` → `长文定位`、`SCENARIO 02 · 0-LLM CLARIFY` → `跨项目澄清`、`SCENARIO 03 · ROLE FIREWALL` → `权限隔离`、`SCENARIO 04 · CONFLICT GUARD` → `口径冲突`），标题精简成日常人话。
  - **执行流与回答区**：
    - `Awake Execution Trace` → `检索与推理过程`（点开后的 9 行工程节点保留真实技术名以便工程核对，但外层标题与默认折叠战报全用人话：`候选预览字符节省 34.3%` → `按需精读，省去 34.3% 原文`；`PAGE-IN 全文` → `已读全文`；`触发词 ...` → `关注信号：...`）；
    - 状态徽标：`RESOLVED · 已核实回答` → `已依据文档回答`；`CLARIFY · 0-LLM 跨项目澄清` → `请先确认项目`；`GAP · 缺少受权依据` → `现有资料不足`；`CONFLICT · 同层规则冲突` → `发现两份口径冲突`；
    - 异步反馈条：`signal_classify:` → `已记录反馈：`；按钮：`加入 CI 回归题` → `加入校验题库`；`已写入 ci-suite.json` → `已加入校验题库`；`对比通用模型` → `对比直接问模型`；`验真剧本` → `快捷示例`；`睡眠进化就绪 (N)` → `待整理反馈 (N)`。
  - **右栏四格与业务文案**：
    - 知识仓目录：`kb/ (Track A · 事实知识库)` → `正式文档库`；`base/ (跨项目通用规范)` → `通用规范`；`harness/ (Track B · 认知策略与门禁)` → `检索与校验配置`；`logs/ (运行账本)` → `运行记录`；
    - 进化与缺口：`夜间自进化引擎 (Sleep-Time RSI)` → `团队用语与规则整理`；说明段落去掉 `Stage 2` / `Stage 3 ACE Harness PR` / `REPAIR/ADVANCE` / `PUSHBACK` 英文黑话，改成自然中文说明；`群体隐式反馈簇` → `待整理的团队反馈`；`知识缺口账本 (logs/gaps.json)` → `暂缺资料的问题`；标签 `REPAIR` / `ADVANCE` / `PUSHBACK` 展示为 `用语澄清` / `步骤补充` / `事实异议`；
    - 版本与对照：三段按钮 `提交与 Diff` / `实时 CI 流` / `双流对照 Arena` → `变更记录` / `校验进度` / `效果对照`；标题 `双 SSE 通道并行对照 Arena (record=false 零账本污染)` → `并行效果对照（不计入正式记录）`；`Git 前后版本对照 (baseSha vs mergeSha)` → `变更前后对比`；`基线对照 (通用模型 vs EvoHarness)` → `对比直接问模型`；左右列头 `直接问模型（无团队资料）` / `接入团队知识库`；`Sleep-Time RSI 自进化流水线` → `规则整理进度`；`Semantic CI 门禁流水线` → `发布校验进度`；`历史睡眠运行记录 (SQLite 持久化事件流可重放)` → `历史整理记录`；`原子 git revert` → `撤销本次变更`；`创建 PR 并运行实时 Semantic CI` → `提交校验并发布`；`运行 Semantic CI 并合入` → `校验通过并合并`；`新建知识资料 (Knowledge PR)` → `新建文档`。
    - 表单与按钮中生硬的英文括号字段提示（如 `(valid_from)`、`(rule_key, 同层互斥)`、`(as_of)`）收敛为自然中文，保持排版紧凑不折行。

### 分片 2：知识库通用规范与权限叠加层润色（建议 `Hydrogen Low`）
- **文件范围**：`web/sample-kb/kb/base/`（20 份）+ `web/sample-kb/kb/overlays/`（11 份）
- **重点**：将 `< 450` 字的 8 份偏短文档（如 `base-external-pr-notice.md`、`base-data-privacy-policy.md`、`base-user-subsidy-redline.md`、`base-feishu-doc-lifecycle.md`、`base-travel-teambuilding-v1.md`、`qingyun-finance-rebate-overlay.md`、`cs-vendor-cost-overlay.md`、`spark-finance-margin-overlay.md`）按真实业务场景自然充实到 500~900 字（补背景、执行边界、审批/对接口径），并通读其余文档消除明显 AI 腔。

### 分片 3：星火增长 + 青云创作者文档润色（建议 `Hydrogen Low`）
- **文件范围**：`web/sample-kb/kb/projects/星火增长/`（25 份）+ `web/sample-kb/kb/projects/青云创作者/`（23 份）
- **重点**：将 15 份 `< 450` 字偏短文档（如 `spark-channel-roi-draft.md`、`spark-weekly-sync-1129.md`、`spark-subsidy-v1.md`、`spark-kol-settlement-v1.md`、`spark-subsidy-v3-scheduled.md`、`qingyun-incentive-v1.md`、`qingyun-appeal-conflict-a/b.md`、`qingyun-subsidy-policy.md`、`qingyun-copyright-chat.md` 等）自然充实到 500~900 字；对 `spark-q4-review-meeting-long.md` 等超长周会纪要只微调 AI 腔措辞，**严禁缩短篇幅、严禁改动末尾 FINAL SIGN-OFF 拍板结论与触发词**；`qingyun-appeal-conflict-a/b.md` 严守冲突对立口径。

### 分片 4：本地团购 + 智能客服中台文档润色（建议 `Hydrogen Low`）
- **文件范围**：`web/sample-kb/kb/projects/本地团购/`（24 份）+ `web/sample-kb/kb/projects/智能客服中台/`（18 份）
- **重点**：将 11 份 `< 450` 字偏短文档（如 `local-draft-delivery.md`、`local-commission-v1.md`、`local-store-audit-chat.md`、`local-subsidy-policy.md`、`local-weekend-group-decision-chat.md`、`cs-voice-rollout-future.md`、`cs-sla-tiers.md`、`cs-kb-sync-case.md`、`cs-macro-scripts-v2.md`、`cs-kb-hotsync-chat.md` 等）自然充实到 500~900 字，消除生硬模板腔，保留全部费率、SLA 时限与转人工高危意图规则。

### 分片 5：极光电商 + 灵犀商业化 + 妙笔AI助手 + 飞燕出海文档润色（建议 `Hydrogen Low`）
- **文件范围**：`web/sample-kb/kb/projects/极光电商/` + `灵犀商业化/` + `妙笔AI助手/` + `飞燕出海/`
- **重点**：充实偏短文档（`ecom-refund-only-draft.md`、`ads-freq-cap-v1.md` 及 450 字以下文档）并抽检通润四个项目的 AI 味措辞；严守 `ecom-ship-sla-conflict-a/b.md` 的 48h vs 72h 对立立场、`ecom-fast-refund-v2.md` 的 50 元口径、`ads-ka-rebate-negotiation-long.md` / `ai-context-window-long.md` 的长文篇幅与终审拍板、`global-gdpr-deletion-sla.md` 的 30 天时限。

---

## 提交与验收标准

1. **提交粒度**：建议在 `codex/evo-harness-frontend` 分 2 笔干净本地 commit（1 笔前端 UI 文案去黑话 + 本 Spec，1 笔知识库 4 路分片文档润色汇总），精确 `git add`，不碰未跟踪 docs；
2. **验收标准**：
   - `npm run build` 通过、既有 55 项测试 100% 通过；
   - 抽检前端浅/深色核心界面截图（空态、回答战报、知识仓、待审 PR、进化与缺口、版本与对照）：措辞自然克制、无明显黑话与排版溢行；
   - 自动化核查全量 200 份 KB 文档：frontmatter 与 H1 零篡改、过短文档（< 400 字）大幅清零、随机抽读多篇文档读起来像真实业务同事撰写而非 AI 套话。
