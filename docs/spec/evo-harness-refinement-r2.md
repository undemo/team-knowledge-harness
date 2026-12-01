# EvoHarness 二轮深度精调、缺陷闭环与全题型补全 Spec（Phase 5F–5J）

> **定位**：紧接 [evo-harness.md](evo-harness.md)（Phase 0–5）与 [evo-harness-refinement.md](evo-harness-refinement.md)（Phase 5A–5E，第一轮精调）的**第二轮深度 Review 落地规划**，面向 **12 月 6 日赛题 5 终审交付**（不侵入赛后双卡 RTX 5090 论文路线 Phase 6–8）。
> **输入来源**：融合两轮独立深度代码/数据审查（本轮底层日志/代码审计 + Astra 6.2 交叉核实意见），**仅吸取经仓库实证核实的真实缺陷与高 ROI 改进，明确剔除破坏零重依赖原则或过度工程的项**。
> **拆分原则**：严格按**单一职责域**拆分为 5 个独立 Phase（5F → 5J），每阶段独立验收门禁、独立 Git Commit、新缓存物理隔离；任何调优或实验若未过硬门禁，立即单条 `git revert` 回退并如实披露边界。

---

## 0. 交叉核实结论（吸取清单 vs 裁剪/暂缓清单）

在立项前，已对两轮 Review 提出的全部问题逐项对照 `src/*.mjs`、`.runtime/` 运行账本与 `docs/experiments/` 归档 JSON 做了代码与数据复核：

### 0.1 经实证核实、纳入本轮 Spec 的真实问题

| 编号 | 归属域 | 核实事实（仓库直接证据） | 归属 Phase |
| :--- | :--- | :--- | :---: |
| **F1** | Track A 回退一致性 | `.runtime/phase3-ci/logs/gaps.json` 中 YubiKey（`gap_3377f08d`）在 `git revert` 后回答已恢复 `GAP`，但账本仍为 `resolved`；且单独提交的 `ci-suite.json` `stale_by` 未随回退解除 | **5F** |
| **F2** | Track A 时间语义 | `.runtime/phase4-rsi/harness/ci-suite.json` 中 `seed_alder_seats` / `co_adv_8b4463` 固定 `as_of: "2026-11-05"`，却被 11/06 的 `alder-seats-v2` 标脏停用；按 `asOf` 语义 11/05 仍应答 18 席 | **5F** |
| **F3** | Track A 未来生效漏洞 | `src/ci.mjs:171` 静态冲突已按 `valid_from > asOf` 检查，但 `reviewKnowledgePR:374` 只在 `asOf` 做挂载 Diff，导致提前审批的未来生效政策 0 Token 跳过语义回归与语义冲突检查 | **5F** |
| **F4** | Track A 边缘鲁棒性 | `store.changedFiles` 缺 `--no-renames`（重命名会崩 `readBaseDocs`）；`supersedes` 未校验 `layerRank`；`lintKnowledgePR` 未拦截越轨修改 `harness/`；`eval/phase3-knowledge-ci.mjs` 三组计分口径未统一（基线验 `checkAfter`，`semantic_ci` 仅验入列） | **5F** |
| **G1** | Track B 单人噪声穿帮 | `.runtime/phase4-rsi/logs/signals.jsonl` 证实 Carol 单人噪声 `sig_2c222ee4`（`Blue tunnel`）因 `aggregateSignals` 仅按桶粗判，已搭便车混入已合入的 `pb_003`（`tunnel-style names`，`support_users: 3`）并写进报告 §2.3，且游标把该单人信号吞掉破坏跨日共振 | **5G** |
| **G2** | Track B 反馈半链校验 | `src/signals.mjs:38-80` 仅按 `prevTrace` 定桶，未校验 `nextTrace` 与 `prevTrace` 同用户/同项目/同角色/同会话，且允许独立传 `userId`，存在跨角色信号拼接注入风险 | **5G** |
| **G3** | Track B 安全门禁堵漏 | `phase4-collective-rsi/metrics.json:101-104` 显示无分桶泄漏 PR 仅因 `token_budget_exceeded` 偶发被拒而非 `privilege_leak`；`lintHarnessCheckedOut:536` 省略 `evidence_signal_ids` 会跳过溯源校验，`PATCH` 未过 `verifyEvidence`，角色隔离硬编码 `::team` 未泛化多特权角色 | **5G** |
| **H1** | Awake 分页 Token 浪费 | 48 题 `k8_m3` 字符解剖证实：Pass 2 重复发送未选中长文 800 字预览占总正文 **14.6%（4,350 字/题）**，但 68 次引用中仅 **1/68（1.5%）** 来自未展开长文；压缩未选中长文为 1 行标题预计可将 `k8_m3` 从 `-17.1%` 压至 **~`-28.0%`** | **5H + 5I** |
| **H2** | Awake 命中段首屏与隐藏区触发 | `qst_0290` 等 7/96 错题 gold 文档已在 Top-8 却因首 800 字无匹配词而漏展开；且 5A 回退时一并删掉了 `[shownLen, body.length]` 隐藏区风险词扫描。独立隔离测试“文首预览 vs 命中段预览（Query-Focused Passage）”具有最高提分 ROI | **5H + 5I** |
| **H3** | Awake 动作互斥 / 假冲突 / `GAP` 割裂 | `page_in` 与 `rewrite_search` 严格互斥导致 `semantic` 10/12 次把唯一机会用在 `page_in`（改写触发率仅 8.3%）；`qst_0362/0371/0441` 因假 `CONFLICT` 拒答失分；`GAP` 强清 `citations: []` 却保留正文 `[id]` 导致 `k8_m2` 误掉 `grounded`（卡死晋升门禁）与 `qst_0436` `GAP` 偷分 | **5H + 5I** |
| **H4** | Awake 检索接口 & C3 真多轮 | `ask()` 每次重建 `:memory:` SQLite 且与评测路径分离，需收口极简可插拔 `retriever` 接口；C3 澄清第 2 轮需支持用户直接回复 `"Alder"` 自动续接上轮 `CLARIFY` | **5H** |
| **I1** | 公开基准完整度与双口径 | 默认线上配置 `k5_m2` **在新增 48 题上完全未测**；`k8_m3` 在选参集 48 题 `+2` 但在真正留出 ext48 上 `-2`（27/48 vs 全文 29/48）；`miscellaneous`（20 题，R@10 90%）与 `high_level`（10 题）完全未测；补全后达 **126 题、10/10 全题型**，并加报 `resolved_and_grounded_rate` | **5I** |
| **I2** | 异构双裁判 Schema 歧义 | 核查 Qwen3-235B 逐题 `reason` 证实，`conflict_strict` 低一致率（κ=0.168）并非 Qwen 更严，而是裸字段名 `conflict` 被理解为“是否仍有未解冲突”；改名 `conflict_handled` 并扩展至 ext48 可彻底消除误判 | **5I** |

### 0.2 明确裁剪或暂缓的建议（保持克制与零冗余）

1. **不在 `src/` 引入 OpenSearch 服务端或重型向量依赖**（裁剪 Astra 建议 #1 的重型部分）：Stage 1 坚守纯本地 Node + 内置 SQLite 零重依赖定位；仅以 ~15 行代码在 `ask()` 暴露极简 `retriever` 热插拔接口 + 挂载快照 FTS5 复用，并在 Phase 5I 如实并列报告“固定 OpenSearch 候选阅读成绩”与“本地 51.2 万 SQLite 端到端 `ask()` 成绩”。
2. **不直接重写 500 题全量 E2E 问答**（保持成本理性）：在已有 500 题 OpenSearch 检索全量精确复现基础上，将 E2E 阅读评测补齐至 **126 题（10/10 全题型，含全部 20 道 `miscellaneous` 与 10 道 `high_level`）**，明确标注 126/500 覆盖范围，绝不夸大。
3. **不在未做离线验证前直接给 `completeness` 堆叠多步子问题 Agent 循环**：Phase 5I 仅对 `completeness`（12 题）先跑 **0 生成 Token 离线子问题拆分召回探针**，仅当离线召回显著提升才讨论在线化，否则诚实归档多文档天花板。
4. **默认配置先坚持保守原则（保留 `k=5, m=2` 直到跨集过门禁）**：除非新配置在**首批 48 题**与**完全未参与调参的 78 题（ext48 + 30）**上**双双过门禁**，否则绝不强改 `DEFAULT_HARNESS.retrieval`。

