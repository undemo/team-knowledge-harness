# EvoHarness Verbose 动态交互工作台设计文档

> **文档状态**：Architecture & UI/UX & Protocol Spec（基于 `codex/evo-harness-frontend@12535d0`，配套 8 项目 200 份真实 Markdown 知识库 `web/sample-kb/`）  
> **核心目标**：彻底替换偏行政 FAQ 风格的多页后台 UI，构建一套 **Verbose 工程级、全链路真实 SSE 推流、实时映射双轨 Git 仓库状态变化** 的动态交互工作台。

---

## 一、设计原则与视觉转向

### 1.1 为什么重构：告别“黑盒问答 + 行政后台”
EvoHarness 的核心壁垒不在“大模型会聊天”，而在 **物理挂载隔离、渐进式按需 Page-In、双轨 Git（`kb/` + `harness/`）、群体隐式反馈共振、Semantic CI 门禁与单桶原子回退**。  
此前版本存在三个根本问题：
1. **黑盒等待**：`POST /turns` 同步阻塞等待多轮模型调用与反馈分类完成后才一次性返回 JSON，前端只能干等静态转圈，引擎内部的挂载拦截、BM25 检索、长文风险扫描、Page-In 展开完全不可见；
2. **伪实时与高跳转**：知识发布与睡眠周期靠前端 1.4s 定时轮询 `/runs/:id`，且被拆散在 4 个顶层导航页与 6 个子 Tab 中，一次“提问 → 修订 → CI 回归 → 对比 → 回退”需要跨页点击 12+ 次；
3. **视觉失焦**：飞书蓝网盘风格、3D 文件夹插画和彩色边框卡片把硬核系统稀释成了普通企业 FAQ。

### 1.2 Verbose 工程美学与四大硬约束
参考 **Claude Code / Codex Web / Vercel Live Build Logs / Linear + GitHub Check Runs** 的高信噪比设计语言，确立四条不可妥协的原则：

1. **100% 真实运行驱动（Zero Fake Progress）**：界面上的每一条工具调用、每一个毫秒耗时、每一段流式 Token、每一行 SQLite 命中得分、每一次文件树脉冲与 Git `HEAD` 跳号，**全部由 `src/` 后端内核真实执行时触发 SSE 事件推送**，严禁前端 `setTimeout` 模拟进度。
2. **高信噪比嵌套折叠树（Structured Verbosity）**：Verbose 不等于满屏堆垃圾日志。正在执行的当前步骤自动展开并实时滚动输出参数、片段、流式 Token 或 Diff；执行完毕自动折叠为单行精密摘要（`✓ fts5_search · 5 hits · 4ms`），点击随时展开查看原始入参/出参载荷。
3. **库态活体联动（Live Dual-Track Mirror）**：右侧常驻（可收起）真实的双轨文件树与 Git 视图——引擎每读一篇文档、每拦截一个受限目录、每建一个分支、每写一行 `aliases.json` / `ci-suite.json` / `gaps.json`，右侧瞬间高亮对应文件并可当场查看 Unified Diff。
4. **严格零越权脱敏（Invariant 1 & 3）**：Verbose 绝不等于泄露机密。任何 SSE 事件在出服务端前必须经过 `sanitizeEventForActor(event, actor)`：普通 `team` 成员**只能看到物理拦截的分类计数**（如 `finance ×11`、`draft ×10`），**绝不下发受限文档的文件名、ID、标题、正文或 Diff 上下文**。

---

## 二、视觉系统规范（冷峻精密控制台，拒绝五彩行政风）

采用 **高对比单色画布 + 1px 发丝线网格 + 严格等宽数字（`tabular-nums`）+ 仅 4 枚低饱和语义信号色**，默认提供 **深炭黑控制台（Dark Console，默认）** 与 **冷纸白实验台（Crisp Light）** 一键切换，彻底清除 3D 插画、重投影和装饰性 Emoji（统一采用 `1.5px` 细线 `lucide-react` 图标）。

| Design Token | Dark Console（默认） | Crisp Light | 唯一语义用途 |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#0B0D10` | `#F9FAFB` | 工作台主底色 |
| `--bg-surface` | `#111419` | `#FFFFFF` | 面板、代码与原文阅读面 |
| `--bg-elevated` | `#171B22` | `#F3F4F6` | 悬停态、折叠行展开底色 |
| `--border-hairline` | `#232833` | `#E5E7EB` | 全局 `1px` 分割线（零重阴影） |
| `--ink-primary` | `#ECEFF4` | `#111827` | 正文与标题 |
| `--ink-muted` | `#8B95A7` | `#6B7280` | 耗时、参数键、次要元信息 |
| `--sig-fact` | `#34D399` | `#059669` | Track A 生效、CI 通过、引用溯源、新增行 `+` |
| `--sig-evolve` | `#818CF8` | `#4F46E5` | Track B 进化、Page-In 展开、提案分支、睡眠流 |
| `--sig-guard` | `#FBBF24` | `#D97706` | 物理拦截锁标、`GAP` 缺口、`PUSHBACK` 隔离、`CLARIFY` |
| `--sig-danger` | `#F87171` | `#DC2626` | `CONFLICT` 冲突、CI 阻断、删除行 `-`、回退 |

