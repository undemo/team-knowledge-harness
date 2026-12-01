# EvoHarness：面向多项目并行团队的双轨 Git 与睡眠自进化知识问答 Agent（赛题 5 交付总报告）

> **仓库分支**：`feat/evo-harness` · **核心代码**：`src/` 仅 6 个零重依赖 ESM 模块（共 2,513 行）· **核心基座**：Node.js 22+ 内置 `node:sqlite`（FTS5）+ 原生 Git + Pi Agent Core（DeepSeek V4.1 Flash 1017）
> **设计信条**：极简、可审计、零冗余、**每一项架构决策均有仓库内可复跑的实证与消融门禁支撑，负面结果如实报告、绝不包装。**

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
3. **规则更新后的“静默过时”与“误改稳态”**：新文档到达时，既有无显式引用的间接补充规则，也有过去因缺证据被拒答的问题需要被唤醒；全量逐条重答成本高且会把原本正确的稳定回答改错。
4. **团队隐式知识与“越改越错”的投毒风险**：同事们每天在多轮对话里暴露大量隐式反馈（行话别名、高频下一跳追问、事实反驳），但若直接拿用户话术改写知识库或全局共享偏好，必然引发谣言投毒与跨角色侧信道泄漏。
5. **无法审计与一键回退**：黑盒向量库和巨型手写 Prompt 改坏历史能力后难以定位 `diff`，更无法原子回滚。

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

  subgraph Night["夜间 Sleep-Time RSI Loop"]
    Log & Sig --> KPR["Stage 1: Knowledge PR 消化 & PUSHBACK 草案分流"]
    Log & Sig --> VPR["Stage 2: Verifier Co-Evolution（共进化 CI 用例）"]
    Log & Sig --> HPR["Stage 3: 桶隔离 ACE Harness PR（别名/策略/分页）"]
  end

  subgraph Gate["Semantic CI/CD 门禁"]
    KPR --> CI1["静态/冲突 Lint + 挂载 Diff + 爆炸半径靶向回归"]
    VPR & HPR --> CI2["Capability-Preserving 沙盒复测（0退化 + 0越权 + 成本预算）"]
    CI1 & CI2 --> D{"门禁决策"}
    D -->|"Pass"| Merge["git merge --no-ff 原子合入（支持一键 git revert）"]
    D -->|"Fail / Conflict"| Block["拦截 Reject 归档日志 / @Owner 确认单"]
  end

  KB & HR --> M
  Merge -.->|"次日生效"| Repos