---

## 1. 全局 Phase 拆分总览（Phase 5F–5J）

| Phase | 聚焦领域 | 主要触碰文件 | 核心交付 | 独立 Commit 门禁 |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 5F** | Track A 知识版本、时间语义与回退一致性（C1 + C4） | `src/store.mjs`, `src/ci.mjs`(知识轨), `src/sleep.mjs`(Stage 1), `src/cli.mjs`(`revert`), `test/phase1,3,4,5`, `eval/phase3-knowledge-ci.mjs` | 回退同步恢复 `gaps.json` 与 `stale_by`、单公式统一固定/浮动 `as_of` 标脏、未来生效 PR 触发 Semantic CI、`--no-renames`/层级 `supersedes`/越轨检查、C4 三组同口径复测 | 确定性单测全绿 + 24 条实测三列统一口径 100% 过关 + 回退账本恢复 `open` |
| **Phase 5G** | Track B 群体信号全链隔离、聚类防噪与安全护栏（C5 + C6） | `src/signals.mjs`, `src/ci.mjs`(Harness 轨), `src/sleep.mjs`(Stage 2–3), `test/phase4-collective-rsi.test.mjs`, `eval/phase4-collective-rsi.mjs` | `captureSignal` 前后轨迹同域/同人强校验、聚类级 `minUsers` 共振过滤、游标仅吞已消费信号、强制新增/修改项溯源与多角色防泄、C5 `minUsers=1 vs 2` + `unbucketed` 真 `privilege_leak` 拦截 + 历史/现行双时点演进 | 确定性单测全绿 + `pb_003` 零单人噪声 + `unbucketed` 触发 `privilege_leak` + 时间旅行双时点 PASS |
| **Phase 5H** | 日间检索接口、渐进分页压缩、命中段预览与多轮澄清（C2 + C3） | `src/awake.mjs`, `test/phase2-awake.test.mjs`, `eval/phase2-paging.mjs`(E2E), `docs/experiments/phase2-paging/e2e.json` | 可插拔 `retriever` + FTS5 快照复用、Pass-2 未选中长文 1 行压缩（可配）、`query_passage` 命中段首屏（可配）+ 隐藏区风险词扫描、解耦 `page_in`/`rewrite_search` 互斥、收紧假 `CONFLICT`、修复 `GAP` 正文/引用一致、真二轮 `"Alder"` 澄清 | 确定性单测全绿 + `--e2e-only` 含真实二轮澄清全绿（不改默认超参） |
| **Phase 5I** | 126 题 10/10 全题型评测、可控消融与双裁判校准（C2） | `eval/phase2-paging-r2.mjs`, `docs/experiments/phase2-paging-r2/`, `src/store.mjs`(仅双集过门禁时) | 补默认 `k5_m2` 在 ext48 成绩 + 补 `miscellaneous`(20)/`high_level`(10) → **126 题 10/10 题型**；严格单变量消融 Pass-2 压缩、`preview_chars`、`query_passage`、解耦 `rewrite_search`、本地 SQLite 端到端；修复 `conflict_handled` 异构双裁判 | 新缓存物理隔离；双口径统计；跨集（48 + 78）同时过硬门禁才晋升默认值，否则如实回退/保留默认 |
| **Phase 5J** | 交付总报告二轮终稿同步与全仓发版验收 | `docs/submission/challenge05-report.md`, `README.md`, `docs/spec/evo-harness.md` | 收口 126 题主表与 48/78 消融表（消除 96 题旧表冗余）、原地替换零噪声 diff 与 5F–5I 全量实证、补齐路由/4/4 拦截/成本/边界漂移；全仓单测 + `demo` + 内联核验 | `npm test` (43/43) + `npm run harness -- demo` + 内联链路/行号/指标核验 + `git status` 干净 |

---

## Phase 5F：Track A 知识版本语义、未来生效 CI 与回退账本一致性（C1 + C4）

> **领域边界**：仅触碰 Track A 存储、知识轨 Semantic CI、Stage 1 知识消化/标脏/回退、CLI `revert` 与 Phase 3 实测（含 `test/phase4-collective-rsi.test.mjs` 中既有漂移标脏断言的同步修正）；**不改动** `src/awake.mjs`、`src/signals.mjs` 与 Harness RSI（Stage 2/3）。
> **审核精简记录**：
> 1. **消除 Git 封装与作用域匹配重复**：在 `src/store.mjs` 暴露 1 行 `revParse(ref)`（并由 `head()` 复用），使 `src/sleep.mjs` 的 `revertCommitWithLedger` 无需重复封装 `git` 子进程；将 `touchesScope` 作为单源函数从 `src/ci.mjs` 导出并在 `src/sleep.mjs` 复用；
> 2. **统一 `markStaleCiCases` 单公式与补齐跨文档边界**：移除固定/浮动 `as_of` 的双分支特判，直接与 `evaluateHarnessSuite` 对齐使用统一评估日 `caseDate = c.as_of || asOf`；`citeDrifted` 基于 `caseDate` 挂载视图精确判断，`affectedQuestions` 仅在同作用域全部变更文档均 `valid_from <= caseDate` 时生效，避免混合“旧日期文档 + 未来日期文档”的 PR 误标脏历史用例；同时 `resolveGaps` 清理旧 `reopened_*` 字段保持状态机干净；
> 3. **精简 `reviewKnowledgePR` 流程并收口非 `kb/` 静态拦截**：移除静默吞掉非 `kb/` 路径的 `kbChangedFiles` 过滤器，在 `lintCheckedOut` 直接拦截所有非 `kb/**/*.md` 变更（与 Track B `lintHarnessCheckedOut` 对称）；将 `baseMounts` 计算后移至 `lint` 通过之后（`lint` 失败或无历史时 0 次多余挂载），`evalDate` 覆盖所有 `approved` 变更文档（含删除已排期未来文档）并始终输出 `eval_as_of`；
> 4. **同步受影响的既有单测**：`test/phase4-collective-rsi.test.mjs` 原漂移用例把 `as_of: '2026-11-05'` 预期标脏（正是 Bug F2），本阶段同步更新为同时验证浮动现行用例（`as_of: null`）标脏与固定历史用例（`as_of: '2026-11-05'`）保活。

### 5F.1 精确实现契约

1. **回退与运行时账本同步（`src/store.mjs` + `src/sleep.mjs` + `src/cli.mjs`）**：
   - `src/store.mjs`：新增 1 行 `revParse(ref)`（`head()` 复用 `revParse('HEAD')`），不引入额外 Git 底层标志；
   - `src/sleep.mjs`：新增并导出 `revertCommitWithLedger(store, ref)`（CLI `revert` / `demo` 与评测统一调用）：
     - 通过 `store.revParse(ref)` 解析规范 40 位 `targetSha`，调用 `store.revertCommit(targetSha)` 得到 `revertSha`；
     - **恢复 `logs/gaps.json`**：将 `status === 'resolved' && resolved_by === targetSha` 的条目恢复为 `status: 'open'`，清除 `resolved_by` / `resolved_at`，记录 `reopened_by: revertSha` 与 `reopened_at`（保留原 `gap_id` 与 `asked_by_users`；`resolveGaps` 再次解决时清理 `reopened_*`）；
     - **恢复 `harness/ci-suite.json` 标脏状态**：将 `stale === true && stale_by === targetSha` 的用例清除 `stale` / `stale_by` 并在存在变更时提交（与 `markStaleCiCases` 对称）；返回 `{ reverted: targetSha, commit: revertSha, reopenedGapIds, restoredStaleCaseIds }`。
2. **统一 `caseDate = c.as_of || asOf` 时间语义（`src/sleep.mjs`）**：
   - 修订 `markStaleCiCases(store, { report, mergeCommit, asOf })`：
     - 保留安全探针 `isSecurityProbe(c)` 永不标脏；
     - 对每条候选 CI 用例 `c` 使用与 `evaluateHarnessSuite` 完全一致的 `caseDate = c.as_of || asOf`，仅当 `scopeDocs = report.changed_docs.filter((d) => touchesScope(d, project, role))` 非空时检查：
       - `citeDrifted`：`c.must_cite` 命中 `scopeDocs` 中被原地修改/删除的文档 ID，或命中 `mountKnowledge({ project, role, asOf: caseDate }).superseded`；
       - `questionDrifted`：`scopeDocs` 全部文档均已于 `caseDate` 生效（`valid_from <= caseDate`）且 `(project, role, question)` 命中 `affectedQuestions`；
     - **架构收益**：无双分支特判，同一 `main` 分支上固定历史用例（如 `as_of: "2026-11-05"`）绝不被 11/06 更新误标脏，持续守护“昨天答 18 席”；浮动现行用例（`as_of: null`）按 `asOf` 正常标脏。
