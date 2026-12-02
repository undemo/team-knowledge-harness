# EvoHarness 前端亮点升级与知识库 PR 治理 Spec（R2 · 按 Phase 拆分）

- 分支：`codex/evo-harness-frontend`（基于 `5bea821`）
- 编写与验收：前端优化总监
- 实施：执行者
- 原则：**让核心技术亮点（渐进式 Page-In 省上下文、物理防火墙、时间旅行、知识库 PR 冲突裁决、睡眠进化）一眼可见，同时彻底降低阅读负担。代码优雅简洁、可复用、零水分；不写测试代码，不堆冗余防御性代码，不新增第三方 npm 依赖。**

---

## 全局代码红线与模型调度策略

1. **模型与成本策略（严格执行）**：
   - 目标明确的编码任务默认使用 **6.2 sol**；文件边界清晰、互不重叠的子任务可开 **2 个并行 6.2 sol** 提速；
   - 仅难度较高的跨前后端 PR 治理闭环（Phase B）使用 **单个 6.2 Astra**，**严禁并行开启多个 Astra**。
2. **禁止写测试代码**：不新增、不修改测试文件（只需确保既有测试不回归、`npm run build` 通过）。
3. **禁止防御性冗余代码**：信任既有前后端清晰契约，不堆砌层层空值守卫、过度 `try/catch` 或无意义的兜底状态机。
4. **Git 提交规范**：在当前分支 `codex/evo-harness-frontend` 本地提交，每个 Phase 关键节点与完成时分别 commit；精确 `git add` 本次改动文件，**不提交仓库原有未跟踪的 `docs/experiments/`、`docs/submission/` 等无关文件**。

---

## Phase A：阅读减负、价值战报 + Page-In X 光条 + 时间轴锚点 + 2 处排版 Bug 修复

> **建议模型**：`6.2 sol`（可按文件边界拆 2 个并行 `6.2 sol` worker：A1 负责左栏 `TraceTree.jsx` + `ExecutionFeed.jsx`，A2 负责顶栏时间锚点 `App.jsx` + 修 `GitCiPane.jsx` 排版 Bug；共用 `verbose.css` 在汇合时统一收口）。

### A.1 修掉截图中的 2 处真实排版 Bug
- 文件：`web/client/inspector/GitCiPane.jsx`、`web/client/theme/verbose.css`
- 改动：
  - `GitCiPane.jsx:666`「夜间自进化引擎」说明区把纯文本与 `<strong>`/`<code>` 直接作为 flex-column 子节点导致竖排拆行（`REPAIR / ADVANCE` 一词一行）→ 包裹在一个 `<p className="vb-section-note">` 内恢复正常行内流排版；
  - 检查「知识缺口账本」卡片底部留白与 `.vb-pane-scroll` 底部 padding，消除末行元信息压底边框的问题。

### A.2 反转 Trace 完成态：运行中展开，完成后自动收折为中文价值战报
- 文件：`web/client/stream/TraceTree.jsx`、`web/client/stream/ExecutionFeed.jsx`、`web/client/theme/verbose.css`
- 改动：
  - 推流运行中（`isRunning`）保持完整 Span 树实时展开；**一旦该轮完成（`status === 'done'`），最新一轮也默认自动收折为单行高信噪比中文战报**，点击随时展开全部 9 行工程树；
  - 折叠态战报用真实数据翻译核心价值（仅展示有真实数据的段，不编造数字）：
    - 例：`🛡️ 隔离 157 份 · 📄 精读 1/34 篇 · ⚡ 候选省 62% 上下文 · ✓ 1 溯源 · 6.49s ▾`
    - 省上下文比例计算口径：从该轮最后一次 `preview_scan` 的 `docs` 真实计算 `1 - sum(shownChars) / sum(totalChars)`（仅当存在 `truncated` 文档且 `totalChars > shownChars` 时展示，100% 真实零水分）；
    - 精读数来自 `page_in_fetch` 展开数 / `mount_knowledge` 挂载数；隔离数来自 `blockedSummary`。

### A.3 Page-In 文档 X 光条（复用 `preview_scan` 真实数据）
- 文件：`web/client/stream/TraceTree.jsx`、`web/client/theme/verbose.css`
- 改动：
  - **仅当该轮存在 `truncated` 截断预览或 `page_in` 精读文档时**，在折叠后的价值战报下方渲染一条极紧凑的水平「文档阅读深度条」（单行或紧凑胶囊组，高度 <= 36px，不喧宾夺主）：
    - 按命中的候选文档列出紧凑切片条：未全量展开的显示浅蓝截断比例（如 `800/3.2k`），触发 `page_in` 的高亮紫标 `PAGE-IN 全文` + 命中的风险触发词；
    - 点击任意文档切片直接触发 `onSelectDoc`（带 `triggers` 或 `tail: true`）在右栏抽屉精准定位到命中处或尾部拍板段。