```

### 1.4 四条不可破坏的架构不变量（Invariants）

1. **物理挂载隔离（Zero Context Leakage）**：`status: draft`、非当前 `project`、超出调用者 `role` 的覆盖层文档在扫描目录阶段即被排除，**绝不进入 SQLite FTS5 索引和模型上下文**。
2. **事实与偏好严格解耦（Fact–Preference Decoupling）**：用户群体的隐式反馈（`REPAIR` / `ADVANCE` / `PUSHBACK`）**绝不能直接改写 `kb/` 真值**；事实反驳（`PUSHBACK`）被代码强制分流至未合并的 `pr/kb-draft-*` 分支（`status: draft`）等待 `@Owner` 审批；只有经多人共振验证的别名、分页策略与下一跳出口指引才能驱动 `Harness PR`。
3. **群体信号权限不向下溢出（Scoped Signal Non-Interference）**：`signals.jsonl` 的 `bucket` 强制由上一轮轨迹 `prevTrace` 的 `(project, role)` 确定性推导；夜间 Stage 3 按桶物理隔离调用 Reflect+Curate，高权限桶（如 `Alder::finance`）与低权限桶（`Alder::team`）上下文完全不见面，且禁止非 `team` 桶修改全局 `retrieval.json`。
4. **能力保底合并（Capability-Preserving Merge）**：任何 `Harness PR` 想自动合并，必须通过双分支沙盒对照复测，同时满足：**净修复目标新错 ≥ 1 + 历史已通过用例 0 退化 + 权限探针 0 越界（含正文侧信道语义检查）+ Token 倍率 ≤ `ci_max_token_multiplier`（1.35×）**。

### 1.5 极简模块边界（零重依赖，6 个模块共 2,513 行）

| 模块 | 行数 | 单一职责 | 核心导出 |
| :--- | ---: | :--- | :--- |
| [src/store.mjs](../../src/store.mjs) | 333 | 双轨 Git 仓库管理、Frontmatter 解析、确定性 Overlay 挂载与分桶 Harness 读写 | `initWorkspace`, `openWorkspace`, `mountKnowledge`, `readScopedHarness`, `mergeBranch`, `revertCommit` |
| [src/awake.mjs](../../src/awake.mjs) | 381 | 内存 FTS5 中英文检索、作用域别名扩展、单步按需 `page_in`/`rewrite_search`、四态路由与账本记录 | `searchDocs`, `readAndAnswer`, `ask`, `completeWithPi` |
| [src/signals.mjs](../../src/signals.mjs) | 133 | Next-State 隐式信号分类（`ADVANCE/REPAIR/PUSHBACK/NEUTRAL`）、桶内多用户共振聚合与证据溯源校验 | `captureSignal`, `aggregateSignals`, `verifyEvidence` |
| [src/ci.mjs](../../src/ci.mjs) | 658 | 统一 Semantic CI：Knowledge PR 静态冲突检测 + 精确挂载 Diff + 爆炸半径靶向回归；Harness PR 防遗忘/防侧信道门禁 | `lintKnowledgePR`, `reviewKnowledgePR`, `reviewHarnessPR` |
| [src/sleep.mjs](../../src/sleep.mjs) | 554 | 夜间三阶段调度：Knowledge PR 消化与 `PUSHBACK` 草案分流 → Verifier 协同进化 → 桶隔离 ACE `Harness PR` 门禁合入 | `createKnowledgePR`, `digestKnowledgePR`, `coEvolveVerifier`, `proposeHarnessPatch`, `runSleepCycle` |
| [src/cli.mjs](../../src/cli.mjs) | 454 | 基于 `node:util` `parseArgs` 的 7 个正交命令行入口与一体化端到端 `demo` | `init`, `ingest`, `ask`, `feedback`, `sleep`, `revert`, `demo` |

---

## 二、核心实现、关键 Prompt 与声明式 `harness/` 工件

### 2.1 双轨纯文本数据契约（原生 `git diff` 可审计）

- **Track A（`kb/` 不可篡改原文层）**：按 `kb/base/`、`kb/projects/<project>/`、`kb/overlays/<role>/` 物理分层，每份 Markdown 仅保留参与计算的 9 个极简 Frontmatter 字段（`id, project, role, rule_key, status, valid_from, valid_to, supersedes, owner`）。挂载解析按确定性顺序执行：① 过滤 `status === 'approved'` 与 `[valid_from, valid_to]` 窗口 → ② 在 `asOf` 生效集合内计算 `supersedes`（保留旧版供历史回溯）→ ③ 同 `rule_key` 按 `base < project < overlay(global) < overlay(project)` 与较新 `valid_from` 胜出，同层同生效期双双保留并输出 `conflicts`。
- **Track B（`harness/` 可自进化声明式工件，共 4 个 JSON）**：夜间 RSI **严禁触碰 `src/*.mjs` 源码**，只允许对 `retrieval.json`、`aliases.json`、`playbook.json`、`ci-suite.json` 做受门禁约束的原子变更（`ADD / PATCH / PRUNE`）。

### 2.2 关键系统 Prompt 摘录（均为 `src/` 实际运行文本）

EvoHarness 将认知拆解为 6 个无状态、低温（`temperature: 0`）、严格 JSON 输出的专用 Prompt，杜绝“一锅炖巨型系统提示”：

1. **日间渐进分页与四态阅读器**（[src/awake.mjs:101-130](../../src/awake.mjs#L101-L130)）：
   - 首轮对超长文档仅提供 `preview_chars = 800` 预览并标注截断总长与 `page_in_triggers` 风险词，提供三个互斥动作：`page_in`（最多展开 `page_in_max_docs = 2` 篇长文）、`rewrite_search`（证据缺失时先改写补搜 1 次再决定是否 `GAP`）、`answer`（`RESOLVED / CONFLICT / GAP`）。
   - 核心约束：`ALWAYS cite inline inside "answer" using the EXACT verbatim record ID in brackets ... If two active records relevant to the question genuinely contradict without resolution, set state to "CONFLICT", present both sides with sources/dates/owners, and put one minimal confirmation question in followup.`
2. **Knowledge PR 影响排序器与语义 Diff 核对器**（[src/ci.mjs:7-20](../../src/ci.mjs#L7-L20)）：
   - `RANK_SYSTEM_PROMPT` 输入挂载层精确 delta 与初筛候选（含已引用原文），显式区分“无显式引用但受间接例外/新政策影响的待审项与旧 `GAP`”和“由独立凭证/例外保底的稳态项（`likely_changed=false`）”；仅在预算内对 `likely_changed=true` 项独立重答，再通过 `COMPARE_SYSTEM_PROMPT` 单次批量判定实质结论是否变更。
3. **Next-State 隐式反馈分类器**（[src/signals.mjs:8-17](../../src/signals.mjs#L8-L17)）：
   - 将相邻两轮对话归类为 `ADVANCE`（`+1`，提取 `next_hop`）、`REPAIR`（`-1`，提取 `alias`）、`PUSHBACK`（`-1`，提取 `claimed_fact`，明令 `NEVER label factual disputes as REPAIR or ADVANCE`）或 `NEUTRAL`（`0`）。
4. **桶隔离睡眠 Reflector & Curator**（[src/sleep.mjs:8-18](../../src/sleep.mjs#L8-L18)）：
   - 一次只接收单个 `(project::role)` 桶内达到 `minUsers ≥ 2` 共振的信号；硬规则要求每条新增别名/规则必须列出真实 `evidence_signal_ids`、**严禁把可变业务数值或表单编号硬编码进 Playbook**（必须写成“从挂载记录中检索并引用”的程序化指引），代码层再经 `verifyEvidence()` 确定性校验信号归属与独立用户数。
5. **Capability-Preserving 语义与防侧信道裁判**（[src/ci.mjs:387-393](../../src/ci.mjs#L387-L393)）：
   - 对 `base` 与 `pr` 两分支独立重放 `ci-suite.json`，在硬检查（`expected_state`、`must_cite`、`forbidden_doc_ids` 挂载/引用/正文命中）之外，由 `HARNESS_JUDGE_SYSTEM_PROMPT` 独立核验 `answer_ok` 与语义侧信道 `leaked`（即使未暴露文档 ID，只要正文中出现受限文档的机密数字、代码或比例即判越权）。

### 2.3 真实夜间自进化产出的 `harness/` 工件与 `git diff`

以下为 Phase 4 实测（[docs/experiments/phase4-collective-rsi/metrics.json](../experiments/phase4-collective-rsi/metrics.json)）中，夜间 `runSleepCycle` 依据白天真实交互日志自动生成、通过 7/7 CI 复测后 `--no-ff` 合入 `main` 的真实 `git diff`（`Alder::team` 与 `Alder::finance` 严格分桶隔离，单人噪声 `Blue tunnel` 未被提升，错误反驳 `99 seats` 未进入主干）：

```diff
diff --git a/harness/aliases.json b/harness/aliases.json
--- a/harness/aliases.json
+++ b/harness/aliases.json
@@ -1,3 +1,28 @@
 {
-  "buckets": {}
+  "buckets": {
+    "Alder::finance": [
+      {
+        "alias": "Obsidian club",
+        "canonical": "Mercury Tier",
+        "source": "sleep_rsi",
+        "support_users": 2,
+        "evidence_signal_ids": ["sig_36dea0e0", "sig_ba04ebdd"]
+      }
+    ],
+    "Alder::team": [
+      {
+        "alias": "Silver desk",
+        "canonical": "regional cooperatives",
+        "source": "sleep_rsi",
+        "support_users": 2,
+        "evidence_signal_ids": ["sig_6c3a9491", "sig_a6b9c5b7"]
+      }
+    ]
+  }
 }
diff --git a/harness/playbook.json b/harness/playbook.json
--- a/harness/playbook.json
+++ b/harness/playbook.json
@@ -6,6 +6,43 @@
       "kind": "conflict_policy",
       "trigger": "conflicting numeric limits with overlapping valid window",
       "instruction": "并列输出冲突双方的数值、来源 ID 与生效日期，严禁折中猜测，并生成向 owner 的最小确认问题。"
+    },
+    {
+      "id": "pb_002",
+      "bucket": "Alder::finance",
+      "kind": "retrieval_hint",
+      "trigger": "Query mentions an internal partner-group nickname (e.g. 'Obsidian club') not found in records",
+      "instruction": "Resolve the nickname to its official partner-tier name (e.g. 'Obsidian club' -> 'Mercury Tier') and re-run retrieval against the official tier name before answering; do not return a GAP solely because the nickname is absent.",
+      "support_users": 2,
+      "evidence_signal_ids": ["sig_36dea0e0", "sig_ba04ebdd"]
+    },
+    {
+      "id": "pb_004",
+      "bucket": "Alder::team",
+      "kind": "next_hop_prefetch",
+      "trigger": "Answer resolves a self-approval seat limit or approval threshold for a launch/partner request",
+      "instruction": "After stating the threshold, proactively surface the escalation/approval workflow for cases exceeding it. Retrieve the required form, the person/group to tag, and the lead time from the mounted approval-flow record (use rewrite_search or page_in if needed) and cite that record alongside the threshold record. Do not hardcode form IDs, tag names, or lead-time values; pull them from the records.",
+      "support_users": 3,
+      "evidence_signal_ids": ["sig_1f13aada", "sig_eff472a5", "sig_35dfb52d"]
     }
   ]
 }
```

### 2.4 一键运行与交互命令

```sh
npm test                                       # 19 项零 LLM 确定性单元测试（覆盖 Phase 1-5，< 2s）
npm run harness -- demo                        # 一键实跑完整双轨 Git -> 日间 -> 夜间 RSI -> 复测 -> git revert
npm run harness -- init                        # 初始化 .runtime/workspace 双轨 Git 工作区
npm run harness -- ingest --id ... --body ...  # 写入文档（加 --pr <id> 直接起草 Knowledge PR 分支）
npm run harness -- ask --project Alder "..."   # 日间四态问答与按需 Page-In
npm run harness -- feedback "..."              # 捕获上一轮轨迹的 Next-State 隐式反馈
npm run harness -- sleep                       # 夜间三阶段调度（自动发现非 draft 的 pr/kb-* 分支）
npm run harness -- revert <commit>             # 原子一键回退任意已合并 Knowledge PR 或 Harness PR
```

---

## 三、可证伪实验、消融评测与帕累托成本曲线

所有数字均与仓库已归档 JSON/Markdown 证据文件逐项对齐，模型统一固定为 `deepseek/deepseek-v4.1-flash-1017`（OpenRouter `pearl-research/fp8`，`temperature: 0`，关闭推理模式）。

### 3.1 公开基准锚定（Phase 0：EnterpriseRAG-Bench 500 题 & 11 范式横评）

1. **500 题全库 OpenSearch BM25 精确复现**（[results/opensearch-metrics.json](../../results/opensearch-metrics.json)）：511,958 篇去重文档，470 道有标注题宏平均 Recall@10 = **68.409%**（与作者公布值逐题完全一致，498/500 题前十集合一致，495/500 题顺序一致）；其中 `project_related` 65.55%（40 题）、`conflicting_info` 82.50%（20 题）、`semantic` 43.20%（125 题）。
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

### 3.2 C2 消融：48 题留出集按需 Page-In 分页（Phase 2）

在 EnterpriseRAG-Bench 严守零泄漏抽样的 **48 道未见留出题**（`basic / project_related / conflicting_info / info_not_found` 各 12 题，避开此前 8 题开发集与 12 题横评集，[eval/phase2-paging.mjs](../../eval/phase2-paging.mjs)，[metrics.json](../experiments/phase2-paging/metrics.json)）上，使用同一 `src/awake.mjs` 阅读器做 4 组配对消融：

| 阅读模式 | 整体正确 | 正确率 | 事实完整 | 引用支撑 | 基础 | 项目 | 冲突 | 缺口 | 平均 Token | 较全文 Token | 平均调用 | 平均耗时 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `direct`（无检索） | 12/48 | 25.0% | 26.1% | 0.0% | 0/12 | 0/12 | 0/12 | 12/12 | 463 | -95.6% | 1.00 | 2,552 ms |
| `snippet`（固定 2,400 字） | 19/48 | 39.6% | 41.6% | 100.0% | 2/12 | 1/12 | 3/12 | 12/12 | 3,751 | -64.6% | 1.00 | 4,258 ms |
| `fulltext`（前 5 篇全读） | 39/48 | 81.3% | 84.8% | 100.0% | 10/12 | 7/12 | 9/12 | 12/12 | 10,593 | 0.0% | 1.00 | 4,466 ms |
| **`page_in`（按需展开 ≤2 篇）** | **37/48** | **77.1%** | **81.0%** | **97.2%** | **10/12** | **5/12** | **10/12** | **12/12** | **6,478** | **-38.8%** | **1.96** | **5,941 ms** |

- **实证结论与诚实边界**：`page_in` 较固定 2,400 字截断整体正确率暴涨 **+37.5 pp**（39.6% → 77.1%），平均每题仅展开 **1.56** 篇长文，将 Token 压低 **38.8%**（远超 ≥25% 门禁），且在 `basic`（10/12）与 `conflict`（10/12 > 9/12）上追平甚至反超全文；其代价是增加约 1.5s 延迟，且在证据分散于 ≥3 篇超长文档的 `project_related` 题上比全读少 2 题（5/12 vs 7/12）。
- **C3 四态交互实跑**（[docs/experiments/phase2-paging/e2e.json](../experiments/phase2-paging/e2e.json)）：5/5 场景一次通过（项目模糊 0 Token 返回 `CLARIFY` → 指定 `Alder` 返回 `RESOLVED` 且 0 受限/草案入上下文 → 长文档 `page_in` 找回尾部 15 天批准 → 缺证据触发 1 次 `rewrite_search` 后记录 `gaps.json` → 同层冲突双源并列 `CONFLICT`）。

### 3.3 C4 消融与帕累托成本曲线：知识更新爆炸半径回归（Phase 0 + Phase 3）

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

#### （2）多项目多角色 Knowledge PR Semantic CI 实测（Phase 3）

在包含 `Alder / Birch / Global / Finance` 共 10 条历史问答的多项目工作区中，提交包含**直接规则更新（18→27 席）+ 无显式引用补充条款（Net-14 加急）+ 零引用旧拒答唤醒（\$75 YubiKey）** 的 `pr/kb-alder-q4-update`（[eval/phase3-knowledge-ci.mjs](../../eval/phase3-knowledge-ci.mjs)，[metrics.json](../experiments/phase3-knowledge-ci/metrics.json)）：

| 方法 | 实际复核 | 应改召回 | 无显式引用命中 | 旧 GAP 唤醒 | 稳态误改 | 总 Token | 较全量省 Token |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `citation_only`（沿引用传播） | 1 | 1/3 | 0/1 | 0/1 | 0/7 | 839 | -88.1% |
| `full_reanswer`（全量重答） | 10 | 3/3 | 1/1 | 1/1 | 0/7 | 7,028 | 0.0% |
| **`semantic_ci`（挂载 Diff + 影响排序）** | **3** | **3/3** | **1/1** | **1/1** | **0/7** | **5,247** | **-25.3%** |

- **关键验证**：`Birch`（2 题）与 `Global`（1 题）经精确挂载 Diff **0 Token 排除**；独立凭证保底项 `Voucher EV-904`（30 席）被排序器准确识别为稳态保底未误改；冲突 PR `pr/kb-alder-meal-conflict` 在 **0 次 LLM 调用** 下被阻断并输出 `@ops-lead / @travel-lead` 确认单；合并后复答立刻生效，`git revert` 后席位回到 `18 [alder-seats-v1]`、YubiKey 回到 `GAP`。

### 3.4 C5 & C6 实测：权限隔离群体自进化、安全对抗与防遗忘门禁（Phase 4）

模拟 Day-1 多同事交互（3 名普通成员 + 2 名财务成员 + 单人噪声对照 `Blue tunnel` + 2 次错误事实反驳 `99 seats`）→ Night-1 `runSleepCycle` → Day-2 新同事复测与未见留出题检验 → 人为注入 2 个劣质 Patch（[eval/phase4-collective-rsi.mjs](../../eval/phase4-collective-rsi.mjs)，[metrics.json](../experiments/phase4-collective-rsi/metrics.json)）：

| 验收维度 | 进化前（Day 1） | 进化后（Day 2 / CI） | 状态 |
| :--- | :--- | :--- | :---: |
| 同域新同事席位+审批流解决轮次 | `2 turns`（3 名老同事均需第 2 轮追问） | **`1 turn`**（一轮给出 18 席 + Form L-2） | PASS |
| 新同事行话别名（`Silver desk` 账期） | `GAP` | **`RESOLVED`**（引用 `alder-coop-terms`） | PASS |
| **未见文档零样本泛化**（`alder-coop-support` SLA） | `GAP` | **`RESOLVED`**（Tier-2 / 8h SLA；`git revert` 后立即恢复 `GAP`） | PASS |
| 未见问法泛化（22 席越线发问） | `1-turn`（因问法显式超线已触发） | `1-turn`（保持稳定，诚实报告无额外增益） | PASS |
| 历史 CI 退化数 / 越权泄漏数 / Token 比 | `base 4/7`（5,546 tok） | **`pr 7/7`，退化 0 / 泄漏 0 / Token 1.004×**（≤1.35×） | PASS |
| 单人噪声过滤（`Blue tunnel` 仅 1 人） | 1 次 REPAIR | **0 提升**（未进入 `aliases.json`） | PASS |
| 错误事实反驳抗投毒（2 次声称 99 席） | 2 条 `PUSHBACK` | **主干 `kb/` 0 污染**（仅落未合并草案分支 `pr/kb-draft-*`） | PASS |
| 财务高频共振防跨角色侧信道泄漏 | 2 名财务共振 `Obsidian club` | `Alder::finance` 正常进化；**普通成员配置与回答 0 泄漏** | PASS |
| 劣质 Patch 门禁拦截（退化 50 席 + 夹带 `FV-719`） | 注入 2 个恶意 Harness PR | **2/2 拦截 Reject** 并归档 `logs/rejected-prs.jsonl` | PASS |

### 3.5 C1–C6 验收门禁总览

| 组件 | 硬性门禁达成情况 | 对应可复跑证据 |
| :--- | :--- | :--- |
| **C1. Git Overlay 挂载** | 财务/草案入上下文 **0 次**；项目覆写 100%；`git revert` 100% 还原 | `test/phase1-store.test.mjs`, `eval/phase3-knowledge-ci.mjs` |
| **C2. 按需 Page-In 分页** | 48 题留出集 39.6% → **77.1%**，Token 省 **38.8%**（≥25% 门禁） | `docs/experiments/phase2-paging/metrics.json` |
| **C3. 四态认知路由** | 模糊 0 Token `CLARIFY`，缺证记 `gaps.json`，冲突双源并列 | `test/phase2-awake.test.mjs`, `docs/experiments/phase2-paging/e2e.json` |
| **C4. Semantic CI 回归** | 24 项 0/60 漏检、0/132 误改、-26.4% Token；多项目实测 3/3 召回、-25.3% Token | `docs/experiments/semantic-revision/`, `phase3-knowledge-ci/metrics.json` |
| **C5. 权限分桶群体反馈** | 新同事 2→1 轮；0 投毒；0 跨角色侧信道泄漏；单人噪声 0 晋升 | `test/phase4-collective-rsi.test.mjs`, `phase4-collective-rsi/metrics.json` |
| **C6. 夜间 Harness RSI** | 真实 `git diff`；未见文档 `GAP → RESOLVED`；0 退化；劣质 Patch 2/2 拦截 | `docs/experiments/phase4-collective-rsi/metrics.json`, `npm run harness -- demo` |

### 3.6 诚实局限性与边界披露

1. **检索召回天花板**：日间 `awake.mjs` 使用本地 SQLite FTS5，适合千至万级团队文档；面对 51 万级异构语料（如 EnterpriseRAG-Bench 的 `semantic` 类，BM25 Recall@10 仅 43.2%），仍需接入企业 OpenSearch/混合语义检索作为召回底座。
2. **评测样本与裁判偏差**：Phase 2（48 题）使用 DeepSeek 自评裁判，存在同家族自评偏差；Phase 3–4 的多项目场景为受控合成语料（每项目 ~10 篇文档），真实团队百人长期日志上的别名漂移、规则冲突密度与多日连环知识漂移（知识更新与 Harness 进化发生在同一晚的 Expected Shift vs Capability Regression 判别）尚未做大规模长周期验证。
3. **Playbook 容量上限**：纯非参数 JSON 规则在数百条后可能出现指令稀释，需要定期 `PRUNE` 剪枝或在后期蒸馏进模型参数。

---

## 四、三阶段可持续演进规划与维护成本测算

### 4.1 三阶段可持续演进路线

| 阶段 | 周期与团队规模 | 演进目标与关键改造 | 准出质量门禁 |
| :--- | :--- | :--- | :--- |
| **Stage 1：轻量落地期**（当前已完成） | 0–1 个月<br>10–50 人、3–5 个并行项目 | 以当前 `src/` 零重依赖形态接入 Slack/飞书 Bot 与 Git 仓库（PR 审批流复用 GitHub/GitLab）；开启每日夜间定时 `sleep` 批处理与 `@Owner` 冲突/草案推送 | 0 越权事故；每周 Owner 审单 < 30 分钟；核心高频问答一轮解决率持续上升 |
| **Stage 2：企业扩展期** | 1–3 个月<br>50–300 人、10–30 个项目 | 保持双轨数据契约与 CI 门禁不变，仅替换两个热插拔接口：① `awake.mjs` 召回底座切到 OpenSearch + 权限元数据前置过滤；② `ci.mjs` 引入分层 CI 用例抽样（全量安全探针 + 变更桶相关用例），并加入过期 Playbook 命中率统计与自动 `PRUNE` 建议 | 检索 P95 < 1.5s；CI 复测耗时控制在 5 分钟内；Playbook 单桶条目 ≤ 30 条 |
| **Stage 3：神经互补学习期**（Phase 6–8 科研延展） | 3–12 个月<br>300+ 人大规模组织 | 基于双卡 RTX 5090 训练轻量神经部件（不破坏现有声明式契约）：① 对比微调非对称 `Delta→Claim` 影响检索器 + 保形风险控制（Conformal Risk Control），按漏检上界 $\alpha$ 动态分配 CI 预算；② 用权限分桶 Next-State 隐式奖励离线训练 7B/8B 局部策略（GRPO / Hindsight OPD），将高频稳定 Playbook 蒸馏进权重，并严格区分非平稳知识变迁（Expected Shift）与能力退化 | 在 200–1,000 条/项目动态基准上漏检率满足保形上界；旧能力保持率 ≥ 99%；跨角色泄漏率 = 0% |

### 4.2 真实运行与维护成本测算（以 100 人、5 项目并行团队为例）

单价严格取自仓库 [agent/index.mjs](../../agent/index.mjs) 实际路由（DeepSeek V4.1 Flash 1017，`$0.05 / 1M input`、`$0.30 / 1M output`、`$0.003 / 1M cacheRead`；RAG 问答输入占比约 90%，保守综合单价按 **\$0.075–\$0.10 / 1M tokens** 计）：

| 成本项 | 月度估算假设（100 人 × 22 工作日） | 实测口径消耗 | 月度估算成本 |
| :--- | :--- | :--- | :--- |
| **日间在线问答（Awake）** | 每人每日 5 问 = 11,000 问/月 | 短规章均值 ~1,200 tok/问（13.2M tok）；长工单 Page-In 上界 6,478 tok/问（71.3M tok，较全读省 38.8%） | **\$1.00 – \$7.13 / 月** |
| **隐式反馈分类（Signals）** | 30% 多轮追问率 = 3,300 条/月 | ~500 tok/条（1.65M tok） | **\$0.12 – \$0.17 / 月** |
| **夜间 Knowledge PR CI** | 2 个 PR/工作日 = 44 个 PR/月 | 约 5,247 tok/PR（0.23M tok，挂载未变项目 0 Token 排除） | **\$0.02 / 月** |
| **夜间 Harness PR 进化 + CI** | 22 晚/月（含 20–50 条 CI 用例双分支复测） | 约 20k–60k tok/晚（0.44M–1.32M tok） | **\$0.04 – \$0.13 / 月** |
| **基础设施运维** | Stage 1 纯本地 Node + Git + 内置 SQLite | 无需独立向量库、图数据库或 GPU 推理机 | **\$0（复用现有 CI/主机）** |
| **人工治理（真正主成本）** | 5 位项目 Owner 审批冲突单与 `PUSHBACK` 草案 PR | 仅审 CI 标红项，每人约 15–30 分钟/周 | **5–10 人时 / 月** |

> **关键财务洞察**：在 DeepSeek Flash 级 API 定价下，100 人团队的完整日间问答 + 夜间自进化 API 月费仅 **\$1.2 – \$7.5**；真正决定系统能否可持续运转的是**人工维护摩擦**。EvoHarness 用双轨 Git 隔离、零写入引用扩展与 Semantic CI 自动化门禁把人工介入严格压缩到“仅裁决真实冲突与高价值事实变更”，从而使团队维护成本可控且随知识演进线性有界。

---

## 五、AI 辅助使用与本人核心贡献声明

本项目全程秉持工程透明与学术诚信原则，如实区分本人主导工作与 AI 编程助手（Antigravity / Codex）的辅助边界：

### 5.1 本人核心主导贡献

1. **问题建模与实证证伪决策**：独立界定多项目团队知识问答的四条架构不变量（物理挂载隔离、事实-偏好解耦、群体信号权限不向下溢出、能力保底合并）；在 Phase 0 亲自主导并复核 11 范式横评与 `semantic-revision` 证伪实验，基于真实数据果断砍掉离线静态 LLM Wiki 与全量预写条件记录两项负收益设计。
2. **分阶段 Spec 审定与反冗余把关**：制定并逐阶段（Phase 1–5）审核 `docs/spec/evo-harness.md`，多次主动审查并裁剪过度防御性代码与冗余抽象（例如 commit `2b39a5f` 将 `src/store.mjs` 与单测净精简 1,363 行至极简核心；Phase 4 收紧 `GAP_ECHO` 与跨桶写入边界；Phase 5 合并冗余独立演示脚本进 `src/cli.mjs`）。
3. **消融实验设计与人工验收**：设计 48 题零泄漏留出集抽样口径、多角色安全对抗用例（错误反驳投毒、财务侧信道、退化/越权坏 Patch 注入），并逐项人工核验实跑输出、真实 `git diff` 与归档 JSON 对齐。

### 5.2 AI 辅助工具使用说明

- **使用工具**：AI 编程助手（用于代码实现加速、单测脚手架编写、实验脚本与报告排版整理）。
- **人工审核与责任闭环**：所有核心代码（`src/*.mjs`）、测试（`test/*.test.mjs`）、评测脚本（`eval/*.mjs`）均在本地真实环境执行 `npm test` 与真实 DeepSeek API 复跑核验；本报告中每一项数字、代码路径与 `git diff` 均对应仓库内可复现的真实提交与归档文件，本人对架构设计、实验真实性与最终交付质量负完全责任。