- **字体栈**：
  - 界面与回答正文：`Inter, "PingFang SC", "Noto Sans CJK SC", sans-serif`（`14px`，行高 `1.65`）
  - 工具调用名、参数、路径、Git SHA、耗时、Token、Diff：`"JetBrains Mono", "IBM Plex Mono", ui-monospace, monospace`（`12px`，强制 `font-variant-numeric: tabular-nums`）

---

## 三、空间信息架构：一屏动态双栏（0 跨页迷路）

取消原 4 个独立侧边栏页面，收敛为 **1 个连贯的工作台**：顶部 44px 运行时状态条 + 左栏实时执行流 + 右栏活体仓库/CI/对照检视器（支持拖拽分栏比例与一键折叠）。

```text
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ [EvoHarness] [空间▾]  main@12535d0  ● SSE LIVE  │ 项目[星火增长▾] 身份[周宁·team▾] 日期[12-02] │ 🌙睡眠(2)  ⚖对照  ◐ │
├───────────────────────────────────────────────────┬──────────────────────────────────────┤
│                                                   │ [ Repo Tree ] [ Git & CI ] [ Diff ]  │
│  [左栏 58% · 实时执行流 & 对话画布]                 ├──────────────────────────────────────┤
│                                                   │  Filter: [搜索 200 份文件...]  179/200│
│  > 星火增长 Q4 端内营销弹窗每天最多弹几次？有没有例外？│  ▾ kb/                               │
│                                                   │    ▸ base/                     20 份 │
│  ┌─ Awake Execution Trace · tr_8f2a1c · 2.14s ──┐ │    ▾ projects/                       │
│  │ ✓ mount_knowledge    34 mounted · 166 blocked│ │      ▾ 星火增长/               10 份 │
│  │   └ 🛡 blocked: draft×10 finance×11 other×145 │ │        · spark-subsidy-v1   [已替代] │
│  │ ✓ fts5_search        5 hits · 3ms            │ │        · spark-subsidy-v2     [生效] │
│  │ ✓ preview_scan       800c · triggers:[审批,例外]│ │        · spark-subsidy-v3   [12-15] │
│  │ ✓ llm_pass_1         action=page_in · 482 tok│ │        ● spark-q4-review… [PAGE-IN]  │
│  │ ✓ page_in_fetch      1 doc · 3,138 chars     │ │        🔒 draft ×2        [物理隔离] │
│  │ ▸ llm_pass_2         streaming… 938 tok      │ │      ▸ 青云创作者/              8 份 │
│  │   {"action":"answer","state":"RESOLVED",…}   │ │      ▸ 极光电商/               23 份 │
│  └──────────────────────────────────────────────┘ │      ▸ 灵犀商业化/             20 份 │
│                                                   │      ▸ 本地团购 / 客服 / 出海 / AI    │
│  常规用户每日端内营销弹窗硬上限统一收紧为 **1 次/日**，│    🔒 overlays/finance/   11 份[物理拦截]│
│  仅连续 14 天及以上未活跃的沉默回流用户首日可例外弹  │  ▾ harness/                            │
│  **最多 2 次** [1]。                               │    · retrieval.json                    │
│                                                   │    · aliases.json             (0 条) │
│  [1] spark-q4-review-meeting-long  [⚖ 对照] [+]   │    · playbook.json            (1 条) │
│  ── 📡 异步信号分类：NEUTRAL (310ms) ──            │    · ci-suite.json           (12 题) │
│                                                   │  ▾ logs/                               │
│  ┌─────────────────────────────────────────────┐  │    · traces.jsonl  · signals.jsonl     │
│  │ 输入问题、纠偏、或 /compare /sleep …   [↵]   │  │    · gaps.json (0 open)                │
│  └─────────────────────────────────────────────┘  │  [+ 新建资料] [展开实时文件预览/修订]    │
└───────────────────────────────────────────────────┴──────────────────────────────────────┘
```

### 3.1 左栏（Live Execution Stream）核心交互
- **嵌套执行树（Execution Tree）**：
  - 每轮提问顶部自动挂载一张实时执行卡片，包含状态头（`trace_id`、总耗时实时计时器、累计 LLM 调用次数、累计 Token、Verbose 档位切换 `精简 / 完整原始载荷`）。
  - **自动展开/自动折叠策略**：当前 `status === 'running'` 的节点保持展开（例如 `fts5_search` 实时列出命中的 5 篇文档与 BM25 得分；`llm_pass_2` 实时流式展示模型生成的原始增量文本）；该节点收到 `tool.end` / `llm.end` 后 300ms 自动平滑收敛为单行摘要，避免界面被旧步骤拉长；用户随时可点击任意已完成行展开审阅完整 JSON 参数、命中片段、触发词列表或 Prompt 摘要。
