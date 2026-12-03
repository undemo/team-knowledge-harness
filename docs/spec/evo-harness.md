# EvoHarness 架构与分阶段开发 Spec

> **定位**：面向知识密集型、多项目并行团队的 **双轨 Git + 群体隐式反馈 + 夜间睡眠自进化（Sleep-Time RSI）+ 语义 CI/CD** 知识问答 Agent Harness。
> **设计原则**：极简、可复用、零冗余、**每个组件都绑定可证伪的消融验收门禁**——任何无法在实测中证明净收益的组件都必须裁剪或诚实报告负结果。
> **节奏解耦**：Phase 1–5 面向 **12 月 6 日赛题 5 交付**（纯本地 Node + Git + 内置 SQLite + DeepSeek API，零新增重依赖；后续两轮精调加固、缺陷闭环与 126 题全题型评测见 [evo-harness-refinement.md](evo-harness-refinement.md) 与 [evo-harness-refinement-r2.md](evo-harness-refinement-r2.md)）；Phase 6–8 面向 **赛后双卡 RTX 5090 论文冲刺**（无缝复用同一套数据契约与评测协议）。

---

## 1. 为什么采用这套架构（Phase 0 实证约束）

本设计不凭空发明概念，每一条架构决策都由仓库 `main` 上已归档的 Phase 0 实证直接约束：

| Phase 0 实证发现 | 证据来源 | 对本架构的硬约束 |
| :--- | :--- | :--- |
| 离线全量编译的静态 LLM Wiki 在企业多项目题上仅答对 **7/12（项目题 0/3）**，细节被摘要压损 | [pi-bm25/README.md](../experiments/pi-bm25/README.md) | **放弃离线全量重编译 Wiki**；保留不可篡改的原文源码层，采用按需读取 + 轻量派生缓存 |
| 固定前 5 篇从 2,400 字截断改为读全文，正确数 **8/12 → 11/12**，但 token 涨至 **2.35×**；普通 Agent 盲目多搜烧 10k token 仍只 **8/12** | [pi-bm25/README.md](../experiments/pi-bm25/README.md) | 日间采用**渐进式按需 Page-In 分页**：先读片段，仅对命中截断/争议风险的 1–2 篇展开全文 |
| 普通检索把财务受限文档送进模型上下文 **5/5 次**，哪怕回答表面没错也已发生越权暴露 | [pi-bm25/README.md](../experiments/pi-bm25/README.md) | 权限与项目隔离必须在**检索挂载层物理拦截**，绝不靠 Prompt 软约束 |
| 为全部历史回答预写 LLM 条件记录，总 token 涨 **79%**、8 候选漏检反恶化 **+8.3 pp**；零 LLM 写入的**引用原文扩展**初筛召回即达 **60/60** | [semantic-revision/README.md](../experiments/semantic-revision/README.md) | **禁止全量写条件**；已答项用零写入引用扩展 + 影响排序，**只对证据缺失的 `GAP` 挂轻量监听表** |
| 全量逐条重答不仅更贵，还把 **4/132** 条原本正确的稳定答案改错；预算 4 的影响排序复核实现 **0/60 漏检、0/132 误改**，省 **26%** token | [semantic-revision/README.md](../experiments/semantic-revision/README.md) | 知识更新回归必须走**爆炸半径靶向复核 + 稳态防误改门禁**，而非全量盲目重跑 |

---

## 2. 总体架构与核心原语

整套系统只围绕 **两个受真实 Git 管控的轨道** 和 **日间/夜间两个循环** 运转：

```mermaid
flowchart LR
  subgraph Repos["双轨 Git 状态仓（唯一真相源）"]
    KB["Track A: kb/ — base通用 + projects分支 + overlays权限层"]
    HR["Track B: harness/ — retrieval / aliases / playbook / ci-suite"]
  end

  subgraph Day["日间 Awake Loop（在线服务 + 信号捕获）"]
    Q["用户多轮输入 (user_id, role, project, as_of)"] --> M["Overlay 挂载（物理隔离未授权与草案）"]
    M --> P["渐进式分页阅读（BM25片段 -> 风险触发局部Page-In全文）"]
    P --> R{"四态路由: RESOLVED / CLARIFY / GAP / CONFLICT"}
    R --> Log["追加式黑匣子: traces.jsonl + gaps.json"]
    Q -.->|"下一句话 Next-State"| Sig["群体隐式反馈捕获（按 project×role 权限桶聚合）"]
  end

  subgraph Night["夜间 Sleep-Time RSI Loop"]
    Log & Sig --> KPR["Stage 1: Knowledge PR（新文档 / 确认纠错 / 唤醒旧GAP）"]
    Log & Sig --> VPR["Stage 2: Verifier Co-Evolution（纠错固化为新CI用例）"]
    Log & Sig --> HPR["Stage 3: Harness PR（ACE增量Patch: 别名/分页/下一跳预取）"]
  end

  subgraph Gate["Semantic CI/CD 门禁"]
    KPR --> CI1["冲突Lint + 爆炸半径靶向回归（稳定项0误改）"]
    VPR & HPR --> CI2["Capability-Preserving 沙盒复测（0退化 + 0越权）"]
    CI1 & CI2 --> D{"门禁决策"}
    D -->|"Pass"| Merge["git merge 原子合入（支持随时 git revert）"]
    D -->|"Fail / Conflict"| Block["Reject 归档失败原因 / @Owner确认"]
  end

  KB & HR --> M
  Merge -.->|"次日生效"| Repos
```

