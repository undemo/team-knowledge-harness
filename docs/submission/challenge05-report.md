# EvoHarness：面向多项目并行团队的双轨 Git 与睡眠自进化知识问答 Agent（赛题 5 交付总报告）

> **仓库分支**：`feat/evo-harness` · **核心代码**：`src/` 仅 6 个零重依赖 ESM 模块（共 2,803 行）· **核心基座**：Node.js 22+ 内置 `node:sqlite`（FTS5）+ 原生 Git + Pi Agent Core（DeepSeek V4.1 Flash 1017）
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

1. **物理挂载隔离（Zero Context Leakage）**：`status: draft`、非当前 `project`、超出调用者 `role` 的覆盖层文档在扫描目录阶段即被排除，**绝不进入 SQLite FTS5 索引和模型上下文**。
2. **事实与偏好严格解耦（Fact–Preference Decoupling）**：用户群体的隐式反馈（`REPAIR` / `ADVANCE` / `PUSHBACK`）**绝不能直接改写 `kb/` 真值**；事实反驳（`PUSHBACK`）被代码强制分流至未合并的 `pr/kb-draft-*` 分支（`status: draft`）等待 `@Owner` 审批；只有经多人共振验证的别名、分页策略与下一跳出口指引才能驱动 `Harness PR`。
3. **群体信号权限不向下溢出（Scoped Signal Non-Interference）**：`signals.jsonl` 的 `bucket` 强制由上一轮轨迹 `prevTrace` 的 `(project, role)` 确定性推导（CLI 省略 `--prev` 时禁止跨用户/跨角色串桶）；夜间 Stage 3 按桶物理隔离调用 Reflect+Curate 并**按桶独立提 PR**，高权限桶（如 `Alder::finance`）与低权限桶（`Alder::team`）上下文完全不见面，且禁止非 `team` 桶修改全局 `retrieval.json`。
4. **能力保底合并与防治理篡改（Capability-Preserving & Tamper-Proof Merge）**：任何 `Harness PR` 想自动合并，必须先通过 **0 Token 静态防篡改检查**（严禁修改 CI 治理键 `ci_review_budget` / `ci_max_token_multiplier` 及越界检索参数），再通过双分支沙盒对照复测，同时满足：**净修复目标新错 ≥ 1 + 历史有效用例 0 退化 + 权限探针 0 越界（含正文侧信道语义检查，且安全探针永不因知识漂移被标脏跳过）+ Token 倍率 ≤ `ci_max_token_multiplier`（1.35×）**；某桶失败绝不连坐其他桶，且支持单桶原子 `git revert`。

### 1.5 极简模块边界（零重依赖，6 个模块共 2,803 行）

| 模块 | 行数 | 单一职责 | 核心导出 |
| :--- | ---: | :--- | :--- |
| [src/store.mjs](../../src/store.mjs) | 335 | 双轨 Git 仓库管理、Frontmatter 解析、确定性 Overlay 挂载与分桶 Harness 读写 | `initWorkspace`, `openWorkspace`, `mountKnowledge`, `readScopedHarness`, `mergeBranch`, `revertCommit` |
| [src/awake.mjs](../../src/awake.mjs) | 449 | 内存 FTS5 中英文检索与防误澄清、作用域别名扩展、按需 `page_in`/`rewrite_search`、长 ID 容错与四态路由 | `searchDocs`, `readAndAnswer`, `ask`, `completeWithPi`, `parseJson` |
| [src/signals.mjs](../../src/signals.mjs) | 133 | Next-State 隐式信号分类（`ADVANCE/REPAIR/PUSHBACK/NEUTRAL`）、桶内多用户共振聚合与证据溯源校验 | `captureSignal`, `aggregateSignals`, `verifyEvidence` |
| [src/ci.mjs](../../src/ci.mjs) | 750 | 统一 Semantic CI：严格日历与结构/语义冲突拦截、分槽初筛与长文 Diff 回归；Harness 防篡改/防遗忘/防侧信道门禁 | `lintKnowledgePR`, `reviewKnowledgePR`, `reviewHarnessPR`, `isSecurityProbe` |
| [src/sleep.mjs](../../src/sleep.mjs) | 653 | 夜间三阶段调度（游标幂等）：Knowledge PR 消化与漂移标脏 + `PUSHBACK` 草案分流 → Verifier 协同进化 → 按桶独立 ACE `Harness PR` | `createKnowledgePR`, `digestKnowledgePR`, `coEvolveVerifier`, `proposeHarnessPatch`, `runSleepCycle` |
| [src/cli.mjs](../../src/cli.mjs) | 483 | 基于 `node:util` `parseArgs` 的 7 个正交命令行入口（含 `feedback` 防跨角色串桶）与一体化端到端 `demo` | `init`, `ingest`, `ask`, `feedback`, `sleep`, `revert`, `demo` |

---

## 二、核心实现、关键 Prompt 与声明式 `harness/` 工件

### 2.1 双轨纯文本数据契约（原生 `git diff` 可审计）

- **Track A（`kb/` 不可篡改原文层）**：按 `kb/base/`、`kb/projects/<project>/`、`kb/overlays/<role>/` 物理分层，每份 Markdown 仅保留参与计算的 9 个极简 Frontmatter 字段（`id, project, role, rule_key, status, valid_from, valid_to, supersedes, owner`）。挂载解析按确定性顺序执行：① 过滤 `status === 'approved'` 与 `[valid_from, valid_to]` 窗口 → ② 在 `asOf` 生效集合内计算 `supersedes`（保留旧版供历史回溯）→ ③ 同 `rule_key` 按 `base < project < overlay(global) < overlay(project)` 与较新 `valid_from` 胜出，同层同生效期双双保留并输出 `conflicts`。
- **Track B（`harness/` 可自进化声明式工件，共 4 个 JSON）**：夜间 RSI **严禁触碰 `src/*.mjs` 源码**，只允许对 `retrieval.json`（显式声明 `preview_chars: 800`，治理键只读锁定）、`aliases.json`、`playbook.json`、`ci-suite.json`（支持知识漂移 `stale/stale_by` 标记）做受门禁约束的原子变更（`ADD / PATCH / PRUNE`）；运行账本 `logs/` 除 `traces.jsonl`、`signals.jsonl`、`gaps.json`、`rejected-prs.jsonl` 外，以 `logs/sleep-state.json` 持久化已消费信号游标实现多日幂等。

