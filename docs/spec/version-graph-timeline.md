# 知序（EvoHarness）版本记录可视化泳道图与可收起抽屉改造 Spec（V3 定稿）

- **目标仓库与分支**：`/Users/shiyunqi/Desktop/大生意`，分支 `codex/evo-harness-frontend`
- **基线备份 Commit**：`e3d7ac8`（开工前保持工作树干净，4 份既有未追踪 `docs/` 文件保持原样不暂存、不提交）
- **视觉定稿参考**：
  - V3 全览态 2× 参考图：`/Users/shiyunqi/.gemini/antigravity-cli/brain/2329b3f2-ddf1-4d82-b9f3-28a3962dd5b4/scratch/zhixu-v3-swiss-rail-overview.png`
  - V3 聚焦与抽屉态 2× 参考图：`/Users/shiyunqi/.gemini/antigravity-cli/brain/2329b3f2-ddf1-4d82-b9f3-28a3962dd5b4/scratch/zhixu-v3-swiss-rail-drawer.png`
  - V3 像素级 SVG 交互原型：`/Users/shiyunqi/Library/Application Support/orca/chat-scratch/e39573706bbd8f3244cfb794823920e0/version-graph-prototype-v3.html`

---

## 一、核心目标与红线

### 解决的三大痛点
1. **可视化演进过程**：用真实 Git 拓扑驱动「精密正交地铁式多轨泳道图」，清晰呈现文档修订 / 规则整理「拉出侧分支 → 校验 → 合入主干」、校验拦截留在侧轨、待审草案分支与原子撤销。
2. **极简克制审美与低阅读成本**：彻底去掉 `星火增长::team · merged` 英文拼接与花花绿绿的多彩填充，采用中性白灰为主、低饱和莫兰迪细线与 5px 微型色点；将「类型」独立成列，表头分隔线支持拖动调宽，改动列采用等宽 `+N -M`。
3. **根治点开后下方关不掉**：默认全览态不强行展开底部详情；采用「底部可收起抽屉」，支持 **再点同行 / 点击右上角 `× 收起` / 按 `Esc`** 三重关闭，且 Diff 支持按文件折叠。

### 代码红线（全 Phase 严格遵守）
- **不新增测试代码**（只确保既有 `npm test` 56 项全绿，不额外膨胀测试）。
- **不新增第三方依赖**（SVG 泳道与表头列宽拖拽均用原生 React + SVG + Pointer/Mouse 事件精简实现）。
- **不写过度防御性冗余代码**（模块职责单一、复用现有 `reviewQueue.drafts`、`DiffBlock` 与权限裁剪逻辑）。
- **严守权限与角色隔离零泄露**（所有 `diffStats`、摘要与待审分支必须严格经过既有权限过滤，禁止裸 `git diff` 暴露财务/法务/跨项目信息）。
- **双主题完整适配**（同时保证 `[data-theme='light']` 与 `[data-theme='dark']` 清晰克制、节点隔离光环随 `var(--bg-surface)` 自适应）。

---

## 二、锁定数据契约（Phase 1 与 Phase 2 衔接接口）

Phase 1 与 Phase 2 文件边界完全互不重叠，可按此锁定契约并行开发并分两笔顺序合入提交：

### 1. `GET /api/workspaces/:id/changes`
返回结构保持向后兼容，顶层增加 `headSha`：
```json
{
  "headSha": "40-char main HEAD sha",
  "changes": [
    {
      "id": "strategy-f57b79b...",
      "title": "更新回答策略",
      "kind": "knowledge | strategy | verifier | revert",
      "scope": { "project": "星火增长", "role": "team" },
      "status": "merged | committed | blocked | rejected | reverted",
      "baseSha": "...",
      "proposalSha": "...",
      "mergeSha": "... | null",
      "branch": "pr/harness-... | pr/kb-... | null",
      "created_at": "ISO string",
      "revertedBy": "changeId | undefined",
      "targetId": "changeId | undefined",
      "canRevert": true,
      "author": "林澈 | 规则整理 | 系统校验 | 维护者",
      "diffStats": { "additions": 9, "deletions": 1 },
      "proposalSummary": "新增 1 个别名（灰盾） · 4 项门禁通过"
    }
  ]
}
```
- **权限裁剪口径**：`diffStats` 必须由 `readChange` 产出的权限安全 `diff` 统计新增/删除行（跳过 `diff --git` / `+++` / `---` / `@@` 头部）；若 `comparisonAvailable === false` 或不可读取，则 `diffStats` 为 `null`。
- **`author` 派生规则**（仅读现有字段，不新增存储结构）：
  - `knowledge`：优先 `change.document?.owner` → 若无则查 `job.userId` 对应 `displayMember(job.userId).name` → 兜底 `'知识维护'`；
  - `strategy`：`'规则整理'`；
  - `verifier`：若 `change.cases?.some(c => c.origin === 'verified')` 取 `displayMember(userId).name || '问答沉淀'`，否则 `'系统校验'`；
  - `revert`：`'维护者'`。