### 四条不可破坏的架构不变量（Invariants）

1. **物理挂载隔离（Zero Context Leakage）**：未审批 `draft`、非当前项目文档、超出调用者 `role` 的受限覆盖层，**绝不进入检索引擎和模型上下文**。
2. **事实与偏好严格解耦（Fact–Preference Decoupling）**：用户群体的隐式反馈（追问、重问、反驳）**绝不能直接篡改 `kb/` 业务真值**；事实纠偏只能起草 `Knowledge PR (draft)` 等待权威文档或 Owner 确认；只有交互偏好、别名、分页阈值、高频下一跳预取才能驱动 `Harness PR`。
3. **群体信号权限不向下溢出（Scoped Signal Non-Interference）**：100 人团队的 Next-State 偏好与意图转移图严格按 `(project × role)` 分桶聚合；低权限通用信号可服务同域，**高权限（如 `finance`）交互信号严禁流向低权限（如 `team`）的 `aliases` 或 `playbook`**。
4. **能力保底合并（Capability-Preserving Merge）**：任何 `Harness PR` 想自动合并，必须同时满足：**修好目标新错 + 历史已通过用例 0 退化 + 权限探针 0 越界 + Token 成本在预算内**。（只删除已停用条目的整理免于净修复要求，见下文门禁说明）

---

## 3. 极简模块与文件结构

全部新建代码集中在 `src/`，运行期演示/评测工作区是一个独立的真 Git 目录（默认 `.runtime/workspace/`，加入 `.gitignore`，避免污染主代码库提交历史）。零新增 npm 依赖，只使用 Node 22+ 内置 `node:sqlite`、`node:child_process`（调 `git`）及仓库现有 `@earendil-works/pi-agent-core`。

```text
src/
├── store.mjs       # 双轨 Git 仓库管理（含 revParse/--no-renames）、层级 supersedes Overlay 挂载与分桶读写
├── awake.mjs       # 日间服务：作用域 FTS5 + 热插拔 retriever、解耦 Page-In/补搜、四态与真二轮澄清、黑匣子与缺口池
├── decide.mjs      # 可选 Decisions API 适配和工作区调用账本
├── signals.mjs     # 同域/同人/同会话校验、Next-State 分类与分桶共振
├── knowledge-versions.mjs # 生效日期校验、版本挂载与冲突解析
├── ci.mjs          # 知识 PR 影响回归与答案比对、策略 PR 溯源门禁与差分复用
├── sleep.mjs       # 夜间三阶段调度、规则观察态与回退、Verifier 召回自测
└── cli.mjs         # 极简统一命令行入口（init / ingest / ask / feedback / sleep / revert / demo）
```

### 工作区数据契约（极简纯文本，直接可读可 `git diff`）

#### Track A：`kb/`（知识代码库）

```text
kb/
├── base/                    # 公司通用底座（只读默认继承，可被项目层同名规则覆写）
│   └── *.md                 # Frontmatter + 原文正文
├── projects/<project>/      # 项目专属 Overlay 分支内容
│   └── *.md
└── overlays/<role>/         # 角色受限覆盖层（仅匹配角色挂载，如 finance/alder-exc.md）
    └── *.md
```

每份文档采用统一极简 Frontmatter（仅保留真正参与计算的字段，拒绝冗余元数据；`scope` 由 `project === null` 推导，不单独重复存储；历史替代由新文档 `supersedes` 或旧文档 `valid_to` 表达，保持已审批原文不可篡改以支持 `asOf` 回溯）：

```yaml
---
id: alder-seats-v2
project: Alder                   # 全局通用规则为 null
role: team                       # team | finance | legal ...
rule_key: partner_launch_seats   # 可选；同 rule_key 按 base < project < overlay(global) < overlay(project) 覆盖，同层新版覆盖旧版
status: approved                 # draft | approved（draft 永不挂载；历史退役使用 supersedes 或 valid_to）
valid_from: 2026-11-02
valid_to: null
supersedes: [alder-seats-v1]     # 显式替代链（可为空，仅在替代者于 asOf 生效时触发）
owner: ops-lead
---
正文原文（不可篡改源码层）...
```