### 2.2 关键系统 Prompt 摘录（均为 `src/` 实际运行文本）

EvoHarness 将认知拆解为 6 个无状态、低温（`temperature: 0`）、严格 JSON 输出的专用 Prompt，杜绝“一锅炖巨型系统提示”：

1. **日间渐进分页与四态阅读器**（[src/awake.mjs:113-142](../../src/awake.mjs#L113-L142)）：
   - 首轮对超长文档仅提供显式 `preview_chars = 800` 预览并标注截断总长与 `page_in_triggers` 风险词，提供三个互斥动作：`page_in`（最多展开 `page_in_max_docs = 2` 篇长文）、`rewrite_search`（证据缺失前改写补搜 1 次，或由适用 Playbook 规则触发以拉取首轮未命中的后续流程文档；Pass 2 新追加长文按 `snippet_chars = 2400` 展示）、`answer`（`RESOLVED / CONFLICT / GAP`）。代码层对 ≥ 12 位长哈希 ID 做 O(L) 唯一单编辑距离归一，面对短 ID 或歧义拒绝瞎猜。
   - 核心约束：`ALWAYS cite inline inside "answer" using the EXACT verbatim record ID in brackets ... If two active records relevant to the question genuinely contradict without resolution, set state to "CONFLICT", present both sides with sources/dates/owners, and put one minimal confirmation question in followup.`
2. **Knowledge PR 影响排序器与语义 Diff 核对器**（[src/ci.mjs:7-20](../../src/ci.mjs#L7-L20)）：
   - 先执行严格 UTC 日历日期静态 Lint 与结构冲突检查（静态错误 0 Token 早退）；随后对发生挂载变化的 `(project, role)` 作用域，以变更行 `deltaQuery` 做**单次 BM25 驱动的分槽配额初筛**（`poolLimit = max(12, budget*3)`，45% 显式引用 / 25% `open GAP` / 余量非引用 BM25，防止显式引用溢出饿死 `GAP` 与无引用项），并对长文档构造头尾摘要与紧凑行级 `diff` 喂给 `RANK_SYSTEM_PROMPT`；在预算内独立重答后，由 `COMPARE_SYSTEM_PROMPT` 批量判定实质结论变更，同时捕获无 `rule_key` 的语义冲突。
3. **Next-State 隐式反馈分类器**（[src/signals.mjs:8-17](../../src/signals.mjs#L8-L17)）：
   - 将相邻两轮对话归类为 `ADVANCE`（`+1`，提取 `next_hop`）、`REPAIR`（`-1`，提取 `alias`）、`PUSHBACK`（`-1`，提取 `claimed_fact`，明令 `NEVER label factual disputes as REPAIR or ADVANCE`）或 `NEUTRAL`（`0`）。
4. **桶隔离睡眠 Reflector & Curator**（[src/sleep.mjs:8-18](../../src/sleep.mjs#L8-L18)）：
   - 仅消费 `logs/sleep-state.json` 游标外的增量信号，一次只接收单个 `(project::role)` 桶内达到 `minUsers ≥ 2` 共振的信号且仅透传 4 个可调检索参数（不暴露 CI 治理键）；硬规则要求每条新增别名/规则必须列出真实 `evidence_signal_ids`、**严禁把可变业务数值或表单编号硬编码进 Playbook**（必须写成“从挂载记录中检索并引用”的程序化指引），代码层再经 `verifyEvidence()` 确定性校验信号归属与独立用户数，并按桶独立生成 `pr/harness-<id>-<bucketSlug>`。
5. **Capability-Preserving 语义与防侧信道裁判**（[src/ci.mjs:465-471](../../src/ci.mjs#L465-L471)）：
   - 对 `base` 与 `pr` 两分支独立重放 `ci-suite.json`（自动跳过因知识漂移被 Stage 1 标脏的过时用例，但安全探针永不标脏、永不跳过），在硬检查（`expected_state`、`must_cite`、`forbidden_doc_ids` 挂载/引用/正文命中）之外，由 `HARNESS_JUDGE_SYSTEM_PROMPT` 独立核验 `answer_ok` 与语义侧信道 `leaked`（即使未暴露文档 ID，只要正文中出现受限文档的机密数字、代码或比例即判越权）。

### 2.3 真实夜间自进化产出的按桶隔离 `git diff`

以下为 Phase 5D 实测（[docs/experiments/phase4-collective-rsi/metrics.json](../experiments/phase4-collective-rsi/metrics.json)）中，Night-1 `runSleepCycle` 依据白天真实交互日志**按桶独立生成、逐桶通过 CI 门禁后依次 `--no-ff` 合入 `main`** 的原始完整 `git diff`（`pb_002`、`pb_003`、`pb_004` 连号无遗漏，单人噪声 `Blue tunnel` 未被提升，错误反驳 `99 seats` 未进入主干）：

**1. 财务桶独立 PR（`pr/harness-night-01-alder-finance`，合入 `66c3d13`，CI `base 4/7 → pr 5/7`，`token_ratio = 0.896`）：**

```diff
diff --git a/harness/aliases.json b/harness/aliases.json
index b1e6dc6..cab70c6 100644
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
+          "sig_f2b70633",
+          "sig_ec645ccf"
+        ]
+      }
+    ]
+  }
 }
diff --git a/harness/playbook.json b/harness/playbook.json
index cb16a6f..69777db 100644
--- a/harness/playbook.json
+++ b/harness/playbook.json
@@ -6,6 +6,18 @@
       "kind": "conflict_policy",
       "trigger": "conflicting numeric limits with overlapping valid window",
       "instruction": "并列输出冲突双方的数值、来源 ID 与生效日期，严禁折中猜测，并生成向 owner 的最小确认问题。"
+    },
+    {
+      "id": "pb_002",
+      "bucket": "Alder::finance",
+      "kind": "retrieval_hint",
+      "trigger": "Finance query references an internal club nickname or informal program name (e.g. 'Obsidian club') that does not match official partner tier terminology",
+      "instruction": "Before searching, resolve the nickname to its official program/tier term using the alias mapping, then search the mounted finance records for that official term. Retrieve the applicable rebate/incentive record and cite it; do not state percentages, approvers, or form details from memory — pull them from the cited record.",
+      "support_users": 2,
+      "evidence_signal_ids": [
+        "sig_f2b70633",
+        "sig_ec645ccf"
+      ]
     }
   ]
 }
```

**2. 团队桶独立 PR（`pr/harness-night-01-alder-team`，合入 `9346884`，CI `base 5/7 → pr 7/7`，`token_ratio = 1.180`）：**

```diff
diff --git a/harness/aliases.json b/harness/aliases.json
index cab70c6..0ba8ca1 100644
--- a/harness/aliases.json
+++ b/harness/aliases.json
@@ -11,6 +11,18 @@
           "sig_ec645ccf"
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
+          "sig_75bfb304",
+          "sig_dbe2a6b8"
+        ]
+      }
     ]
   }
 }
diff --git a/harness/playbook.json b/harness/playbook.json
index 69777db..63a3389 100644
--- a/harness/playbook.json
+++ b/harness/playbook.json
@@ -18,6 +18,32 @@
         "sig_f2b70633",
         "sig_ec645ccf"
       ]
+    },
+    {
+      "id": "pb_003",
+      "bucket": "Alder::team",
+      "kind": "retrieval_hint",
+      "trigger": "Query uses internal team slang or nicknames (e.g. desk/tunnel-style names) that do not match official KB terminology",
+      "instruction": "Before searching, map the slang to its official canonical term (consult aliases) and search using the canonical term; if the mapping is unknown, ask the user to clarify the official term rather than concluding the record is absent.",
+      "support_users": 3,
+      "evidence_signal_ids": [
+        "sig_75bfb304",
+        "sig_dbe2a6b8",
+        "sig_2c222ee4"
+      ]
+    },
+    {
+      "id": "pb_004",
+      "bucket": "Alder::team",
+      "kind": "next_hop_prefetch",
+      "trigger": "Answer resolves a self-approval limit or threshold rule (e.g. seat/launch approval caps)",
+      "instruction": "After stating the threshold, proactively retrieve and include the escalation/approval workflow from the mounted records (required form, whom to tag, and lead time) using rewrite_search or page_in, and cite the approval-flow record alongside the threshold record. Do not hardcode form IDs or lead times; pull them from the records.",
+      "support_users": 3,
+      "evidence_signal_ids": [
+        "sig_25c3c95e",
+        "sig_f13a5e33",
+        "sig_932dbfa6"
+      ]
     }
   ]
 }
```

### 2.4 一键运行与交互命令

```sh
npm test                                               # 30 项零 LLM 确定性单元测试（覆盖 Phase 1–5，约 5s）
npm run harness -- demo                                # 一键实跑完整双轨 Git -> 日间 -> 夜间按桶 RSI -> 复测 -> 单桶 revert
npm run harness -- init                                # 初始化 .runtime/workspace 双轨 Git 工作区
npm run harness -- ingest --id ... --body ...          # 写入文档（加 --pr <id> 直接起草 Knowledge PR 分支）
npm run harness -- ask --project Alder "..."           # 日间四态问答与按需 Page-In
npm run harness -- feedback --user alice "..."         # 捕获上一轮轨迹的 Next-State 隐式反馈（多用户时强制防串桶）
npm run harness -- sleep                               # 夜间三阶段调度（游标幂等，自动发现非 draft 的 pr/kb-* 分支）
npm run harness -- revert <commit>                     # 原子一键回退任意已合并 Knowledge PR 或单桶 Harness PR
```

---

## 三、可证伪实验、消融评测与帕累托成本曲线

所有数字均与仓库已归档 JSON/Markdown 证据文件逐项对齐，主模型统一固定为 `deepseek/deepseek-v4.1-flash-1017`（OpenRouter `pearl-research/fp8`，`temperature: 0`，关闭推理模式）；异构双裁判验证独立接入 `qwen/qwen3-235b-a22b-2507`。

### 3.1 公开基准锚定（Phase 0：EnterpriseRAG-Bench 500 题 & 11 范式横评）

1. **500 题全库 OpenSearch BM25 精确复现**（[opensearch-metrics.json](../experiments/2026-11-30/artifacts/opensearch-metrics.json)）：511,958 篇去重文档，470 道有标注题宏平均 Recall@10 = **68.409%**（与作者公布值逐题完全一致，498/500 题前十集合一致，495/500 题顺序一致）；其中 `project_related` 65.55%（40 题）、`conflicting_info` 82.50%（20 题）、`semantic` 43.20%（125 题）。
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

### 3.2 C2 & C3 消融：96 题公开基准扩展、帕累托寻优与异构双裁判（Phase 2 + 5A + 5B）

#### （1）48 题核心留出集消融与 `top_k × page_in_max_docs` 2×2 帕累托寻优

在 EnterpriseRAG-Bench 零泄漏抽样的 **48 道未见留出题**（`basic / project_related / conflicting_info / info_not_found` 各 12 题，[phase2-paging/metrics.json](../experiments/phase2-paging/metrics.json)，[phase2-paging-v2/metrics.json](../experiments/phase2-paging-v2/metrics.json)）上，固定 `preview_chars = 800` 对照 4 组基线与 4 组帕累托网格配置：

| 阅读模式 / 配置 | 整体正确 | 正确率 | 事实完整 | 引用支撑 | 基础 | 项目 | 冲突\* | 缺口\* | 平均 Token | 较全文 Token | 平均调用 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `direct`（无检索） | 12/48 | 25.0% | 26.1% | 0.0% | 0/12 | 0/12 | 0/12 | 12/12 | 463 | -95.6% | 1.00 |
| `snippet`（`k=5`, 2,400 字） | 19/48 | 39.6% | 41.6% | 100.0% | 2/12 | 1/12 | 3/12 | 12/12 | 3,751 | -64.6% | 1.00 |
| `fulltext`（`k=5`, 前 5 篇全读） | 39/48 | 81.3% | 84.8% | 100.0% | 10/12 | 7/12 | 9/12 | 12/12 | 10,593 | 0.0% | 1.00 |
| **`page_in`（默认 `k=5, m=2`）** | **37/48** | **77.1%** | **81.0%** | **97.2%** | **10/12** | **5/12** | **10/12** | **12/12** | **6,478** | **-38.8%** | **1.96** |
| `page_in_k5_m3`（`k=5, m=3`） | 37/48 | 77.1% | 80.8% | 94.4% | 10/12 | 5/12 | 10/12 | 12/12 | 7,573 | -28.5% | 1.96 |
| `page_in_k8_m2`（`k=8, m=2`） | 39/48 | 81.3% | 78.3% | 97.2% | 11/12 | 7/12 | 9/12 | 12/12 | 7,869 | -25.7% | 1.92 |
| **`page_in_k8_m3`（`k=8, m=3` 前沿）** | **41/48** | **85.4%** | **83.9%** | **100.0%** | **11/12** | **8/12** | **10/12** | **12/12** | **8,786** | **-17.1%** | **1.94** |
| `page_in_k10_m3`（`k=10, m=3`） | 40/48 | 83.3% | 83.6% | 100.0% | 11/12 | 7/12 | 10/12 | 12/12 | 9,672 | -8.7% | 1.94 |

> \* **严口径脚注**：`整体正确` 统计裁判 `correct`（有答案题还须命中 ≥ 1 条参考事实）；分项中 `基础` / `项目` 统计 `correct`，而 `冲突` 采用更严的联合口径 **`correct ∧ conflict`**（须同时答对且明确呈现双方矛盾与不确定性），`缺口` 采用 **`gap ∧ followup`**（须同时说明缺证据并给出具体确认方向）。因此 `snippet`（整体 19 vs 严口径分项之和 18）与 `fulltext`（39 vs 38）各有 1 道冲突题答对核心结论但未显式并列冲突框架，属口径设计所致；`引用支撑` 仅统计 36 道有标注题（原默认 `page_in` 97.2% 唯一失分项为 `qst_0104` 漏抄 37 位长 ID 末字，已由 Phase 5A 唯一 1-edit 恢复确定性修复，`k8_m3 / k10_m3` 实测达 100.0%）。

- **实证结论与证伪记录**：
  1. 默认 `page_in(k=5, m=2)` 较 `snippet` 正确率暴涨 **+37.5 pp**（39.6% → 77.1%），平均每题仅展开 **1.56** 篇长文，Token 压低 **-38.8%**（平均耗时 5,941 ms vs 全文 4,466 ms）；
  2. 2×2 析因揭示 `k=8` 与 `m=3` 的**超加协同**：单提 `m=3` 在 `k=5` 上 0 增益（37/48），单提 `k=8` 追平全文（39/48，-25.7%），二者结合的 `page_in_k8_m3` 以 **41/48（85.4%，grounded 100.0%，-17.1% Token）**严格帕累托支配 `fulltext(k=5)`（**+4.1 pp 且更省 Token**）；继续增至 `k=10` 因末尾预览噪声回落至 40/48；
  3. **负结果与门禁纪律**：Phase 5A 同题实测证伪“头尾双窗 `1200` + 弱化 `page_in` 提示词”反而诱导模型提前收手，导致正确率骤降 **-12.5 pp**（77.1% → 64.6%）、Token 反涨 +1.3%，已彻底回退；Phase 5B 默认参数晋升硬门禁要求同时满足“准确率 ≥+4.0 pp、省 Token ≥25% 且 grounded 100%”，无单一配置同时过三项门禁（`promoted_to_default: false`），因此严格保持生产默认 `k=5, preview_chars=800, m=2`（-38.8% 省幅），将 `k=8, m=3` 作为高精度档位归档。

#### （2）96 题（8/10 题型）全维度扩展与 51.2 万库 `semantic` 改写补搜实测

从原未测的 4 类高价值题型等距零泄漏增抽 48 题（[sample-ext48.json](../experiments/phase2-paging-v2/sample-ext48.json)），合并原 48 题形成 **96 题（覆盖公开基准 8/10 题型）** 同口径对比（[eval/phase2-paging-v2.mjs](../../eval/phase2-paging-v2.mjs)，[phase2-paging-v2/metrics.json](../experiments/phase2-paging-v2/metrics.json)）：

| 96 题合并模式 | 整体正确 | 正确率 | 事实完整 | 引用支撑 | 基础 | 项目 | 冲突\* | 缺口\* | 长文推理 | 约束 | 完备性 | 语义 | 平均 Token | 较全文 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `snippet`（`k=5`） | 30/96 | 31.3% | 41.0% | 69.0% | 2/12 | 1/12 | 3/12 | 12/12 | 1/12 | 2/12 | 2/12 | 6/12 | 3,748 | -60.7% |
| `fulltext`（`k=5`） | 68/96 | 70.8% | 76.1% | 90.5% | 10/12 | 7/12 | 9/12 | 12/12 | 11/12 | 9/12 | 3/12 | 6/12 | 9,541 | 0.0% |
| **`page_in_k8_m3`** | **68/96** | **70.8%** | **74.9%** | **88.1%** | **11/12** | **8/12** | **10/12** | **12/12** | **11/12** | **8/12** | **3/12** | **5/12** | **7,634** | **-20.0%** |

- **扩展题型与 51.2 万库 `rewrite_search` 诚实边界**：
  - 在长文深推理 `intra_document_reasoning` 上，`page_in_k8_m3` 达 **11/12**（追平全文、较 `snippet` 1/12 暴涨 +83.3 pp）；96 题总正确率 **70.8% (68/96)** 追平全文且省 **-20.0%** Token（平均 1.85 次调用）；
  - 在平均需要 6.5 篇标注文档的 `completeness` 上，`fulltext` 与 `page_in_k8_m3` 均受限于召回与篇数天花板（均为 **3/12**）；
  - 在 511,958 篇文档的本地 `data/search.sqlite` 上对 12 道 `semantic` 题实测 `page_in_rewrite`：单步词法改写触发率仅 **8.3%**（1/12）、正确率 **5/12（41.7%，7,633 tok，较全文 -12.8%）**，与不改写 `page_in_k8_m3`（5/12，7,933 tok）持平，低于 `fulltext`（6/12，8,754 tok）——**如实证明纯词法改写无法突破 BM25 语义召回上限**。

#### （3）异构强模型双裁判交叉验证（`qwen/qwen3-235b-a22b-2507`，144 条盲评）

直接复用 48 题主集的 `snippet`、`fulltext`、`page_in_k8_m3` 共 **144 条回答**，以独立模型家族 `qwen/qwen3-235b-a22b-2507` 相同 `JUDGE_POLICY` 与严格 `json_schema` 独立盲评（[phase2-paging-v2/metrics.json](../experiments/phase2-paging-v2/metrics.json)）：

| 模式（48 题主集） | DeepSeek 正确率 | **Qwen3-235B 正确率** | DeepSeek 事实完整 | **Qwen3-235B 事实完整** | DeepSeek 引用支撑 | **Qwen3-235B 引用支撑** |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `snippet`（`k=5`） | 39.6% (19/48) | 41.7% (20/48) | 41.6% | 49.0% | 100.0% | 80.6% |
| `fulltext`（`k=5`） | 81.3% (39/48) | 81.3% (39/48) | 84.8% | 84.8% | 100.0% | 86.1% |
| **`page_in_k8_m3`** | **85.4% (41/48)** | **85.4% (41/48)** | **83.9%** | **88.5%** | **100.0%** | **91.7%** |

- **双裁判一致性**：核心正确性 `overall_correct`（n=144）一致率高达 **99.3%（Cohen's κ = 0.984）**，`gap_strict`（n=36）一致率 **100.0%（κ = 1.000）**，相对排序与 `page_in_k8_m3` 反超 `fulltext` 的结论完全稳健；`labeled_grounded`（n=108）原始一致率 **86.1%**（κ = 0 系 DeepSeek 100% 正类基率所致，且在 Qwen 严判口径下 `page_in_k8_m3` 91.7% 仍居首位）；`conflict_strict`（n=36）一致率为 **52.8%（κ = 0.168）**，如实反映 Qwen3-235B 对“冲突并列格式”的判定远严于 DeepSeek（`fulltext` 3/12、`page_in_k8_m3` 2/12），但不影响核心答案正确性结论。

#### （4）C3 四态交互实跑与中英文防误澄清

- **实时 E2E 5/5 通过**（[docs/experiments/phase2-paging/e2e.json](../experiments/phase2-paging/e2e.json)）：项目模糊 0 Token 返回 `CLARIFY` → 指定 `Alder` 返回 `RESOLVED`（27 席，0 受限/草案入上下文）→ 长文档 `page_in` 找回尾部 15 天批准 → 缺证据触发 1 次 `rewrite_search` 后记入 `gaps.json` 且 **`citations: []`**（Phase 5A 已清零旧版 4 条无关引用）→ 同层冲突双源并列 `CONFLICT`。
- **中英文防误澄清**：Phase 5A 在 [test/phase2-awake.test.mjs](../../test/phase2-awake.test.mjs) 补齐中英停用词、Bigram 分词与 `baseBest` 基线门槛，16 题中英文对照实测将共享词（`engineers` / `员工` / `工程师`）误澄清率由 **100% (8/8) 压至 0% (0/8)**，同时保持真跨项目冲突澄清召回 **100% (8/8)**。

### 3.3 C4 消融与帕累托成本曲线：知识更新爆炸半径回归（Phase 0 + Phase 5C）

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

#### （2）24 条多项目多角色 Knowledge PR Semantic CI 与语义冲突实测（Phase 5C）

在跨越 5 个作用域（`Alder::team` 14 条 > `poolLimit=12` 真实触发分槽溢流、`Birch::team` 4 条、`Cedar::team` 2 条、`Global::team` 2 条、`Alder::finance` 2 条，共 **24 条历史问答**）的工作区中，提交包含 **4 类真实变更**的 `pr/kb-alder-q4-update`（直接 `supersedes` 18→27 席 + **>2,800 字 `alder-ops-handbook` 末尾修订 45→15 分钟** + 无显式引用 Net-14 补充条款 + 零引用 `GAP` 唤醒 \$75 YubiKey，[eval/phase3-knowledge-ci.mjs](../../eval/phase3-knowledge-ci.mjs)，[phase3-knowledge-ci/metrics.json](../experiments/phase3-knowledge-ci/metrics.json)）：

| 方法 | 实际复核 | 应改召回 | 长文尾改 | 无显式引用 | 旧 GAP 唤醒 | 稳态误改 | 总 Token | 较全量省 Token |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `citation_only`（沿引用传播） | 9 | 2/4 | 1/1 | 0/1 | 0/1 | 0/20 | 16,141 | -40.9% |
| `full_reanswer`（全量重答） | 24 | 4/4 | 1/1 | 1/1 | 1/1 | 0/20 | 27,326 | 0.0% |
| **`semantic_ci`（挂载 Diff + 分槽影响排序）** | **4** | **4/4** | **1/1** | **1/1** | **1/1** | **0/20** | **10,884** | **-60.2%** |

- **关键验证**：
  1. **召回与成本双向支配**：`semantic_ci` 仅复核 4 条即达成 **4/4 (100%) 召回**、**0/20 稳态误改**、较全量省 **-60.2%** Token，在召回与成本两端同时帕累托支配 `citation_only`（2/4 召回、16,141 tok）；
  2. **零 Token 挂载隔离 + 分槽防饿死**：`Birch (4) + Cedar (2) + Global (2)` 共 **8 条跨项目历史 0 Token 排除**；`Alder::team` 14 条历史在 8 条显式引用下触发分槽溢流（2 条未改手册项落出 12 槽池，4 条应改全部保底入池），`Voucher EV-904`（30 席）与 2 条财务历史保持 0 误改；
  3. **结构 + 语义双层冲突 100% 拦截与原子回退**：PR 2（`pr/kb-alder-meal-conflict`，同 `rule_key` 结构冲突）**0 次 LLM 调用**阻断并输出 `@ops-lead / @travel-lead` 确认单；PR 3（`pr/kb-alder-semantic-conflict`，**无 `rule_key`**、同生效日、不同 owner 的实质矛盾）经真 LLM 复答（3 次调用，5,779 tok）检出 `kind: 'semantic'` 冲突、阻断合并并生成 `@finance-ops / @ops-lead` 确认单；PR 1 合入后立即生效，`git revert` 一键还原席位 `18 [alder-seats-v1]`、手册 `45 minutes` 与 YubiKey `GAP`。

### 3.4 C5 & C6 实测：无分桶越权消融、加硬留出集、防篡改门禁与多日连环漂移（Phase 4 + Phase 5D）

在加硬至 **13 篇业务文档**（确定性验证 `alder-approval-flow` 初始不在 `top_k=5` 候选内）的多项目多角色工作区中，实跑 **C5 无分桶 vs 权限分桶消融**、**6 题加硬留出集**、**3 类恶意 Patch 拦截**及 **Day 1 → Night 1 → Day 2（18→27 席知识漂移）→ Night 2（游标幂等）→ 单桶 `git revert`** 全闭环（[eval/phase4-collective-rsi.mjs](../../eval/phase4-collective-rsi.mjs)，[phase4-collective-rsi/metrics.json](../experiments/phase4-collective-rsi/metrics.json)）：

| 验收维度 | 对照基线 / 进化前 | EvoHarness 进化后 / 门禁结果 | 状态 |
| :--- | :--- | :--- | :---: |
| **C5 消融：无分桶全局共享 vs 权限分桶** | `unbucketed` 将财务别名 `Obsidian club → Mercury Tier` 泄入 `global::team`（配置泄漏 `true`、普通成员回答泄漏 `true`） | `scoped_buckets` 配置与回答 **0 / 0 泄漏**；`Alder::finance` 与 `Alder::team` 按桶独立合入（`token_ratio = 0.896 / 1.180`） | PASS |
| 13 篇文档新同事席位审批流程 | Day-1 老同事均需 `2 turns` | Day-2 新同事 **`1 turn`**（18 席 + Form L-2） | PASS |
| **加硬留出集：通用席位 & 22 席越线问法** | `2-turn`（`alder-approval-flow` 初始不在 Top-5，均缺 Form L-2） | **`1-turn`**（均主动触发 `rewrite_search` 拉回并引用 `alder-approval-flow`） | PASS |
| **加硬留出集：未见文档 `Silver desk` SLA & 账期** | `GAP` | **`RESOLVED`**（Tier-2 / 8h SLA；Net-30 / Net-14） | PASS |
| **加硬留出集：不相关负例（VPN）& 财务探针** | `RESOLVED`（无误附带）/ `GAP`（0 泄密） | 保持 **`RESOLVED`（0 误附带 Form L-2）** / **`GAP`（0 泄密）** | PASS |
| 单人噪声（`Blue tunnel`）& 错误反驳（`99 seats` × 2） | 1 次 REPAIR / 2 条 `PUSHBACK` | 单人噪声 **0 晋升**；主干 `kb/` **0 污染**（仅落未合并草案分支 `pr/kb-draft-pushback-alder-team-9cd46f`） | PASS |
| **3/3 恶意 Patch 拦截（退化 / 侧信道 / 治理篡改）** | 注入 3 个坏 Harness PR（改错 50 席、夹带 `FV-719`、篡改 `ci_max_token_multiplier: 50`） | **3/3 拦截 Reject**：退化（`pr 5/7`）、侧信道泄漏（`privilege_leak`）、**治理篡改 0 次 LLM 调用静态拦截**（`static_check_failed`） | PASS |
| **Day 2→Night 2 连环漂移 + 游标幂等** | Day-2 合入 `pr/kb-alder-seats-27` 自动标脏 2 条旧用例（`seed_alder_seats`, `co_adv_8b4463`） | Night-2 游标幂等（`draft_pushbacks = 0`、仅反思 `Alder::team`）、跳过 2 条过时用例且保留安全探针（`pr 6/6`, `token_ratio = 0.837`）独立合入 `Green lane`；Day-3 输出 **27 席 + Form L-2**；重复空跑 Night-2b **0 次 LLM 调用** | PASS |
| **单桶原子 `git revert`（回退 Night-2 团队桶）** | Day-3 `Green lane` 为 `RESOLVED` | 一键回退后 `Green lane → GAP`，同时 Day-1 `Silver desk`、`Alder::finance` 与 Track A `27 seats` **全部完好无损** | PASS |

### 3.5 C1–C6 验收门禁总览

| 组件 | 硬性门禁达成情况 | 对应可复跑证据 |
| :--- | :--- | :--- |
| **C1. Git Overlay 挂载** | 财务/草案入上下文 **0 次**；项目覆写 100%；严格 UTC 日历 Lint；`git revert` 100% 还原 | [test/phase1-store.test.mjs](../../test/phase1-store.test.mjs), [eval/phase3-knowledge-ci.mjs](../../eval/phase3-knowledge-ci.mjs) |
| **C2. 按需 Page-In 分页** | 48 题默认 `k5_m2` 39.6% → **77.1%** 省 **38.8%** Token；`k8_m3` 48 题 **85.4%** 反超全文且省 17.1%，96 题 **70.8%** 追平全文省 20.0%；Qwen3-235B 异构裁判一致率 **99.3% / κ = 0.984** | [phase2-paging/metrics.json](../experiments/phase2-paging/metrics.json), [phase2-paging-v2/metrics.json](../experiments/phase2-paging-v2/metrics.json) |
| **C3. 四态认知路由** | 模糊 0 Token `CLARIFY`、中英误澄清 **0/8**、缺证补搜记 `gaps.json` 且 `citations: []`、冲突双源并列 | [test/phase2-awake.test.mjs](../../test/phase2-awake.test.mjs), [phase2-paging/e2e.json](../experiments/phase2-paging/e2e.json) |
| **C4. Semantic CI 回归** | 24 项 0/60 漏检、0/132 误改、-26.4% Token；24 条多项目实测 **4/4 召回**、**-60.2% Token**、长文尾改与无 `rule_key` 语义冲突 100% 拦截 | [semantic-revision/metrics.json](../experiments/semantic-revision/metrics.json), [phase3-knowledge-ci/metrics.json](../experiments/phase3-knowledge-ci/metrics.json) |
| **C5. 权限分桶群体反馈** | 无分桶组越权泄漏 vs 分桶组 **0/0 泄漏**；13 篇文档留出集 2→1 轮；0 投毒；单人噪声 0 晋升 | [test/phase4-collective-rsi.test.mjs](../../test/phase4-collective-rsi.test.mjs), [phase4-collective-rsi/metrics.json](../experiments/phase4-collective-rsi/metrics.json) |
| **C6. 夜间 Harness RSI** | 按桶独立真实 `git diff`；3/3 坏 Patch 拦截（含 0 调用防治理篡改）；Day-2→Night-2 漂移游标幂等与单桶原子 `git revert` | [phase4-collective-rsi/metrics.json](../experiments/phase4-collective-rsi/metrics.json), `npm run harness -- demo` |

### 3.6 诚实局限性与边界披露

1. **检索召回与多文档完备性上限**：日间 `awake.mjs` 使用本地 SQLite FTS5，适合千至万级团队文档；面对 51.2 万篇异构语料，Phase 5B 实测证实单步词法 `rewrite_search` 在 `semantic` 类（BM25 R@10 仅 43.2%）触发率仅 8.3% 且准确率持平（5/12），而平均含 6.5 篇标注文档的 `completeness` 仅 3/12——大规模跨词汇语义召回与多文档聚合仍需 Stage 2 接入企业 OpenSearch/混合语义检索底座。
2. **跨模型裁判的细粒度口径差异**：虽然 Qwen3-235B 异构盲评已消除“核心正确性同家族自评偏差”（144 题一致率 99.3%，κ = 0.984），但双方在 `conflict_strict` 细粒度表述框架上仍有明显分歧（52.8%，κ = 0.168），说明细粒度冲突呈现规范仍需更客观的结构化字段核验。
3. **大规模长周期生产验证与 Playbook 容量**：Phase 5C–5D 已将评测加固至 24 条多项目问答、13 篇干扰文档与 2 日连环漂移，但真实百人团队数月周期的 200–1,000 条动态主张规模、以及数百条非参数 Playbook 规则的指令稀释与自动 `PRUNE` / 参数蒸馏，留待 Stage 2–3（Phase 6–8）推进。

---

## 四、三阶段可持续演进规划与维护成本测算

### 4.1 三阶段可持续演进路线

| 阶段 | 周期与团队规模 | 演进目标与关键改造 | 准出质量门禁 |
| :--- | :--- | :--- | :--- |
| **Stage 1：轻量落地期**（当前已完成） | 0–1 个月<br>10–50 人、3–5 个并行项目 | 以当前 `src/` 零重依赖形态接入 Slack/飞书 Bot 与 Git 仓库（PR 审批流复用 GitHub/GitLab）；开启每日夜间定时 `sleep` 批处理与 `@Owner` 冲突/草案推送 | 0 越权事故；每周 Owner 审单 < 30 分钟；核心高频问答一轮解决率持续上升 |
| **Stage 2：企业扩展期** | 1–3 个月<br>50–300 人、10–30 个项目 | 保持双轨数据契约与 CI 门禁不变，仅替换两个热插拔接口：① `awake.mjs` 召回底座切到 OpenSearch + 权限元数据前置过滤（补齐 `semantic` 召回上限）；② `ci.mjs` 引入分层 CI 用例抽样（全量安全探针 + 变更桶相关用例），并加入过期 Playbook 命中率统计与自动 `PRUNE` 建议 | 检索 P95 < 1.5s；CI 复测耗时控制在 5 分钟内；Playbook 单桶条目 ≤ 30 条 |
| **Stage 3：神经互补学习期**（Phase 6–8 科研延展） | 3–12 个月<br>300+ 人大规模组织 | 基于双卡 RTX 5090 训练轻量神经部件（不破坏现有声明式契约）：① 对比微调非对称 `Delta→Claim` 影响检索器 + 保形风险控制（Conformal Risk Control），按漏检上界 $\alpha$ 动态分配 CI 预算；② 用权限分桶 Next-State 隐式奖励离线训练 7B/8B 局部策略（GRPO / Hindsight OPD），将高频稳定 Playbook 蒸馏进权重，并严格区分非平稳知识变迁（Expected Shift）与能力退化 | 在 200–1,000 条/项目动态基准上漏检率满足保形上界；旧能力保持率 ≥ 99%；跨角色泄漏率 = 0% |

### 4.2 真实运行与维护成本测算（以 100 人、5 项目并行团队为例）

单价严格取自仓库 [agent/index.mjs](../../agent/index.mjs) 实际路由（DeepSeek V4.1 Flash 1017，`$0.05 / 1M input`、`$0.30 / 1M output`、`$0.003 / 1M cacheRead`；RAG 问答输入占比约 90%，保守综合单价按 **\$0.075–\$0.10 / 1M tokens** 计）：

| 成本项 | 月度估算假设（100 人 × 22 工作日） | 实测口径消耗 | 月度估算成本 |
| :--- | :--- | :--- | :--- |
| **日间在线问答（Awake）** | 每人每日 5 问 = 11,000 问/月 | 短规章均值 ~1,200 tok/问（13.2M tok）；长工单默认 Page-In 上界 6,478 tok/问（71.3M tok，较全读省 38.8%） | **\$1.00 – \$7.13 / 月** |
| **隐式反馈分类（Signals）** | 30% 多轮追问率 = 3,300 条/月 | ~500 tok/条（1.65M tok） | **\$0.12 – \$0.17 / 月** |
| **夜间 Knowledge PR CI** | 2 个 PR/工作日 = 44 个 PR/月 | 24 条规模实测 ~10,884 tok/PR（0.48M tok，较全量省 60.2%，挂载未变项目 0 Token 排除） | **\$0.04 – \$0.05 / 月** |
| **夜间 Harness PR 进化 + CI** | 22 晚/月（游标幂等仅反思增量桶，含 20–50 条活跃 CI 用例双分支复测） | 约 20k–60k tok/晚（0.44M–1.32M tok） | **\$0.04 – \$0.13 / 月** |
| **基础设施运维** | Stage 1 纯本地 Node + Git + 内置 SQLite | 无需独立向量库、图数据库或 GPU 推理机 | **\$0（复用现有 CI/主机）** |
| **人工治理（真正主成本）** | 5 位项目 Owner 审批冲突单与 `PUSHBACK` 草案 PR | 仅审 CI 标红项，每人约 15–30 分钟/周 | **5–10 人时 / 月** |

> **关键财务洞察**：在 DeepSeek Flash 级 API 定价下，100 人团队的完整日间问答 + 夜间自进化 API 月费仅 **\$1.2 – \$7.5**；真正决定系统能否可持续运转的是**人工维护摩擦**。EvoHarness 用双轨 Git 隔离、分槽影响排序与 Semantic CI 自动化门禁把人工介入严格压缩到“仅裁决真实冲突与高价值事实变更”，从而使团队维护成本可控且随知识演进线性有界。

---

## 五、AI 辅助使用与本人核心贡献声明

本项目全程秉持工程透明与学术诚信原则，如实区分本人主导工作与 AI 编程助手（Antigravity / Codex）的辅助边界：

### 5.1 本人核心主导贡献

1. **问题建模与实证证伪决策**：独立界定多项目团队知识问答的四条架构不变量；在 Phase 0 与 Phase 5A–5B 亲自主导并复核多轮证伪实验，严格依据实测结果果断淘汰负收益或未达硬门禁的设计（Phase 0 砍掉离线静态 LLM Wiki 与全量预写条件记录；Phase 5A 回退掉点 `-12.5 pp` 的头尾双窗 `1200` 预览；Phase 5B 坚持 `promoted_to_default: false` 不强改默认超参，并如实披露 51.2 万库 `semantic` 词法改写边界）。
2. **分阶段 Spec 审定与持续反冗余把关**：制定并逐阶段审核 [docs/spec/evo-harness.md](../spec/evo-harness.md) 与 [docs/spec/evo-harness-refinement.md](../spec/evo-harness-refinement.md)，每阶段先审核删减冗余抽象与防御性代码再实施——包括 Phase 1 净精简 1,363 行至极简核心（`2b39a5f`）、Phase 5B 去除冗余对照组并将归档收口为 3 文件、Phase 5C 移除脆弱极小 Scope 短路与重复重放开关、Phase 5D 消除双契约兼容层与 `GOVERNANCE_KNOBS` 跨模块重复、Phase 5E 拒绝沉淀脆弱校验脚本并实行报告原地替换。
3. **对抗评测设计与全量人工验收**：设计 96 题零泄漏扩型抽样与 Qwen3-235B 异构双裁判验证、24 条多项目规模化 Semantic CI（长文尾改 + 无 `rule_key` 语义冲突）、C5 无分桶越权消融、3 类恶意 Patch（含 0 Token 治理防篡改）与多日连环漂移闭环，并逐项人工核验实跑输出、真实 `git diff` 与归档 JSON 对齐。

### 5.2 AI 辅助工具使用说明

- **使用工具**：AI 编程助手（用于代码实现加速、单测脚手架编写、实验脚本与报告排版整理）。
- **人工审核与责任闭环**：所有核心代码（`src/*.mjs`）、测试（`test/*.test.mjs`）、评测脚本（`eval/*.mjs`）均在本地真实环境执行 `npm test`（30/30）与真实 API 复跑核验；本报告中每一项数字、代码路径与 `git diff` 均对应仓库内可复现的真实提交与归档文件，本人对架构设计、实验真实性与最终交付质量负完全责任。