- **`proposalSummary` 派生规则**（供 2 行展开时的第 2 行「分支提案」展示简洁中文语义，不造假）：
  - `strategy`：有 `report.changed_files` 时汇总变更目标（如 `别名表 / 应答规则 / 检索策略`）+ 门禁结果（`status === 'merged'` 为 `门禁通过`，否则 `门禁未通过`）；
  - `knowledge`：优先结合项目名与校验结果（如 `status === 'merged'` 为 `${project || '通用'}文档修订（语义校验通过）`，`blocked` 为 `语义冲突拦截，未合入主干`）。

### 2. `GET /api/workspaces/:id/documents` 中 `drafts[]` 增补字段
在现有 `draft` 返回对象中向后兼容地增补：
- `baseSha: draft.baseSha ?? null`
- `proposalSha: draft.proposalSha ?? null`
- `branch: draft.branch ?? null`
- `scope: draft.scope ?? null`
- `diffStats`: 基于该可见草案文档正文行数估算 `{ additions, deletions: 0 }`（若已有 `baseSha`/`proposalSha` 且可读则取权限安全 diff 行数，零额外泄漏风险）。

---

## 三、Phase 1：后端轻量元数据扩展与 Diff 按文件折叠

### 修改文件范围（严格限定）
- `web/operations.mjs`
- `web/server.mjs`
- `web/client/inspector/DiffBlock.jsx`
- `web/client/theme/verbose.css`（仅 Diff 折叠头部 10–15 行局部样式，若与 Phase 2 并行则 CSS 统一归 Phase 2，Phase 1 不碰 `verbose.css`）

> **并行防冲突约定**：若 Phase 1 与 Phase 2 并行开两路 `6.2 sol`，`web/client/theme/verbose.css` **完全划归 Phase 2**，Phase 1 仅改 `web/operations.mjs`、`web/server.mjs`、`web/client/inspector/DiffBlock.jsx`。

### 实现要求
1. `web/operations.mjs` & `web/server.mjs`：
   - 实现极简 `countDiffStats(diffText)` 工具函数（约 10 行，统计 `+`/`-` 内容行，排除 `+++`/`---`）；
   - `listChanges` 为每条可见变更补齐 `branch`、`author`、`diffStats`、`proposalSummary`；`GET /changes` 返回 `{ changes, headSha: ws.store.head() }`；
   - `documents()` 为 `drafts[]` 补齐 `baseSha`、`proposalSha`、`branch`、`scope`、`diffStats`。
2. `web/client/inspector/DiffBlock.jsx`：
   - 为每个 `.vb-diff-file` 增加可点击的折叠头部（`button` 或可键盘触发的 `.vb-diff-head`），左侧显示 `▾ / ▸` + 文件名，右侧显示单文件 `+N -M` 与 `收起文件 / 展开文件` 轻提示；
   - 默认展开（当文件数 ≤ 2 全展开，> 2 时默认仅展开第 1 个文件），点击任意文件头即可单文件折叠/展开；
   - 保持对现有 `DiffBlock` 调用方（Compare / PR Review / GitCiPane）100% 兼容，不改 Props 签名。

### Phase 1 验收标准
- `npm test` 既有测试全绿（重点验证 `test/web-http.test.mjs` 成员权限隔离与 `/changes` 断言无回退）；
- `GET /changes` 返回真实 `headSha`、`branch`、`author`、`diffStats`、`proposalSummary`，且受限成员看不到任何越权统计；
- `DiffBlock` 支持单文件折叠/展开并显示准确的 `+N -M`；
- 独立本地 commit（例如 `feat(web): enrich changes metadata and add collapsible diff files`）。

---

## 四、Phase 2：V3 精密正交地铁式泳道图、可拖动表头与底部可收起抽屉

### 修改文件范围（严格限定）
- `web/client/inspector/VersionGraph.jsx`（新增，专注泳道拓扑与可拖拽表头表格，控制在 ~280–360 行内，精简优雅）
- `web/client/inspector/GitCiPane.jsx`
- `web/client/App.jsx`
- `web/client/theme/verbose.css`

