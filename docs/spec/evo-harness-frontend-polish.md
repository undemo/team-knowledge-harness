# EvoHarness Verbose Console 前端优化 Spec（按 Phase 拆分）

- 分支：`codex/evo-harness-frontend`（基于 `4b7ef5e`）
- 编写与验收：前端优化总监
- 实施：执行者
- 原则：**架构简洁、代码优雅、真实有效、能复用就复用；不写测试代码，不写冗余的防御性代码，不新增第三方 npm 依赖。**

---

## 全局代码红线（所有 Phase 必须遵守）

1. **禁止写测试代码**：不新增、不修改测试文件。
2. **禁止防御性冗余代码**：不要为“假设数据异常/环境崩坏”堆砌层层兜底、空值守卫或过度 `try/catch`；信任既有前后端数据结构，保持代码直白简洁。
3. **禁止过度抽象与新增依赖**：复用现有 `react`、`lucide-react`、`react-markdown`、`remark-gfm`、`@radix-ui/react-dialog` 和 `verbose.css` 语义色变量（`--sig-fact` / `--sig-evolve` / `--sig-guard` / `--sig-danger` / `--sig-hit`）。
4. **Git 提交规范**：在当前分支 `codex/evo-harness-frontend` 提交本地 commit；每个 Phase 在关键步骤与完成时分别 commit；仅 `git add` 本次改动的相关文件，**不要提交仓库内原本未跟踪的 `docs/experiments/`、`docs/submission/` 等无关文件**。

---

## Phase 1：硬伤修复与右栏 Repo Tree 信息架构降噪

> 目标：修掉截图肉眼可见的布局裁切、成员切换整页卸载、4 处前后端数据/状态错配，并把右栏从“绿框英文 Slug 墙”升级为高信噪比的双轨态势树。

### 1.1 修复右栏宽度溢出裁切
- 文件：`web/client/App.jsx`、`web/client/theme/verbose.css`
- 改动：
  - `App.jsx` 左栏改为 `style={{ flex: inspectorOpen ? \`0 0 \${splitRatio}%\` : '1 1 100%' }}`，右栏移除 `style={{ width: \`\${100 - splitRatio}%\` }}`；
  - `verbose.css` 中 `.vb-right-pane` 设 `flex: 1; min-width: 320px;`，`.vb-tree-scroll` 增加 `scrollbar-gutter: stable;`，`.vb-tree-count` 增加 `flex-shrink: 0;`。

### 1.2 移除成员切换导致的整页卸载
- 文件：`web/client/App.jsx`
- 改动：
  - `<Workbench key={workspace.id} ... />`（从 `key` 中移除 `workspace.member.id`）；
  - 监听 `workspace.member.id` 变化（首次挂载不触发）：保留 `project`、`asOf`、`inspectorTab`、`gitSubView`、`splitRatio`、`inspectorOpen`，仅清空 `newSessions`、重置 `selectedFile` 为 `null`、将 `activeSessionId` 同步到新成员的 `workspace.sessions[0]?.id ?? null`；
  - 成员切换后在顶栏或工作台顶部显示一条 2.5 秒自动消失的轻量确认提示（如 `已切换至 许安 · finance，仓库已重挂载`），用简单 `useState + setTimeout` 实现，不引入全局 toast 系统。

### 1.3 修复 4 处前后端错配与交互细节
- 文件：`web/client/stream/TraceTree.jsx`、`web/client/inspector/GitCiPane.jsx`、`web/client/App.jsx`
- 改动：
  - **`ledger_write` 空白行**：`TraceTree.jsx` `summarizeSpan` 中改读后端真实字段 `r.traceId` 和 `r.gapTracked`（`src/awake.mjs` 返回 `{ traceId, gapTracked }`），显示 `traces.jsonl✓${r.gapTracked ? ' · gaps.json✓' : ''}`。
  - **共振状态映射**：`GitCiPane.jsx` 中将 `g.status === 'ready'` 改为 `g.status === 'eligible'`；将状态英文映射为简洁中文（`eligible: '已达标'`, `accumulating: '累积中'`, `used: '已演化'`, `pending_verification: '待核实'`），达标时使用 `vb-badge--fact` 绿标。
  - **「原始载荷」无反馈**：`TraceTree.jsx` 点击「原始载荷」切入 `rawMode = true` 时，若当前没有任何 span 展开，自动将全部 spans 展开，切回标准视图时恢复折叠态。
  - **缺口徽标语义色**：`App.jsx` 右栏 `Git & CI` Tab 徽标在 `readySignals > 0` 时用 `vb-badge--evolve`，仅 `openGaps > 0` 时用 `vb-badge--guard`。