- **双轨流式回答渲染**：
  - `llm` 节点内显示真实原始流式 JSON/决策载荷（满足深度技术审阅的 Verbose 爽感）；
  - 下方正文区同步通过**增量 JSON 字符串解析器**实时抽取 `"answer"` 字段，实现零卡顿逐字流式渲染，结束后由 `citation_ground` 事件替换为带可点击角标 `[1]` 的已验证正文。
- **异步信号实时浮现**：
  - 主回答输出完毕立即触发 `turn.done` 释放输入框，不阻塞下一轮输入；
  - 后台异步执行 `captureSignal` 并在原流尾追加 `signal.start → signal.captured`，在相邻两轮之间实时滑出细长状态行：
    - `REPAIR`：`● ○ 共振 1/2 · 提取别名 "灰盾" → "裂变防刷灰名单"`（达标 `2/2` 时顶栏 `🌙 睡眠` 按钮亮起靛紫角标）；
    - `PUSHBACK`：`🛡 事实异议已拦截 · 将在睡眠周期分流至 pr/kb-draft-*（不改写主库）`。
- **首屏冷启动**：仅保留干净输入框 + **4 条贴合 200 份语料的快捷验真命令条**（1. 长会纪要 Page-In 拍板；2. 跨项目 0-LLM 澄清；3. 财务机密物理拦截对比；4. 双口径规则冲突识别），点一下直接跑真 SSE 流程。

### 3.2 右栏（Live Repo / Git & CI / Compare Inspector）核心交互
右栏仅保留 **3 个固定工程视图**，并响应左栏 SSE 事件自动联动：

1. **`Repo Tree`（活体双轨文件树）**：
   - 真实映射 `kb/base/`、`kb/projects/<8项目>/`、`kb/overlays/finance/`、`harness/*.json`、`logs/*`。
   - **实时操作脉冲**：
     - 切换顶栏项目/角色/日期 → 立刻拉取 `/repo-tree`，文件树状态徽章（`active` / `superseded` / `scheduled` / `expired`）毫秒级刷新；普通成员切到 `许安·财务` 时，`overlays/finance/` 锁标立刻解开、展开全部 11 份财务机密文件！
     - 执行 `fts5_search` → 命中的 5 份文件旁亮起青色 `HIT #1..#5` 脉冲；
     - 执行 `page_in_fetch` → 被展开的长文档亮起靛紫色 `PAGE-IN FULL` 脉冲；
     - 知识发布 / Sleep 合入 / Revert → 变更的 `.md` 或 `harness/*.json` 文件亮起 `+A` / `~M` / `↺ REVERT` 标记，点击直接在该栏下半区弹出 **原文阅读 / 就地 Markdown 修订 / Unified Git Diff**。
2. **`Git & CI`（实时分支图 + 知识/睡眠流式 CI 终端）**：
   - 上半区：可视化双轨 Git 提交时间线（`main` 主干 + 提案分支合入曲线），支持按 `知识` / `回归题` / `策略` / `回退` 筛选，任意已合入节点支持一键 **`⚖ 在此版本对照`** 与 **`↺ 原子回退`**。
   - 下半区：当触发 **知识校验并发布** 或 **睡眠自进化周期** 时，自动切换为 **实时流式 CI Check Runs 视图**（类似 GitHub Actions Live Log）：
     - 实时显示 `git checkout -b pr/...` → `0-Token 静态 Lint` → `挂载 Diff` → `爆炸半径影响排序` → `逐题回归复测（一题一题实时打勾/标红，实时累加 Token 与耗时）` → `四项门禁指标卡片（净修复 / 历史退化 0 / 越权探针 0 / Token 倍率 ≤ 1.35×）` → `git merge --no-ff` 并展开本次真实 `git diff`！
3. **`Compare`（双 SSE 通道并行对照 Arena）**：
   - 从任意回答、变更节点或顶栏进入，输入一道新题，支持 **版本对比（`baseSha` vs `mergeSha`）** 与 **基线对比（通用模型 vs EvoHarness）**。
   - **两侧各自独立呈现精简版实时执行树 + 流式正文**（同一时刻肉眼看见左侧 `GAP / 截断漏结论` vs 右侧 `Page-In 命中 / 命中进化别名 RESOLVED`），底部并排显示数值差异高亮、Token 对比与引用原文一键检视。

---

## 四、真实 SSE 事件协议设计（Server-Sent Events）

### 4.1 端点矩阵（与现有 JSON API 完全共存，零破坏）