### 1. 2 行合并展开与拓扑映射规则（`VersionGraph.jsx`）
按时间倒序将 `changes`（及开启「显示待审分支」时的可见 `drafts`）构建为展示行列表：
- **已合入的双父分支变更**（`['knowledge', 'strategy'].includes(c.kind) && c.mergeSha && c.proposalSha && c.mergeSha !== c.proposalSha`）：拆为 **2 行**，共享 `pairId = c.id`：
  1. **主干合入行（Lane 0）**：`typeLabel` = `文档更新` 或 `规则整理`，`nodeType` = `c.mergeSha === headSha ? 'head-merge' : 'merge'`，显示 `main` 轻标签（仅 HEAD 行），主标题 `合入文档更新：...` / `合入规则整理：...`（不重复拼接前缀），`sha` = `mergeSha.slice(0, 7)`；
  2. **侧轨提案行（Lane 1）**：`typeLabel` = `分支提案`，`nodeType` = `branch`，`isBranch: true`，次级灰阶标题前带 `↳` 与短分支标签（`pr/kb` 或 `pr/harness`），文案用 `c.proposalSummary || c.title`，`sha` = `proposalSha.slice(0, 7)`；
  - 拓扑连线：合入行向右 90° 倒角接入提案行，提案行沿 Lane 1 竖直向下 90° 倒角接回 `baseSha` 对应的主干行（若 `baseSha` 早于当前可见列表，则接至下方最近一条主干行或列表底端止于主干）。
- **未合入的拦截/拒绝变更**（`status === 'blocked' || status === 'rejected'` 且无 `mergeSha`）：**1 行侧轨虚线**（`typeLabel = '校验拦截'`，`nodeType = 'blocked'`，赤陶虚线向上分出，连接到其 `baseSha` 主干行）。
- **待审草案**（开关「显示待审分支」开启时显示，默认开启）：**1 行侧轨虚线**（`typeLabel = '待审草案'`，`nodeType = 'draft'`，暖灰琥珀虚线，显示 `pr/draft` 虚线标签与 `draft.title`，点击打开底部草案摘要抽屉）。
- **主干直提交**（`verifier` / `revert`）：**1 行主干（Lane 0）**，`verifier` 为极简石墨圆点（`校验题库`），`revert` 为赤陶双环（`撤销变更`）；若某条历史变更存在 `revertedBy`，在标题末尾追加克制的 `已撤销` 中性小标。
- **按类型筛选模式（`kindFilter !== ''`）**：泳道自动退化为干净的单轨垂直主线（Lane 0），绝不画断头悬空弧线。

### 2. V3 精密正交 SVG 泳道几何与视觉规范
- **统一覆盖层 `<svg>`**：铺在 `tbody` 左侧，行高严格固定 `ROW_H = 40px`，保证节点中心与每行文字垂直居中精确对齐（`cy = idx * 40 + 20`）。
- **紧凑平行轨**：`LANE_X = [18, 35, 52]`（17px 等距），`CORNER_R = 7` 精确圆角 `A 7 7`。当 2 轨跨过 1 轨时绘制 `4.5px` 的 `var(--bg-surface)` 白色/背景色立交桥遮罩，确保线条交叉清爽。
- **向上分叉曲线**：待审草案 / 校验拦截等未合入分支若紧贴父节点上方，采用平滑竖直向上分叉贝塞尔曲线，避免与向下合入的水平短段重合碰撞。
- **语义节点体系（统一带 `2px` `var(--bg-surface)` 隔离光环）**：
  - `head-merge`：微光晕（`rgba(79,70,229,0.11)` / 深色 `0.18`）+ 品牌靛蓝实心环 + 中心白孔；
  - `merge`：对应低饱和轨道色实心环 + 中心白孔（换乘站）；
  - `branch`：空心描边环（沿线站，视觉明显轻于主干）；
  - `commit`（校验题库）：`3.4px` 石墨实心小圆点；
  - `draft`：暖灰琥珀虚线描边环；
  - `blocked`：赤陶描边环 + 精细斜杠止符；
  - `revert`：赤陶描边环 + 中心实心小点。
- **悬停与选中路径聚焦**：鼠标悬停在任意 `pairId` 节点行（或当前已选中某对节点）时，整条对应的「合入 ↔ 提案 ↔ 基线」轨道与节点保持 100% 清晰（线宽由 `1.75` 微升至 `2.25`），其余无关轨道柔和退隐至 `opacity: 0.28`。