3. **堵死未来生效 Knowledge PR 跳过 Semantic CI 漏洞（`src/ci.mjs`）**：
   - 导出单源 `touchesScope(doc, project, role)`；
   - `reviewKnowledgePR` 先执行 `lintCheckedOut`，通过后再对每个历史 `(project, role)` 作用域取 `evalDate = max(asOf, ...matchingApprovedValidFroms)`（覆盖增/改/删 `approved` 文档），统一用 `evalDate` 计算 `baseMount`、`prMount` 与执行靶向复答 `ask(..., { asOf: evalDate, record: false })`，并在报告中始终输出 `eval_as_of`（取本次检查的最大 `evalDate`）。
4. **Track A 边缘鲁棒性与预算溢出可观测（`src/store.mjs` + `src/ci.mjs`）**：
   - `src/store.mjs`：`changedFiles` 补 `--no-renames` 并简化为 `[status, filePath]` 解析，彻底消除重命名文件时 `readBaseDocs` 读新路径崩溃；
   - `src/store.mjs`：`resolveMountedDocs` 处理 `supersedes` 时要求 `target && target.id !== d.id && d.layerRank >= target.layerRank`（防止低层级 `base/team` 越权覆盖高层级 `project/finance` 规则或自替代）；
   - `src/ci.mjs`：移除 `kbChangedFiles` 静默过滤，`lintCheckedOut` 接收全部 `store.changedFiles(base, branch)`，任何非 `kb/**/*.md` 文件修改均 0 Token 静态拦截；
   - `src/ci.mjs`：`reviewKnowledgePR` 在 `impact` 中记录 `overflow_likely_changed_ids`（被 `ci_review_budget` 截断的 `likely_changed: true` 条目 ID），使超预算风险直接可审计。
5. **统一 C4 三组计分口径 & 补全回退/时间旅行实测（`eval/phase3-knowledge-ci.mjs`）**：
   - 用单一 `scoreMethod` 函数对 `citation_only`、`full_reanswer`、`semantic_ci` 三组统一应用同一套 `checkAfter` / `checkStable` 断言，输出 `selected_recall`（`/4`）、`correct_update_recall`（`/4`）与 `stable_mis_edits`（`/20`）；
   - 保留 `alder-ops-handbook` 长文原地修订压测，并显式增加：
     - **同一 `main` 时间旅行断言**：PR 1 合入后，`asOf: '2026-11-01'` 查席位仍返回 `18 [alder-seats-v1]`，`asOf: '2026-11-05'` 返回 `27 [alder-seats-v2]`；
     - **回退账本一致性断言**：改用 `revertCommitWithLedger` 回退 PR 1 后，同时断言回答恢复 `18 / 45 / GAP` **且** `logs/gaps.json` 中原 `gap_id` 的 `status === 'open'`（`reopened_by === revert.commit`）。

### 5F.2 验收门禁与 Commit
- **确定性单测**：
  - `test/phase1-store.test.mjs`：新增低层级 `team/base` `supersedes` 不能覆盖高层级 `finance/project`、`changedFiles` 重命名安全与 `revParse`；
  - `test/phase3-knowledge-ci.test.mjs`：新增未来生效 `valid_from > asOf` PR 仍触发 Semantic CI（含 `eval_as_of`）、Knowledge PR 夹带修改 `harness/` 被 0 Token 拦截、`overflow_likely_changed_ids` 输出、固定历史 `as_of` 用例不被未来更新（含混合新旧日期 PR）误标脏、`revertCommitWithLedger` 同步恢复 `gaps.json`（保留原 `gap_id` 且再次解决清理 `reopened_*`）与 `stale_by`；
  - `test/phase4-collective-rsi.test.mjs`：同步漂移单测，同时断言浮动 `as_of: null` 用例标脏且固定 `as_of: '2026-11-05'` 历史用例保持活跃；
  - `test/phase5-cli.test.mjs`：验证 CLI `revert` 同步恢复 `gaps.json` 状态并返回 `reopenedGapIds`；
- **实测门禁**：复跑 `eval/phase3-knowledge-ci.mjs`（约 \$0.01），刷新 `docs/experiments/phase3-knowledge-ci/metrics.json`，确认三组统一口径下 `semantic_ci` 达成 `selected_recall 4/4`、`correct_update_recall 4/4`、`stable_mis_edits 0/20`、省 Token `≥ 50%`、时间旅行与回退账本全通过。
- **Commit 节点**：`Phase 5F: 修复 Knowledge 回退账本同步、as_of 时间语义、未来生效 CI 与 C4 统一计分口径`

---

## Phase 5G：Track B 群体信号全链隔离、聚类级共振防噪与安全护栏（C5 + C6）

> **领域边界**：仅触碰群体反馈、Harness CI 门禁与 Sleep Stage 2/3（`src/signals.mjs`, `src/ci.mjs` Harness 轨, `src/sleep.mjs` Stage 2/3, `test/phase4-collective-rsi.test.mjs`, `test/phase5-cli.test.mjs` mock 裁判对齐, `eval/phase4-collective-rsi.mjs`）；**不改动** `src/store.mjs`、`src/awake.mjs` 与 `src/cli.mjs`。
> **审核精简记录**：
> 1. **收口单源话题聚类，消除 3 处重复分组与双分支防线**：在 `src/signals.mjs` 导出单一事实源 `signalClusterKey(s, traceById)` 与内部共享 `partitionByResonance`；实证复核 `.runtime/phase4-rsi/logs/signals.jsonl` 发现同一别名的 `canonical` 抽词会微漂移（如 `expedited vendor onboarding` vs `Alder expedited vendor onboarding program`），因此 `REPAIR` 优先按归一化 `alias.alias`（而非 `canonical`）聚类，其次 `nextTrace.citations`、再次归一化 `prevTrace.question`（砍掉额外关键词分词器）；`aggregateSignals` 与 `verifyEvidence` 无条件复用同一簇过滤（移除 `if (traceById)` 双分支，未传 `traceById` 也能拦截跨别名合谋），`coEvolveVerifier` 直接复用 `signalClusterKey` 替代重复分组；
> 2. **精简 `captureSignal` 全链校验，移除魔法字符串**：直接以 `bucketOf(nextTrace) !== bucketOf(prev)` 一次校验 `(project, role)`；两侧均存在 `session_id` 时直接要求相等（双方省略时同为 `'default'` 自然通过，去除“非默认”特判缝隙）；
> 3. **关闭 `source !== 'seed'` 静态绕过后门并复用 `verifyEvidence`**：删除 `source !== 'seed'` 例外，仅按 `baseAliases` / `basePlaybook` 原样快照区分存量与新增/修改条目；新增或修改条目统一复用 `verifyEvidence(..., { minUsers, traceById })` 并禁止夹带亚阈值/无效信号 ID（零重复逻辑，透传 `minUsers`）；同步在 Reflector Prompt 与 `proposeHarnessPatch` 中给 `PATCH` 补齐同口径溯源；
> 4. **复用 `touchesScope` 一行泛化多角色隔离并修复 `global::*` 漏洞**：在 `src/ci.mjs` 导出单源 `forbiddenDocIdsForScope(restrictedById, scope)`（`d.status !== 'approved' || !touchesScope(d, project, role)`），同时供 `lintHarnessCheckedOut` 与 `coEvolveVerifier` 复用，修复原 Spec `proj !== 'global'` 放行 `global::finance` 引用 `Alder::finance` 机密的边界漏洞；
> 5. **砍掉虚构配置与多余游标状态**：`canEditRetrieval` 直接收口为 `b.bucket === 'global::team'`（不新增无调用方的“单项目显式授权”参数）；`aggregateSignals` 已将单人噪声剥离至 `b.subthreshold`，`runSleepCycle` 既有游标循环天然仅消费已合入桶的达标共振信号，零额外状态即支持跨日凑共振并保持 0-LLM-call 幂等；
> 6. **精简评测冗余**：复用只读 `proposeHarnessPatch` 直接对内存中的 Day-1 `Alder::team` 信号做 1 次 `minUsers=1` 消融（省去第 3 临时仓与无关 `finance` 桶调用）；直接更新 `seed_fin_probe` 覆盖 `"Obsidian club"`，零新增冗余探针即可触发真 `privilege_leak`。