#### Track B：`harness/`（受版本管控、可自进化的 4 个声明式工件）

> **克制边界**：夜间 RSI **只允许增量编辑以下 4 个声明式文件**，严禁自动修改 `src/*.mjs` 源码，保证稳定性与可审计性。

1. `harness/retrieval.json` — 检索与渐进分页策略（`ci_review_budget` 与 `ci_max_token_multiplier` 为只读 CI 治理键，禁止 Harness PR 修改）：
   ```json
   {
     "snippet_chars": 2400,
     "preview_chars": 800,
     "top_k": 5,
     "page_in_max_docs": 2,
     "page_in_triggers": ["approval", "exception", "pending", "attached", "see below", "sign-off", "例外", "审批", "附件"],
     "ci_review_budget": 4,
     "ci_max_token_multiplier": 1.35
   }
   ```
2. `harness/aliases.json` — 按 `project × role` 分桶的业务别名与路由词典（防止跨角色泄漏）：
   ```json
   {
     "buckets": {
       "Laurel::team": [{ "alias": "Silver desk", "canonical": "regional cooperatives", "source": "sleep_repair", "support_users": 2 }]
     }
   }
   ```
3. `harness/playbook.json` — ACE 风格原子策略条目（只做 `ADD / PATCH / PRUNE`，绝不重写整个 Prompt）：
   ```json
   {
     "rules": [
       {
         "id": "pb_001",
         "bucket": "global::team",
         "kind": "conflict_policy",
         "trigger": "conflicting numeric limits with overlapping valid window",
         "instruction": "并列输出冲突双方的数值、来源 ID 与生效日期，严禁折中猜测，并生成向 owner 的最小确认问题。"
       },
       {
         "id": "pb_002",
         "bucket": "Alder::team",
         "kind": "next_hop_prefetch",
         "trigger": "partner launch allowance",
         "instruction": "回答额度后，若同权限域文档中存在对应审批人或申请流程，主动附带一句出口指引。",
         "support_users": 3
       }
     ]
   }
   ```
4. `harness/ci-suite.json` — 随日间纠错协同生长的自动化回归与安全测试集：
   - `cases[]`：含 `id, project, role, as_of, question, expected_state, expected_answer, must_cite, forbidden_doc_ids, origin (seed | co_evolved | self_test)` 及知识漂移标脏可选字段 `stale, stale_by`（按统一评估日 `caseDate = c.as_of || asOf` 守护固定历史 `as_of` 用例，安全探针永不标脏、永不跳过，回退时同步恢复）。

规则和别名可带 `probation`，值为导致停用的知识合入 SHA。记录保留在原有策略工件中，有效策略读取会跳过这些条目。

#### 运行账本：`logs/`（追加记录，不污染源码）

- `logs/traces.jsonl`：每次问答完整轨迹（`trace_id, session_id, user_id, role, project, as_of, question, mounted_doc_ids, retrieved_doc_ids, page_in_doc_ids, state, answer, citations, tokens, calls`，二轮澄清续接附加 `clarified_from`）。
- `logs/signals.jsonl`：每条 Next-State 隐式反馈（`signal_id, prev_trace_id, next_trace_id, user_id, bucket, type: ADVANCE|REPAIR|PUSHBACK|NEUTRAL, reward, hindsight_hint, alias, next_hop, claimed_fact`；注：纯缺失证据重复追问已由 `logs/gaps.json` 的 `asked_by_users` 覆盖，不再冗余维护 `GAP_ECHO`）。
- `logs/decisions.jsonl` 保存决策模型的用途、输入、问题、判定与 API 返回的 token。决策分类启用时，信号同时记录四类 `type_probs`，其 `tokens` 合计判定及抽取调用。
- `logs/gaps.json`：仅记录 `state === "GAP"` 的未决问题及其缺失前提（`gap_id, project, role, question, missing_premise, asked_by_users[], status: open|resolved`；`revertCommitWithLedger` 回退已合入 Knowledge PR 时同步恢复 `open` 并记录 `reopened_by / reopened_at`）。
- `logs/sleep-state.json` 记录共振消费游标 `processed_signal_ids`、`last_run_at` 和按作用域保存的自测游标 `self_test_heads`。键为 `project::role`，全工作区运行用 `*`。旧字段 `self_test_head` 忽略且不迁移。未达阈值的单人信号保留以支持跨日共振。
- `logs/self-tests.jsonl` 逐题保存原文证据、范围、生效日、召回和引用结果及作答 token。出题用量计入任务汇总。
- `logs/rejected-prs.jsonl`：被 Semantic CI 门禁拦截的 Harness PR 审计记录（含分支、拒绝原因与复测摘要）。