### 1.4 右栏 Repo Tree 去绿标噪音 + 中文标题 + 顶部挂载态势栏 + 当前项目置顶
- 文件：`web/client/inspector/RepoTreePane.jsx`、`web/client/theme/verbose.css`
- 改动：
  - **顶部固定「挂载态势栏（Mount Scope Strip）」**：放在搜索栏正下方，常驻展示当前作用域挂载状态：
    - 当存在被物理隔离的 `restrictedOverlays` 或 `draftCount` 且无已解锁 overlay 时，紧凑展示：`已挂载 N 份 · 🔒 finance ×11 隔离 · 🔒 draft ×10`；
    - 当 `repoTree.kb.overlays.length > 0`（如切到财务身份）时，以绿态醒目展示 `🔓 overlays/finance ×11 已解锁`（同时保留 draft 隔离计数）。
  - **作用域筛选与当前项目置顶**：
    - 在态势栏或工具条右侧提供一键切换：`当前作用域`（仅显示 `base/` + 当前选中 `project` + 已解锁 `overlays/`） / `全部可见`；
    - 渲染 `projects` 时将与当前 `project` 匹配的目录自动排在最前，并给目录行微高亮。
  - **中文标题主显 + 标题/ID 切换**：
    - 文档行默认主显中文 `doc.title`，右侧用 muted 等宽显示紧凑字数（如 `3.1k`，基于 `doc.chars`）；
    - 在工具条加一个轻巧的 `ID` / `标题` 切换按钮，方便工程核对文档 ID。
  - **去掉满屏 `[生效]` 绿框**：
    - `active` 状态改用 6px 柔绿圆点（`.vb-state-dot`）静默表示，不再渲染绿色边框胶囊；
    - 仅异常态（`expired` 红、`scheduled` 紫、`superseded` 灰+标题轻删除线与降不透明度）和实时脉冲（`HIT #N`、`PAGE-IN FULL`、`~M`、`↺ REVERT`）显示徽标。

### Phase 1 验收标准（总监自检）
- `npm run build` 成功无报错；
- 代码审阅：改动克制、无多余防御性逻辑、无测试代码；
- 真实页面渲染检查：
  1. 右栏 `190/200` 与项目计数无裁切；
  2. 切换成员身份后，当前项目、右栏 Tab 与演练卡片保持不丢，且出现轻量重挂载提示；
  3. Repo Tree 首屏可见挂载态势栏、当前项目置顶、中文标题清晰、无满屏绿框噪音；
  4. `ledger_write`、`eligible` 绿标、「原始载荷」点击展开、缺口徽标琥珀色全部准确。

---

## Phase 2：视觉质感跃迁、顶栏减法与执行流/权限墙重构

> 目标：摆脱“1px 灰框套框”的工程原型感，做出 Linear / Vercel 级别的清晰主次层级，并让 TraceTree 与权限墙 GAP 体验真正顺手。

### 2.1 顶栏减法 + 统一控件质感 + 消除图标撞车
- 文件：`web/client/App.jsx`、`web/client/stream/ExecutionFeed.jsx`、`web/client/theme/verbose.css`
- 改动：
  - **收敛重复导航**：移除顶栏常驻「对照」按钮；顶栏「睡眠进化」仅在 `readySignals > 0` 时作为高优先级胶囊浮现（显示 `睡眠进化就绪 (N)`），图标改用 `Sparkles`（彻底区分主题切换的 `Moon` / `Sun`）。
  - **收敛 SSE 状态胶囊**：正常 `live` 时删除 `SSE LIVE` 文字，将 6px 呼吸绿点直接嵌进 `main@xxxxxxx` 胶囊左侧（`title="实时总线已连接 · main@..."`）；仅 `reconnecting` / `connecting` 时显示紧凑状态提示。
  - **统一自定义下拉样式 + 精致身份菜单**：
    - 用一套轻量 CSS `.vb-select-wrap`（`appearance: none` + 右侧 `ChevronDown`）统一项目选择、左栏会话选择等原生 `<select>`；
    - 顶栏「身份」改为精致的自定义弹出菜单（点击胶囊展开模拟成员列表，底部以细分割线放置「成员管理与邀请」入口，点击打开原 `WorkspaceDialog`），干掉原先挤撞在一起的 `▾ 👤`。