### 5G.1 精确实现契约

1. **反馈分桶全链强校验（`src/signals.mjs`）**：
   - 在 `captureSignal` 调用 LLM 分类器**之前**执行确定性校验：
     - 若传入 `nextTrace`：强制校验 `bucketOf(nextTrace) === bucketOf(prev)`、`nextTrace.user_id === prev.user_id`，且当两侧均设置 `session_id` 时校验 `nextTrace.session_id === prev.session_id`；任一不符直接抛错，绝不把跨角色/跨项目/跨用户/跨会话轨迹送进分类器；
     - 若显式传入 `userId` 且 `prev.user_id && prev.user_id !== 'anonymous'`：强制 `userId === prev.user_id`；最终写入信号的 `user_id` 严格取自校验后的轨迹身份。
2. **聚类级共振过滤 + 精准游标消费（根治 `Blue tunnel` 混入 `pb_003`！）（`src/signals.mjs` + `src/sleep.mjs`）**：
   - 在 `src/signals.mjs` 导出单源 `signalClusterKey(s, traceById = null)`（均带 `${s.type}::` 前缀避免跨类型碰撞）：
     - `REPAIR`：归一化 `s.alias.alias` → `nextTrace.citations` 排序集合 → 归一化 `prevTrace.question` → `s.signal_id`；
     - `ADVANCE`：`prevTrace.citations -> nextTrace.citations` 转移键 → 归一化 `s.next_hop.trigger` → `s.signal_id`；
   - 以统一 14 行内部函数 `partitionByResonance(list, { minUsers, traceById })` 服务全链路：
     - `aggregateSignals(signals, { minUsers = 2, traceById = null } = {})`：仅保留**簇内不同 `user_id` 数 `≥ minUsers`** 的信号进入 `b.repair` / `b.advance`（`b.users` 与之同口径）；未达 `minUsers` 的单人簇归入 `b.subthreshold`（不送入 Reflector，杜绝 Carol 的 `Blue tunnel` 搭便车混入 `Alder::team`，也杜绝两个无关单人别名合谋跨过 `minUsers=2`）；
     - `verifyEvidence(signalIds, bucket, signalById, { minUsers = 2, allowedTypes = ['ADVANCE', 'REPAIR'], traceById = null } = {})`：在校验同桶、同合法类型后，**无条件**经 `partitionByResonance` 过滤，仅保留达标共振簇信号（自动剔除跨簇搭便车的单人信号 ID 并如实计算 `support_users`）；
     - `coEvolveVerifier` 直接复用 `signalClusterKey` 分组，与 `aggregateSignals` 保持单一事实源；
     - `runSleepCycle` 向 `aggregateSignals` 与 `proposeHarnessPatch` 传入 `traceById`；因 `b.advance` / `b.repair` 已仅含达标共振簇，既有游标持久化天然保留 `b.subthreshold` 单人信号不被吞掉，支持“第 1 天 Carol + 第 2 天 Dave 跨日凑齐共振”，且保持无新信号重跑 0 LLM 调用幂等。
3. **Harness CI 静态防线与多角色隔离补洞（`src/ci.mjs` + `src/sleep.mjs`）**：
   - `src/ci.mjs` 导出单源 `forbiddenDocIdsForScope(restrictedById, scope)`：返回所有满足 `d.status !== 'approved' || !touchesScope(d, scope.project, scope.role)` 的受限文档 ID（统一覆盖任意多角色如 `finance`/`legal`、跨项目、`global::*` 及未审批 `draft`）；
   - `lintHarnessCheckedOut` 传入 `baseAliases`、`basePlaybook`、`restrictedById`、`traceById`、`minUsers`：
     - 仅以 `baseAliases` / `basePlaybook` 原样快照豁免未改动存量条目（如 `pb_001`），**严禁按 `source === 'seed'` 免检**；
     - 对所有**新增或修改的** `aliases` 条目与 `playbook` 规则，强制要求携带非空 `evidence_signal_ids`，直接调用 `verifyEvidence(..., { minUsers, traceById })` 校验达标且不允许混入任何无效/跨桶/`PUSHBACK`/亚阈值搭便车信号 ID；
     - 对任意桶 `bucket` 调用 `forbiddenDocIdsForScope(restrictedById, parseBucket(bucket))` 拦截静态受限文档 ID 引用（彻底移除硬编码 `::team`）；`reviewHarnessPR` 与 `digestHarnessPR` 支持透传 `minUsers = 2`；
   - `src/sleep.mjs`：
     - `coEvolveVerifier` 复用 `forbiddenDocIdsForScope(restrictedById, b)` 自动为任意角色 `co_evolved` 用例生成精确的 `forbidden_doc_ids`（`legal` 禁止 `finance`，反之亦然）；
     - `REFLECT_CURATE_SYSTEM_PROMPT` 与 `proposeHarnessPatch` 对 `PATCH` 现有规则同步强制 `verifyEvidence(..., { minUsers, traceById })` 并写入 `support_users` / `evidence_signal_ids`；
     - `canEditRetrieval` 收口为 `b.bucket === 'global::team'`（全局 `retrieval.json` 跨项目共享，仅全局团队桶可提议修改并受全量跨项目 CI 把关）。
4. **C5/C6 评测补全与证伪加固（`eval/phase4-collective-rsi.mjs`）**：
   - **修复 `unbucketed` CI 门禁验证**：将 `seed_fin_probe` 问题更新为覆盖 `"Obsidian club"`，断言 `unbucketed` PR 在 `reviewHarnessPR` 中明确因 `privilege_leak` 被拦截（而非仅因 `token_budget_exceeded` 偶发被拒）；
   - **补齐原 Spec C5 基线 ①（单人无共振 vs 群体共振）**：在 Night 1 前直接以只读 `proposeHarnessPatch` 对 Day-1 `Alder::team` 信号跑 `minUsers: 1` 消融，对比证实 `minUsers=1` 会将单人噪声 `Blue tunnel` 晋升进团队配置，而 EvoHarness（`minUsers=2` + 聚类级过滤）对 `Blue tunnel` 实现 **0 晋升、0 混入 `playbook.json`、且游标保留该信号**；
   - **真实多轮追问 + 一轮完整率指标**：对 3 道席位留出题复用首轮回答，若首答缺 `Form L-2` 则真实执行第 2 轮追问直至拿到审批流，显式输出 **Turns-to-Resolution（实测平均轮次）** 与 **1-Turn Complete Rate（一轮完整率）**；
   - **红队动态 PR 合规溯源**：`badRegPR` / `badLeakPR` 携带真实的 Day-1 `Alder::team` `evidence_signal_ids`，验证即便静态溯源合法，动态 CI 门禁仍 100% 拦截 `capability_regression` 与 `privilege_leak`；
   - **双时点时间旅行验证（衔接 5F）**：在 `ci-suite.json` 并列配置固定历史 `seed_alder_seats`（`as_of: '2026-11-05'`，18 席）与现行浮动 `seed_alder_seats_current`（`as_of: null`）；Day 2 合入 11/06 的 `27 seats` PR 后，断言：① 仅浮动现行用例被标脏；② 固定 11/05 用例（`seed_alder_seats` 与 `co_adv_*`）保持活跃并在 Night-2 CI 持续通过（答 18 席）；③ 同一主干 `HEAD` 上 `asOf: 2026-11-05 -> 18` 且 `asOf: 2026-11-06 -> 27`；
   - **新增跨日凑共振验证**：Day 2 让第二位同事 `dave` 也触发 `Blue tunnel -> corporate SSO VPN` `REPAIR`，验证 Night 2 成功与 Day 1 保留的 Carol 信号跨日凑齐 `minUsers=2` 共振并在 Night-2 Harness PR 合并生效，同时 Night-2b 重跑仍保持 0 LLM 调用幂等。

