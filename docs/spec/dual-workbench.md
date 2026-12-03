# 知序：双面工作台（专注问答 + 按需治理台）Spec

- **仓库与分支**：`/Users/shiyunqi/Desktop/大生意`，分支 `codex/evo-harness-frontend`，基线 `808bd2f`
- **工作树约定**：4 份既有未追踪 `docs/` 文件保持原样，不暂存、不提交
- **设计参考**（前端优化总监 V2 纯前端版）：
  - 可交互原型：`/Users/shiyunqi/Library/Application Support/orca/chat-scratch/e39573706bbd8f3244cfb794823920e0/dual-workbench-v2-pure-fe.html`
  - 三态高保真图：`/Users/shiyunqi/.gemini/antigravity-cli/brain/2329b3f2-ddf1-4d82-b9f3-28a3962dd5b4/scratch/v2-pure-0{1-home,2-cite,3-gov}.png`
- **边界**：只改前端（`web/client/`），后端代码和接口一概不动，不加依赖。不新增任何后端没有的能力，比如拍板卡、主动通知。

---

## 一、目标

进入页面时只看到一个安静的问答页。治理能力（知识仓、待审 PR、进化与缺口、版本与对照）一个都不删，只是默认收起来，需要时一键展开。

## 二、现状与已完成部分

- **右栏默认展开**：`App.jsx:197` 的 `inspectorOpen` 初值为 `true`。点角标时，`handleSelectDocFromStream` 会打开整个右栏，连同 4 个工程 Tab。
- **顶栏挤了 11 个控件**：品牌、工作区、`main@sha`、项目下拉、身份、日期及其锚点、待审 PR、待整理反馈、主题、右栏开关。
- **输入框底部有斜杠命令提示**：一排 `/sleep /compare /publish /new` 指令芯片，占位文字里也写了这几条命令。
- **空会话页的验真场景**是 4 张大卡片。
- **引用角标降噪（设计第 4 点）已在 `2c7f092` 完成**：`1·1` 编号、静默浅灰、悬停所在段落或表格行变亮、点开后实心绿、不换行。本 spec 只确认它在新的阅读抽屉里同样生效，不重复开发。

## 三、核心设计：三种状态只靠一个布尔值

把 `inspectorOpen` 重命名为 `governanceOpen`，初值改为 `window.location.hash === '#review'`，其余情况默认收起。三种状态全部由现有状态推导出来，**不新增任何状态**：

| 状态 | 条件 | 右侧显示 |
| --- | --- | --- |
| 专注问答 | `!governanceOpen && !selectedFile` | 无，问答页居中 |
| 原文阅读 | `!governanceOpen && selectedFile` | 纯净阅读抽屉 |
| 治理台 | `governanceOpen` | 现有右栏全部 4 个 Tab，原样保留 |

- **点角标**：`handleSelectDocFromStream` 不再强行打开右栏，只设置 `selectedFile`。在专注态下点角标，自然进入阅读态；治理台已展开时，仍像现在一样在知识仓 Tab 里打开。
- **其他入口照旧打开治理台**：打开待审、打开编辑器、运行进化、查看变更、效果对照、`Ctrl+K`，以及以下按钮仍调用原来的函数，只是把 `setInspectorOpen(true)` 换成 `setGovernanceOpen(true)`：
  - 「待整理反馈」
  - 「打开待审 PR」
  - 「在此版本对照」
- **收起治理台**：同时执行 `setSelectedFile(null)`，回到专注态，不会再落到阅读态。
- **角标锁定的条件**：`activeCite` 改为 `(!governanceOpen || inspectorTab === 'repo') ? selectedFile?.cite : undefined`。阅读态下也能看到实心绿的锁定效果。

## 四、Phase 1：专注态与纯净阅读抽屉

### 改动

**`App.jsx`**：

1. 按第三节完成重命名、推导三种状态、修改 `handleSelectDocFromStream` 和 `activeCite`。
2. **阅读态右栏**：渲染一个 `<aside className="vb-right-pane vb-reader-pane">`，里面仅放现有的 `RepoTreePane`，加一个新 prop `reader`，同时传入已有的 `selectedFile` 和 `onSelectFile`。不渲染 Tab 栏，也不渲染拖拽分隔条。
3. **`Esc`**：现有 `repoPaneRef.current?.closeDrawer()` 会把 `selectedFile` 置空，自动回到专注态，不需要改。

**`RepoTreePane.jsx`**，`reader` 为真时：

1. 不渲染文件树（`vb-repo-content`）和抽屉的高度拖柄，抽屉固定为 100% 高。复用现有 `drawerExpanded` 的分支，不另写布局。
2. 抽屉头部隐藏「修订此文档」，因为修订属于治理操作。保留「渲染 / 源码」切换。
3. 抽屉头部原有的关闭按钮保留为「× 关闭」，左边新增一个「在治理台打开」按钮，点击时调用新 prop `onOpenGovernance`。App 收到后执行 `setGovernanceOpen(true); setInspectorTab('repo')`，此时 `selectedFile` 保持不变，治理台里会接着显示同一篇文档和同一处高亮。
4. 定位滚动、马克笔高亮（`passage.js`）、历史版本读取等逻辑全部不动。

**`verbose.css`**：

- `.vb-reader-pane` 宽度用现有的 `--vb-split-ratio` 剩余部分；不显示分隔条时，用固定的 `min(44%, 560px)`。
- 960px 以下沿用现有的纵向堆叠规则：抽屉从下方出现，占屏幕 60% 高。