### 2.2 浅色模式微层深、主 CTA 权重、字体加载与样式补齐
- 文件：`web/client/index.html`、`web/client/theme/verbose.css`、`web/client/stream/ExecutionFeed.jsx`、`web/client/inspector/RepoTreePane.jsx`、`web/client/inspector/GitCiPane.jsx`、`web/client/inspector/ComparePane.jsx`
- 改动：
  - **Web 字体**：`index.html` 引入 `Inter` 与 `JetBrains Mono`（`display=swap`），保持系统字体优雅回退。
  - **浅色模式微层深**：在 `[data-theme='light']` 下为 `.vb-trace`、`.vb-composer`、`.vb-section-card`、`.workspace-dialog` 补克制的 `box-shadow: 0 1px 2px rgba(15, 23, 42, 0.045)`。
  - **Primary CTA 实心主色**：新增 `.vb-btn-primary`（实心 `var(--sig-evolve)` 背景 + 白字，hover 微提亮，disabled 清晰可辨），应用于：发送、创建 PR 并运行实时 Semantic CI、运行睡眠周期、并行推流。
  - **样式与无障碍补齐**：补齐 `.ui-tag--blue`（供 `WorkspaceDialog.jsx` 模拟成员标签使用）；为按钮、输入框、下拉框补齐清晰的 `:focus-visible` 焦点环。

### 2.3 TraceTree 整卡折叠、耗时条与语义编码
- 文件：`web/client/stream/TraceTree.jsx`、`web/client/stream/ExecutionFeed.jsx`、`web/client/theme/verbose.css`
- 改动：
  - **整卡折叠与历史轮次自动收折**：给 TraceTree 增加折叠态（点击头部可一键展开/收折）；在 `ExecutionFeed` 中传入 `defaultCollapsed`（历史已完成轮次默认收折成单行摘要，如 `✓ 9 步 · 32 挂载 (161 隔离) · 2 LLM · 7,800 tok · 4.34s ▾`，最新一轮和进行中轮次保持展开）。
  - **视觉语义编码与耗时条**：
    - `mount_knowledge` 有物理隔离时用琥珀 `Shield` 图标；`citation_ground` 若 `state === 'GAP'` 用琥珀图标、`CONFLICT` 用红图标；
    - 耗时 `0ms` 展示为 `<1ms`；
    - `llm` span 右侧增加微型相对耗时条（按该 span 耗时占总耗时比例渲染，一眼看出本地毫秒级检索与 LLM 耗时差异）。
  - **清理 `fts5_search` 摘要噪音**：摘要行隐藏碎裂的 CJK 2-gram `terms:[...]`（放进展开详情），改为 `N 篇命中 · Top1: <中文标题>`。

### 2.4 结构化缺失前提 Callout + 权限墙感知 GAP CTA
- 文件：`web/client/stream/AnswerBlock.jsx`、`web/client/stream/ExecutionFeed.jsx`、`web/client/App.jsx`、`web/client/theme/verbose.css`
- 改动：
  - 将 `trace.missing_premise` 从裸露橙字改为结构化 Callout（左 2px `var(--sig-guard)` 色条 + 极浅暖底，独立成块）。
  - **权限墙感知**：向 `AnswerBlock` 传入当前轮隔离信息（来自 `liveTrace` 的 `mount_knowledge` `blockedSummary.restrictedRole` 或 `repoTree.kb.blockedGroups.restrictedOverlays`）及成员切换能力；当 `trace.state === 'GAP'` 且存在 `restrictedRole > 0`（如未授权访问 `finance`）时：
    - 替换掉自相矛盾的「补充受权资料」按钮，改为清晰的权限墙提示条（`当前角色已物理隔离 ×11 份 finance 文档`）；
    - 若存在财务模拟成员可切换，提供一键「切换财务身份核验」按钮；否则提示「联系权限负责人核验」。