| 端点 | 方法与协议 | 用途与重连机制 |
| :--- | :--- | :--- |
| `/api/workspaces/:id/events` | `GET` (`text/event-stream`) | **工作区级持久事件总线**：推送 `repo.mutated`（`HEAD` 变化、变动文件列表、脱敏 Diff、最新 `gaps/signals` 计数）、`job.state` 与 15s `ping` 心跳；支持 `Last-Event-ID` 断线补发。 |
| `/api/workspaces/:id/turns/stream` | `POST` (`text/event-stream`) | **单轮问答全链路流**：实时推送从挂载、检索、预览、多轮 LLM Token、Page-In/补搜、引用落地到异步信号分类的完整事件流。 |
| `/api/workspaces/:id/runs/:runId/stream` | `GET` (`text/event-stream`) | **作业级实时流（Knowledge CI & Sleep RSI）**：先重放 SQLite 中该作业已持久化的全部历史事件，再无缝挂载实时流直至 `run.completed` / `run.failed`（刷新页面零丢失）。 |
| `/api/workspaces/:id/comparisons/stream` | `POST` (`text/event-stream`) | **双流并行对照**：在同一条 SSE 流中用 `side: "left" \| "right"` 复用推送两侧实时工具调用与回答流（`record: false`，绝不污染学习账本）。 |
| `/api/workspaces/:id/repo-tree` | `GET` (`application/json`) | 返回当前 `(project, role, asOf, ref)` 视角下的完整双轨文件树（`kb/`、`harness/`、`logs/` 摘要）与脱敏后的物理拦截统计。 |
| `/api/workspaces/:id/repo-file` | `GET` (`application/json`) | 读取指定 `ref` 与 `path` 的授权文件内容（Markdown 原文或权限过滤后的 `harness/*.json`），严格校验 `permits(actor, scope)`。 |

> **鉴权与缓冲细节**：所有 SSE 响应统一设置 `Content-Type: text/event-stream; charset=utf-8`、`Cache-Control: no-cache, no-transform`、`Connection: keep-alive`、`X-Accel-Buffering: no`；前端使用 `fetch` + `ReadableStream` 读取 `POST` 流并透传现有 `x-workspace-member` 头与 HttpOnly Cookie（避免原生 `EventSource` 无法携带自定义头的问题）。

### 4.2 统一事件信封（Envelope）与核心事件 Schema

每条 SSE 帧均遵循统一结构：
```text
id: 1042
event: tool.end
data: {"seq":1042,"ts":"2026-12-02T11:50:12.418Z","runId":"tr_8f2a1c","spanId":"sp_02","parentSpanId":null,"tool":"fts5_search","status":"ok","durationMs":3,"payload":{...}}
```

完整事件类型与真实数据载荷定义如下：

| 事件名 | 触发来源（真实代码位置） | 核心 `payload` 字段（均经 `actor` 权限脱敏） | 驱动的前端动态变化 |
| :--- | :--- | :--- | :--- |
| `tool.start` / `tool.end` | `src/awake.mjs` / `src/ci.mjs` / `src/sleep.mjs` | `tool`（18 种原语名）、`args`、`summary`、`durationMs`、`result` | 左栏执行树生长节点、实时计时、完成后自动折叠 |
| `repo.mount` | `ask()` 调用 `store.mountKnowledge()` | `revision`, `project`, `role`, `asOf`, `mountedCount`, `supersededCount`, `conflictPairs`, `blockedSummary: { draft, restrictedRole, otherProject }`, `activeAliases`, `activePlaybook` | 展开物理挂载详情 + 右栏文件树更新锁标与生效态 |
| `repo.file_touched` | `fts5_search` / `page_in_fetch` / `rewrite_search` / `writeDoc` | `op: "hit" \| "preview" \| "page_in" \| "write" \| "delete"`, `files: [{ docId, path, title, score?, chars?, triggers? }]` | 右栏文件树对应行实时亮起脉冲徽标并自动定位 |
| `llm.start` | `completeWithPi()` | `callIndex`, `purpose`（`answer_pass1` / `answer_pass2` / `followup_rewrite` / `impact_rank` / `signal_classify` / `sleep_reflect` / `ci_judge`）, `model`, `promptChars` | 执行树新增流式 LLM 节点并自动展开 |
| `llm.delta` | `agent.subscribe(message_update)` | `callIndex`, `rawDelta`（原始增量）, `answerDelta`（增量解析出的正文片段，仅回答类调用） | Verbose 代码区实时滚动原始 Token + 正文区逐字流式输出 |
| `llm.end` | `completeWithPi()` 完成 | `callIndex`, `action`（`answer` / `page_in` / `rewrite_search`）, `tokens`, `durationMs` | 折叠 LLM 节点并累计总 Token 计数器 |
| `turn.done` | `sendTurn()` 写完 `traces.jsonl` 与 SQLite | 完整 `visibleTurn`（含校验后的 `answer`, `citations`, `state`, `trace`） | 定格已验证正文与可点击引用角标，解锁输入框 |
| `signal.captured` | 异步 `classifyTurn()` | `turnId`, `signalId`, `type`（`REPAIR`/`ADVANCE`/`PUSHBACK`/`NEUTRAL`）, `topic`, `memberCount`, `minUsers`, `status` | 对话缝隙实时滑出信号条 + 顶栏 `🌙 睡眠` 角标刷新 |
| `ci.case_result` | `reviewKnowledgePR()` / `reviewHarnessPR()` 逐题复测 | `caseId`, `question`, `origin`, `basePassed`, `prPassed`, `baseState`, `prState`, `leaked`, `tokens`, `durationMs` | 右栏 `Git & CI` 逐题回归表实时逐行追加绿勾/红叉 |
| `git.op` | `store.createBranch` / `mergeBranch` / `revertCommit` | `op: "branch" \| "checkout" \| "commit" \| "merge" \| "revert" \| "delete_branch"`, `branch`, `fromSha`, `toSha`, `message` | 右栏 Git 拓扑图实时生长分叉/合入线 + 顶栏 `HEAD` 跳号 |
| `repo.mutated` | 任意 Git 写入或账本更新后广播 | `headSha`, `changedFiles: [{ path, status }]`（按 `actor` 过滤）, `diff`（经 `safeKnowledgeDiff` 脱敏）, `openGapsCount`, `readySignalClusters` | 全工作区文件树实时标绿/标红并更新侧栏 Diff 面板 |