### A.4 顶栏「时间旅行快捷锚点」
- 文件：`web/client/App.jsx`、`web/client/theme/verbose.css`
- 改动：
  - 基于当前 `live.repoTree` 中当前项目（及 `base/`）真实文档的 `valid_from` / `valid_to` 动态提炼最多 3 个代表时间锚点（仅当存在早于今日的旧版/过期文档或晚于今日的待生效文档时才显示，绝不硬编码日期）：
    - 例：`旧规 (10-15)`、`现行 (今日)`、`待生效 (12-15)`（以极紧凑胶囊附在日期选择器旁，或做成点击日期旁小时钟图标弹出的原生 Popover，不让顶栏拥挤）；
    - 点击即切换 `asOf`，实时联动右栏文档树 `生效 / 已替代 / 待生效` 状态变化。

### Phase A 验收标准
- `npm run build` 通过，既有 55 项测试全绿；
- 截图实测：
  1. `GitCiPane` 说明文字正常行内折行，缺口卡片无压线；
  2. 问答完成后 Trace 自动收折为中文价值战报（含真实隔离数与省上下文比例），点击可展开全部 9 行，触发截断/Page-In 时下方出现紧凑 X 光条且点击直达定位；
  3. 顶栏时间锚点简洁不拥挤，一键切换后右栏文档状态实时变化。

---

## Phase B：知识库 PR 治理闭环（冲突对峙卡 + 提 PR 给管理者 + 裁决台 + 复问变绿）

> **建议模型**：仅用 **1 个 `6.2 Astra`**（涉及后端接口小幅扩展 + 前后端 PR 状态流转与权限边界，严禁多开 Astra）。

### B.1 后端最小增量（保持向后兼容，不破坏既有 55 项测试）
- 文件：`web/operations.mjs`、`web/server.mjs`、`web/engine.mjs`
- 改动：
  - `POST /api/workspaces/:id/knowledge-changes` 支持可选字段 `asDraft: true`（即使当前成员是维护者/知识负责人，传 `asDraft: true` 时也先走草案分支 `pr/kb-draft-*` 进入待审 PR 列表；不传时完全保持既有行为）；
  - 创建草案时顺带记录并由 `GET /documents`（及 `buildRepoTree` 统计）透出轻量展示字段：`createdBy`（提交人姓名）、`kind`（`'conflict' | 'revision' | 'pushback'`）、`note`（提交附言/倾向）、`conflictDocIds`（冲突原文档 ID 列表），并附带 `supersedesDocs` 摘要（`id / title / owner / valid_from`）；
  - 新增 `POST /api/workspaces/:id/drafts/:draftId/reject`（权限要求同发布草案：`actor.includeTeam && draftVisible`）：将草案状态置为 `'rejected'`、清理对应 `pr/kb-draft-*` 分支（若仍存在）、广播 `repo.mutated`（`reason: 'draft_rejected'`）。

### B.2 提问者侧：冲突双栏对峙卡 + 一键向管理者提 PR
- 文件：`web/client/stream/AnswerBlock.jsx`、`web/client/stream/ExecutionFeed.jsx`、`web/client/theme/verbose.css`
- 改动：
  - 当 `trace.state === 'CONFLICT'` 且 `citations.length >= 2` 时：
    - 从当前 `repoTree` 或已加载文档元信息中匹配冲突双方文档，在回答下方渲染极简左右对峙卡（展示双方的文档标题、Owner、生效日期与点击查看原文入口）；
    - 将原本把用户直接扔进 7 字段表单的按钮升级为 **「向管理者提冲突裁决 PR」**：点击在卡片内展开超轻提交区（三选一倾向：`倾向采纳 A` / `倾向采纳 B` / `交由管理者裁决` + 可选一句话业务场景说明），点击提交自动创建 `asDraft: true` 草案 PR（自动把冲突**双方**写入 `supersedes: [docA, docB]`、继承 `rule_key`，无需手写 Markdown）！
    - 提交成功后就地显示绿色回执「已提交 PR 给管理者（原 Owner + 维护者），等待裁决」，同时提供「查看待审 PR」跳转。

### B.3 管理者侧：待审 PR 红点 + 三选一裁决台 + 复制 @Owner 裁决单 + 闭环复问
- 文件：`web/client/App.jsx`、`web/client/inspector/PrReviewPane.jsx`（新增轻量单组件）、`web/client/stream/AnswerBlock.jsx`、`web/client/theme/verbose.css`
- 改动：
  - **顶栏 & Tab 提醒**：利用后端已算好的 `live.repoTree.logs.draftsCount`，在顶栏与右栏展示醒目的 `待审 PR (N)` 徽标（`draftsCount > 0` 时顶栏浮现紧凑入口，点开直达 PR 裁决台）。
  - **裁决台（`PrReviewPane.jsx`）**：集中列出所有 `status === 'draft'` 的待审 PR（冲突裁决 PR、成员修订草案、`PUSHBACK` 异议草案），每张卡片展示：类型标签、标题、提交人、涉及原文档及 Owner、附言；
    - 管理者操作：
      1. 冲突类 PR 提供快捷预填：**「采纳 A」/「采纳 B」/「融合修订」**（自动载入目标正文并确保 `supersedes` 包含双方文档和 `rule_key`，切入就地编辑器微调或直接提交）→ 走真实 **「运行 Semantic CI 并合入」**；
      2. 普通/PUSHBACK 草案保留「核实并发布」；
      3. 提供 **「驳回」**（轻量内联二次确认，调用 `/drafts/:id/reject`）；
      4. 提供 **「复制 @Owner 裁决单」**（一键复制结构化 Markdown 审批摘要：含冲突双方、Owner、业务说明与当前工作区链接，1.5s 显示「已复制」）。
  - **闭环回响**：当某轮 `CONFLICT` 回答引用的文档在最新 `repoTree` 中已变为 `superseded`（说明冲突已被裁决合入），该轮回答下方自动出现绿色轻提示条 **「该冲突已裁决合入 · 复问验证」**，点击一键以相同问题重问，见证红 `CONFLICT` 变绿 `RESOLVED`！