### Phase 2 验收标准（总监自检）
- `npm run build` 成功无报错；
- 浅色 + 深色模式视觉与交互复核：
  1. 顶栏简洁清爽，无重复导航、无双月亮图标、无原生丑箭头、身份菜单精致可用；
  2. 浅色模式卡片与输入框有克制层次感，Primary CTA 主次分明；
  3. 多轮对话时历史 Trace 自动折叠为单行摘要、可点击展开，耗时条与语义图标清晰，无碎裂 CJK 2-gram 污染摘要行；
  4. 权限拦截 GAP 不再引导建公开文档，而是精准提示物理隔离并提供切换财务身份核验。

---

## Phase 3：深度交互闭环与顺手度收尾

> 目标：补齐阅读编辑、双流对照、快捷指令、防误触与键盘流，让整套控制台达到日常顺手可用的完整产品度。

### 3.1 文档抽屉 Markdown 渲染 + 拖拽调高与一键最大化
- 文件：`web/client/inspector/RepoTreePane.jsx`、`web/client/theme/verbose.css`
- 改动：
  - Markdown 文档查看默认使用 `ReactMarkdown + remarkGfm` 排版渲染，抽屉头部加「渲染 / 源码」小切换按钮；
  - 抽屉顶部增加横向拖拽调高把手（支持在 28% ~ 88% 高度区间调整）以及一键「展开至整栏 / 还原」按钮（最大化时占满右栏内容区，方便填表单和写正文）。

### 3.2 Compare 宽屏 Arena + 结论摘要条 + generic 数值差异高亮
- 文件：`web/client/App.jsx`、`web/client/inspector/ComparePane.jsx`、`web/client/theme/verbose.css`
- 改动：
  - Compare 头部增加一键「宽屏 Arena」开关（开启时右栏临时扩展至 `70%` 宽，切换离开 Compare 或再次点击恢复原 `splitRatio`）；
  - 在双列对照上方增加一行紧凑的 **Diff 结论摘要栏**（如 `结论：GAP → RESOLVED · 引用：0 → 2 篇 · Token：+760`）；
  - `generic` 通用模型对照模式同样开启 `diffQuantities` 数值差异高亮。

### 3.3 顺手度微体验、防误触与快捷键
- 文件：`web/client/stream/ExecutionFeed.jsx`、`web/client/stream/AnswerBlock.jsx`、`web/client/inspector/GitCiPane.jsx`、`web/client/App.jsx`、`web/client/theme/verbose.css`
- 改动：
  - **斜杠命令交互化 + 自适应高度输入框**：底部 `/sleep` `/compare` `/publish` `/new` 改为可点击快捷芯片；输入框以 `/` 开头时弹出紧凑命令列表（支持点击或回车执行）；textarea 随内容自动调整高度（2~6 行）。
  - **`git revert` 内联二次确认**：`GitCiPane.jsx` 中点击「原子 git revert」不直接提交请求，改为展开内联确认 `确认回退？ [取消] [确认回退]`。
  - **回答区补全细节**：
    - 每轮 prompt meta 补角色标签（`项目 · role · as_of`）；
    - 回答底栏增加「复制正文」按钮（复制后 1.5s 显示「已复制」）；
    - `加入 CI 回归题` 失败时清晰提示错误状态（如 `写入失败，重试`）而非静默停住。
  - **验真剧本常驻入口 & 会话加载骨架**：
    - 左栏会话条（示例空间下）新增轻量「验真剧本 ▾」下拉菜单，随时一键运行 4 个高光场景；
    - `loadingSession` 切换加载时展示简洁加载提示，避免白屏闪动。
  - **控制台快捷键**：在 `App.jsx` 一个集中 `useEffect` 中支持 `⌘K / Ctrl+K`（展开右栏 Repo Tree 并聚焦搜索框）、`⌘] / Ctrl+]`（收展右栏）、`Esc`（关闭文件抽屉或弹出菜单）。

### Phase 3 验收标准（总监自检）
- `npm run build` 成功无报错；
- 实际页面完整走查：Markdown 抽屉可渲染/切源码/拖拽拉高/全屏；Compare 可宽屏切换且带结论摘要与数值高亮；斜杠命令可点可用；`git revert` 有内联二次确认；复制正文、验真剧本下拉、快捷键全部工作正常；
- 最终代码复盘：零新增测试文件、零防御性代码膨胀、git 提交记录清晰整洁。