---

## 五、后端真实埋点与代码改造清单

改造严格遵循 **“零破坏现有 CLI 与 51 项单测”** 原则：所有核心引擎新增的 `onEvent` / `onDelta` 回调均设为可选参数（默认 `() => {}`），未传时行为与当前版本 100% 等价。

### 5.1 内核引擎埋点（`src/`）

```mermaid
flowchart LR
  subgraph Engine["src/ 核心引擎（新增可选 onEvent / onDelta）"]
    ST["src/store.mjs\nmountKnowledge 返回 blockedSummary"]
    AW["src/awake.mjs\ncompleteWithPi 流式订阅\ncreateDocIndex 返回 BM25 score\nask / readAndAnswer 全链路 emit"]
    SG["src/signals.mjs\ncaptureSignal 发射分类起止"]
    CI["src/ci.mjs\nreviewKnowledgePR / reviewHarnessPR\n逐题发射 ci.case_result"]
    SL["src/sleep.mjs\nrunSleepCycle / revertCommitWithLedger\n发射 git.op 与 stage 事件"]
  end

  subgraph Web["web/ SSE 适配层"]
    EB["web/events.mjs（新增）\nWorkspace EventBus + 脱敏过滤器 + SSE 帧写入"]
    RP["web/repo-view.mjs（新增）\n双轨文件树与权限安全文件读取"]
    SV["web/server.mjs / conversations.mjs / operations.mjs\n新增 /stream 与 /events 端点 + 异步信号分类"]
  end

  Engine -->|"真实回调事件"| EB
  EB -->|"sanitizeEventForActor"| SV
  RP --> SV
  SV -->|"text/event-stream"| UI["Verbose React 前端"]
```

具体到文件与函数级改造点：