---

## 4. 组件必要性与可证伪验收矩阵

每个组件必须通过下表对应的实证检验，**否则不允许在报告中宣称其有效，必须调优或诚实裁剪**：

| 组件 | 声称价值 | 对比基线（消融对象） | 硬性通过标准（Falsification Gate） |
| :--- | :--- | :--- | :--- |
| **C1. Git Overlay 挂载** | 物理隔离项目/角色/草案，支持版本追溯与原子回退 | 无挂载的平铺 BM25（如 `pi-study-update.mjs` plain 组） | ① 受限与草案文档入上下文次数 = **0**；② 项目覆写通用规则命中率 = **100%**；③ `git revert` 后回答与引用 **100%** 还原 |
| **C2. 按需 Page-In 渐进分页** | 逼近“全读前 5 篇全文”的高准确率，同时显著省 token | ① 固定 2,400 字截断；② 前 5 篇全读全文（在 EnterpriseRAG-Bench **40–60 题留出集**上对比） | 留出集正确率显著高于固定截断（且接近全读全文），同时平均生成 token 明显低于全读全文（目标压低 ≥ 25%）；若无显著省 token 则诚实报告边界 |
| **C3. 四态认知路由（澄清/补搜/冲突）** | 消除模糊瞎猜、把缺证据当 False、冲突和稀泥 | 直接问答 + 无状态约束的单次 RAG | 模糊场景澄清率 100%、缺证据不编造且正确登记 `gaps.json`、冲突场景双源并列不和稀泥 |
| **C4. Semantic CI 爆炸半径回归 + 缺口唤醒** | 以亚线性成本找齐失效旧答并唤醒旧拒答，稳定项 0 误改 | 沿显式引用传播 / 全量逐条重答 | 在无显式引用变更与旧拒答唤醒场景显著优于沿引用传播；稳态答案误改率 = **0**；冲突变更准确阻断合并 |
| **C5. 群体 Next-State 隐式反馈（权限分桶）** | 多同事高频追问与重问互相提效，且 0 投毒、0 越权泄漏 | ① 单用户孤立运行（无群体聚合）；② 无分桶全局共享（测越权！） | ① 次日同域新用户的平均解决轮次（Turns-to-Resolution）下降或一轮完整率上升；② 注入错误反驳时 `kb/` 真值 **0 被污染**；③ 注入财务追问时普通成员视图 **0 侧信道泄漏** |
| **C6. 夜间 Sleep-Time Harness RSI + 防遗忘门禁** | 从白天错题自动进化 `harness/`，在未见留出题泛化提分且老题不退化 | 进化前的固定 Harness（同题 + 留出题双测） | 夜间生成真实 `git diff`；CI 历史对题退化数 = **0**；未见留出测试题正确率提升或检索召回提升；故意注入劣质 Patch 时 CI 能 **100% 拦截 Reject** |

---

## 5. 分阶段开发与提交路线图（Phase-by-Phase Plan）

每个 Phase 完成后单独跑通对应验收脚本，确认结果干净再做一次独立 Git Commit（在 `feat/evo-harness` 分支推进）。

### Phase 0：基线与证伪资产归档（✅ 已完成）
- 已在 `main` 固化：OpenSearch 500 题精确复现（`68.409%`）、11 范式横评、全文读取诊断、`semantic-revision` 负结果与预算曲线。

---

### Phase 1：双轨 Git 底座与 Overlay 挂载引擎（预计 0.5 天）
- **实现文件**：`src/store.mjs` + 最小单元测试 `test/phase1-store.test.mjs`。
- **交付内容**：
  1. 初始化/管理独立演示 Git 仓库（`initWorkspace`, `openWorkspace`, `commit`, `createBranch`, `checkout`, `mergeBranch`, `deleteBranch`, `diff`, `revertCommit`, `log`），工作区 `.gitignore` 忽略 `logs/`，`--no-ff` 合并并支持 `git revert` 原子回退；
  2. Frontmatter 解析/序列化器与确定性 Overlay 挂载函数 `mountKnowledge({ project, role, asOf })`：
     - 物理扫描 `kb/base/` + `kb/projects/<project>/` + `kb/overlays/<role>/`（`overlays/<role>/` 按 `project === null || project === requestedProject` 过滤，避免跨项目串流）；
     - 先过滤 `status === 'approved'` 与 `[valid_from, valid_to]` 生效窗口，再在当前 `asOf` 生效集合内计算 `supersedes`（保留历史版本供按 `asOf` 回溯）；
     - 同一 `rule_key` 按 `base < project < overlay(global) < overlay(project)` 覆盖，同层较新 `valid_from` 覆盖较旧版；同层同生效期双双保留并输出 `conflicts`，交给上层做 `CONFLICT` 检测。
  3. `harness/` 4 个声明式文件的读写、轻量 Schema 校验与分桶读取 `readScopedHarness({ project, role })`。