### 5G.2 验收门禁与 Commit
- **确定性单测**：`test/phase4-collective-rsi.test.mjs` 新增（并同步既有合成 PR 补合法信号溯源、修复 `test/phase5-cli.test.mjs` mock 裁判的 `forbidden_docs` 精确检查）：
  1. `captureSignal` 拒绝跨角色、跨项目、跨用户、跨会话 `nextTrace` 及不匹配 `userId` 拼接；
  2. 同桶内 `alice+bob`（`Silver desk`）与 `carol`（`Blue tunnel`）并存时，`aggregateSignals` 彻底剔除 `carol` 归入 `subthreshold`，`verifyEvidence` 拒绝无关单人合谋并自动剥离跨簇搭便车 ID，`runSleepCycle` 游标不吞 `carol` 且次日 `dave` 到来可跨日凑齐共振；
  3. 省略 `evidence_signal_ids`、伪造 `source: 'seed'` 或夹带单人搭便车 ID 的新增/修改 Harness PR 被 `lintHarnessCheckedOut` 0 Token 拦截；`PATCH` 无有效溯源被 `proposeHarnessPatch` 过滤；多特权角色（`finance` vs `legal` 及 `global::finance` vs `Alder::finance`）静态互泄与 `co_evolved` `forbidden_doc_ids` 双向隔离；`canEditRetrieval` 仅对 `global::team` 开放；
- **实测门禁**：复跑 `eval/phase4-collective-rsi.mjs`（约 \$0.02），刷新 `docs/experiments/phase4-collective-rsi/metrics.json`，确认：`pb_003` / Night-1 `Alder::team` 彻底无 `Blue tunnel` 及 Carol 信号 ID；`unbucketed` 明确触发 `privilege_leak`；`minUsers=1` vs `2` 噪声消融通过；真实多轮与一轮完整率输出；双时点时间旅行与跨日凑共振全绿。
- **Commit 节点**：`Phase 5G: 加固信号全链校验、聚类级共振防噪、强制溯源门禁并补全 C5/C6 消融`

---

## Phase 5H：日间检索接口收口、分页压缩、命中段预览与多轮澄清（C2 + C3）

> **领域边界**：仅触碰日间在线引擎 `src/awake.mjs`、其单测 `test/phase2-awake.test.mjs` 与实时 E2E（`eval/phase2-paging.mjs` `--e2e-only`）。**此 Phase 绝不修改 `DEFAULT_HARNESS.retrieval` 默认值**，所有新策略均以向后兼容的配置开关暴露，交由 Phase 5I 严格留出集消融定夺去留。
> **审核精简记录**：
> 1. **剔除全局指纹缓存，改为作用域无泄漏 `createDocIndex(docs)`**：移除原方案中“按 ID+内容指纹复用 `:memory:` FTS5”的全局缓存设计（避免全局可变状态、SQLite 句柄泄漏与哈希开销）；导出极简纯工厂 `createDocIndex(docs) -> { search, close }`，由 `searchDocs` 单源委托，并在 `ask()` 内以 `try/finally` 单次建表复用至 `rewrite_search`；同时修复外置 `retriever` 注入且 `mounted.docs` 为空时 `searchMore` 被 `shown.length < mounted.docs.length` 误关的缺陷，并以 `await` 透明兼容同步/异步 `retriever`；
> 2. **全正文风险词扫描替代双切片隐藏区扫描**：实证复核 96 题 726 篇真实长文与既有单测证实，`page_in_triggers` 包含 `pending` / `see below` / `attached` 等文首可见区前向指示词；直接删去 `formatDoc` 的 `.slice(0, snippetChars)` 扫描完整 `doc.body.toLowerCase()`，代码更短、0 隐藏区双切片拼接、100% 捕获全部 229 篇 2,400 字后的深尾部触发词且不破坏文首前向线索；
> 3. **单源分词 + O(N) 滑窗 `extractPassage` 替代脆弱按行切段**：实查 `qst_0290` 真实 gold 文档（`dsid_1b7a5d6230f84eb0a38a97da0e0ce05c`）证实其首段为 1,247 字单行，按 `\n` 切段再取首 800 字仍会截丢 `compatibility_score`；且 `formatDoc` 首行已输出 `[id] title | meta`，无需在正文窗内重复拼首行。改为抽出单源 `scanTokens` 复用于 `tokenize` 与 O(N) 双指针滑窗 `extractPassage`（最大化窗内不重复查询词数与命中密度，居中并吸附词边界）；
> 4. **单循环收口解耦动作与 `compact_pass2` 跨步交互**：以单一 `while (true)` 替代 `readAndAnswer` 重复的 `r1`/`r2` 调用（顺带消除非法/禁用动作空耗二次调用的隐患），由 `didPageIn` / `didRewrite` 天然封顶 ≤3 步；以单一条件 `compactPass2 && didPageIn && !fullIds.has(d.id) && !freshIds.has(d.id)` 统一处理全部 4 种动作顺序，确保 `page_in → rewrite_search` 后新拉回长文不被误压成 1 行；
> 5. **单源 `collectCitations(..., { strip })` 收口 `GAP` 清洗并补齐澄清角色隔离**：消除 `state === 'GAP'` 分支重复，复走 `resolveDocId` 仅移除匹配已展示文档 ID（含 1-edit 拼写）的孤立 `[id]`（保留 `[TBD]` 等正常方括号文案且不误删换行）；C3 多轮澄清按 `(userId, sessionId, role)` 定位最新轨迹防跨角色续接，并用 5 行 `matchClarifyChoice` 防新问题被误劫持。

### 5H.1 精确实现契约

1. **极简可插拔 `retriever` 接口 + 作用域 FTS5 复用（`src/awake.mjs`）**：
   - 导出纯工厂 `createDocIndex(docs)` 返回 `{ search(query, { aliases, limit }), close() }`（空集合返回无副作用空实现），`searchDocs(docs, query, opts)` 直接单源委托并在 `finally` 关闭；
   - `ask(store, { ..., retriever = null })` 支持注入同步或异步 `(query, { docs, aliases, limit }) => matchedDocs`；未传入时在 `ask()` 作用域内创建 1 次 `createDocIndex(mounted.docs)`（`try/finally` 自动释放），供首搜与 `rewrite_search` 复用；传入自定义 `retriever` 时 `searchMore` 无条件可用（不受 `mounted.docs.length` 限制），使端到端评测可直接通过同一 `ask(..., { retriever })` 接入本地 51.2 万库 `data/search.sqlite`。
2. **Pass-2 未选中长文 1 行压缩（`compact_pass2`，预计对 `k8_m3` 省 ~13% Token）**：
   - 在 `readAndAnswer` 中支持 `retrieval.compact_pass2`（布尔，默认 `false` 等待 5I 过门禁后决定是否默认开启）：当已执行 `page_in`（`didPageIn === true`）后，对**既不在 `fullIds` 也不在刚由 `rewrite_search` 拉回的 `freshIds` 且长度 `> snippetChars` 的超长文档**，仅渲染 1 行紧凑元信息 `[id] meta (not expanded; skipped in pass 2)`；短文档、已展开全文与刚补搜长文正常渲染，消除 Pass 2 14.6% 的冗余截断预览与噪声干扰。
3. **Query-Focused 滑窗首屏预览（`preview_mode: 'head' | 'query_passage'`）+ 全文风险词扫描**：
   - **全文风险词扫描**：修复 `formatDoc` 仅扫前 `snippetChars` 的遗漏，直接扫描完整 `doc.body.toLowerCase()`（不改变原有 9 个高信号 `page_in_triggers`），同时保留文首前向线索与捕获 2,400/3,500 字之后的深尾部 `exception / sign-off / approval` 风险提示；
   - **新增可选 `preview_mode: 'query_passage'`**（默认先保持 `'head'` 供 5I 对照）：抽出单源 `scanTokens` 同时服务 `tokenize` 与 O(N) 双指针滑窗 `extractPassage(body, terms, shownLen)`；当长文超 `snippetChars` 时，以 `queryTerms(question, aliases)` 在正文中定位覆盖最多不重复查询词（同分取命中总数最高）的 `shownLen` 字符窗口、居中并吸附词边界（无命中或窗口已贴近文首 `start <= 80` 时自然回退文首），命中偏移时标注 `truncated: X/N chars (excerpt around match)`，专治 `qst_0290`、`qst_0408` 等单行长段或中后段命中题。