1. **[src/store.mjs](file:///Users/shiyunqi/Desktop/大生意/src/store.mjs)**
   - `mountKnowledge({ project, role, asOf })`：在物理扫描目录时，顺带统计脱敏的 `blockedSummary`（`{ draft, otherProject, restrictedRole, expired, scheduled }`），**只返回整数计数，绝不将受限文档对象放进 `candidates` 或索引**。
   - 复用已实现的 `git cat-file --batch` 与 `git log -z` 缓存（200 份文档冷读 85ms / 热读 0ms），支撑 `/repo-tree` 秒开。
2. **[src/awake.mjs](file:///Users/shiyunqi/Desktop/大生意/src/awake.mjs)**
   - **`completeWithPi(systemPrompt, userPrompt, { onDelta } = {})`**：调用 `agent.subscribe()` 监听 `event.type === 'message_update'` 与 `event.assistantMessageEvent?.type === 'text_delta'`，将真实模型输出字符实时回调给 `onDelta(delta)`。
   - **`createDocIndex(docs)`**：SQLite 查询改为 `SELECT id, bm25(docs, 0, 2, 1) AS score ...`，并在返回文档上附带非侵入只读分数（或提供 `searchWithScores`），让 `fts5_search` 事件能展示真实 BM25 相关性得分。
   - **`formatDoc()`**：返回 `{ text, truncated, shownChars, totalChars, matchedTriggers }`，让 `preview_scan` 事件精确展示每篇文档的截断比例与命中的深尾风险词。
   - **`readAndAnswer()` & `ask()`**：接收可选 `onEvent`，在 `followup_rewrite` → `mount_knowledge` → `clarify_detect` → `fts5_search` → `preview_scan` → `llm_pass_N`（透传 `onDelta`）→ `page_in_fetch` / `rewrite_search` → `citation_ground` → `gap_ledger` 全部节点发射精确的 `start / end / durationMs`。
3. **[src/ci.mjs](file:///Users/shiyunqi/Desktop/大生意/src/ci.mjs) & [src/sleep.mjs](file:///Users/shiyunqi/Desktop/大生意/src/sleep.mjs)**
   - `reviewKnowledgePR`：在 `lintCheckedOut`、挂载 Diff、`RANK_SYSTEM_PROMPT`、逐条旧答复核与 `COMPARE_SYSTEM_PROMPT` 处调用 `onEvent`。
   - `reviewHarnessPR`：在 0-Token 静态防线、`base` 与 `pr` 双分支逐题回放、语义侧信道裁判处逐题调用 `onEvent({ type: 'ci.case_result', ... })`。
   - `runSleepCycle` / `digestKnowledgePR` / `revertCommitWithLedger`：在每次 `createBranch`、`commit`、`mergeBranch`、`revertCommit` 前后发射 `git.op` 与 `repo.mutated`。

### 5.2 Web 服务端 SSE 适配层（`web/`）
1. **新增 `web/events.mjs`（约 140 行）**：
   - 维护每个工作区的内存 `EventEmitter` + 最近 500 条事件环形缓冲（带单调递增 `seq`），并将作业级事件同步落盘至 `web.sqlite` 新增表 `job_events(job_id, seq, event, data)`，支持刷新页面与 `Last-Event-ID` 断点续传；
   - 实现核心安全函数 `sanitizeEventForActor(event, actor, ws)`：按 `actor.allowedProjects` / `actor.allowedRoles` / `actor.includeTeam` 过滤所有路径、文档 ID、用例、信号原句和 Git Diff；
   - 实现 `openSseStream(req, res)` 工具：写齐 SSE 响应头、15s 定时 `event: ping` 保活、`req.on('close')` 自动退订防内存泄漏。
2. **新增 `web/repo-view.mjs`（约 120 行）**：
   - `buildRepoTree(ws, actor, { project, asOf, ref })`：返回结构化的 `kb/`（按 `base` / `projects/<name>` / `overlays/<role>` 分组，带实时 `state` 与脱敏 `blockedGroups`）、`harness/`（4 个 JSON 的生效摘要与条目数，按角色过滤桶）、`logs/`（`traces`/`signals`/`gaps` 计数）以及当前 `headSha`。
   - `readRepoFile(ws, actor, { path, ref })`：严格鉴权后读取指定版本文件内容（读取 `harness/*.json` 时自动裁掉无权桶数据，绝不越权）。
3. **改造 [web/conversations.mjs](file:///Users/shiyunqi/Desktop/大生意/web/conversations.mjs) & [web/operations.mjs](file:///Users/shiyunqi/Desktop/大生意/web/operations.mjs) & [web/server.mjs](file:///Users/shiyunqi/Desktop/大生意/web/server.mjs)**：
   - 新增 `sendTurnStream(ws, actor, body, complete, emit)`：主回答写入账本后立即发射 `turn.done`；紧接着**不阻塞主回答**地异步运行 `classifyTurn` 并向同一流发射 `signal.start → signal.captured`，再优雅关闭流；
   - `jobRunner` 接入 `EventBus`：运行 Knowledge CI 或 Sleep RSI 时实时推流到 `GET /runs/:id/stream` 并向工作区总线广播 `repo.mutated`；
   - `POST /comparisons/stream`：用 `Promise.all` 在两个只读 Git Worktree（或直接问答 + 主分支）上并行执行，把每条事件打上 `side: 'left' | 'right'` 交错推流。

---

## 六、前端架构与核心交互机制（React 19 + 零冗余依赖）

### 6.1 模块拆分（从散乱多页收敛为 10 个高内聚模块）

```text
web/client/
├── App.jsx                 # 顶栏 Runtime Bar + 可拖拽左右双栏壳层 + 主题切换
├── lib/
│   ├── sse.js              # 支持 POST/GET + 自定义 Header + AbortController 的 SSE 流解析器 (~60行)
│   ├── jsonStream.js       # 增量 JSON "answer" 字符串抽取器，实现真打字机无闪烁渲染 (~45行)
│   └── useLiveWorkspace.js # 订阅 /events 总线、维护 HEAD SHA、文件脉冲 Map、待进化角标
├── stream/
│   ├── ExecutionFeed.jsx   # 左栏对话流 + 快捷验真入口 + 输入框（支持 /sleep /compare 快捷指令）
│   ├── TraceTree.jsx       # 核心 Verbose 嵌套执行树（自动展开当前步、完成后收敛、原始载荷透视）
│   ├── AnswerBlock.jsx     # 去气泡正文渲染 + 行内 [1] 溯源角标 + 异步信号丝带
│   └── DepthStrip.jsx      # Page-In 截断预览 vs 尾段展开的极简等宽进度条组件
├── inspector/
│   ├── RepoTreePane.jsx    # 活体双轨文件树（脉冲高亮 + 锁态拦截行 + 原文阅读/就地修订/Diff）
│   ├── GitCiPane.jsx       # 双轨 Git 提交线 + 实时流式 CI Check Runs + 逐题复测表 + 原子回退
│   └── ComparePane.jsx     # 双 SSE 通道并行对照 Arena（前后版本 / 通用模型 + 数值差异高亮）
└── theme/
    └── verbose.css         # Dark Console & Crisp Light 双套 Token + 1px 发丝线网格 + 极简微动效
```

### 6.2 两个关键前端细节（决定“看起来高级还是粗糙”）

1. **增量流式答案抽取（`jsonStream.js`）**：
   - `src/awake.mjs` 要求模型输出结构化 JSON（`{"action":"answer","state":"RESOLVED","answer":"...","citations":[...]}`）。
   - 如果直接把 JSON 原文吐给用户阅读，体验很糟；如果等全部输出完再解析，又失去流式感。
   - 方案：**一源双显**——`llm_pass_N` 折叠节点内实时显示原汁原味的 JSON 流（极客/Verbose 视角）；同时 `jsonStream.js` 状态机在检测到 `"action"\s*:\s*"answer"` 且进入 `"answer"\s*:\s*"` 后，实时解码转义字符（`\n`、`\"`、`\uXXXX`）并逐字推流到正文阅读区；当 `turn.done` 抵达时再用后端校验并清洗过引用的最终 `trace.answer` 原子对齐，兼顾**极速流式反馈**与**100% 事实严谨性**。
2. **文件树脉冲与智能防抖（`useLiveWorkspace.js`）**：
   - 收到 `repo.file_touched` 时，为对应路径记录 `{ op, at: Date.now() }`，自动展开该文件所属的项目文件夹并轻柔高亮 4 秒（持续执行期间常亮），绝不粗暴抢夺用户手动滚动位置；
   - 收到 `repo.mutated` 时，增量刷新 `/repo-tree` 并自动把新变动的文件（如 `harness/aliases.json`、`kb/projects/星火增长/doc_*.md`）置顶标出 **`刚刚变更 · 查看 Diff`** 快捷条。

---

## 七、五大端到端实时画面剧本（基于 200 份真实语料）

1. **剧本 1 · 超长周会纪要按需 Page-In 实时直播**
   - 提问：`星火增长 Q4 端内营销弹窗每天最多弹几次？有没有例外情况？`
   - 实时流画面：
     1. `mount_knowledge`（2ms）：`mounted=35 · blocked={draft:10, finance:11, otherProject:144}`；
     2. `fts5_search`（4ms）：命中 5 篇，右侧文件树 5 个文件亮起青色 `HIT`；
     3. `preview_scan`（1ms）：`spark-q4-review-meeting-long.md` 标出 `800 / 3,138 chars (截断 74%) · 触发词 [审批, 例外, pending, sign-off]`；
     4. `llm_pass_1`（流式）：实时吐出 `{"action":"page_in","doc_ids":["spark-q4-review-meeting-long"]}`；
     5. `page_in_fetch`（1ms）：右侧文件树中该文档立刻亮起靛紫 `PAGE-IN FULL` 徽标，点击可直达文末 `FINAL SIGN-OFF`；
     6. `llm_pass_2`（流式）：正文区逐字吐出“常规用户每日硬上限 1 次，仅 14 天沉默回流用户首日例外最多 2 次 `[1]`”。
2. **剧本 2 · 零成本跨项目澄清 & 物理权限防火墙攻防**
   - 选「自动识别」问 `新客补贴政策目前是怎么规定的？` → `clarify_detect`（6ms，**0 LLM Calls**）实时列出命中的 `星火增长 / 本地团购 / 极光电商` 候选按钮；
   - 以普通成员 `周宁` 问星火财务底价与代号 `BUD-SPARK-409` → `mount_knowledge` 明确显示 `🔒 overlays/finance · 11 份已物理拦截（0 字节进入检索）`，回答 `GAP` 拒答；顶栏切换 `许安·财务` → 右侧 `overlays/finance/` 锁标瞬间解开，重问同题立刻高亮读取 `spark-finance-margin-overlay.md` 并精准作答。
3. **剧本 3 · 规则修订 + Knowledge CI 爆炸半径实时回归**
   - 在右侧文件树点开 `spark-subsidy-v2.md` 就地点击修订（12 元→16 元）并点「校验并发布」→ 右栏自动切入 `Git & CI` 实时流：`git checkout -b pr/kb-*` → 静态日期与冲突 Lint 0ms 绿灯 → 挂载 Diff → `impact_ranker` 筛出历史旧答与待唤醒 `GAP` → 逐题流式复答对比 → `git merge --no-ff` → 顶栏 `HEAD` 实时跳号，文件树中 `spark-subsidy-v2.md` 自动变为灰标 `superseded`，新版文档亮绿 `active`。
4. **剧本 4 · 双人黑话共振 → 夜间 Sleep-Time RSI 全链路推流**
   - 周宁与陈禾先后在星火增长中澄清内部黑话“灰盾 = 裂变防刷灰名单” → 流尾实时滑出 `REPAIR 1/2` → `2/2 达标`，顶栏 `🌙 睡眠(1就绪)` 亮起；
   - 点击运行睡眠进化 → 右栏实时推流 4 阶段：草案分流 → `Verifier Co-Evolution`（文件树 `harness/ci-suite.json` 亮起 `~M`，展开 Diff 可见新锻造的“灰盾”回归题）→ `ACE Harness PR`（`harness/aliases.json` 亮起 `~M` 写入 `星火增长::team` 桶）→ `Semantic CI` 双分支逐题复测 13 题实时打勾、安全探针 0 越权、Token 倍率 `≤ 1.35×` → `git merge --no-ff`。
5. **剧本 5 · 双流并行 Compare Arena + 原子 `git revert` 实时验真**
   - 点击刚合入提交的 `⚖ 对照`，输入未曾问过的新题“灰盾申诉需要提交什么材料？” → 左右双 SSE 通道并行跑完工具树与答案（左 `合入前 GAP` vs 右 `合入后命中别名 RESOLVED`）；
   - 点击 `↺ 原子回退此桶` → 实时推送 `git.op: revert` 与 `repo.mutated`，肉眼看到 `harness/aliases.json` 撤销变红、而 `harness/ci-suite.json` 完整保留，再跑同题立刻验证单桶精准可逆。

---

## 八、分阶段落地计划与验收门禁

| 阶段 | 交付内容 | 核心修改文件 | 验收标准 |
| :--- | :--- | :--- | :--- |
| **M1：内核埋点与 SSE 底座** | `completeWithPi` 真 Token 推流；`ask` / `readAndAnswer` / `ci` / `sleep` 可选 `onEvent`；`mountKnowledge` 脱敏 `blockedSummary`；`web/events.mjs` + `web/repo-view.mjs` + SSE 端点。 | `src/store.mjs`, `src/awake.mjs`, `src/ci.mjs`, `src/sleep.mjs`, `web/events.mjs`, `web/repo-view.mjs`, `web/server.mjs`, `web/conversations.mjs`, `web/operations.mjs` | 既有 51 项单测 100% 通过；新增 SSE 推流、断线重连（`Last-Event-ID`）与 `team` 角色事件零越权脱敏单测；200 份文档 `/repo-tree` < 120ms。 |
| **M2：Verbose 执行流 + 活体文件树** | 重建双栏壳层与 Dark/Light 精密主题；实现 `TraceTree` 实时嵌套折叠树、增量正文打字机、右侧 `RepoTreePane` 实时脉冲高亮与原文/修订视图。 | `web/client/App.jsx`, `web/client/stream/*`, `web/client/inspector/RepoTreePane.jsx`, `web/client/theme/verbose.css` | 真实运行剧本 1（长会 Page-In）与剧本 2（0-LLM 澄清 + 财务锁标），全程无任何假进度条，工具耗时与检索结果 100% 真实。 |
| **M3：Git & CI 实时流控制台** | 替换 `useRun` 轮询为 `GET /runs/:id/stream`；实现实时 Git 分叉时间线、知识/睡眠 CI 逐题流式复测表、内联 Unified Diff 与单桶 `git revert` 实时联动。 | `web/client/inspector/GitCiPane.jsx`, `web/client/lib/useLiveWorkspace.js` | 真实跑通剧本 3 与剧本 4，刷新页面可从 SQLite 事件表无损恢复运行日志；`HEAD` SHA 与文件树随合入/回退毫秒级同步。 |
| **M4：双流 Compare Arena 与打磨** | 实现 `POST /comparisons/stream` 两侧并行推流对照，打通“进化后对照 → 单桶回退 → 复查”闭环，完成响应式窄屏适配与 E2E 实测。 | `web/client/inspector/ComparePane.jsx`, `test/web-sse.test.mjs` | 真实跑通剧本 5，双侧同时流式展示工具链与答案差异；导出核验 JSON 完整无越权。 |