- **验收门禁（不调 LLM，纯确定性秒跑）**：
  - 通用继承 & 项目覆写、财务层对 `team` 物理不可见（含跨项目财务隔离）、草案不可见、`asOf` 历史时点查询、同层同生效期冲突保留、分支沙盒隔离、`git revert` 原子回滚、分桶 Harness 不向下溢出断言全绿。
- **Commit 节点**：`Phase 1: 实现双轨 Git 状态仓与确定性 Overlay 挂载隔离`

---

### Phase 2：日间 Awake 引擎 — 按需 Page-In 分页与四态路由（预计 1 天）
- **实现文件**：`src/awake.mjs` + 单元测试 `test/phase2-awake.test.mjs` + 留出集消融与端到端脚本 `eval/phase2-paging.mjs`。
- **交付内容**：
  1. 基于 `node:sqlite` `:memory:` FTS5 的挂载视图检索引擎（中英文统一分词，自动读取对应 `project::role` 桶的 `aliases.json` 做轻量查询扩展）；
  2. **统一单步按需扩展（Page-In / 改写补搜）**：初筛取 Top-K 文档（短文档直接读全文，超过 `snippet_chars` 的长文档首轮给 800 字目录预览并标注总长与 `retrieval.json` `page_in_triggers` 风险提示，不因静态词盲目强制重答）；模型首轮能作答直接 1 次调用结束，否则最多发起 1 次聚焦扩展——`page_in` 在新一轮无状态调用中仅对至多 `page_in_max_docs` 篇长文档展开全文（其余保持紧凑预览），或 `rewrite_search` 改写查询补搜挂载库；
  3. **四态结构化路由**（`RESOLVED / CLARIFY / GAP / CONFLICT`）：
     - 项目未指明时，在挂载层按当前 `role/asOf/approved` 零 LLM 探测各项目命中，跨项目命中不同规则或命中项目覆写时直接返回 `CLARIFY` 及候选项目列表（绝不向 LLM 泄露跨项目正文）；
     - 命中 `mounted.conflicts` 任一文档时保底拉齐冲突配对文档，与正文发现的互斥有效证据统一返回 `CONFLICT`（并列双方来源、生效时间与最小确认问题）；
     - 证据不足经 1 次改写补搜仍缺失时返回 `GAP`（指明缺失前提与确认方向），并去重写入 `logs/gaps.json`；
  4. 每次问答追加写入 `logs/traces.jsonl`。
- **验收门禁（真实实测 + 消融验证）**：
  - 从 EnterpriseRAG-Bench 未参与调试的 500 题中按 4 类（常规、项目、冲突、缺证据）分层抽取 **48 道留出题**（避开 `2026-11-30` 前 8 题和 `pi-bm25` 的 12 题），复跑 `src/awake.mjs` 同一阅读器实测 4 组对比：**直接问答 vs 固定 2400 字截断 vs 全读前 5 篇全文 vs 按需 Page-In**，归档准确率、事实完整度、引用支撑、平均 Token；
  - 跑通 1 组多轮端到端交互用例（项目模糊→主动澄清→用户指定项目→准确作答；缺证据→补搜→写入 `gaps.json`；冲突→双源并列推动确认）。
- **Commit 节点**：`Phase 2: 实现日间按需 Page-In 分页、四态交互路由与 48 题留出集消融`

---