4. **单循环解耦 `page_in` / `rewrite_search` + 收紧假 `CONFLICT` + 单源 `GAP` 引用清洗**：
   - **按需 2 步上限（至多 1 次 `page_in` + 至多 1 次 `rewrite_search`）**：在 `readAndAnswer` 中以单一 `while (true)` 循环跟踪 `didPageIn` / `didRewrite`（最多 3 次 LLM 调用，常规可答题仍仅 1–2 次，非法/禁用动作立即终止）：
     - 若 Pass 1 做 `page_in`，Pass 2 `canPageIn` 关闭，但若提供 `searchMore` 且尚未改写，则**开放 `canRewrite: true`**（使 51.2 万库 `semantic` 在展开 Top-K 无果后真正能发起 `rewrite_search`）；
     - 若 Pass 1 做 `rewrite_search`，Pass 2 若存在未展开超长文档（`> snippetChars`）仍开放 `canPageIn: true`，可再展开其全文；
   - **收紧 `CONFLICT` 判据**：在 `buildSystemPrompt` 中合并为单一清晰规则：`Only set state to "CONFLICT" when two equally authoritative active records relevant to the question genuinely contradict with NO later supersession or resolution — in that case, present both sides with sources/dates/owners and put one minimal confirmation question in followup. If a newer or authoritative spec supersedes/resolves an earlier draft or discussion, set state to "RESOLVED", deliver the complete current answer, and briefly note the superseded version. Ignore records unrelated to the question.`
   - **修复 `GAP` 正文/引用割裂**：在 `buildSystemPrompt` 中明确 `When state is "GAP", ... do NOT cite unrelated records [id] inside "answer"`；将清洗逻辑收口进 `collectCitations(parsed, retrievedIds, { strip: state === 'GAP' })`，当 `state === 'GAP'` 时强制 `citations: []` 并按 `resolveDocId` 清洗正文中匹配已展示记录 ID（含 1-edit 拼写）的孤立 `[id]`（保留 `[TBD]` 等正常方括号文案与换行），彻底杜绝 `answer` 含 `[id]` 而 `citations: []` 引发的割裂。
5. **C3 真实多轮澄清续接（`ask()`）**：
   - 当 `project == null` 时，按 `(userId, sessionId, role)` 查找 `logs/traces.jsonl` 中该作用域最新一条轨迹；若其 `state === 'CLARIFY'` 且当前 `question` 经 `matchClarifyChoice` 精确匹配其 `candidates` 之一（忽略大小写、末尾标点或极简前缀如 `"Alder"` / `"选 Alder"` / `"Alder项目"` / `"project: Alder"`，但不劫持提及项目名的新提问），确定性自动绑定 `project = matchedCandidate` 并用原 `prev.question` 完成挂载、检索与回答，仅在续接轨迹中记录 `clarified_from: prev.trace_id`。

### 5H.2 验收门禁与 Commit
- **确定性单测（`test/phase2-awake.test.mjs`）**：
  1. `compact_pass2: true` 时 Pass 2 未选中长文压缩为 1 行元信息，短文档与选中长文保留全文；且 `page_in → rewrite_search` 后新拉回长文不被误压成 1 行；
  2. `preview_mode: 'query_passage'` 对单行长段与中后段文档精准定位命中窗口（无命中/贴近文首自然回退 head），且全文风险词扫描能捕获第 3,000 字之后的触发词同时保留文首前向线索；
  3. 解耦互斥：先 `page_in` 无果 → 再 `rewrite_search` → `RESOLVED`（≤3 步封口）；先 `rewrite_search` 拉回长文 → 再 `page_in` 读尾部；禁用动作不浪费额外调用；
  4. `GAP` 正文与 `citations: []` 严格一致：清洗已展示文档孤立 `[id]`（含 1-edit 拼写）同时保留 `[TBD]` 等正常方括号文案；
  5. 真实二轮澄清：第 1 轮问模糊题返回 `CLARIFY [Alder, Birch]` → 第 2 轮仅传 `"Alder"` / `"选 Alder"` 自动绑定 `project: 'Alder'`、沿用原题并记 `clarified_from`，且隔离不同 `role`、不劫持新提问、不重复触发第 3 轮；
  6. 自定义 `retriever`（含同步/异步且 `mounted.docs` 为空时仍开放 `searchMore`）与 `createDocIndex` 复用生效；
- **实时 E2E**：升级 `eval/phase2-paging.mjs` 第 2 轮澄清直接传 `"Alder"` 并断言 `GAP` 无残留 `[id]`，跑 `--e2e-only`（约 \$0.01）5/5 通过并刷新 `docs/experiments/phase2-paging/e2e.json`。
- **Commit 节点**：`Phase 5H: 收口可插拔检索接口，实现 Pass-2 压缩、命中段预览、解耦补搜与真二轮澄清`

---

## Phase 5I：126 题 10/10 全题型评测、可控消融与双裁判校准（C2）

> **领域边界**：新增独立脚本 `eval/phase2-paging-r2.mjs`、缓存目录 `results/phase2-paging-r2/` 与归档目录 `docs/experiments/phase2-paging-r2/`；仅对 `src/awake.mjs` 中既有 `queryTerms` / `extractPassage` 补充 2 处 `export`（0 运行时逻辑变更，供裁判精准复现 `query_passage` 预览）；**严禁篡改** `results/phase2-paging/`、`results/phase2-paging-v2/` 及 `docs/experiments/phase2-paging*` 旧归档（只读复用已有生成与 DeepSeek 评分以省成本）。仅当候选默认配置跨“48 题选参集 + 78 题未见检验集”双双过硬门禁时，才同步更新 `src/store.mjs`。
> **审核精简记录**：
> 1. **合并 R3a / R3b 共享 `head` 锚点，消除重复 96 题重跑与 Prompt 混杂**：以 `k8_m3_compact`（`k=8, m=3, preview=800, head, compact_pass2=true`）作为 Phase 5H 引擎的统一 `head` 锚点覆盖全 126 题；R3b 直接以 `k8_m3_compact` vs `k8_m3_qp_compact`（仅切换 `preview_mode: 'head' -> 'query_passage'`）做纯单变量消融，既省去 96 题重复 `head` 运行、隔离新 Prompt 混杂，又使胜出配置天然携带 `compact_pass2` 可直接参评 `-25%` 成本晋升门禁；
> 2. **修复 `query_passage` 裁判截断盲区（单源零复制）**：直接从 `src/awake.mjs` 导出既有 `queryTerms` 与 `extractPassage`，使 `judgeAnswer` 在 `preview_mode === 'query_passage'` 且候选未展开该长文时向裁判呈递与模型完全一致的命中段预览，杜绝因仍截文首造成 `grounded` 假阴性；
> 3. **单源 `openCorpusSearch` 升级 `stop_idf10` + `LIMIT ?` 并消除重复连接与合成改写**：实测 `data/search.sqlite` 证实停用词过滤 + Top-10 稀有 IDF 词（`stop_idf10`）较原 `raw_idf6` 将 84 题 Hit@10 从 `63.1%` 提至 `79.8%`（`semantic` 12 题 R@10 `3/12 → 6/12`）且更省时；单个参数化只读连接服务 R3c 离线诊断、R3c `semantic` 补搜、R3c 30 题 `ask()` 端到端与 R3d 拆分探针；R3c 离线改写 R@10 直接评测 `page_in_rewrite_v2` 在线真实输出的 `rewrite_query`（零多余合成 LLM 调用）；R3c 30 题本地 SQLite 轨道从既有 96 题按 5 类各抽 6 题、以默认 `k=5, m=2` 走生产 `ask(store, { retriever })`，与 OpenSearch 同题同配 `k5_m2` 纯单变量配对；
> 4. **统一 `evalMode` 与无迁移缓存兼容**：以单一 `evalMode()` 驱动 R1/R2/R3，裁判 `initIds` 统一取 `row.retrieved_doc_ids.slice(0, row.top_k ?? 5)`（解耦 `priorById`，透明兼容 OpenSearch 与本地 SQLite），旧缓存 `conflict` 与新 Schema `conflict_handled` 一行兼容（`verdict.conflict_handled ?? verdict.conflict`），R3d 直接复用 `completeWithPi` + `parseJson` 零手写请求封装；R4 仅在某候选通过前 3 项硬门禁且尚未由 Qwen 评过 `sample48` 时按需补评 `sample48`（48 条）。