### 验收

1. 首次进入时没有右栏，问答页居中，浅色和深色主题各截一张图。
2. 点任一角标：右侧只滑出纯净阅读抽屉，没有 4 个 Tab，也没有修订按钮；文档定位和马克笔高亮正确；角标变成实心绿。
3. 依次点另一个角标、按 `Esc`、点「× 关闭」：行为分别是切换高亮、关闭、关闭。关闭后回到专注态。
4. 点「在治理台打开」：右栏展开，显示 4 个 Tab，知识仓 Tab 里是同一篇文档和同一处高亮。
5. `#review` 链接直接进入治理台的待审 Tab。
6. 回答里的「查看待审 PR」「在此版本对照」「打开进化与缺口」等按钮仍然打开治理台对应的 Tab。
7. 390px 窄屏下，阅读抽屉从下方出现，能关闭，正文不被遮挡。

### Commit

`feat(ui): default to focus mode with a plain citation reader`

---

## 五、Phase 2：顶栏精简与控件收拢

### 改动

**顶栏（`App.jsx`）只保留以下控件**：

- 左侧：品牌、工作区下拉。
- 右侧：身份胶囊（现有 `MemberMenu` 原样搬过来）、浅深色切换、「治理台」开关按钮。

**「治理台」按钮**：

- 文字为「治理台」，带现有图标。
- 有待审草案或待整理反馈时，在按钮右上角显示数字小标，数字为 `draftsCount + readySignals`。
- 治理台展开时，按钮文字变为「收起治理台」。
- `Ctrl+]` 照旧可以切换。

**从顶栏移走的控件**：

| 控件 | 去向 |
| --- | --- |
| `main@sha` 胶囊、连接状态 | 移到治理台 Tab 栏右端，样式和点击行为不变。连接中、重连中的提示同样移到那里 |
| 「待审 PR N」「待整理反馈 (N)」两个按钮 | 删除。对应数字已经显示在治理台按钮的小标和 Tab 计数上（`tabCounts`），点进去就到 |
| 项目下拉、日期及历史锚点 | 移到输入框左下角，做成两颗微胶囊，见下 |

**输入框（`ExecutionFeed.jsx`）**：

1. `vb-composer-bar` 左侧原本的指令芯片换成两颗微胶囊：
   - 项目胶囊：显示 `星火增长` 或 `自动识别`，内部就是现有的项目 `<Select>`。
   - 日期胶囊：显示日期，内部就是现有的 `DateScopeControl`。
   - 实现方式：把 `DateScopeControl` 从 `App.jsx` 移到 `ui.jsx` 导出，以便复用。`ExecutionFeed` 已经拿到 `project`、`asOf`、`onProjectChange`、`onDateChange`，只需从 App 再传 `workspace.projects`（已有）和 `dateAnchors`。
2. 删除指令芯片，占位文字改成「问一个问题…」。**输入斜杠命令仍然有效**：`matchingCommands` 弹出的菜单保留，只是不再常驻提示。
3. 空会话页的 4 张验真场景卡改成 4 枚单行轻芯片，芯片文字为 `scenario.title`，`title` 提示里放完整问题。点击行为不变，仍调用 `runScenario`。标题区的说明文字缩成一行。
4. 会话栏（会话切换、「+ 新会话」、场景菜单、模型标签）保持现状。设计稿里顶栏的「+ 新对话」和会话栏里已有的「+ 新会话」重复，所以不在顶栏重复放置。

**`verbose.css`**：

- 新增两颗胶囊的样式：高 22px，用 `var(--ink-muted)` 灰字，悬停时显示 `var(--border-hairline)` 描边。
- 新增 `.vb-scenario-chips`，删除不再使用的 `.vb-scenario-card` 样式。
- 600px 以下：顶栏不换行；两颗胶囊和发送按钮保持在同一行。

### 验收

1. 顶栏只剩 5 个控件，浅色和深色主题各截一张图。有待审草案时，治理台按钮显示数字。
2. 在输入框胶囊里切换项目和日期（包括历史锚点）：后续提问使用新的作用域，效果与原顶栏控件完全一致。
3. 输入 `/sleep`、`/compare`、`/publish`、`/new`：菜单照常弹出，命令照常执行。
4. 空会话页的 4 枚芯片都能触发对应的验真场景。
5. 治理台 Tab 栏右端能看到 `main@sha`，点击后进入变更记录。
6. 390px 窄屏下顶栏不溢出，输入框一行能放下两颗胶囊和发送按钮。
7. `npm run build`、`npm test`（59 项）和 `git diff --check` 全部通过。

### Commit

`feat(ui): slim top bar and move scope controls into the composer`

---

## 六、完成后

- 两个 Phase 都完成后，更新 `4173`，保留现有工作区和会话数据。
- 人工验收脚本：
  1. 打开首页，应看到安静的问答页。
  2. 点一个验真芯片发起提问。
  3. 点回答里的角标，右侧出现纯净阅读抽屉，原文高亮。
  4. 点「在治理台打开」，看到 4 个 Tab 和版本泳道图。
  5. 点「收起治理台」，回到问答页。
  6. 在输入框胶囊里切换项目和日期，再问一次，确认作用域生效。

## 七、不在本次范围

- 后端改动、主动通知、拍板卡。
- 会话栏改版。
- 治理台内部 4 个 Tab 的改版。