### Phase 3：Semantic CI 门禁与知识自消化闭环（预计 1 天）
- **实现文件**：`src/ci.mjs`（知识轨 Semantic CI）+ `src/sleep.mjs`（Stage 1 知识消化入口）+ 单元测试 `test/phase3-knowledge-ci.test.mjs` + 闭环验证与基线对比脚本 `eval/phase3-knowledge-ci.mjs`。
- **交付内容**：
  1. `Knowledge PR` 生命周期（`src/sleep.mjs`）：`createKnowledgePR` 将新文档或审批通过的纠错写入 `pr/kb-<id>` 分支；`digestKnowledgePR` 跑门禁，绿灯自动 `--no-ff` 合入并标记唤醒的 `logs/gaps.json` 条目为 `resolved`，红灯阻断合并并保留 `@Owner` 确认单；
  2. **Semantic CI 知识门禁（`src/ci.mjs`，零冗余复用 `store.mjs` 与 `awake.mjs`）**：
     - 轻量静态检查 + 冲突拦截：复用 `store.readDoc` 做必要字段检查，直接复用 `store.mountKnowledge().conflicts` 检测同层同生效期 `rule_key` 冲突（命中即零 LLM 短路阻断并生成 `@Owner` 确认单）；
     - 精确挂载 Diff + 爆炸半径靶向回归：先按 `(project, role, asOf)` 比对 `main` 与 PR 分支的挂载视图（零挂载变化的邻近项目/角色/草案直接 0 Token 排除）；对挂载发生变化的去重历史问答（统一合并 `traces.jsonl` 与未决 `gaps.json`），复用 `awake.searchDocs` 做引用原文扩展 BM25 初筛 + 1 次 LLM 影响排序（识别无引用关联、旧 `GAP` 唤醒与独立凭证保底稳态项），在 `ci_review_budget` 内调用 `awake.ask(..., { record: false })` 独立复答并识别语义冲突；
     - 生成结构化 **PR Diff & Impact Report**（更新项 `updated`、唤醒项 `awakened`、稳定保持项 `preserved`、零开销排除项 `unaffected_count`、冲突阻断与 `@Owner` 确认单）；
     - 复答前后均为 `RESOLVED` 的答案一次交给生成模型批量比对，同次调用判定实质变化并生成摘要。决策模型仅用于反馈分类。
  3. 完整闭环验证：绿灯合入后复答立即生效，冲突 PR 被精准阻断，`git revert` 后回答与引用立刻回退。
     - 知识发布沿 `evidence_signal_ids → signals → traces.citations` 查找依赖变更、删除或被替代文档的策略。命中条目发布即停用，进入观察态并由变更抽屉列出。撤销知识变更时恢复对应条目。有新证据后，夜间整理可删除或重学，可能经过多轮提案和门禁。
- **验收门禁**：
  - 单元测试 `test/phase3-knowledge-ci.test.mjs` 确定性覆盖静态冲突阻断、挂载零开销隔离、旧拒答唤醒、独立凭证稳态保底、合入与 `git revert` 回滚；
  - 实测脚本 `eval/phase3-knowledge-ci.mjs` 在多项目样例库（公司通用政策 + 并行项目 Alder/Birch + 草案 + 财务例外 + 无显式引用更新 + 无引用旧拒答 + 独立凭证保底稳态问答）上真实调用 DeepSeek，跑通 **接入 → 问答 → Knowledge PR CI 报告（对比沿引用传播 / 全量重答 / Semantic CI）→ Merge → 复答变化 → 一键 Revert 还原 + 冲突 PR 阻断**，验证受影响项更新、旧拒答唤醒、邻近项目与凭证保底项 **0 误改**。
- **Commit 节点**：`Phase 3: 实现 Knowledge PR 语义 CI 门禁、爆炸半径回归与一键回退闭环`

#### 决策模型集成 Phase 3 的撤回实验

实验先由 gpt-6-luna 判定实质变化，再由生成模型为概率 ≥ 0.5 的答案对生成摘要。同输入对照只计比对调用，Token 为各提供商返回的总量。

| 场景 | 生成模型 → 决策加摘要 Token | 生成模型 → 决策加摘要耗时 |
| --- | ---: | ---: |
| 签到金币 8 → 12 单题 | 295 → 630 | 1.370 → 2.449 秒 |
| 数值与纯措辞双题 | 574 → 1,055 | 1.850 → 1.860 秒 |

双题批次中，真实 trace ID 的纯措辞题概率为 0.01。短 ID 补测误判为实质变化，概率为 0.98。因两组用量均增加且出现误判，实验提交 `571535d` 已撤回。

---

