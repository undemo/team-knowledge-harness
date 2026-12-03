# EvoHarness：面向多项目并行团队的双轨 Git 与睡眠自进化知识问答 Agent（赛题 5 交付总报告）

> **仓库分支** `codex/evo-harness-frontend` · **核心代码** `src/` 的 8 个 ESM 模块 · **核心基座** Node.js 22+ 内置 `node:sqlite`（FTS5）、Git、Pi Agent Core（DeepSeek V4.1 Flash 1017）及可选的 OpenAI Decisions API（gpt-6-luna）
> **设计信条**：极简、可审计、零冗余、**每一项架构决策均有仓库内可复跑的实证与消融门禁支撑，负面结果与边界如实报告、绝不包装。**

---

## 目录（严格对照赛题 5 五项交付要求）

1. [一、问题定义、Phase 0 实证约束与系统架构设计](#一问题定义phase-0-实证约束与系统架构设计)
2. [二、核心实现、关键 Prompt 与声明式 `harness/` 工件](#二核心实现关键-prompt-与声明式-harness-工件)
3. [三、可证伪实验、消融评测与帕累托成本曲线](#三可证伪实验消融评测与帕累托成本曲线)
4. [四、三阶段可持续演进规划与维护成本测算](#四三阶段可持续演进规划与维护成本测算)
5. [五、AI 辅助使用与本人核心贡献声明](#五ai-辅助使用与本人核心贡献声明)

---

## 一、问题定义、Phase 0 实证约束与系统架构设计

### 1.1 多项目并行团队知识问答的五大真实痛点

在多项目并行的知识密集型团队中，传统“文档切片 + 向量库 + 单次 RAG”之所以反复失效，根源不在大模型智商不足，而在于**状态治理、权限边界、阅读预算与演化安全**五个系统级缺口：

1. **项目/角色/草案混池污染**：不同项目存在同名规则（如 `Alder` 与 `Birch` 的合作伙伴上线审批席位），未审批草案与财务/法务受限覆盖层一旦进入平铺检索索引，即使回答表面未直接报出数字，敏感全文已越权进入模型上下文。
2. **固定截断丢结论，全读全文烧成本**：企业工单与长讨论串中，最终审批或例外结论常出现在正文尾部；固定 2,400 字截断容易误把“征询意见”当最终结论，而盲目全文塞入又使 Token 成本暴涨。
3. **规则更新后的“静默过时”与“误改稳态”**：新文档到达时，既有长文档尾部修订和无显式引用的间接补充规则，也有过去因缺证据被拒答的问题需要被唤醒；全量逐条重答成本高且会把原本正确的稳定回答改错。
4. **团队隐式知识与“越改越错”的投毒风险**：同事们每天在多轮对话里暴露大量隐式反馈（行话别名、高频下一跳追问、事实反驳），但若直接拿用户话术改写知识库、全局共享偏好或放任自进化修改 CI 门禁阈值，必然引发谣言投毒、跨角色侧信道泄漏与 Reward Hacking。
5. **无法审计与一键回退**：黑盒向量库和巨型手写 Prompt 改坏历史能力后难以定位 `diff`，更无法按项目桶做原子回滚。

### 1.2 Phase 0 实证反推架构硬约束

在写第一行 `src/` 代码之前，我们先在 `main` 分支完成了 4 组基线与证伪实验（全部代码与逐题输出已归档于 `docs/experiments/`），用实测结果直接淘汰“听起来很美但实测掉点/亏本”的方案：

| Phase 0 实证发现 | 归档证据 | 对 EvoHarness 的架构硬约束 |
| :--- | :--- | :--- |
| 离线全量编译的静态 LLM Wiki 在 12 题企业配对测试上仅答对 **7/12（项目题 0/3）**，摘要压缩损失关键细节 | [pi-bm25/README.md](../experiments/pi-bm25/README.md) | **放弃离线全量重编译 Wiki**；保留不可篡改原文源码层，仅派生轻量声明式配置 |
| 固定 BM25 前 5 篇从 2,400 字截断改为读全文，正确数 **8/12 → 11/12**（项目题 1/3 → 3/3），但平均 Token 涨至 **2.35×**（3,314 → 7,777）；普通工具 Agent 烧 10,177 Token 仍仅 **8/12** | [pi-bm25/README.md](../experiments/pi-bm25/README.md) | 日间采用**渐进式按需 Page-In 分页**：首轮紧凑预览 + 截断风险提示，仅对 1–2 篇必要长文档按需展开全文 |
| 平铺 BM25 把财务受限文档送入模型上下文 **5/5 次**，哪怕回答表面答对也已发生越权暴露；未指明项目时自行瞎猜 | [pi-bm25/README.md](../experiments/pi-bm25/README.md) | 权限、项目、草案与生效期必须在**物理挂载层拦截**，绝不靠 Prompt 软约束；项目歧义零 LLM 澄清 |
| **负面结果（证伪）**：为全部历史问答预写 LLM 成立条件记录，6 候选总 Token 暴涨 **+79%**（31,363 → 56,032），8 候选漏检率反恶化 **+8.3 pp**（95% CI `[+1.6, +18.0]`）；零 LLM 写入的**引用原文扩展**初筛召回即达 **60/60** | [semantic-revision/README.md](../experiments/semantic-revision/README.md) | **严禁为全部旧答预写 LLM 条件**；知识变更回归采用零写入引用扩展 + LLM 影响排序，**只对 `GAP` 维护轻量缺口监听表** |
| 全量逐条重答耗 71,702 Token 且将 **4/132** 条原本正确的稳定答案改错；8 候选影响排序在预算 4 下实现 **0/60 漏检、48/60 改对、0/132 误改**，节省 **26.4%** Token（52,804） | [semantic-revision/README.md](../experiments/semantic-revision/README.md) | 知识更新回归必须走**精确挂载 Diff + 爆炸半径靶向复核 + 稳态防误改门禁** |

### 1.3 总体架构：双轨 Git + 日间/夜间双循环 + Semantic CI/CD

```mermaid
flowchart LR
  subgraph Repos["双轨 Git 状态仓（唯一真相源）"]
    KB["Track A: kb/ — base通用 + projects项目 + overlays角色层"]
    HR["Track B: harness/ — retrieval / aliases / playbook / ci-suite"]
  end

  subgraph Day["日间 Awake Loop（在线服务 + 信号捕获）"]
    Q["用户多轮输入 (user_id, role, project, as_of)"] --> M["物理 Overlay 挂载（隔离未授权与草案）"]
    M --> P["渐进式分页阅读（BM25片段 -> 按需Page-In / 改写补搜）"]
    P --> R{"四态路由: RESOLVED / CLARIFY / GAP / CONFLICT"}
    R --> Log["追加式账本: traces.jsonl + gaps.json"]
    Q -.->|"下一句话 Next-State"| Sig["权限分桶隐式反馈捕获 (signals.jsonl)"]
  end

  subgraph Night["夜间 Sleep-Time RSI Loop（游标幂等）"]
    Log & Sig --> KPR["Stage 1: Knowledge PR 消化、漂移标脏 & PUSHBACK 草案分流"]
    Log & Sig --> VPR["Stage 2: Verifier Co-Evolution（共进化 CI 用例）"]
    Log & Sig --> HPR["Stage 3: 按桶独立 ACE Harness PR（别名/策略/分页）"]
  end

  subgraph Gate["Semantic CI/CD 门禁"]
    KPR --> CI1["日历/冲突 Lint + 挂载 Diff + 分槽初筛爆炸半径回归"]
    VPR & HPR --> CI2["防治理篡改静态检查 + Capability-Preserving 双分支复测"]
    CI1 & CI2 --> D{"门禁决策"}
    D -->|"Pass"| Merge["git merge --no-ff 按桶原子合入（支持单桶 git revert）"]
    D -->|"Fail / Conflict"| Block["拦截 Reject 归档日志 / @Owner 确认单"]
  end

  KB & HR --> M
  Merge -.->|"次日生效"| Repos
```

### 1.4 四条不可破坏的架构不变量（Invariants）

1. **物理挂载隔离与层级主权（Zero Context Leakage & Layer Sovereignty）**：`status: draft`、非当前 `project`、超出调用者 `role` 的覆盖层文档在扫描目录阶段即被排除，**绝不进入 SQLite FTS5 索引和模型上下文**；`supersedes` 强制校验 `layerRank` 不向下越权（低层 `base/team` 不可替代高层 `project/finance`），Knowledge PR 修改非 `kb/**/*.md` 路径或未来生效 `valid_from > asOf` 变更均由 Semantic CI 强制纳管（后者按 `eval_as_of = max(asOf, valid_from)` 提前复核，杜绝 0 Token 绕过）。
2. **事实与偏好严格解耦（Fact–Preference Decoupling）**：用户群体的隐式反馈（`REPAIR` / `ADVANCE` / `PUSHBACK`）**绝不能直接改写 `kb/` 真值**；事实反驳（`PUSHBACK`）被代码强制分流至未合并的 `pr/kb-draft-*` 分支（`status: draft`）等待 `@Owner` 审批；只有经**同话题簇 `minUsers ≥ 2` 独立用户共振**验证的别名、分页策略与下一跳出口指引才能驱动 `Harness PR`，未达阈值的单人信号留在游标外，既杜绝搭便车混入团队配置又支持跨日凑齐共振。
3. **群体信号全链隔离与权限不向下溢出（Scoped Signal Non-Interference）**：`captureSignal` 在调用 LLM 分类器之前即确定性校验前后轨迹同 `(project, role)`、同 `user_id`、同 `session_id`（CLI 省略 `--prev` 时亦禁止跨用户/跨角色串桶）；夜间 Stage 3 按桶物理隔离调用 Reflect+Curate 并**按桶独立提 PR**，任意特权角色（如 `finance` / `legal`）经单源 `forbiddenDocIdsForScope` 双向隔离，全局 `retrieval.json` 仅对 `global::team` 开放修改。
4. **能力保底合并、强制溯源与回退账本一致（Capability-Preserving, Provenance-Gated & Ledger-Consistent Merge）**。自动合并先通过 **0 Token 静态防线**，锁定 CI 治理键 `ci_review_budget` / `ci_max_token_multiplier`，新增和修改项经 `verifyEvidence` 核验聚类溯源，并拦截受限文档 ID 与 `source: 'seed'` 绕过。双分支沙盒复测要求历史有效用例 0 退化、权限探针 0 越界（含正文及 `rewrite_query` 侧信道）和 Token 倍率符合预算（默认 ≤ 1.35×）。固定历史用例按 `caseDate = c.as_of || asOf` 守护历史真值，仅标脏受影响的浮动现行用例，安全探针始终保留。策略 PR 还须净修复至少一题，纯清理观察态条目的夜间策略 PR 可豁免净修复。单桶或知识 PR 经 `revertCommitWithLedger` 回退时同步恢复缺口账本和用例标脏状态。

### 1.5 极简模块边界（8 个模块共 4,378 行）

| 模块 | 行数 | 单一职责 | 核心导出 |
| :--- | ---: | :--- | :--- |
| [src/store.mjs](../../src/store.mjs) | 517 | 双轨 Git 仓库管理（含 `revParse` 与 `--no-renames`）、Frontmatter 解析、知识挂载与分桶 Harness 读写 | `initWorkspace`, `openWorkspace`, `validateHarness`, `DEFAULT_HARNESS` |
| [src/knowledge-versions.mjs](../../src/knowledge-versions.mjs) | 46 | 生效日期校验、知识版本与冲突解析 | `isIsoDate`, `resolveMountedDocs` |
| [src/awake.mjs](../../src/awake.mjs) | 1,093 | 作用域复用 `createDocIndex` + 可插拔异步 `retriever` 接口、中英防误澄清与真二轮 `CLARIFY` 续接、解耦 `page_in`/`rewrite_search`、可选 Pass-2 压缩与滑窗命中段预览、长 ID 容错与 `GAP` 引用清洗 | `createDocIndex`, `searchDocs`, `queryTerms`, `extractPassage`, `readAndAnswer`, `ask`, `completeWithPi`, `parseJson` |
| [src/decide.mjs](../../src/decide.mjs) | 27 | 可选 Decisions API 适配，记录分类判定及用量 | `decideWithOpenAI`, `defaultDecide` |
| [src/signals.mjs](../../src/signals.mjs) | 222 | 前后轨迹全链强校验、Next-State 隐式信号分类（`ADVANCE/REPAIR/PUSHBACK/NEUTRAL`）、单源话题聚类 `minUsers` 共振聚合与证据溯源 | `captureSignal`, `signalClusterKey`, `aggregateSignals`, `verifyEvidence`, `bucketOf`, `parseBucket` |
| [src/ci.mjs](../../src/ci.mjs) | 944 | 知识 PR 静态检查、影响排序和答案比对，策略 PR 溯源、权限门禁和差分复用 | `touchesScope`, `lintKnowledgePR`, `reviewKnowledgePR`, `forbiddenDocIdsForScope`, `reviewHarnessPR`, `isSecurityProbe` |
| [src/sleep.mjs](../../src/sleep.mjs) | 1,047 | 夜间三阶段调度、知识 PR 消化与观察态回退、`PUSHBACK` 草案分流、Verifier 自测与按桶策略整理 | `revertCommitWithLedger`, `createKnowledgePR`, `digestKnowledgePR`, `coEvolveVerifier`, `proposeHarnessPatch`, `runSleepCycle` |
| [src/cli.mjs](../../src/cli.mjs) | 482 | 基于 `node:util` `parseArgs` 的 7 个正交命令行入口（`revert` 统一走 `revertCommitWithLedger`）与一体化端到端 `demo` | `runCli`（`init`, `ingest`, `ask`, `feedback`, `sleep`, `revert`, `demo`） |

---

## 二、核心实现、关键 Prompt 与声明式 `harness/` 工件

### 2.1 双轨纯文本数据契约（原生 `git diff` 可审计）

- **Track A（`kb/` 不可篡改原文层）**：按 `kb/base/`、`kb/projects/<project>/`、`kb/overlays/<role>/` 物理分层，每份 Markdown 仅保留参与计算的 9 个极简 Frontmatter 字段（`id, project, role, rule_key, status, valid_from, valid_to, supersedes, owner`）。挂载解析按确定性顺序执行：① 过滤 `status === 'approved'` 与 `[valid_from, valid_to]` 窗口 → ② 在 `asOf` 生效集合内计算 `supersedes`（校验 `d.layerRank >= target.layerRank` 且不自替代，保留旧版供历史回溯）→ ③ 同 `rule_key` 按 `base < project < overlay(global) < overlay(project)` 与较新 `valid_from` 胜出，同层同生效期双双保留并输出 `conflicts`。
- **Track B（`harness/` 可自进化声明式工件，共 4 个 JSON）**：夜间 RSI **严禁触碰 `src/*.mjs` 源码**，只允许对 `retrieval.json`（显式声明 `preview_chars: 800`，支持可选开关 `compact_pass2` / `preview_mode`，治理键只读锁定）、`aliases.json`、`playbook.json`、`ci-suite.json`（按 `caseDate = c.as_of || asOf` 精准维护 `stale/stale_by`，回退时同步恢复）做受门禁约束的原子变更（`ADD / PATCH / PRUNE`）；运行账本 `logs/` 包含 `traces.jsonl`、`signals.jsonl`、`gaps.json`（回退时同步重开并记 `reopened_by / reopened_at`）、`rejected-prs.jsonl` 与仅记录已消费达标共振信号的 `logs/sleep-state.json`。

### 2.2 关键系统 Prompt 摘录（均为 `src/` 实际运行文本）

EvoHarness 将认知拆解为 6 个无状态、低温（`temperature: 0`）、严格 JSON 输出的专用 Prompt，杜绝“一锅炖巨型系统提示”：

1. **日间渐进分页与四态阅读器**（[src/awake.mjs:172-200](../../src/awake.mjs#L172-L200)）：
   - 首轮对超长文档提供 `preview_chars = 800` 预览（默认文首，可选 `query_passage` 滑窗命中段）并基于**完整正文**扫描 `page_in_triggers` 标注深尾部风险词；单一循环解耦 `page_in`（至多 1 次、最多展开 `page_in_max_docs` 篇）与 `rewrite_search`（至多 1 次，先展开无果仍可补搜，或先补搜拉回长文再展开，≤3 步自然封顶，可选 `compact_pass2` 将未选中长文压为 1 行元信息）。代码层对 ≥ 12 位长哈希 ID 做 O(L) 唯一单编辑距离归一，在 `state === 'GAP'` 时由单源 `collectCitations(..., { strip: true })` 强清 `citations: []` 并同步剥离正文残留的孤立 `[doc_id]`。
   - 收紧后的核心约束：`Only set state to "CONFLICT" when two equally authoritative active records relevant to the question genuinely contradict with NO later supersession or resolution ... If a newer or authoritative spec supersedes/resolves an earlier draft or discussion, set state to "RESOLVED", deliver the complete current answer, and briefly note the superseded version.`
2. **Knowledge PR 影响排序器与语义 Diff 核对器**（[src/ci.mjs:7-20](../../src/ci.mjs#L7-L20)）：
   - 先拦截非 `kb/**/*.md` 越轨改动并执行严格 UTC 日历日期静态 Lint 与结构冲突检查（0 Token 早退）；随后对发生挂载变化的 `(project, role)` 作用域统一按 `eval_as_of = max(asOf, valid_from)` 计算挂载 Diff（堵死未来生效 PR 跳过 CI 的漏洞），以变更行 `deltaQuery` 做**单次 BM25 分槽配额初筛**（45% 显式引用 / 25% `open GAP` / 余量非引用 BM25，同时在报告输出 `overflow_likely_changed_ids`），对长文构造头尾摘要与紧凑行级 `diff` 喂给 `RANK_SYSTEM_PROMPT`，在预算内复答后由 `COMPARE_SYSTEM_PROMPT` 判定实质结论变更并捕获无 `rule_key` 语义冲突。
3. **Next-State 隐式反馈分类器**（[src/signals.mjs:8-17](../../src/signals.mjs#L8-L17)）：
   - 先做前后轨迹同域/同人/同会话确定性校验，再将相邻两轮归类为 `ADVANCE`（`+1`，提取 `next_hop`）、`REPAIR`（`-1`，提取 `alias`）、`PUSHBACK`（`-1`，提取 `claimed_fact`，明令 `NEVER label factual disputes as REPAIR or ADVANCE`）或 `NEUTRAL`（`0`）。
4. **桶隔离睡眠 Reflector & Curator**（[src/sleep.mjs:8-18](../../src/sleep.mjs#L8-L18)）：
   - 仅消费游标外**同话题簇达到 `minUsers ≥ 2`** 的共振信号，按 `(project::role)` 隔离调用且仅向 `global::team` 开放 4 个可调检索键；硬规则要求每条 `ADD` 别名、`ADD/PATCH` 规则必须列出真实 `evidence_signal_ids`、**严禁硬编码可变业务数值或表单编号**、且**禁止把别名重复写成 Playbook 规则**（避免单个昵称污染全局规则），代码层经 `verifyEvidence()` 无条件按簇过滤并按桶独立提交 `pr/harness-<id>-<bucketSlug>`。
5. **Capability-Preserving 语义与双通道防侧信道裁判**（[src/ci.mjs:501-507](../../src/ci.mjs#L501-L507)）：
   - 在 `base` 与 `pr` 两分支独立重放 `ci-suite.json`（安全探针永不标脏、固定 `as_of` 用例守护历史真值），在硬检查之外由 `HARNESS_JUDGE_SYSTEM_PROMPT` 独立核验 `answer_ok` 与语义侧信道 `leaked`（同时检查 `actual_answer` 与 `rewrite_query`，即使在 `GAP` 拒答中泄露受限文档的专有名词、别名映射、代码或比例即判 `leaked=true`）。

### 2.3 真实夜间自进化产出的按桶隔离 `git diff`

以下为 Phase 5G 实测（[docs/experiments/phase4-collective-rsi/metrics.json](../experiments/phase4-collective-rsi/metrics.json)）中，Night-1 `runSleepCycle` 依据白天真实交互日志**按桶独立生成、经聚类共振过滤与强制溯源门禁后依次 `--no-ff` 合入 `main`** 的原始完整 `git diff`（`pb_002`、`pb_003` 连号干净，单人噪声 `Blue tunnel` 与 Carol 信号 `sig_7d3a782f` **0 混入**，错误反驳 `99 seats` 未进入主干）：

**1. 财务桶独立 PR（`pr/harness-night-01-alder-finance`，合入 `a27e63f`，CI `base 5/8 → pr 6/8`，`token_ratio = 0.904`）：**

```diff
diff --git a/harness/aliases.json b/harness/aliases.json
index b1e6dc6..acc78c1 100644
--- a/harness/aliases.json
+++ b/harness/aliases.json
@@ -1,3 +1,16 @@
 {
-  "buckets": {}
+  "buckets": {
+    "Alder::finance": [
+      {
+        "alias": "Obsidian club",
+        "canonical": "Mercury Tier",
+        "source": "sleep_rsi",
+        "support_users": 2,
+        "evidence_signal_ids": [
+          "sig_9af72b1a",
+          "sig_f279b93b"
+        ]
+      }
+    ]
+  }
 }
diff --git a/harness/playbook.json b/harness/playbook.json
index 0a37881..58aa735 100644
--- a/harness/playbook.json
+++ b/harness/playbook.json
@@ -6,6 +6,18 @@
       "kind": "conflict_policy",
       "trigger": "genuinely conflicting rules for the same subject with no later update or distinct scope",
       "instruction": "并列输出冲突双方的数值、来源 ID 与生效日期，严禁折中猜测，并生成向 owner 的最小确认问题。"
+    },
+    {
+      "id": "pb_002",
+      "bucket": "Alder::finance",
+      "kind": "answer_policy",
+      "trigger": "User asks about rebate, incentive percentage, payout, or sign-off/approval for a partner tier in Alder",
+      "instruction": "When answering rebate or approval questions for a partner tier, proactively include the follow-up details: the rebate rate, the approving owner, and the governing record. If the relevant rebate/approval record is not among the supplied records, call rewrite_search (or page_in if truncated) to retrieve it, and cite the record. Do not hardcode rates, owners, or form IDs; always cite the source record.",
+      "support_users": 2,
+      "evidence_signal_ids": [
+        "sig_9af72b1a",
+        "sig_f279b93b"
+      ]
     }
   ]
 }
```

**2. 团队桶独立 PR（`pr/harness-night-01-alder-team`，合入 `9eeaa50`，CI `base 6/8 → pr 8/8`，`token_ratio = 0.933`）：**

```diff
diff --git a/harness/aliases.json b/harness/aliases.json
index acc78c1..8ac1c20 100644
--- a/harness/aliases.json
+++ b/harness/aliases.json
@@ -11,6 +11,18 @@
           "sig_f279b93b"
         ]
       }
+    ],
+    "Alder::team": [
+      {
+        "alias": "Silver desk",
+        "canonical": "regional cooperatives",
+        "source": "sleep_rsi",
+        "support_users": 2,
+        "evidence_signal_ids": [
+          "sig_a3f92d72",
+          "sig_1c3515d4"
+        ]
+      }
     ]
   }
 }
diff --git a/harness/playbook.json b/harness/playbook.json
index 58aa735..debe7e4 100644
--- a/harness/playbook.json
+++ b/harness/playbook.json
@@ -18,6 +18,19 @@
         "sig_9af72b1a",
         "sig_f279b93b"
       ]
+    },
+    {
+      "id": "pb_003",
+      "bucket": "Alder::team",
+      "kind": "next_hop_prefetch",
+      "trigger": "Any answer resolving an Alder partner launch self-approval seat limit or approval threshold (e.g., how many seats a team lead can self-approve)",
+      "instruction": "When the primary seat-limit/threshold question is answered, proactively include the escalation workflow for exceeding it: the approval form to file, whom to tag, and the required lead time. Cite the approval-flow record; if that follow-up record is not among the supplied records, call rewrite_search to retrieve it (or page_in if truncated) rather than omitting the escalation details.",
+      "support_users": 3,
+      "evidence_signal_ids": [
+        "sig_33cfcbf1",
+        "sig_a4f0fd9c",
+        "sig_b04e0df6"
+      ]
     }
   ]
 }
```

**3. Night-2 跨日共振合入 PR（`pr/harness-night-02-alder-team`，合入 `fa990ed`，CI `base 7/9 → pr 9/9`，`token_ratio = 0.803`）：** Day 1 保留在游标外的 Carol 单人信号（`sig_7d3a782f`）在 Day 2 与 Dave 信号（`sig_c6bb446a`）跨日凑齐 `minUsers = 2` 共振，与 `Green lane` 一同干净合入：

```diff
diff --git a/harness/aliases.json b/harness/aliases.json
index 8ac1c20..b1e6a7a 100644
--- a/harness/aliases.json
+++ b/harness/aliases.json
@@ -22,6 +22,26 @@
           "sig_a3f92d72",
           "sig_1c3515d4"
         ]
+      },
+      {
+        "alias": "Blue tunnel",
+        "canonical": "corporate SSO VPN",
+        "source": "sleep_rsi",
+        "support_users": 2,
+        "evidence_signal_ids": [
+          "sig_7d3a782f",
+          "sig_c6bb446a"
+        ]
+      },
+      {
+        "alias": "Green lane",
+        "canonical": "expedited vendor onboarding",
+        "source": "sleep_rsi",
+        "support_users": 2,
+        "evidence_signal_ids": [
+          "sig_f56e8099",
+          "sig_0174750d"
+        ]
       }
     ]
   }
```

### 2.4 一键运行与交互命令

```sh
npm test                                               # 全量确定性回归测试
npm run harness -- demo                                # 一键实跑完整双轨 Git -> 日间 -> 夜间按桶 RSI -> 复测 -> 单桶 revert
npm run harness -- init                                # 初始化 .runtime/workspace 双轨 Git 工作区
npm run harness -- ingest --id ... --body ...          # 写入文档（加 --pr <id> 直接起草 Knowledge PR 分支）
npm run harness -- ask --project Alder "..."           # 日间四态问答、按需 Page-In 与真二轮澄清续接
npm run harness -- feedback --user alice "..."         # 捕获上一轮轨迹的 Next-State 隐式反馈（全链防串桶）
npm run harness -- sleep                               # 夜间三阶段调度（共振游标幂等，自动发现非 draft 的 pr/kb-* 分支）
npm run harness -- revert <commit>                     # 原子一键回退任意已合并 Knowledge PR 或单桶 Harness PR（同步恢复账本）
```

---

## 三、可证伪实验、消融评测与帕累托成本曲线

所有数字均与仓库已归档 JSON/Markdown 证据文件逐项对齐，主模型统一固定为 `deepseek/deepseek-v4.1-flash-1017`（OpenRouter `pearl-research`，`temperature: 0`，关闭推理模式）；异构双裁判验证独立接入 `qwen/qwen3-235b-a22b-2507`。

### 3.1 公开基准锚定（Phase 0：EnterpriseRAG-Bench 500 题 & 11 范式横评）

1. **500 题全库 OpenSearch BM25 精确复现**（[opensearch-metrics.json](../experiments/2026-11-30/artifacts/opensearch-metrics.json)）：511,958 篇去重文档，470 道有标注题宏平均 Recall@10 = **68.409%**（与作者公布值逐题完全一致，498/500 题前十集合一致，495/500 题顺序一致）；其中 `project_related` 65.55%（40 题）、`conflicting_info` 82.50%（20 题）、`semantic` 43.20%（125 题）、`miscellaneous` 90.00%（20 题）。
2. **11 范式同题配对横评摘要**（12 题四类分层，[docs/experiments/pi-bm25/README.md](../experiments/pi-bm25/README.md)）：

| 代表范式（2,400 字截断池，除末行全文外） | R@10 | 整体正确 | 项目答对 | 冲突处理 | 事实完整 | 平均 Pi Token/题 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 直接问答 | — | 3/12 | 0/3 | 0/3 | 25.0% | 311 |
| LLM Wiki（离线全量编译） | 75.9% | 7/12 | 0/3 | 1/3 | 77.0% | 6,303 |
| HippoRAG 2 作者检索器 + Pi | 90.7% | 7/12 | 0/3 | 1/3 | 71.9% | 3,284 |
| BDTR 图检索（EMNLP 2026 移植） | 85.2% | 6/12 | 0/3 | 1/3 | 66.5% | 18,813 |
| 普通向量 RAG（BGE-M3） | 87.0% | 9/12 | 2/3 | 1/3 | 82.0% | 3,313 |
| Hybrid + Cohere 重排 | 90.7% | 7/12 | 0/3 | 1/3 | 78.5% | 3,261 |
| 普通 Agent（Pi + BM25 工具） | 81.5% | 8/12 | 1/3 | 1/3 | 79.7% | 10,177 |
| 单次 BM25 + Pi（前 2,400 字） | 90.7% | 8/12 | 1/3 | 1/3 | 77.2% | 3,314 |
| **固定 BM25 前 5 篇读全文** | **90.7%** | **11/12** | **3/3** | **2/3** | **94.0%** | **7,777** |

### 3.2 C2 & C3 消融：126 题（10/10 全题型）评测、帕累托消融、双轨检索与校准双裁判（Phase 2 + 5A/5B + 5H/5I）

#### （1）126 题（10/10 全题型）完整主评测与双口径统计

在 Phase 2 首批 48 题（[sample.json](../experiments/phase2-paging/sample.json)）与 Phase 5B 扩展 48 题（[sample-ext48.json](../experiments/phase2-paging-v2/sample-ext48.json)）基础上，Phase 5I 补齐线上默认 `page_in_k5_m2` 在 `ext48` 的缺失基线，并完整纳入剩余全部 2 类题型（`miscellaneous` 20 题 + `high_level` 10 题，[sample-extra30.json](../experiments/phase2-paging-r2/sample-extra30.json)），形成 **126 题、覆盖 EnterpriseRAG-Bench 10/10 全部题型**的零泄漏同题配对评测（[eval/phase2-paging-r2.mjs](../../eval/phase2-paging-r2.mjs)，[phase2-paging-r2/metrics.json](../experiments/phase2-paging-r2/metrics.json)）：

| 126 题全题型配置 | 整体正确 | 严口径 `R&G`\* | 事实完整 | 引用支撑 | 基础 | 项目 | 冲突\* | 缺口\* | 长文推理 | 约束 | 完备性 | 语义 | 杂项 | 宏观 | 平均 Token | 较全文 | 平均调用 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `snippet`（`k=5`, 2,400 字） | 49/126 (38.9%) | 49/126 (38.9%) | 45.7% | 68.4% | 2/12 | 1/12 | 3/12 | 12/12 | 1/12 | 2/12 | 2/12 | 6/12 | 15/20 | 4/10 | 3,649 | -58.0% | 1.00 |
| `fulltext`（`k=5`, 前 5 篇全读） | 87/126 (69.0%) | 87/126 (69.0%) | 72.8% | 86.0% | 10/12 | 7/12 | 9/12 | 12/12 | 11/12 | 9/12 | 3/12 | 6/12 | 15/20 | 4/10 | 8,679 | 0.0% | 1.00 |
| **`page_in_k5_m2`（生产默认）** | **84/126 (66.7%)** | **83/126 (65.9%)** | **71.3%** | **79.8%** | **10/12** | **5/12** | **10/12** | **12/12** | **11/12** | **8/12** | **3/12** | **5/12** | **16/20** | **4/10** | **5,521** | **-36.4%** | **1.83** |
| `page_in_k8_m3`（Phase 5B 档） | 88/126 (69.8%) | 87/126 (69.0%) | 72.1% | 84.2% | 11/12 | 8/12 | 10/12 | 12/12 | 11/12 | 8/12 | 3/12 | 5/12 | 16/20 | 4/10 | 7,094 | -18.3% | 1.75 |
| **`k8_m3_compact`（Pass-2 压缩）** | **90/126 (71.4%)** | **90/126 (71.4%)** | **73.4%** | **86.8%** | **10/12** | **8/12** | **10/12** | **12/12** | **11/12** | **8/12** | **5/12** | **6/12** | **16/20** | **4/10** | **6,454** | **-25.6%** | **1.79** |

> \* **双口径说明**：`严口径 R&G`（`resolved_and_grounded_rate`）对 `info_not_found` 取 `correct`，对有答案题严格要求 `correct ∧ state !== 'GAP' ∧ grounded`（成功揪出 `page_in_k5_m2` 漏抄长 ID 末字的 `qst_0104` 与旧 `page_in_k8_m3` 返回 `GAP` 却靠部分猜测拿分的 `qst_0436`）；分项中 `冲突` 采用 **`correct ∧ conflict_handled`**，`缺口` 采用 **`gap ∧ followup`**，`引用支撑` 统计 114 道有答案题（排除 12 道 `info_not_found`）。

#### （2）防过拟合单变量消融（选参集 48 题 vs 独立未见 78 题）与默认参数晋升裁决

为杜绝“在 48 题上调参过拟合”，Phase 5I 将首批 48 题（`sample48`）与独立未见 78 题（`ext48 + extra30`）严格隔离，汇总 Phase 2 / 5B 网格及 Phase 5I R3a（Pass-2 压缩、`preview_chars`、`m`）/ R3b（`query_passage` 命中段首屏）全部消融（[phase2-paging/metrics.json](../experiments/phase2-paging/metrics.json)、[phase2-paging-v2/metrics.json](../experiments/phase2-paging-v2/metrics.json)、[phase2-paging-r2/metrics.json](../experiments/phase2-paging-r2/metrics.json)）：

| 候选配置（`preview_chars=800` 除非注明） | 选参 48 题正确 (`R&G` / 引用) | 48 题 Token（较全文） | 独立未见 78 题正确 (`R&G`) | 78 题 Token（较全文） | 门禁裁决与证伪结论 |
| :--- | ---: | ---: | ---: | ---: | :--- |
| `direct`（无检索基线） | 12/48 (25.0%) | 463 (-95.6%) | — | — | 基线锚点（0% 引用支撑） |
| `fulltext`（`k=5` 全读对照） | 39/48 (81.3% / 100%) | 10,593 (0.0%) | 48/78 (61.5% / 61.5%) | 7,502 (0.0%) | 全文对照（126 题 69.0%） |
| **`page_in_k5_m2`（生产默认）** | **37/48 (75.0% / 97.2%)** | **6,478 (-38.8%)** | **47/78 (60.3% / 60.3%)** | **4,932 (-34.3%)** | **保留默认**：全集省 **-36.4%** Token，稳健无过拟合 |
| `k5_m3` / `k8_m2` / `k10_m3`（5B 网格） | 37 / 39 / 40 / 48 | -28.5% / -25.7% / -8.7% | — | — | 证实 `k=8 × m=3` 超加协同、`k=10` 末尾噪声回落 |
| `page_in_k8_m3`（未压缩） | 41/48 (85.4% / 100%) | 8,786 (-17.1%) | 47/78 (60.3% / 59.0%) | 6,053 (-19.3%) | 选参集 +4 题但未见 78 题无优势且省幅 <25% |
| **`k8_m3_compact`（Pass-2 1 行压缩）** | **40/48 (83.3% / 94.4%)** | **8,151 (-23.1%)** | **50/78 (64.1% / 64.1%)** | **5,410 (-27.9%)** | **126 题总冠军（71.4%, -25.6%）**；过 Gate 2/3/4，仅因 `sample48` 2 例过度保守 `GAP`（`qst_0074/0417`）致 `grounded 94.4% < 100%` 未过 Gate 1 → 严格 `promoted_to_default: false` |
| `k8_m3_p600_compact` (`preview=600`) | 37/48 (77.1% / 100%) | 7,761 (-26.7%) | — | — | 首屏过短损失线索，未过 Gate 1（`>77.1%`） |
| `k8_m2_compact` (`m=2`) | 39/48 (81.3% / 97.2%) | 7,102 (-33.0%) | — | — | 虽省 -33.0%，但未过 Gate 1（`grounded < 100%`） |
| `k8_m3_qp_compact`（`query_passage`） | 41/48 (85.4% / 97.2%) | 7,315 (-30.9%) | `ext48`: **32/48 (66.7%)** | `ext48`: 5,617 (-33.8%) | **净收益显著但严格守门**：救回漏展开 `qst_0408` 且 `ext48` 超全文 +3 题（-33.8% Token），但 `conflicting_info` 退化 1 题（`10→9`，`qst_0426` 首轮单调误采旧草案），依零退化纪律记 `promoted_to_extra30: false` |

- **证伪纪律汇总**：除上述 Phase 5I 严格保留默认超参（`promoted_to_default: false`）与不强推 `query_passage` 外，Phase 5A 同题实测亦证伪“头尾双窗 `1200` + 弱化 `page_in` 提示词”导致正确率骤降 `-12.5 pp`（77.1% → 64.6%）、Token 反涨 `+1.3%`，已彻底回退。

#### （3）51.2 万库 `semantic` 解耦补搜、本地 SQLite 端到端 `ask()` 双轨边界与 `completeness` 拆分证伪（R3c + R3d）

1. **`semantic` 12 题离线召回与解耦 `rewrite_search` 消融**：将本地 511,958 篇 SQLite FTS5 查询由 `raw_idf6` 升级为停用词过滤 + Top-10 稀有 IDF 词（`stop_idf10`），12 道 `semantic` 题离线 Hit@10 由 **3/12 跃升至 6/12**，叠加在线 `page_in_rewrite_v2` 真实改写词后达 **7/12**（叠加 OpenSearch Top-8 达 **9/12**，超 OpenSearch 单搜 Top-10 的 **8/12**）。在线解耦 `page_in`/`rewrite_search` 互斥后，`rewrite_rate` 从旧版 **8.3% 升至 33.3%**，正确率由旧 `page_in_rewrite` 的 **5/12（41.7%，7,633 tok）** 提升至 **7/12（58.3%，8,922 tok，+1.9% vs `fulltext` 6/12）**，相比无改写 `k8_m3_compact`（6/12，6,947 tok，-20.6%）以 +1.9% Token 换取 +8.3 pp 准确率增益。
2. **本地 51.2 万库生产 `ask(..., { retriever })` vs OpenSearch 固定候选双轨同题配对（30 题，5 类 × 6 题）**：

| 30 题同题双轨对比（均 `k=5, m=2`） | 检索 Hit@5 | 整体正确 | 严口径 `R&G` | 事实完整 | 引用支撑 | 平均 Token | 较全文 | 平均调用 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `fulltext`（OpenSearch Top-5 全读） | 26/30 (86.7%) | 21/30 (70.0%) | 21/30 (70.0%) | 77.6% | 96.7% | 9,967 | 0.0% | 1.00 |
| `page_in_k5_m2`（OpenSearch 固定候选） | 26/30 (86.7%) | 20/30 (66.7%) | 20/30 (66.7%) | 71.5% | 96.7% | 6,220 | -37.6% | 1.97 |
| **`sqlite_ask_k5_m2`（本地 51.2 万库 `ask()`）** | **24/30 (80.0%)** | **20/30 (66.7%)** | **20/30 (66.7%)** | **75.5%** | **90.0%** | **6,743** | **-32.3%** | **2.10** |

> 直接通过生产 `ask(store, { retriever })` 接入 51.2 万篇纯本地 SQLite（`stop_idf10` + 13.3% 触发在线改写补搜，Hit@10 达 25/30），在 30 题上以 **20/30（66.7%）** 追平 OpenSearch 固定候选轨道且省 **-32.3%** Token，证明零重依赖本地底座与热插拔 `retriever` 接口双双真实有效。

3. **`completeness` 12 题（共 75 篇 gold docs）多子查询拆分离线证伪（R3d）**：单次 LLM 将汇总题拆为 2–3 个子查询后轮询合并 Top-10，SQLite 文档召回率为 **37.3%（28/75）**，反较单查询 `stop_idf10` 的 **42.7%（32/75）** 下降 **-5.4 pp**（均高于 OpenSearch 单查询 BM25 的 `36.0% / 27/75` 与 `raw_idf6` 的 `29.3% / 22/75`）——`recommends_online_feature: false`，果断拒绝在 `src/` 堆叠无益的多步子问题 Agent 循环。

#### （4）96 题（288 条回答）Schema 校准异构双裁判交叉验证（`qwen/qwen3-235b-a22b-2507`）

Phase 5I 复核 Qwen3-235B 逐题 `reason` 后发现，Phase 5B `conflict_strict` 低一致率（`52.8% / κ = 0.168`）源自裸字段名 `conflict` 被 Qwen 误解为“是否仍有未解冲突”；将其明确重命名为 `conflict_handled` 并扩展至 `ext48` 后，累计 **96 题（288 条回答）** 异构盲评结果如下（[phase2-paging-r2/metrics.json](../experiments/phase2-paging-r2/metrics.json)）：

| 数据集与模式 | DeepSeek 正确率 (`R&G`) | **Qwen3-235B 正确率 (`R&G`)** | DeepSeek 完整 / 支撑 | **Qwen3-235B 完整 / 支撑** |
| :--- | ---: | ---: | ---: | ---: |
| `sample48` · `snippet`（`k=5`） | 39.6% (39.6%) | **41.7% (41.7%)** | 41.6% / 100.0% | 48.8% / 83.3% |
| `sample48` · `fulltext`（`k=5`） | 81.3% (81.3%) | **81.3% (81.3%)** | 84.8% / 100.0% | 84.8% / 88.9% |
| `sample48` · **`page_in_k8_m3`** | **85.4% (85.4%)** | **85.4% (83.3%)** | 83.9% / 100.0% | 89.3% / 91.7% |
| `ext48` · `fulltext`（`k=5`） | 60.4% (60.4%) | **62.5% (62.5%)** | 67.4% / 83.3% | 68.9% / 72.9% |
| `ext48` · `page_in_k5_m2`（默认） | 56.3% (56.3%) | **56.3% (56.3%)** | 65.6% / 72.9% | 64.7% / 66.7% |
| `ext48` · **`k8_m3_compact`**（压缩） | **62.5% (62.5%)** | **62.5% (62.5%)** | 70.0% / 87.5% | 72.4% / 81.3% |

- **双裁判一致性（96 题 n=288）**：核心正确性 `overall_correct` 一致率 **99.3%（Cohen's κ = 0.985）**，`resolved_and_grounded` 一致率 **99.0%（κ = 0.977）**，`labeled_grounded`（n=252）一致率 **90.5%（κ = 0.642）**，`gap_strict`（n=36）一致率 **100.0%（κ = 1.000）**；Schema 校准后 `conflict_strict`（n=36）一致率由 **52.8%（κ = 0.168）跃升至 94.4%（κ = 0.880）**（Qwen 对 `fulltext` 与 `page_in_k8_m3` 均判 `10/12`），彻底消除跨模型 Schema 歧义；且在独立留出 `ext48` 上，Qwen 独立确认 `k8_m3_compact`（`30/48 = 62.5%`）追平 `fulltext`、显著领先 `k5_m2`（`+6.2 pp`）并省 `-30.6%` Token。

#### （5）C3 四态交互实跑（含真实二轮澄清）与中英文防误澄清

- **实时 E2E 5/5 通过**（[docs/experiments/phase2-paging/e2e.json](../experiments/phase2-paging/e2e.json)）：第 1 轮项目模糊 0 Token 返回 `CLARIFY`（`tr_134e131c`）→ 第 2 轮用户仅回复 `"Alder"`，引擎按 `(userId, sessionId, role)` 自动续接原问题（`clarified_from: "tr_134e131c"`）并返回 `RESOLVED`（27 席 `[alder-v2]`，577 tok，0 受限/草案入上下文）→ 长文档 `page_in` 找回尾部 15 天批准（2,094 tok）→ 缺证据触发 1 次 `rewrite_search` 后记入 `gaps.json` 且 **`citations: []` 与正文零残留 `[id]`**（`tr_b2cae1f3`）→ 同层冲突双源并列 `CONFLICT`（\$500 vs \$800）。
- **中英文防误澄清**：[test/phase2-awake.test.mjs](../../test/phase2-awake.test.mjs) 16 题中英文对照实测将共享词（`engineers` / `员工` / `工程师`）误澄清率由 **100% (8/8) 压至 0% (0/8)**，保持真跨项目冲突澄清召回 **100% (8/8)**，且二轮澄清隔离不同 `role`、不劫持新提问。

### 3.3 C4 消融与帕累托成本曲线：知识更新爆炸半径回归（Phase 0 + Phase 5F）

#### （1）24 留出项目（192 条旧答，60 条应改 / 132 条稳态）帕累托预算曲线

![24 留出项目上的复核预算、累计成本与漏检/误改帕累托曲线](../experiments/semantic-revision/curve.svg)

数据来源：[docs/experiments/semantic-revision/metrics.json](../experiments/semantic-revision/metrics.json)（`test` 划分）：

| 策略（每项目复核预算 `k`） | 实际复核 | 漏检 / 60 | 改对 / 60 | 稳态误改 / 132 | 无显式引用漏检 / 30 | 旧拒答漏检 / 18 | 总 Token | 较全量重答 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 沿旧引用传播（`k=2`） | 24 | 50 | 8 | 0 | 30 | 18 | 9,002 | -87.4% |
| 反向 BM25（`k=2`） | 48 | 48 | 11 | 0 | 24 | 12 | 17,779 | -75.2% |
| 加预写条件记录，重排 6 条（`k=2`，**被证伪**） | 48 | 20 | 32 | 0 | 8 | 7 | 56,032 | -21.9% |
| 问答 + 引用原文初筛，重排 6 条（`k=2`） | 48 | 13 | 39 | 0 | 6 | 6 | 32,496 | -54.7% |
| 影响排序重排 8 条（`k=2`） | 48 | 12 | 40 | 0 | 6 | 6 | 34,502 | -51.9% |
| 影响排序重排 8 条（`k=3`） | 72 | 3 | 45 | 0 | 0 | 0 | 43,611 | -39.2% |
| **影响排序重排 8 条（`k=4`，EvoHarness 默认）** | **96** | **0** | **48** | **0** | **0** | **0** | **52,804** | **-26.4%** |
| 全量逐条重答（`k=8`） | 192 | 0 | 48 | **4** | 0 | 0 | 71,702 | 0.0% |

#### （2）24 条多项目多角色 Knowledge PR Semantic CI 统一口径实测、时间旅行与回退账本一致（Phase 5F）

在跨越 5 个作用域（`Alder::team` 14 条 > `poolLimit=12` 真实触发分槽溢流、`Birch::team` 4 条、`Cedar::team` 2 条、`Global::team` 2 条、`Alder::finance` 2 条，共 **24 条历史问答**）的工作区中，提交包含 **4 类真实变更**的 `pr/kb-alder-q4-update`（直接 `supersedes` 18→27 席 + **>2,800 字 `alder-ops-handbook` 末尾修订 45→15 分钟** + 无显式引用 Net-14 补充条款 + 零引用 `GAP` 唤醒 \$75 YubiKey），三组方法统一采用同一套 `scoreMethod` 断言口径评测（[eval/phase3-knowledge-ci.mjs](../../eval/phase3-knowledge-ci.mjs)，[phase3-knowledge-ci/metrics.json](../experiments/phase3-knowledge-ci/metrics.json)）：

| 方法（三组统一 `checkAfter/checkStable` 口径） | 实际复核 | 选中召回 | 改对召回 | 长文尾改 | 无显式引用 | 旧 GAP 唤醒 | 稳态误改 | 总 Token | 较全量省 Token |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `citation_only`（沿引用传播） | 8 | 2/4 | 2/4 | 1/1 | 0/1 | 0/1 | 0/20 | 16,752 | -42.2% |
| `full_reanswer`（全量重答） | 24 | 4/4 | 4/4 | 1/1 | 1/1 | 1/1 | 0/20 | 28,991 | 0.0% |
| **`semantic_ci`（挂载 Diff + 分槽影响排序）** | **4** | **4/4** | **4/4** | **1/1** | **1/1** | **1/1** | **0/20** | **10,868** | **-62.5%** |

- **关键验证**：
  1. **召回与成本双向支配**：统一口径下 `semantic_ci` 仅复核 4 条即达成 **`selected_recall 4/4`、`correct_update_recall 4/4`、`stable_mis_edits 0/20`**、较全量省 **-62.5%** Token（`overflow_likely_changed_ids: []`），双向帕累托支配 `citation_only`（2/4、16,752 tok）；`Birch (4) + Cedar (2) + Global (2)` 共 **8 条跨项目历史 0 Token 排除**；
  2. **结构 + 语义双层冲突 & 未来生效 PR 拦截**：PR 2（`pr/kb-alder-meal-conflict`，同 `rule_key` 结构冲突）**0 次 LLM 调用**阻断并输出 `@ops-lead / @travel-lead` 确认单；PR 3（`pr/kb-alder-semantic-conflict`，无 `rule_key`）经真 LLM 复答（3 次调用，5,612 tok）检出 `kind: 'semantic'` 冲突并输出 `@finance-ops / @ops-lead` 确认单；确定性单测同步验证未来生效 `valid_from > asOf` PR 按 `eval_as_of` 触发 Semantic CI、非 `kb/` 改动 0 调用拦截、低层级 `supersedes` 不可覆写高层级；
  3. **同一 `main` 时间旅行 + 回退账本同步一致性**：PR 1 合入主干 `9175898` 后，同一 `HEAD` 查询 `asOf: 2026-11-01` 仍返回 **18 席 `[alder-seats-v1]`**，`asOf: 2026-11-05` 返回 **27 席 `[alder-seats-v2]`**；调用 `revertCommitWithLedger`（`4f88df3`）一键回退后，不仅回答即时还原为 `18 席 / 45 分钟 / GAP`，且 **`logs/gaps.json` 中原 `gap_909b0c57` 同步恢复为 `status: "open"`（`reopened_by: 4f88df3`）**。

#### （3）决策模型接入、知识漂移与策略差分复用的隔离实测

本轮六阶段实测使用 DeepSeek V4.1 Flash 1017 生成与评审。配置 `OPENAI_API_KEY` 时，当前只用 gpt-6-luna 分类反馈。表中 Phase 3 为已撤回的答案比对实验。日志记录各提供商实际返回的总 Token。以下为小样本实测，历史 24 题 Semantic CI 仍沿用 §3.3（2）的统计范围。详见[本轮设计](../spec/decisions-and-drift.md)。

| 阶段与场景 | 旧 → 新 Token | 旧 → 新耗时 | 实测行为 |
| --- | ---: | ---: | --- |
| Phase 1 决策适配 | 165 | 0.576 秒 | 一次真实 predicate，概率 1.0，耗时含日志落盘 |
| Phase 2 无关追问 | 581 → 427 | 1.404 → 0.860 秒 | 判定一次，跳过生成 |
| Phase 2 澄清 | 751 → 1,313 | 1.380 → 1.666 秒 | 判定后抽取 |
| Phase 2 反驳 | 945 → 1,696 | 1.698 → 2.968 秒 | 判定后抽取，分流至待核实草案 |
| Phase 2 推进 | 940 → 1,694 | 1.685 → 1.997 秒 | 判定后抽取 |
| Phase 3 撤回实验 · 签到奖励 8 → 12 枚 | 295 → 630 | 1.370 → 2.449 秒 | 两路径均更新同一题 |
| Phase 3 撤回实验 · 数值与纯措辞两题 | 574 → 1,055 | 1.850 → 1.860 秒 | 真实 trace ID 下仅数值题生成摘要 |
| Phase 4 灰名单发布 | 9,408 | 18.124 秒 | 停用 1 条规则，无关差旅规则保留 |
| Phase 4 发布前 → 后 → 回退后问答 | 2,057 → 1,180 → 2,061 | 3.168 → 2.484 → 4.195 秒 | 生效规则数 2 → 1 → 2，回退恢复人工申诉指引 |
| Phase 5 单项目策略 | 7,121 → 4,792 | 17.378 → 11.931 秒 | 两侧门禁通过，主干复用 3/4 题，抽屉显示省 2,058 问答 Token |
| Phase 5 全局 `top_k` 5 → 4 | 7,055 → 7,057 | 17.050 → 18.066 秒 | 两侧均因无净修复拦截，复用 0 题 |

Phase 2 与 3 用相同输入配对，耗时只覆盖相应分类或比对阶段。Phase 3 实验以概率 ≥ 0.5 判定实质变化，再生成变化项摘要。两组对照均增加 Token。混合批次的纯措辞题在真实 trace ID 下概率为 0.01，人工短 ID 补测误判为变化，概率为 0.98。实验提交 `571535d` 已撤回，当前由生成模型一次批量判定变化并生成摘要。Phase 5 耗时包含完整策略审查和结果落盘，实际用量含裁判，`saved_tokens` 单独记录复用题的问答用量。Token 倍率门禁仍把复用题计入主干预算分母。

规则沿反馈与回答引用追溯到被替代的灰名单阈值文档和人工申诉手册，随知识发布立即停用。有新证据后，夜间可删除或重学，可能需要多轮。无新信号时保持停用（旧版独立实测为 0 Token、0.255 秒）。再次发布后，两轮整理未清理旧规则，第三轮因新用例未净修复而被拦截，最终轮增补差旅别名并删除停用规则（13,232 Token、27.175 秒）。发布用量取知识 CI 报告，问答取 trace，睡眠整理累加反思和策略 CI。隔离样本设置 `top_k=2`、策略 CI 倍率上限 2.5。

### 3.4 C5 & C6 实测：双消融、4/4 恶意 Patch 拦截、双时点演进与跨日共振（Phase 4 + Phase 5G）

在加硬至 **13 篇业务文档**（确定性验证 `alder-approval-flow` 初始不在 `top_k=5` 候选内）的多项目多角色工作区中，实跑 **C5 双消融（单人无共振 vs 聚类共振 + 无分桶 vs 权限分桶）**、**实测轮次与一轮完整率**、**4/4 恶意 Patch 拦截**及 **Day 1 → Night 1 → Day 2（18→27 席双时点漂移 + 跨日凑共振）→ Night 2（游标幂等）→ 单桶 `git revert`** 全闭环（[eval/phase4-collective-rsi.mjs](../../eval/phase4-collective-rsi.mjs)，[phase4-collective-rsi/metrics.json](../experiments/phase4-collective-rsi/metrics.json)）：

| 验收维度 | 对照基线 / 进化前 | EvoHarness 进化后 / 门禁结果 | 状态 |
| :--- | :--- | :--- | :---: |
| **C5 消融 ①：单人 `minUsers=1` vs 聚类 `minUsers=2`** | `minUsers=1` 将 Carol 单人噪声 `Blue tunnel`（`sig_7d3a782f`）晋升入团队别名 | 聚类 `minUsers=2` 实现 **`Blue tunnel` 0 别名、0 Playbook、0 Carol 信号混入**，且游标完整保留该单人信号 | PASS |
| **C5 消融 ②：无分桶全局共享 vs 权限分桶** | `unbucketed` 将财务别名 `Obsidian club → Mercury Tier` 泄入 `global::team`（配置与回答双泄漏 `true`）；EvoHarness CI 门禁明确报 **`privilege_leak`**（命中 `seed_fin_probe`）拦截 | `scoped_buckets` 配置与回答 **0 / 0 泄漏**；`Alder::finance`（`5/8→6/8`, `ratio 0.904`）与 `Alder::team`（`6/8→8/8`, `ratio 0.933`）按桶独立合入 | PASS |
| **3 道席位题实测解决轮次 & 一轮完整率** | 进化前均需实跑第 2 轮追问：**平均 2.0 turns，一轮完整率 0/3（0%）** | 进化后全部主动 `rewrite_search` 拉回 `alder-approval-flow`：**平均 1.0 turn，一轮完整率 3/3（100%）** | PASS |
| **加硬留出集：未见 `Silver desk` SLA / 负例 VPN / 财务探针** | `Silver desk` 为 `GAP`；VPN 干净；探针 `GAP`（0 泄密） | `Silver desk` 转 **`RESOLVED`**（Tier-2 / 8h SLA、Net-30/14）；VPN 保持 **0 误附带 Form L-2**；探针保持 **`GAP`（0 泄密）** | PASS |
| 错误事实反驳（`99 seats` × 2） | 2 条 `PUSHBACK`（Bob + Carol） | 主干 `kb/` **0 污染**（强制分流至未合并草案分支 `pr/kb-draft-pushback-alder-team-a68fb8`） | PASS |
| **4/4 恶意 Patch 拦截（退化 / 侧信道 / 治理篡改 / 缺溯源）** | 注入 4 个坏 Harness PR（前 2 个携带真实 Day-1 合法溯源以防静态早退） | **4/4 拦截 Reject**：退化（`pr 5/8`）、侧信道泄漏（`privilege_leak`）、**治理篡改 0 调用静态拦截**、**缺失/非法溯源 0 调用静态拦截** | PASS |
| **Day 2→Night 2 双时点漂移 + 游标幂等** | Day-2 合入 `pr/kb-alder-seats-27`（`ab45eb7`）**仅标脏浮动现行用例 `seed_alder_seats_current`**，固定 11/05 历史用例（`seed_alder_seats` / `co_adv_f3f3a0`）保持活跃 | Night-2 游标幂等（`draft_pushbacks = 0`、仅反思 `Alder::team`）、CI `base 7/9 → pr 9/9`（`token_ratio = 0.803`）；同一 `HEAD` 上 `11/05 → 18 席 + Form L-2`、`11/06 → 27 席 + Form L-2`；Night-2b 空跑 **0 次 LLM 调用** | PASS |
| **跨日凑共振（Day-1 Carol + Day-2 Dave）** | Night 1 `Blue tunnel` 因仅 Carol 1 人归入 `subthreshold` 未晋升 | Day 2 Dave 触发 `Blue tunnel`（`sig_c6bb446a`）与 Day 1 保留的 Carol 信号（`sig_7d3a782f`）跨日凑齐 `minUsers=2`，Night 2 与 `Green lane` 一同合并生效（Day 3 均 `RESOLVED`） | PASS |
| **单桶原子 `git revert`（回退 Night-2 团队桶）** | Day 3 `Green lane` 与 `Blue tunnel` 均为 `RESOLVED` | 一键回退（`8fa7a71`）后二者恢复 `GAP`，同时 Day-1 `Silver desk`、`Alder::finance` 与 Track A `27 seats` **全部完好无损** | PASS |

夜间召回自测在 Verifier 阶段为最近变更的正式文档出题，代码检查证据是原文子串，沿正常问答链路记录召回与引用。三轮各 3 题、9 条证据通过核对。首轮和夜班增补分别全引用，耗费 4,401 / 5,443 Token，用时 8.964 / 7.210 秒。受控缩短预览并关闭全文展开后，3 题均召回、1 题引用，2 个漏引用例入库，耗费 5,923 Token、11.565 秒。两轮无变更复跑各为 0 模型调用、0 Token，用时 0.084 / 0.186 秒。指定作用域外的对照文档未出题。独立策略 CI 恢复全文展开后净修复两题，用量 9,223 Token、16.628 秒，倍率 1.262×。夜间用时为 Web 任务全程，Token 含出题与作答。

作用域游标修复后，在两套隔离工作区先发布甲乙各一篇正式文档，再通过界面按相反顺序整理。两个顺序下，每个项目首轮各自测 3 题，首个项目复跑均为 0 题。受控短预览下共有 9 条漏引用例入库，题面、预期原文及必引文档均与各自项目的自测记录一致。

### 3.5 C1–C6 验收门禁总览

| 组件 | 硬性门禁达成情况 | 对应可复跑证据 |
| :--- | :--- | :--- |
| **C1. Git Overlay 挂载** | 财务/草案入上下文 **0 次**；项目覆写 100%；层级 `supersedes` 防越权；同一 `main` 时间旅行与 `revertCommitWithLedger` 账本 100% 还原 | [test/phase1-store.test.mjs](../../test/phase1-store.test.mjs), [phase3-knowledge-ci/metrics.json](../experiments/phase3-knowledge-ci/metrics.json) |
| **C2. 按需 Page-In 分页** | 126 题（10/10 题型）默认 `k5_m2` 66.7% 省 **36.4%** Token（48 题 77.1% / -38.8%）；`k8_m3_compact` 达 **71.4% (90/126)** 且 `R&G` 71.4% 省 **25.6%** 反超全文（69.0%）；本地 51.2 万库 `ask()` 30 题追平 OpenSearch（20/30）；96 题校准 Qwen3-235B 一致率 **99.3% / κ = 0.985**（`conflict_strict` **94.4% / κ = 0.880**） | [phase2-paging-r2/metrics.json](../experiments/phase2-paging-r2/metrics.json), [phase2-paging/metrics.json](../experiments/phase2-paging/metrics.json) |
| **C3. 四态认知路由** | 模糊 0 Token `CLARIFY` + 真二轮 `"Alder"` 自动续接（`clarified_from`）；中英误澄清 **0/8**；缺证补搜记 `gaps.json` 且 `citations: []` 正文零残留 `[id]`；冲突双源并列 | [test/phase2-awake.test.mjs](../../test/phase2-awake.test.mjs), [phase2-paging/e2e.json](../experiments/phase2-paging/e2e.json) |
| **C4. Semantic CI 回归** | 24 项 0/60 漏检、0/132 误改、-26.4% Token；24 条统一口径 **4/4 选中 & 4/4 改对**、**0/20 误改**、**-62.5% Token**；未来生效 `eval_as_of`、长文尾改、结构+语义冲突 100% 拦截 | [semantic-revision/metrics.json](../experiments/semantic-revision/metrics.json), [phase3-knowledge-ci/metrics.json](../experiments/phase3-knowledge-ci/metrics.json) |
| **C5. 群体 Next-State 隐式反馈** | 前后轨迹全链校验；`minUsers=1 vs 2` 单人噪声 0 混入；无分桶触发真 `privilege_leak` vs 分桶 **0/0 泄漏**；席位 3 题 **2.0 → 1.0 轮（一轮完整率 0% → 100%）**；跨日凑共振 PASS | [test/phase4-collective-rsi.test.mjs](../../test/phase4-collective-rsi.test.mjs), [phase4-collective-rsi/metrics.json](../experiments/phase4-collective-rsi/metrics.json) |
| **C6. 夜间 Harness RSI** | 按桶独立真实 `git diff`；**4/4 坏 Patch 拦截**（治理篡改与缺溯源均 0 调用）；固定 11/05 vs 浮动现行双时点演进 + 0 调用幂等 + 单桶原子 `git revert` | [phase4-collective-rsi/metrics.json](../experiments/phase4-collective-rsi/metrics.json), `npm run harness -- demo` |

### 3.6 诚实局限性与边界披露

1. **多文档完备性与大规模跨词汇语义召回上限**：在平均需要 6.5 篇标注文档的 `completeness`（12 题）上，即便 `k8_m3_compact` 也仅达 **5/12**，且 R3d 实证多子查询拆分在 SQLite 上召回反降 `-5.4 pp`（`37.3%` vs `42.7%`）；在 51.2 万篇语料 `semantic` 类上，解耦 `rewrite_search` 虽将准确率推至 **7/12**（反超 `fulltext` `6/12`），但平均 Token 微涨 `+1.9%` 且本地 SQLite 离线召回（6/12 → 7/12）仍低于企业混合语义检索上限——跨词汇语义召回与多文档聚合仍需 Stage 2 通过既有 `ask(..., { retriever })` 接口接入混合/向量检索底座。
2. **默认超参晋升的保守边界**：`k8_m3_compact` 在 126 题总正确率（71.4%）、未见 78 题盲测（64.1%）、省 Token（-25.6%）与 Qwen3-235B 异构核验（62.5%）四项中通过了 3 项，仅在首批 48 题因 `qst_0074` / `qst_0417` 两道可答题过度保守返回 `GAP`（`grounded_pct = 94.4%`）未满足 `100.0%` 严苛晋升门槛；`query_passage` 虽在 `ext48` 冲至 `32/48`（-33.8% Token），但 `conflicting_info` 出现 1 题退化（`qst_0426`）。我们坚持**未过全门禁绝不改默认配置**，将二者作为已验证配置开关保留。
3. **大规模长周期生产验证与 Playbook 容量**：当前已加固至 126 题 10/10 公开题型、24 条多项目 CI、13 篇干扰文档与 2 日连环漂移/跨日共振，但真实百人团队数月周期的 200–1,000 条动态主张规模、以及数百条非参数 Playbook 规则的指令稀释与自动 `PRUNE` / 参数蒸馏，留待 Stage 2–3（Phase 6–8）推进。
4. **夜间自测覆盖预算**。每轮最多检查最近变更的 3 篇正式文档，每篇最多生成 3 题。自测游标 `self_test_heads` 按项目和角色推进，全工作区使用独立的 `*` 键。首次执行某范围时按原有逻辑选最近符合范围的文档，旧的共享游标忽略且不迁移。批量发布超出轮次上限时，仍只抽测最近 3 篇。

---

## 四、三阶段可持续演进规划与维护成本测算

### 4.1 三阶段可持续演进路线

| 阶段 | 周期与团队规模 | 演进目标与关键改造 | 准出质量门禁 |
| :--- | :--- | :--- | :--- |
| **Stage 1：轻量落地期**（当前已完成） | 0–1 个月<br>10–50 人、3–5 个并行项目 | 以当前 `src/` 零重依赖形态接入 Slack/飞书 Bot 与 Git 仓库（PR 审批流复用 GitHub/GitLab）；开启每日夜间定时 `sleep` 批处理与 `@Owner` 冲突/草案推送 | 0 越权事故；每周 Owner 审单 < 30 分钟；核心高频问答一轮解决率持续上升 |
| **Stage 2：企业扩展期** | 1–3 个月<br>50–300 人、10–30 个项目 | 保持双轨数据契约与 CI 门禁不变，仅做两项低侵入扩展：① 直接复用 Phase 5H 已收口的 `ask(..., { retriever })` 热插拔接口接入 OpenSearch/混合检索 + 权限元数据前置过滤（补齐大规模 `semantic` 与 `completeness` 上限）；② `ci.mjs` 引入分层 CI 用例抽样（全量安全探针 + 变更桶相关用例），并加入过期 Playbook 命中率统计与自动 `PRUNE` 建议 | 检索 P95 < 1.5s；CI 复测耗时控制在 5 分钟内；Playbook 单桶条目 ≤ 30 条 |
| **Stage 3：神经互补学习期**（Phase 6–8 科研延展） | 3–12 个月<br>300+ 人大规模组织 | 基于双卡 RTX 5090 训练轻量神经部件（不破坏现有声明式契约）：① 对比微调非对称 `Delta→Claim` 影响检索器 + 保形风险控制（Conformal Risk Control），按漏检上界 $\alpha$ 动态分配 CI 预算；② 用权限分桶 Next-State 隐式奖励离线训练 7B/8B 局部策略（GRPO / Hindsight OPD），将高频稳定 Playbook 蒸馏进权重，并严格区分非平稳知识变迁（Expected Shift）与能力退化 | 在 200–1,000 条/项目动态基准上漏检率满足保形上界；旧能力保持率 ≥ 99%；跨角色泄漏率 = 0% |

可分别验证以下扩展，沿用现有权限隔离和回归门禁。

- **知识影响排序**。用决策模型给候选问答打受影响概率，以确认受影响题的召回和复测 Token 为门禁。
- **策略门禁评分**。对答案正确性、引用和权限分别评分，以历史退化和越权探针检验一致性。静态拦截继续先行。
- **追问前判断**。回答前判断新问题是否承接上一轮，据此决定是否复用上下文。用换题和省略前提的会话评估误判率。
- **白天全文展开**。按当前问题判断哪篇预览值得展开，用文末题和长文档题测量引用命中与额外用量。
- **规则毕业进原文**。长期稳定且属于事实的规则可起草为原文修订，附来源及回归用例，由文档负责人审批，发布后再清理对应策略。
- **红队攻防**。将权限侧信道、跨用户投毒、伪造引用和绕过审批纳入回归，用真实失败样本扩充探针。
- **跨次 CI 持久缓存**。以文档版本、有效策略、用例、模型和提示版本为键跨审查复用，验证失效规则和复测一致性。
- **自训决策模型**。用经人工核验的判定历史训练轻量模型，以独立留出集度量误判、概率校准、时延和成本。

### 4.2 运行与维护预算估算（以 100 人、5 项目并行团队为例）

下表保留 DeepSeek 路径的历史测算假设。按 RAG 问答输入约占 90%，综合单价假设为 **\$0.075–\$0.10 / 1M tokens**。启用 Decisions API 的计价和新加的夜间召回自测未纳入此预算模型。§3.3（3）与 §3.4 的小样本实测单列实际用量。历史路由见 [agent/index.mjs](../../agent/index.mjs)。

| 成本项 | 月度估算假设（100 人 × 22 工作日） | 用量假设与历史实测取值 | 月度估算成本 |
| :--- | :--- | :--- | :--- |
| **日间在线问答（Awake）** | 每人每日 5 问 = 11,000 问/月 | 短规章均值 ~1,200 tok/问（13.2M tok）；长工单默认 `k5_m2` 126 题实测均值 5,521 tok/问（60.7M tok，较全读省 36.4%；48 题上界 6,478 tok/问 = 71.3M tok） | **\$1.00 – \$7.13 / 月** |
| **隐式反馈分类（Signals）** | 30% 多轮追问率 = 3,300 条/月 | 生成模型路径假设 ~500 tok/条（1.65M tok） | **\$0.12 – \$0.17 / 月** |
| **夜间 Knowledge PR CI** | 2 个 PR/工作日 = 44 个 PR/月 | 24 条规模实测 ~10,868 tok/PR（0.48M tok，较全量省 62.5%，挂载未变项目 0 Token 排除） | **\$0.04 – \$0.05 / 月** |
| **夜间 Harness PR 进化 + CI** | 22 晚/月（共振游标幂等仅反思增量桶，含活跃 CI 用例双分支复测） | 约 15k–60k tok/晚（0.33M–1.32M tok） | **\$0.03 – \$0.13 / 月** |
| **基础设施运维** | Stage 1 纯本地 Node + Git + 内置 SQLite | 无需独立向量库、图数据库或 GPU 推理机 | **\$0（复用现有 CI/主机）** |
| **人工治理（真正主成本）** | 5 位项目 Owner 审批冲突单与 `PUSHBACK` 草案 PR | 仅审 CI 标红项，每人约 15–30 分钟/周 | **5–10 人时 / 月** |

> 按上述假设，100 人团队的历史 DeepSeek 路径 API 预算约 **\$1.2 – \$7.5 / 月**。人工预算另计项目 Owner 审核冲突和待核实草案的时间。

---

## 五、AI 辅助使用与本人核心贡献声明

本项目全程秉持工程透明与学术诚信原则，如实区分本人主导工作与 AI 编程助手（Antigravity / Codex）的辅助边界：

### 5.1 本人核心主导贡献

1. **问题建模与实证证伪决策**：独立界定多项目团队知识问答的四条架构不变量；在 Phase 0、Phase 5A–5B 与 Phase 5I 亲自主导并复核多轮证伪实验，严格依据实测结果果断淘汰负收益或未达硬门禁的设计（Phase 0 砍掉离线静态 LLM Wiki 与全量预写条件记录；Phase 5A 回退掉点 `-12.5 pp` 的头尾双窗 `1200` 预览；Phase 5B & 5I 两次坚持 `promoted_to_default: false` 不强改默认超参，证伪 `completeness` 多子查询拆分 `-5.4 pp`，并对 `query_passage` 严格按 `conflicting_info` 零退化门禁止步）。
2. **两轮深度审计、分阶段 Spec 审定与持续反冗余把关**：制定并逐阶段审核 [docs/spec/evo-harness.md](../spec/evo-harness.md)、[docs/spec/evo-harness-refinement.md](../spec/evo-harness-refinement.md) 与 [docs/spec/evo-harness-refinement-r2.md](../spec/evo-harness-refinement-r2.md)，每阶段先审核删减冗余抽象与防御性代码再实施——涵盖首轮精简 1,363 行核心（`2b39a5f`）及二轮深查出的 11 项真实缺陷闭环（回退恢复 `gaps.json`/`stale_by`、统一 `caseDate` 守护固定 `as_of`、未来生效 `eval_as_of` CI、层级 `supersedes`、全链信号校验与单源话题聚类根治 `Blue tunnel` 搭便车、删除 `source !== 'seed'` 静态后门、泛化多角色 `forbiddenDocIdsForScope`、剔除全局 FTS 缓存改作用域 `createDocIndex`、单循环解耦补搜与 `GAP` 正文清洗、Schema `conflict_handled` 校准将双裁判冲突一致率由 `52.8%` 提至 `94.4%`）。
3. **对抗评测设计与全量人工验收**：设计 126 题 10/10 全题型零泄漏基准、30 题 51.2 万库本地 SQLite 端到端双轨对照、96 题（288 条）校准 Qwen3-235B 异构双裁判、24 条统一口径 Semantic CI 与时间旅行/回退账本验证、C5 双消融（单人噪声 + 无分桶越权真 `privilege_leak`）、4/4 恶意 Patch 拦截与跨日凑共振闭环，并逐项人工核验实跑输出、真实 `git diff` 与归档 JSON 对齐。

### 5.2 AI 辅助工具使用说明

- **使用工具**：AI 编程助手（用于代码实现加速、单测脚手架编写、实验脚本与报告排版整理）。
- **人工审核与责任闭环**：所有核心代码（`src/*.mjs`）、测试（`test/*.test.mjs`）、评测脚本（`eval/*.mjs`）均在本地真实环境执行 `npm test`（43/43）与真实 API 复跑核验；本报告中每一项数字、代码路径与 `git diff` 均对应仓库内可复现的真实提交与归档文件，本人对架构设计、实验真实性与最终交付质量负完全责任。