### Phase B 验收标准
- `npm run build` 与既有 55 项测试全绿；
- 端到端实测完整闭环：
  1. 用普通成员（如周宁）问极光电商发货 SLA 冲突 → 出现左右对峙卡 → 零表单一键提冲突 PR 给管理者；
  2. 切维护者（林澈）→ 顶栏与右栏立现 `待审 PR (1)` → 打开裁决台可见双方 Owner 与提交人 → 测试「复制 @Owner 裁决单」、测试另建一笔草案走「驳回」生效、主冲突 PR 选「采纳 A / B」跑真实 CI 合入；
  3. 合入后原冲突轮出现「复问验证」横幅，点一下重问直接变成绿 `RESOLVED`！

---

## Phase C：四格扁平右栏瘦身 + 剥离演练卡进剧本浮层 + 睡眠晨报

> **建议模型**：`6.2 sol`（目标清晰，纯前端整理，无需 Astra；可单个 `6.2 sol` 或拆 2 个互不重叠的 `6.2 sol` 完成）。

### C.1 右栏重构为 4 个单层扁平 Tab（消除三级嵌套压迫感）
- 文件：`web/client/App.jsx`、`web/client/inspector/GitCiPane.jsx`、`web/client/theme/verbose.css`
- 改动：
  - 右栏统一为 4 个清爽单层 Tab：
    1. **`知识仓`**（原 `RepoTreePane`，带可见文档数）
    2. **`待审 PR`**（`PrReviewPane`，`draftsCount > 0` 时带琥珀徽标）
    3. **`进化与缺口`**（共振信号簇 + 夜间自进化引擎 + 知识缺口账本，`readySignals > 0` 紫标 / `openGaps > 0` 琥珀标）
    4. **`版本与对照`**（顶部简洁分段：`提交与 Diff` | `实时 CI 流` | `双流对照 Arena`，默认直达版本提交与双流对照入口，保留宽屏 Arena 能力）
  - 彻底清理原 `Git & CI` 中与 `待审 PR` 重复渲染的草案列表块，做到单一职责零重复。

### C.2 剥离硬编码演练卡 → 统一收纳进「验真剧本 ▾」浮层
- 文件：`web/client/inspector/GitCiPane.jsx`、`web/client/stream/ExecutionFeed.jsx`、`web/client/theme/verbose.css`
- 改动：
  - 移除 `GitCiPane` 进化页中突兀的「双人黑话共振实时演练」大卡片；
  - 将 4 个核心单步剧本 + 2 组端到端高光场景引导（「冲突裁决 PR 演练」「双人黑话共振 → 睡眠进化引导」，保留真实多成员交互步骤与快捷入口）按清晰分组收纳进左栏会话条现有的「验真剧本 ▾」原生 Popover 中——平时界面像成品 SaaS 一样干净克制，演示时一处直达全部亮点。

### C.3 睡眠进化「晨报式战报卡」
- 文件：`web/client/inspector/GitCiPane.jsx`、`web/client/theme/verbose.css`
- 改动：
  - 当睡眠运行（`runKind === 'sleep'`）完成（`status === 'done'`）时，在原始步骤树上方呈现一张清爽的 **「本次睡眠进化战报」** 摘要卡：
    - 提炼本次产出的阶段摘要（新增别名/策略更新/回归题变化 + 4 项 CI 门禁指标：`净修复 / 0 退化 / 0 泄露 / Token 倍率`，全部复用已有 `stages` 与 `summary` 真实字段）；
    - 底部配快捷按钮：**「查看 Git Diff」** 与 **「前往版本对照」**（有对应 `changeId` 时），并把详细步骤流收敛为可展开的次级区域。

### Phase C 验收标准
- `npm run build` 与既有 55 项测试全绿；
- 浅/深色 + 窄屏截图完整走查：右栏 4 个单层 Tab 清晰清爽、无嵌套拥挤；「进化与缺口」页干净无硬编码大演示卡；「验真剧本 ▾」浮层收纳完整可用；睡眠战报与宽屏 Compare 均工作正常；全量 diff 无测试文件新增、无多余防御性代码。