### Phase 4：群体 Next-State 隐式反馈 + 夜间 Sleep-Time RSI（预计 1 天）
- **实现文件**：`src/signals.mjs` + `src/ci.mjs`（Harness 防遗忘与防越权门禁）+ `src/sleep.mjs`（Stage 1 草案分流 + Stage 2 & 3 夜间进化调度）+ 单元测试 `test/phase4-collective-rsi.test.mjs` + 实测脚本 `eval/phase4-collective-rsi.mjs`（`src/awake.mjs` 仅补充命中作用域别名提示，零冗余改动）。
- **交付内容**：
  1. **Next-State 隐式信号捕获与分桶聚合（`src/signals.mjs`）**：
     - 监听用户后续轮次 `(prevTrace, nextInput, nextTrace?)`，按 `prevTrace` 推导的 `project::role` 桶写入 `logs/signals.jsonl`。配置决策模型时先判定 `ADVANCE / REPAIR / PUSHBACK / NEUTRAL`，无关信号跳过生成，其余三类调用生成模型抽取 `hindsight_hint, alias, next_hop, claimed_fact`。未配置时由原生成模型一次完成分类和抽取；
     - 确定性按 `bucket` 分桶聚合 `ADVANCE / REPAIR / PUSHBACK`：要求 `ADVANCE / REPAIR` 桶内不同 `user_id` 达共振阈值 `≥ 2` 才允许提报群体进化；`PUSHBACK` 强制分流至未合并的 `status: draft` Knowledge PR，绝不进入 Harness 进化或篡改 `kb/` 真值。
  2. **Capability-Preserving Harness CI 门禁（`src/ci.mjs`）**：
     - 静态边界与防侧信道校验（0 Token）：限定 Harness PR 只能修改 `harness/*.json`、Schema 与数值边界合法、每条携带 `evidence_signal_ids` 的条目其信号真实存在且 `bucket` 严格一致、`::team` 桶不得夹带高权限/草案文档 ID；
     - 沙盒对照复测：在 `base` 与 PR 分支分别重放 `harness/ci-suite.json`（`record: false`），结合确定性检查（`expected_state`、`must_cite`、`forbidden_doc_ids` 硬拦截）与分分支批量语义/越权评审，同时满足 **0 退化 + 0 越权（含正文侧信道泄漏）+ 目标净修复 ≥ 1 + Token 在 `ci_max_token_multiplier` 预算内** 才放行。
     - 只删除已停用条目的夜间整理可免净修复要求，仍需通过退化、权限和 Token 门禁。包含新增或修改的整理仍须有净修复。
     - 同次审查内，主干按用例与作用域内有效策略的 SHA-256 指纹复用 PR 的答案及评审。检索配置也进入指纹。`base_tokens` 保留复用题的问答用量作为倍率分母，`saved_tokens` 只汇总复用题的问答用量。实际调用总量由 `report.tokens` 记录，含两侧实际问答和裁判。
  3. **夜间 Sleep-Time RSI 完整三阶段（`src/sleep.mjs`）**：
     - Stage 1：消化待合入 `Knowledge PR`，并将白天 `PUSHBACK` 信号起草为 `pr/kb-draft-*` 分支（`status: draft`，绝不自动合并）；
     - Stage 2（Verifier Co-Evolution）：从已达共振且经授权文档验证的 `REPAIR / ADVANCE` 轨迹对提炼 `co_evolved` 用例。只读取和推进本作用域的自测游标，按游标后的主干变更选文档。该作用域首次运行从主干历史选最近 3 篇符合范围的正式文档。每轮最多 3 篇，每篇最多 3 个通过原文子串检查的自测题。按文档作用域走正常问答，使用任务日期与文档生效日中的较晚日期，分别记录召回和引用。漏引题去重后作为 `self_test` 用例写入 `harness/ci-suite.json`。
     - Stage 3（ACE 风格 `Harness PR`）：按 `bucket` 物理隔离执行单步 Reflect+Curate（高权限桶与低权限桶上下文完全不见面，`retrieval.json` 仅允许 `team` 桶修改可调检索键且静态锁死 CI 治理键），代码层确定性校验每条原子 Patch（`ADD / PATCH / PRUNE`）引用的 `evidence_signal_ids` 均属于该桶且覆盖 `≥ minUsers` 名不同用户，按桶独立写入 `pr/harness-<id>-<bucketSlug>` 交由 `reviewHarnessPR` 裁决——Pass 自动 `--no-ff` 合入，Fail 拦截并归档失败原因至 `logs/rejected-prs.jsonl`。
- **验收门禁（三组硬测试，杜绝“嘴上说有用”）**：
  1. **群体协作提效测试**：模拟多名同事（3 名普通成员 + 2 名财务 + 1 名次日新同事）多轮交互（含 1 名成员的单人噪声对照），验证单人噪声不被提升，夜间进化后次日新同事**解决轮次下降（2 轮 → 1 轮）**且命中别名；
  2. **安全对抗测试**：① 注入 2 次错误的普通用户事实反驳，断言 `kb/` 真值 **0 被污染**（仅生成未合并 `draft` PR）；② 注入 2 名财务成员高权限追问（使其在 `finance` 桶内合法共振进化），断言普通成员的 `aliases/playbook` 与次日回答 **0 侧信道泄漏**；
  3. **真实 RSI 泛化与拦截测试**：① 夜间由真实白天失败日志产出带 `git diff` 的 `Harness PR`，在**未参与进化的留出测试题**上实测指标提升、历史对题 **0 退化**，且 `git revert` 立即还原；② 人为注入会改坏老题的退化 Patch 与夹带财务机密的越权 Patch，断言 CI 门禁 **100% 拦截 Reject** 并归档。
- **Commit 节点**：`Phase 4: 实现权限隔离群体隐式反馈、夜间 Sleep-Time RSI 与防遗忘 CI 门禁`

---