### 3. 7 列可拖动表头 + 独立「类型」列 + 克制配色
- **固定 7 列**：`分支 (66px)` | `类型 (102px)` | `演进过程与说明 (主伸缩列，默认 360px+)` | `来源 (74px)` | `改动 (72px, 右对齐)` | `时间 (72px, 右对齐)` | `版本 (72px, 右对齐)`。
- **可拖动列宽**：表头每列右侧均设 `1px` 细竖线分隔与 `8px` 拖拽热区（`cursor: col-resize`，悬停/拖拽时竖线亮起 `var(--sig-evolve)`）；拖拽在 `[min, max]` 区间内实时更新 CSS Grid 列宽，**双击分隔线复原该列默认宽度**；窄容器下通过表格内 `overflow-x: auto` 平滑横滑，不破坏外层布局。
- **独立「类型」列**：所有类型标签统一采用极简中性芯片（浅色 `#f5f6f8` / `#e8eaef` 细边 / `#334155` 字；深色 `var(--bg-elevated)` / `var(--border-hairline)`）+ 左侧 `5px` 低饱和语义圆点，**严禁彩色整行底色、严禁五颜六色填充胶囊**。
- **时间与改动列**：相对中文时间（`刚刚` / `N 分钟前` / `N 小时前` / `昨天` / `N 天前` / `MM-DD`，悬停 `title` 显示完整时间）；改动列用低饱和等宽 `+N -M`（0 值不显示，无 diffStats 显示 `—`）；表底在滚动离顶时提供轻巧 `↑ 回到最新` 按钮。
- **V3 配色 Token（浅 / 深色双适配）**：
  - 浅色：主干 `#334155`、HEAD 品牌靛蓝 `#4f46e5`、文档 `#2d7a73`、规则整理 `#635fc7`、校验题库 `#476f95`、待审 `#b07d3b`、拦截/撤销 `#b94a4e`、改动绿 `#1d7a46` / 红 `#b54549`。
  - 深色：主干 `#94a3b8`、HEAD `#818cf8`、文档 `#52b2a6`、规则整理 `#9d99ee`、校验题库 `#7aa6cf`、待审 `#d4a259`、拦截/撤销 `#de7a7e`、改动绿 `#4ade80` / 红 `#f87171`。

### 4. 默认全览 + 底部可收起抽屉 + 三重关闭（`GitCiPane.jsx` & `App.jsx`）
- **根治无法关闭 Bug**：
  - 删除 `GitCiPane.jsx` 中 `if (!selectedChangeId && list.length) onSelectChange(list[0].id);` 的强制自动选中逻辑，并从 `loadChangesAndEvo` 依赖中移除 `selectedChangeId`（防止置空触发重拉）。
  - 进入「变更记录」默认 `selectedChangeId = null`（全览态，列表不再被死锁在 `maxHeight: 220px`，给足舒适高度如 `min-height / max-height` 自适应；展开底部抽屉时列表自然收缩保留约 4–5 行可视区域）。
  - 外部跳转（如从晨报/信号/文件树点击「查看变更详情」调用 `onInspectChange(changeId)`）依然正常选中并展开对应底部抽屉。
- **三重关闭方式**：
  1. 再次点击当前已选中的记录行（含点击已选变更的配对分支/合入行）→ 切换收起关闭；
  2. 底部抽屉标题栏最右侧提供清晰独立的 **`× 收起`** 按钮（带竖线与主操作区分隔）；
  3. 抽屉展开时按 **`Esc`** 键立即关闭。
- **底部抽屉克制化升级**：
  - 顶栏单行紧凑：短 SHA 中性徽章 + 标题 + 项目与中文类型说明 | 右侧 `在此版本对照`、克制白底细描边 `撤销本次变更`、导出 JSON 图标、竖分隔线、**`× 收起`**。
  - 4 格门禁/影响域指标卡改为克制深色数字 + `6px` 小圆点状态提示。
  - 点击「待审草案」行时，底部抽屉展示草案摘要（所属项目、提交人、类型、关联冲突数、正文 Diff/预览）+ 主按钮 **`前往待审 PR 裁决`**（调用 `App.jsx` 传入的 `onOpenReview` 直接切至「待审 PR」标签）。

### Phase 2 验收标准
- 浅色、深色、390px 窄屏与展开抽屉 4 组真实浏览器截图验证：
  - 泳道几何为紧致 17px 正交平行轨 + 7px 90° 圆角 + 隔离光环节点，零杂线、零彩虹整行底色；
  - 独立「类型」列垂直对齐无截断省略号，表头分隔线可拖拽调整列宽并双击复原；
  - 每次已合入文档/规则整理变更准确呈 2 行配对，悬停/选中时整条分支路径聚焦高亮；
  - 默认进入为全览收起态；点击展开底部抽屉后，**再点同行 / 点 `× 收起` / 按 `Esc`** 三种方式均能彻底关闭恢复全览；
  - `DiffBlock` 单文件折叠/展开正常；点击待审草案可跳转「待审 PR」；
  - `npm run build`、`npm test`（56/56）与 `git diff --check` 全部通过；
  - 独立本地 commit（例如 `feat(ui): redesign version history with Swiss-rail graph and closable drawer`）。