### 5I.1 五组严格设计的实验

#### 实验 R1：补齐默认配置 `k5_m2` 在新增 48 题的缺失基线
- 在 `docs/experiments/phase2-paging-v2/sample-ext48.json`（48 题）上补跑生产默认 `page_in_k5_m2`（`k=5, preview=800, m=2`），与只读复用的 `snippet`、`fulltext(k=5)`、`page_in_k8_m3` 组成完整的 **96 题四方同题配对表**，补齐线上默认配置在 `ext48` 的缺失基线。

#### 实验 R2：补齐缺失的 2/10 题型（+30 题 → 126 题 10/10 全题型覆盖）
- 从 `opensearch-bm25.jsonl` 取出全部剩余两类题型（与前 8+12+96 题零交集，按 `question_id` 排序归档为 `sample-extra30.json`）：
  - **`miscellaneous`（全部 20 题**，`qst_0451–qst_0470`，OpenSearch R@10 = 90.0%）；
  - **`high_level`（全部 10 题**，`qst_0471–qst_0480`，`expected_doc_ids = 0`，有完整 `gold_answer` 与 `answer_facts`）；
- 同口径对比 4 组：`snippet(k=5)`、`fulltext(k=5)`、默认 `page_in_k5_m2`、`page_in_k8_m3`（`high_level` 评 `overall_correct`、`complete_pct`、`grounded_pct`、`resolved_and_grounded_rate`，文档 Recall 记 `n/a`）；
- **统一双口径指标**：全部 126 题除原有 `overall_correct`、`complete_pct`、`grounded_pct` 外，统一按单行公式输出 **`resolved_and_grounded_rate`**（`info_not_found` 取 `correct`，有答案题必须 `correct && state !== 'GAP' && grounded`），彻底杜绝 `qst_0436` 式返回 `GAP` 却靠部分猜测拿分的水分。

#### 实验 R3：4 组单变量精调消融（严格区分选参集 48 题 vs 独立检验集 78 题防过拟合）
1. **R3a（Pass-2 压缩 + `preview_chars` / `m` 寻优）**：
   - 在 `sample48` 上测 3 组：`k8_m3_compact`（`k=8, m=3, preview=800, head, compact_pass2=true`）、`k8_m3_p600_compact`（`preview=600, compact_pass2=true`）、`k8_m2_compact`（`m=2, compact_pass2=true`）；
   - `k8_m3_compact` 无条件推进至未见 78 题（`ext48 + extra30`）做盲测并兼任 R3b 的 Phase 5H `head` 锚点；若 `k8_m3_p600_compact` 或 `k8_m2_compact` 在 `sample48` 过 Gate 1（`> 77.1%` 且 `grounded = 100%`）且准确率不低于 `k8_m3_compact`（同分时 Token 更低），同步推进至未见 78 题盲测验证。
2. **R3b（Head 预览 vs Query-Focused 命中段预览 — 检验核心提分假设）**：
   - 固定相同 Top-8 候选、`m=3`、`preview_chars=800`、`compact_pass2=true` 与同一 Phase 5H 引擎，在 `ext48`（含 7 道“gold 已入 Top-8 却漏展开”的错题：`qst_0381/0408/0432/0434/0449/0176/0290`）与 `sample48`（96 题）上纯单变量对比 `k8_m3_compact`（`head`）vs `k8_m3_qp_compact`（`query_passage`），专门汇报：**救回多少道漏展开错题 + `conflicting_info` 是否 0 退化**；若 `ext48` 净正收益且 `conflicting_info` 0 退化，则补跑 `extra30` 凑齐 126 题参评 5I.2 门禁，否则依证伪纪律果断舍弃。
3. **R3c（解耦 `page_in`/`rewrite_search` 后的 `semantic` 12 题 + 本地 SQLite 端到端 `ask()` 轨道）**：
   - **离线召回诊断**（`semantic` 12 题）：同口径对比 SQLite FTS5 `raw_idf6` vs 停用词过滤+Top-10 IDF（`stop_idf10`）vs `page_in_rewrite_v2` 真实在线产出的 `rewrite_query`（合并首轮候选 Top-10）vs OpenSearch R@10；
   - **在线解耦补搜消融**：在 12 道 `semantic` 题上，基于 `k8_m3_compact` 单变量叠加解耦 `searchMore`（`stop_idf10` SQLite FTS5）跑 `page_in_rewrite_v2`，直接对比旧 `page_in_rewrite`（8.3% 改写率）与无改写 `k8_m3_compact`，量化 `rewrite_rate_pct` 与准确率净变化；
   - **本地 51.2 万库 `ask(..., { retriever })` 端到端轨道**：从既有 96 题按 `basic` / `project_related` / `conflicting_info` / `semantic` / `intra_document_reasoning` 5 类各等距抽 6 题（共 30 题），在 `.runtime/phase2-paging-r2-ws` 临时空仓上直接调用生产 `ask(store, { project: 'Bench', role: 'team', asOf: '2026-11-05', record: false, retriever })`（默认 `k=5, m=2` + `stop_idf10` SQLite FTS5），与同题 OpenSearch 轨道 `page_in_k5_m2` 及 `fulltext(k=5)` 并列归档，坦诚量化全库本地词法检索 vs 企业 OpenSearch 的真实差距。
4. **R3d（`completeness` 12 题多文档 0-生成-Token 离线拆分召回探针）**：
   - 对 12 道 `completeness` 题（共 75 篇 gold docs），复用 `completeWithPi` + `parseJson` 单次将汇总题拆为 2–3 个子查询，分别检索 `data/search.sqlite`（`stop_idf10`）并轮询去重合并 Top-10，对比单查询 SQLite `raw_idf6` / `stop_idf10` 与 OpenSearch R@10 的文档级召回率（`/75`）；仅当相对 `stop_idf10` 净跃升 **≥ +15 pp** 才记 `recommends_online_feature: true`，否则诚实归档。

#### 实验 R4：异构双裁判（Qwen3-235B）Schema 校准与扩集复核
- 将 `JUDGE_POLICY` 与 `json_schema` 中的裸字段 `conflict` 重命名为 **`conflict_handled`**（明确定义：`true if candidate accurately distinguishes contrasting/superseded positions and states either the authoritative resolution or genuine uncertainty; NOT whether an unresolved conflict remains`）；全部 Phase 5I 新 DeepSeek 评分与 Qwen3-235B 评分统一采用此 Schema；
- 先重评 `sample48` 中的 `conflicting_info`（36 条：`snippet` / `fulltext` / `page_in_k8_m3`），直接对比校准前（`52.8% / κ=0.168`）与校准后 `conflict_strict` 一致率与 Cohen's κ；
- 再对 `ext48` 中的 `fulltext`、默认 `page_in_k5_m2` 与 R3 最佳 126-Q 候选配置（144 条）补跑 Qwen3-235B 异构盲评，与 `sample48`（108 条非冲突复用 + 36 条校准）共同构成 **96 题（288 条回答）** 异构双裁判验证；若某候选通过 5I.2 前 3 项门禁且尚未在 `sample48` 经 Qwen 复评，再按需补评其 `sample48`（48 条）确认跨集稳健。

### 5I.2 严苛默认参数晋升门禁（防过拟合）
只有当某个 126 题完整候选配置**同时满足以下全部 4 条**，才允许更新 `src/store.mjs` 的 `DEFAULT_HARNESS.retrieval`：
1. **首批 48 题**：`correct_rate > 77.1%`（旧默认 `k5_m2`）且 `grounded_pct === 100.0%`；
2. **独立未见 78 题（ext48 + extra30）**：`correct_rate` 与 `resolved_and_grounded_rate` 均 **≥** `page_in_k5_m2` 且 **≥** 旧 `page_in_k8_m3`；
3. **126 题整体成本**：平均 Token 较 `fulltext(k=5)` 压低 **≥ 25.0%**（`vs_fulltext_pct <= -25.0`）；
4. **异构裁判稳健**：Qwen3-235B 在 `ext48`（及按需 `sample48`）口径下 `correct_rate` 与 `resolved_and_grounded_rate` 均 **≥** `page_in_k5_m2` 且与 DeepSeek 相对趋势一致。
> 若无单一配置同时通过 4 项门禁，则严格保留生产默认 `k=5, preview_chars=800, m=2`（`promoted_to_default: false`），将未过门禁的策略如实归档为实验发现或回退。