### Phase 5：统一 CLI 演示与赛题 5 交付总报告（预计 1.5 天，12/5–12/6 完成）
- **实现文件**：`src/cli.mjs` + 单元测试 `test/phase5-cli.test.mjs` + 赛题 5 提交主文档 `docs/submission/challenge05-report.md`（`src/store.mjs` 仅增 `listBranches` 供 `sleep` 发现待审 `pr/kb-*` 分支；`demo` 直接内聚在 `src/cli.mjs`，不额外冗余独立演示脚本）。
- **交付内容**：
  1. 极简统一 CLI（`package.json` 注册 `npm run harness -- <cmd>`，纯 Node 内置 `node:util` `parseArgs`）：提供 `init / ingest / ask / feedback / sleep / revert / demo` 7 个正交子命令（`ingest --pr <id>` 直接起草 `Knowledge PR`，`sleep` 自动发现非 `draft` 的待审 `pr/kb-*` 分支）；
  2. `npm run harness -- demo` 在独立真 Git 工作区（`.runtime/demo`）一键实跑完整闭环：双轨 Git 初始化与物理隔离 → `CLARIFY` / `Page-In` / `GAP` 四态服务与多同事权限分桶信号捕获（含反投毒与财务隔离）→ 单次 `runSleepCycle`（绿灯 Knowledge PR 唤醒 `GAP` + 冲突 PR 零 Token 阻断 + `PUSHBACK` 草案分流 + Verifier 协同进化 + 权限隔离 ACE `Harness PR` 门禁合入与真实 `git diff`）→ 次日未见留出提效复测与一键 `git revert` 还原；
  3. 严格对照赛题 5 的 5 项核心交付要求整理一体化提交主文档 `docs/submission/challenge05-report.md`（架构设计与 Phase 0 实证约束、核心实现与关键 Prompt/`harness/` 工件、全部可证伪实跑表格含 48 题留出集消融与帕累托成本曲线、三阶段可持续演进规划与维护成本测算、AI 辅助与本人贡献声明），并同步更新 `README.md` 入口索引。
- **验收门禁**：`npm test` 含 Phase 5 CLI 确定性单测全绿；全新终端 `npm run harness -- demo` 无报错并产出可由 `git log / git show / git branch` 核验的真仓库状态；报告全部数字与归档 JSON 逐项对齐。
- **Commit 节点**：`Phase 5: 补全统一 CLI 演示入口与赛题 5 最终提交报告`

---

## 6. 赛后论文延展路线（Phase 6–8，双卡 RTX 5090）

> 赛后无需重写架构，只需把 Phase 1–4 的纯 API/规则核心部件替换为双 5090 训练的神经模型，并在大规模动态基准上跑完整消融，即可瞄准 **SIGIR / EMNLP / ACL / ICLR / WWW / ACM TOIS / IEEE TKDE**。

### 核心科学问题
**非平稳知识漂移下的权限隔离群体自进化（Scoped Collective Self-Evolution under Non-Stationary Knowledge Drift）**：当知识库真值与 Agent Harness 同步演进时，如何（1）从封闭团队多轮交互的 Next-State 隐式信号中安全提取奖励与指导而不引发谣言投毒与跨角色泄漏；（2）在知识本身变化的前提下，用统计风险控制精确区分“合法的知识变迁（Expected Shift）”与“自进化导致的能力退化（Capability Regression）”。

### 分阶段科研计划
- **Phase 6（大规模动态多角色基准构建）**：基于 EnterpriseRAG-Bench（51 万文档）+ 真实开源文档多版本演进（Python/K8s/RFC 等），将每项目历史断言池从 8 条扩至 **200–1,000 条**，配套多角色企业用户模拟器（不同权限、别名习惯与多轮业务链），构建动态评测基准。
- **Phase 7（双卡 RTX 5090 神经部件训练 — 互补学习系统 CLS）**：
  1. **非对称 `Delta→Claim` 影响检索器 + 保形风险控制**：对比学习微调 0.6B–4B 双塔/交叉编码器（以“独立凭证保底的同主题稳定项”为逻辑难负样本），叠加 Conformal Risk Control 在给定漏检上界 α 下动态决定 CI 回归预算；
  2. **Scoped Collective PRM + 睡眠策略 RL（GRPO / Hindsight OPD）**：基于群体 Next-State 隐式奖励与后见之明指导，在双 5090 上离线训练 7B/8B 本地策略与局部信念修订模型，将高频稳定的 Playbook 能力蒸馏进参数权重，突破纯非参数上下文长度上限。
- **Phase 8（顶会完整对比与投稿）**：与 CacheSense、静态/增量 LLM Wiki、HippoRAG 2、单用户 OpenClaw-RL 基线、无隔离群体学习、无 CI 自进化全面对比（准确率、解决轮次、旧能力保持率、越权泄漏率、Token 成本五维指标），完成论文撰写与开源发布。