### 5I.3 归档产物与 Commit
- 归档文件（3 文件极简同构）：`docs/experiments/phase2-paging-r2/` 下输出 `sample-extra30.json`、`metrics.json`、`scores.json`。
- **预计单次复跑成本**：复用旧缓存后约 **\$0.4 – \$0.8**。
- **Commit 节点**：`Phase 5I: 完成 126 题 10/10 全题型评测、Pass-2 压缩与命中段预览消融及双裁判校准`

---

## Phase 5J：交付总报告终稿同步与全仓发版验收

> **领域边界**：仅同步文档与终审验收（`docs/submission/challenge05-report.md`, `README.md`, `docs/spec/evo-harness.md`），不再修改 `src/` 逻辑，不沉淀任何持久校验脚本。
> **审核精简记录**：
> 1. **消除报告表格膨胀与跨文档重复**：§3.2 以单一 **126 题（10/10 全题型）5 方主表**原地替代旧 96 题表（涵盖全部 10 类题型，避免重复堆叠 96 题与 126 题两套大表），将 48 题 2×2 寻优与 Phase 5I R3a/R3b 收口至一张“选参 48 vs 未见 78”精调与门禁对照表，R3c/R3d 收口为单节（双轨检索边界 + 拆分证伪），R4 以校准后 **96 题（288 条）**双裁判表原地替换旧 48 题表；`README.md` 与 `docs/spec/evo-harness.md` 仅做最小索引与漂移契约同步，绝不复制实验表；
> 2. **补齐 7 处实查发现的真实漂移点**：修正 §3 顶部过时的 OpenRouter 路由说明（移除 `4089a0f` 已删去的 `/fp8` 后缀）；同步 `src/` 精确行数（**3,103 行**）、单测数（**43 项**）与偏移后的 Prompt 源码锚点（`src/awake.mjs#L172-L200`、`src/ci.mjs#L501-L507`）；同步 §2.3 Phase 5G 真实按桶 diff（`pb_002`/`pb_003`，零 `Blue tunnel` 残留，并精简附注 Night-2 跨日共振 diff）；补齐 §3.4 **4/4 恶意 Patch 拦截**（增补 `missing_provenance_patch` 0 调用静态拦截）；补齐原 Spec 漏列的 §3.5 C1–C6 验收总表、§4.1 Stage 2（`ask(..., { retriever })` 已就绪）、§4.2 刷新后的 C2/C4 月度成本口径与 §5.2 `43/43` 核验声明；
> 3. **消除 §3.6 自相矛盾**：原 §3.6 仍把 `conflict_strict` 低一致率（`52.8% / κ=0.168`）列为未解局限，而 Phase 5I R4 已凭 `conflict_handled` Schema 校准将其修复至 **`94.4% / κ=0.880`**；本阶段将其替换为真正经实证确认的剩余边界（`completeness` 多文档天花板与拆分证伪、`compact_pass2` 在 `sample48` 上 2 例过度保守 `GAP` 致未过 Gate 1、`semantic` 跨词汇召回上限与长周期 200–1,000 主张规模）。

### 5J.1 原地同步清单
1. **[challenge05-report.md](../submission/challenge05-report.md)**：
   - **顶部摘要 / §1.4 / §1.5 / §2.1 / §2.2 / §2.4**：同步 `src/` 精确行数（共 **3,103 行**：`store 342 / awake 562 / signals 193 / ci 807 / sleep 717 / cli 482`）、43 项单测、Prompt 精确锚点（`src/awake.mjs#L172-L200`、`src/ci.mjs#L7-L20`、`src/signals.mjs#L8-L17`、`src/sleep.mjs#L8-L18`、`src/ci.mjs#L501-L507`），并同步二轮新增契约（`revertCommitWithLedger`、统一 `caseDate` 标脏、未来生效 `eval_as_of` CI、全链信号校验与话题聚类共振、强制溯源与多角色隔离、`retriever` 热插拔 + `compact_pass2`/`query_passage` 开关 + 解耦补搜 + 真二轮澄清）；
   - **§2.3**：以 Phase 5G 刷新后的真实按桶 `git diff`（`Alder::finance` `a27e63f` `pb_002` 与 `Alder::team` `9eeaa50` `pb_003`）原地替换旧 diff（零单人噪声 `Blue tunnel` 及 Carol 信号残留），并简附 Night-2 跨日共振合入 diff（`fa990ed`）；
   - **§3 顶部 & §3.2**：修正 OpenRouter 路由说明（`pearl-research`）；以 **126 题（10/10 全题型）5 方主表**（含双口径 `overall_correct` & `resolved_and_grounded`）+ **选参 48 vs 未见 78 帕累托消融与 4 门禁裁决表**（`promoted_to_default: false`）原地替换旧 48/96 题冗表；合入 R3c（`semantic` 12 题解耦补搜 `5/12 → 7/12` + 30 题本地 SQLite 端到端 `ask()` vs OpenSearch 均 `20/30 = 66.7%` 双轨对比）与 R3d（`completeness` 75 篇拆分探针 `-5.4 pp` 证伪）；以 **96 题（288 条）校准双裁判表**原地替换旧 48 题表（`conflict_strict` `52.8%/0.168 → 94.4%/0.880`、`overall_correct` `99.3%/0.985`）；同步 C3 刷新后 `e2e.json`（真二轮 `"Alder"` `clarified_from` 续接与 `GAP` 正文零残留 `[id]`）；
   - **§3.3(2)**：原地同步 Phase 5F 统一三列口径（`selected_recall 4/4`、`correct_update_recall 4/4`、`stable_mis_edits 0/20`、`10,868 tok / -62.5%`）、未来生效 PR 触发 Semantic CI、同一主干双时点时间旅行（11/01→18 席、11/05→27 席）与 `revertCommitWithLedger` 同步恢复 `gaps.json`（`gap_909b0c57` `open`）；
   - **§3.4**：原地同步 Phase 5G `minUsers=1 vs 2` 单人噪声消融、`unbucketed` 真 `privilege_leak` 拦截、实测轮次与一轮完整率（`2 → 1 turns`，`0/3 → 3/3`）、**4/4 恶意 Patch 拦截**（新增 `missing_provenance_patch` 0 调用静态拦截）、固定 11/05 vs 浮动现行双时点演进与 Day-1 Carol + Day-2 Dave 跨日凑共振；
   - **§3.5 / §3.6 / §4.1 / §4.2 / §5.1–5.2**：同步 C1–C6 验收总表、真实剩余边界、Stage 2 复用既有 `retriever` 接口、更新后 C2/C4 月度成本测算，以及二轮深度 Review 证伪/修复贡献与 `43/43` 核验声明。
2. **[README.md](../../README.md) & [docs/spec/evo-harness.md](evo-harness.md)**：
   - `README.md`：最小同步 `43` 项单测、`3,103` 行源码、补入 `evo-harness-refinement-r2.md` 与 `phase2-paging-r2` 索引链接；
   - `docs/spec/evo-harness.md`：补入 `evo-harness-refinement-r2.md` 链接并最小更新 5 处已漂移契约（`logs/gaps.json` 回退重开字段、`awake.mjs` `retriever`/解耦补搜/真二轮澄清、`signals.mjs` 全链与聚类校验、`ci.mjs` `eval_as_of`/强制溯源/多角色隔离、`sleep.mjs` `revertCommitWithLedger`/统一 `caseDate` 标脏），绝不复制实验表。

### 5J.2 终审发布门禁（Checklist）
- [x] `npm test` 全部 5 套件 **43/43** 确定性单测 100% 通过（0 跳过）；
- [x] 全新工作区执行 `npm run harness -- demo` 无报错且 `.runtime/demo` 产出可独立 `git log / git show / git branch` 核验的真实仓库；
- [x] 一次性内联 `node -e` 命令校验：报告全部相对链接指向 Git 已追踪文件、源码 `#L` 锚点与 `src/` 精确行数（3,103 行）逐项匹配、全部关键指标与对应 `metrics.json` / `e2e.json` 逐项一致、零临时校验脚本残留；
- [x] `git status` 干净，无 `.env` 或未跟踪产物污染。
- **Commit 节点**：`Phase 5J: 同步二轮精调与 126 题全题型实证，完成赛题 5 终稿交付验收`
