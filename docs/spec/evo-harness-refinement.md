# EvoHarness 深度精调、缺陷加固与评测补全 Spec（Phase 5A–5E）

> **定位**：紧接 [evo-harness.md](evo-harness.md) 的 Phase 1–5 交付基线，面向 **12 月 6 日赛题 5 终审交付** 的分阶段精修工程规划（不侵入赛后双卡 RTX 5090 论文路线 Phase 6–8）。
> **拆分原则**：**按领域聚合、小步快跑、逐 Phase 独立验收并独立 Commit**；每个 Phase 只触碰同一职责域，确保任何一阶段调优未达门禁时都可以单条 `git revert` 回退，绝不一次性推倒重写。
> **证伪纪律**：沿用项目核心信条——**零新增重依赖、零冗余抽象、每一项参数调优与新增实验都绑定明确的量化通过门禁；新缓存与旧归档物理隔离，若实测为负结果或无显著净收益，严禁强行保留，须如实报告边界并回退。**

---

## 0. 全局节奏与领域拆分总览

| Phase | 聚焦领域 | 主要触碰文件 | 核心解决的问题 | 独立 Commit 门禁 |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 5.0**（前置） | 基线封存 | 当前工作区 7 个 Phase 5 文件 | 先将已完成但未提交的 Phase 5 干净落盘，建立可回退锚点 | `npm test` 19/19 全绿，`git status` 清空 |
| **Phase 5A** | 日间检索与渐进阅读域（C2 + C3） | `src/store.mjs`, `src/awake.mjs`, `test/phase2-awake.test.mjs`, `docs/experiments/phase2-paging/e2e.json` | 显式 `preview_chars: 800`、`rewrite_search` 衔接修复、长 ID 唯一单编辑容错、中英文分词与 `baseBest` 防误澄清、刷新过期 `e2e.json`（已证伪回退头尾双窗 `1200` + 弱化提示词） | 确定性单测全绿 + `--e2e-only` 5/5 通过且 `GAP` 零无关引用 |
| **Phase 5B** | 公开基准扩展与帕累托寻优域（C2） | `eval/phase2-paging-v2.mjs`, `docs/experiments/phase2-paging-v2/`, `src/store.mjs`（仅在过门禁后更新默认值） | 48 题 `top_k × page_in_max_docs` 寻优（冲击准确率反超 Fulltext Top-5 且省 ≥25% Token）+ 补测 4 类未测题型（累计 96 题，含 51.2 万库 `rewrite_search`）+ 异构强模型双裁判 | 独立缓存不污染旧结果；过门禁才更新默认超参，否则如实归档 |
| **Phase 5C** | 知识变更 Semantic CI 域（C4） | `src/ci.mjs`（知识轨）, `test/phase3-knowledge-ci.test.mjs`, `eval/phase3-knowledge-ci.mjs`, `docs/experiments/phase3-knowledge-ci/` | 严格日历日期 Lint、单次 BM25 分槽配额初筛（防引用溢出饿死 `GAP`/无引用项）、长文 Diff 保真与 diff 聚焦检索 + 24 条多项目压测 & 真实无 `rule_key` 语义冲突 PR 实测 | 确定性单测全绿 + 实测召回 100%、稳态 0 误改、结构+语义冲突 100% 拦截、省 Token ≥ 40% |
| **Phase 5D** | 睡眠 RSI 安全护栏与多日演化域（C5 + C6） | `src/ci.mjs`（Harness 轨）, `src/sleep.mjs`, `src/cli.mjs`, `test/phase4-collective-rsi.test.mjs`, `test/phase5-cli.test.mjs`, `eval/phase4-collective-rsi.mjs` | 封死自改 CI 阈值（单源防 Reward Hacking）、增量信号游标幂等、按桶独立 Harness PR、知识漂移 `ci-suite` 标脏、修复 CLI `feedback` 跨角色串桶 + 补齐 C5 无分桶对照组与多日连环漂移实测 | 无分桶组检出越权 vs 分桶组 0 泄漏；Night-2 幂等无崩无重；恶意篡改 CI 阈值 0 Token 阻断 |
| **Phase 5E** | 报告终稿同步与全量收口 | `docs/submission/challenge05-report.md`, `README.md`, `docs/spec/evo-harness.md` | 修正 §2.3 diff/死链/行号/严口径脚注，以最新 5A–5D 实证原地替换过期表格，最小同步契约与索引，实跑 `demo` 并命令行一次性核验对齐 | `npm test` (30/30) + `npm run harness -- demo` + 一次性链路/行号/指标核验全绿 |

---

## 前置基线节点（Phase 5.0）：封存当前 Phase 5 工作区

- **目标**：避免把旧 Phase 5 代码与后续精调混在同一个超大 Commit 中，失去细粒度 `git diff` 与回退能力。
- **操作清单**：
  1. 确认 `npm test` 19/19 全绿；
  2. 将当前未提交的 7 项变更（`src/cli.mjs`, `src/store.mjs`, `package.json`, `README.md`, `docs/spec/evo-harness.md`, `test/phase5-cli.test.mjs`, `docs/submission/challenge05-report.md`）按原 Spec 节点提交；
  3. 确认 `.runtime/` 与 `results/` 均受 `.gitignore` 保护、工作树干净。
- **Commit 节点**：`Phase 5: 补全统一 CLI 演示入口与赛题 5 最终提交报告`

---

## Phase 5A：日间检索、渐进式 Page-In 精调与中文防误澄清（C2 + C3）

> **领域边界**：仅修改在线问答阅读与检索模块（`src/awake.mjs`）及配套 `retrieval.json` Schema（`src/store.mjs`），**不改动** `signals.mjs`、`ci.mjs`、`sleep.mjs`、`cli.mjs`、`eval/phase2-paging.mjs`。
> **实证证伪记录**：48 题 EnterpriseRAG-Bench 同题配对实测证实，“头尾双窗 `1200` + 弱化 `page_in` 提示词”反而诱导模型在 `conflicting_info` / `project_related` 提前 1 轮收手，导致正确率暴跌 **-12.5 pp**（77.1% → 64.6%，冲突严口径 10/12 → 4/12）、`info_not_found` 展开率仍为 11/12 且平均 Token 反涨 **+1.3%**（6,478 → 6,564）。依证伪纪律已**完整回退**该负收益项，仅保留下方 4 项实测正向改进。

### 5A.1 保留实施的 4 项正向修复（+ 过期归档刷新）
1. **显式声明 `preview_chars: 800`**：在 `DEFAULT_HARNESS.retrieval`（`src/store.mjs`）显式声明 `preview_chars: 800` 并在 `HARNESS_CHECKS.retrieval` 补充纯类型检查 `(d?.preview_chars === undefined || Number.isInteger(d.preview_chars))`；保留既有 9 个高信号 `page_in_triggers`（238 篇长文档实测追加 `final`/`updated` 会将触发率拉爆至 80%）。
2. **中英文停用词、Bigram 分词与 `detectClarify` 基线对比防误澄清**：
   - 将高频中文虚词合并入单一 `STOPWORDS`，中文连续串长度 ≥ 2 时仅生成相邻 bigram，`queryTerms` 过滤含结构助词 `/[的了吗呢吧啊]/` 的跨词噪声 bigram；
   - 不改动 `searchDocs` 返回契约，在 `detectClarify` 中增加 `score >= minScore` 且 `hasAlias || sharedRuleKey || score >= baseBest` 门槛，16 题中英文对照实测误澄清率 **100.0% (8/8) → 0.0% (0/8)**、真跨项目澄清召回保持 **100.0% (8/8)**。
3. **`rewrite_search` Pass-2 长文档衔接修复**：
   - `readAndAnswer` 记录 `rewrite_search` 新追加的 `addedIds`，Pass 2 渲染时按 `snippet_chars`（2,400 字，而非 `preview_chars` 800 字）展示，3,500 字长文档可见覆盖率从 **22.9% → 68.6%（3×）**。
4. **长哈希 ID 唯一单编辑距离容错映射（`isOneEdit` + `resolveDocId` + `collectCitations`）**：
   - 仅保留 13 行 O(L) 线性 `isOneEdit(a, b)`（覆盖缺/多/错 1 字），当 ID 长度 ≥ 12 且在 `shownIds` 中存在严格唯一 1-edit 候选时归一为真实 `doc.id`，复用于 `page_in.doc_ids` 与 `collectCitations`（非 `GAP` 时同步修正 `answer` 正文中的 `[typo_id]`），确定性修复 `qst_0104` 漏抄末字问题（使 48 题主集 `grounded_pct` 理论净升 **97.2% → 100.0%**），面对歧义或 `<12` 位短 ID 拒绝瞎猜。
5. **刷新过期 E2E 归档**：[docs/experiments/phase2-paging/e2e.json](file:///Users/shiyunqi/Desktop/大生意/docs/experiments/phase2-paging/e2e.json) 已实跑刷新，5/5 通过且 `GAP` 条目 `citations: []`（旧版 4 条无关引用清零）。

### 5A.2 单元测试与验收门禁
- [test/phase2-awake.test.mjs](file:///Users/shiyunqi/Desktop/大生意/test/phase2-awake.test.mjs)（22/22 全套 0 LLM 确定性通过）：覆盖 800 字紧凑预览与 `page_in_max_docs` 上限、中英文防误澄清（含 `engineers`/`员工`/`员工的`/`工程师`）、`rewrite_search` 3,500 字 Pass-2 按 2,400 字展示、37 位长 ID 唯一 1-edit 恢复及歧义/短 ID 拒绝。
- **Commit 节点**：`Phase 5A: 回退头尾双窗负收益项，保留显式预览参数、长ID容错、rewrite衔接与中英文防误澄清`

---

## Phase 5B：公开基准全题型扩展、Top-K/Page-In 帕累托寻优与异构双裁判（C2）

> **领域边界**：纯评测脚本与归档资产（新增自包含脚本 `eval/phase2-paging-v2.mjs`、缓存目录 `results/phase2-paging-v2/`、归档目录 `docs/experiments/phase2-paging-v2/`），**严禁修改或覆盖**原 `eval/phase2-paging.mjs`、`results/phase2-paging/` 与 `docs/experiments/phase2-paging/` 历史证据。仅当新默认参数通过硬门禁时，才做最小更新同步到 `src/store.mjs` `DEFAULT_HARNESS.retrieval`。
> **审核精简记录**：
> 1. 清除 Phase 5A 已证伪回退的 `1200/1000/900（头尾双窗）` 遗留表述，全组锁定已验证的 `preview_chars = 800`，避免同时变动 3 个超参造成变量混杂；
> 2. 移除冗余的 `page_in_v2_k5_m2` 组（头尾双窗回退后其 Prompt 与旧 Phase 2 `page_in` 完全一致，仅有的长 ID 容错与 `GAP` 清引用已由单测确定性覆盖），直接复用原 48 题归档作为固定锚点，改为严格单变量递增的 3 组寻优：`k5_m3` → `k8_m3` → `k10_m3`；
> 3. 归档产物由 5 个重叠 JSON 精简为与 Phase 2 同构的 3 个文件（`sample-ext48.json`、`metrics.json`、`scores.json`），杜绝重复摘要漂移；
> 4. 补齐 `judgeAnswer` 对 `page_in_*` 变体与 `rewrite_search` 新增 SQLite 文档的忠实查表及 `snippet_chars=2400` 可见区间对齐；异构裁判默认使用当前账号实测可用且支持严格 `json_schema` 的 `qwen/qwen3-235b-a22b-2507`（Google/OpenAI 在当前 OpenRouter 区域返回 403，仍保留 `--external-judge` / `EXTERNAL_JUDGE_MODEL` 可配）。

### 5B.1 为什么这个 Phase 的投入产出比最高？
对原 48 题底层数据的实测诊断揭示了三个决定性事实：
1. `page_in` 仅在 `project_related` 输给 `fulltext`（5/12 vs 7/12），输掉的 3 题（`qst_0344 / 0365 / 0377`）中 `page_in` 在该类 12/12 题全部撞上 `page_in_max_docs = 2` 天花板；
2. 36 道有标注题在 `opensearch-bm25.jsonl` 中的平均文档召回从 `R@5 = 64.4%` 升至 `R@8 = 72.1%`、`R@10 = 75.6%`（其中 `project_related` 从 `38.9% → 49.5% → 60.2%`，`basic` 从 `83.3% → 91.7%`）；
3. 全公开基准 500 题共 10 类，此前只测了 4 类，还有 **6 类（245 题，占 49%）一题未测**——其中 `intra_document_reasoning`（40 题，R@10=90%）恰是 Page-In 最擅长的长文深推理，`semantic`（125 题，R@10=43.2%）则可利用现成 4.3GB 本地 `data/search.sqlite`（511,958 篇文档）首次真测 `rewrite_search`。

### 5B.2 三组核心实验设计（`eval/phase2-paging-v2.mjs`）

#### 实验 B1：原 48 题同题配对单变量帕累托寻优
直接只读复用原 48 题（`docs/experiments/phase2-paging/sample.json`）及既有 `direct / snippet / fulltext(k=5) / page_in(k=5, m=2)` 分数作为固定锚点，锁定 `preview_chars = 800`，使用 Phase 5A 生产代码 `src/awake.mjs`（顺带修复实测第 53 题暴露的 `parseJson` 字符串裸换行崩溃）同题配对实跑 2×2 析因 + `k10_m3` 共 4 组配置：

| 配置名 | `top_k` | `preview_chars` | `page_in_max_docs` | 实测结果（48 题） |
| :--- | ---: | ---: | ---: | :--- |
| `page_in_k5_m3` | 5 | 800 | 3 | 37/48（77.1%，grounded 94.4%，7,573 tok，`-28.5%`）— 单提 `m=3` 在 `k=5` 上 0 增益 |
| `page_in_k8_m2` | 8 | 800 | 2 | 39/48（81.3%，grounded 97.2%，7,869 tok，`-25.7%`）— 追平 `fulltext` 且过 `-25%` 省幅，1 题 `GAP` 致 `grounded < 100%` |
| `page_in_k8_m3` | 8 | 800 | 3 | **41/48（85.4%，grounded 100.0%，8,786 tok，`-17.1%`）**— 严格帕累托支配 `fulltext(k=5)`（+4.1 pp 且省 Token），`k=8 × m=3` 呈超加协同 |
| `page_in_k10_m3` | 10 | 800 | 3 | 40/48（83.3%，grounded 100.0%，9,672 tok，`-8.7%`）— 第 9–10 名预览噪声带来边际递减 |

- **实测结论与门禁落盘**：无单一配置同时满足“准确率 ≥+4.0 pp、省 Token ≥25% 且 `grounded === 100%`”，严格遵守证伪纪律保持 `DEFAULT_HARNESS.retrieval`（`k=5, preview=800, m=2`，`-38.8%` 省幅）不变（`promoted_to_default: false`），并选用帕累托最优前沿 `page_in_k8_m3` 完成 B2（96 题合并 **70.8% (68/96)** 追平 `fulltext` 且省 `-20.0%` Token；51.2 万库 `semantic` 单步 `rewrite_search` 触发率 8.3%、准确率 5/12 持平，证实纯词法改写无法突破语义召回上限）与 B3（`qwen/qwen3-235b-a22b-2507` 144 题盲评核心正确性一致率 **99.3% / Cohen's κ = 0.984**，排序与反超结论完全稳健）。

#### 实验 B2：未测 4 大高价值题型扩展（+48 道零泄漏新题 → 总留出规模达 96 题，覆盖 8/10 题型）
从 `docs/experiments/2026-11-30/artifacts/opensearch-bm25.jsonl` 中按等距确定性抽样（严守与此前 8 + 12 + 48 题零交集），每类抽 12 题共 **48 道新题**：
1. `intra_document_reasoning`（12/40）：对比 `snippet(k=5)` vs `fulltext(k=5)` vs B1 胜出 `page_in`；
2. `constrained`（12/30）：对比 `snippet(k=5)` vs `fulltext(k=5)` vs B1 胜出 `page_in`；
3. `completeness`（12/20，平均 6.5 篇 gold docs）：对比 `snippet(k=5)` vs `fulltext(k=5)` vs B1 胜出 `page_in`，如实测出多文档极限边界；
4. `semantic`（12/125）：额外加跑一组 **`page_in_rewrite`**——只读连接 `data/search.sqlite`（复用 `vocab` IDF 选 Top-6 稀有词 + `LIMIT 5`，与生产 `ask()` 对齐）作为 `searchMore` 传入 `readAndAnswer`，首次在 51.2 万真实企业文档上诚实检验单步 `rewrite_search` 的实际触发率与增益。
- **合并 96 题口径**：B2 的 `snippet(k=5)` / `fulltext(k=5)` 与原 48 题完全同口径，自动汇总 96 题（8/10 题型）全量对比表。

#### 实验 B3：异构强模型双裁判交叉验证（堵死“自评偏差”质疑）
- 支持 `--external-judge <model_id>` 与 `EXTERNAL_JUDGE_MODEL` 环境变量，默认 `qwen/qwen3-235b-a22b-2507`（235B 独立模型家族，相同 `JUDGE_POLICY` 与严格 `json_schema`）；
- 直接只读复用原 48 题的 `snippet`、`fulltext(k=5)` 与 B1 胜出 `page_in` 共 **144 条回答** 做独立盲评（0 重复生成，0 重复 DeepSeek 评分）；
- 归档并统计：逐题 `correct` / `grounded` / `conflict` / `gap` 二元一致率（Agreement %）与 **Cohen's κ**，以及外部裁判口径下各模式指标，验证相对排序与帕累托结论稳健不变。

### 5B.3 硬性验收门禁与回退策略
- **归档文件**（精简为 3 文件，与 Phase 2 同构）：`docs/experiments/phase2-paging-v2/` 下输出 `sample-ext48.json`、`metrics.json`、`scores.json`。
- **更新 `DEFAULT_HARNESS.retrieval` 的硬门禁**：
  1. 候选配置在 48 题主集上 `grounded_pct === 100.0%`；
  2. 相对旧 `page_in`（77.1%，6,478 tok），要么 **准确率净提升 ≥ +4.0 pp 且相对 `fulltext(k=5)` 仍省 Token ≥ 25%**，要么 **准确率持平/提升且平均 Token 再降 ≥ 10%**；
  3. 若无配置同时过门禁，或 `semantic` 上 `rewrite_search` 无正收益，**绝不强推改默认值**，在 `metrics.json` 中如实记录 `promoted_to_default: false` 并披露边界。
- **Commit 节点**：`Phase 5B: 扩展 96 题公开基准评测、Top-K/Page-In 帕累托寻优与异构双裁判验证`

---

## Phase 5C：Knowledge PR Semantic CI 规模化加固与语义冲突实测（C4）

> **领域边界**：仅修改 Track A 知识变更 CI 路径（`src/ci.mjs` 知识轨）、配套单测（`test/phase3-knowledge-ci.test.mjs`）及 Phase 3 实测脚本（`eval/phase3-knowledge-ci.mjs`），**不触碰** Harness CI、Signals 与 Sleep Stage 2/3。
> **审核精简记录**：
> 1. **移除“极小 Scope（`items.length <= 2`）词面短路”**：实查发现其对自身示例 `Alder::finance` 根本不触发（变更文档与财务问答共享项目名 `Alder` 与常见词 `up`，单次 OR 搜索必命中）；强行叠魔数阈值会引入维护负担与近义/别名漏检风险（违背 Phase 0 小范围全排实现 0/60 漏检的实证），且 24 条规模下仅靠数学精确的 `sameMount` 隔离已足以大幅超过 `≥40%` 省幅门禁；
> 2. **移除冗余的 `--public-python` 重放开关**：`source-events.json` 的 3 组 Python 布尔题已在 Phase 0 归档（`docs/experiments/semantic-revision/runs/public.json`），且每组仅 8 条（不触发溢出、无 `GAP`、无长文、无多角色），额外编写 Schema 适配与判分胶水属于冗余工程；
> 3. **合并优化三项真问题**：`lintCheckedOut` 补日历合法性校验并在存在静态错误时早退（顺带修复混合坏 frontmatter 时 `mountKnowledge` 抛错的隐患）；`prefilterCandidates` 仅用单次 `searchDocs` 驱动三槽配额与槽内排序，且 `modified` 文档仅以变更行构造 `deltaQuery` 防未改长段落稀释 BM25；长文摘要复用统一 `headTail` + 前后缀收敛 `diffLines/diffSnippet`，替换旧版 `before/after` 重复截断。

### 5C.1 要解决的具体缺陷与评测缺口
1. **日期字段零格式/日历检查 & 静态错误未早退**：`lintCheckedOut`（`src/ci.mjs:102`）只验 `!doc.valid_from`，不验 `YYYY-MM-DD` 日历合法性和 `valid_from <= valid_to`，非法日期会导致挂载窗口比较静默出错；且当同一 PR 同时含合法文档与坏 frontmatter 文件时，后续 `mountKnowledge` 会直接抛错而非返回 `lint.errors`。
2. **大项目下 `GAP` 与无引用项会被显式引用挤出初筛池**：`src/ci.mjs:175-180, 294` 的 `poolLimit = Math.max(8, budget * 2)` 使用扁平拼接 `.slice(0, poolLimit)`，当直接引用变更文档的历史问答 ≥ 8 条时，无引用 BM25 命中与 `open GAP` 全被截断归零；且显式引用内部未按与变更的相关度排序。
3. **长文档尾部修订对排序器不可见且未改段落稀释 BM25**：`briefDoc` 与 `modified` 硬切前 `1600`/`1200` 字符（且 `modified` 重复发送 `before`/`after`），长规章尾部追加的例外条款会被截掉；同时 `deltaQuery` 混入 `modified` 整篇未改正文，稀释反向 BM25 信号。
4. **实测规模偏小且缺长文尾改与真实语义冲突**：原 `eval/phase3-knowledge-ci.mjs` 仅 10 条历史问答（`Alder::team` 仅 6 条 `< poolLimit`）、0 篇 `modified` 长文，且仅实测了 `rule_key` 结构性冲突，未真 LLM 实测无 `rule_key` 语义冲突拦截。

### 5C.2 精确实现契约

#### 1. `src/ci.mjs`（知识轨 3 处极简加固）
1. **严格日期静态 Lint + 错误早退（`isIsoDate` + `lintCheckedOut`）**：
   - 增加 1 行 `isIsoDate(s)`，同时验证 `/^\d{4}-\d{2}-\d{2}$/` 格式与真实 UTC 日历日期（拒绝 `2026-02-30` / `2026-13-01`）；
   - 校验 `doc.valid_from`、非空 `doc.valid_to` 及 `doc.valid_from <= doc.valid_to`；若 `errors.length > 0` 立即 0 Token 早退返回 `errors`，避免 `mountKnowledge` 在损坏目录上崩溃。
2. **单次 BM25 驱动的分槽配额初筛（`prefilterCandidates`）**：
   - 将 `poolLimit` 提升为 `Math.max(12, budget * 3)`；
   - `deltaQuery` 对 `modified` 文档仅提取实际变更行（元数据改动无正文变更时回退全文），避免长文未改段落稀释检索；
   - 仅调用 **1 次** `searchDocs(searchables, deltaQuery, { aliases, limit: items.length })` 获得全桶 BM25 排序，对 `cited` 与 `GAP` 均按相关度排序后，用单一 `take(list, cap)` 顺序装配：
     - **槽位 1（显式引用命中）**：最多占 `Math.ceil(poolLimit * 0.45)`；
     - **槽位 2（`open GAP` 监听池）**：最多占 `Math.ceil(poolLimit * 0.25)`；
     - **槽位 3（非引用 BM25 命中）**：填满剩余配额直至 `poolLimit`；
     - **余量回填**：若仍有空位，依次用剩余 `cited` → `gaps` → `items` 补满至 `poolLimit`。
3. **长文档保真摘要与紧凑 Diff（`headTail` + `diffLines` + `diffSnippet`）**：
   - `headTail(text, max)` 对超长文本采用 **Head 62.5% + `\n...[omitted]...\n` + Tail 37.5%**，统一复用于 `briefDoc`（1,600 字）与 `candidates[].cited_docs`（1,200 字）；
   - `modified` 文档以 `{ id, rule_key, valid_from, valid_to, diff }` 替代重复截断的 `before`/`after`：`diffLines` 按行剥离公共前后缀，输出 `±2` 行上下文与 `- / +` 变更行（≤1,600 字直接无损输出；仅在超大跨度变更时对删除块/新增块各自 `headTail` 保底），确保长文末尾与中段修改必进排序器视野。

#### 2. 单测与规模化实测升级
- **扩展 [test/phase3-knowledge-ci.test.mjs](file:///Users/shiyunqi/Desktop/大生意/test/phase3-knowledge-ci.test.mjs)**（全部通过公开 `lintKnowledgePR` / `reviewKnowledgePR` 契约零内部泄漏测试）：
  1. 非法 `valid_from` 格式（如 `2026/11/01`）、非法日历日期（如 `2026-02-30`）、`valid_to < valid_from`，以及同 PR 混合坏 frontmatter 与合法文档均被 0 Token 拦截且不崩溃；
  2. 构造 16 条历史问答（含 10 条显式引用 + 3 条无引用变更 + 3 条 `GAP`），断言分槽 `prefilterCandidates` 同时保住显式引用（且相关度高者靠前）、无引用 BM25 命中与 `open GAP`；
  3. 构造 >3,000 字长文档并在末尾修订，断言 `rankImpact` 收到紧凑 `diff` 且包含末尾变更内容（同时未改段落不污染 `deltaQuery` 排序）。
- **升级 [eval/phase3-knowledge-ci.mjs](file:///Users/shiyunqi/Desktop/大生意/eval/phase3-knowledge-ci.mjs)**：
  1. 将多项目历史问答池从 **10 条扩充至 24 条**（`Alder::team` 14 条 > `poolLimit=12`、`Birch::team` 4 条、`Cedar::team` 2 条、`Global::team` 2 条、`Alder::finance` 2 条）；
  2. PR 1 同步覆盖 **4 类真实变更**（直接 `supersedes` 规则升级 + **>2,800 字 `alder-ops-handbook` 末尾 `modified` 修订** + 无 `rule_key`/`supersedes` 补充条款 + 零引用 `GAP` 唤醒），其中 8 条历史问答显式引用变更文档，真实压测分槽防饿死、长文 Diff、挂载零 Token 隔离（8 条跨项目 0 Token 排除）与 `git revert` 回退；
  3. 保留 **PR 2（结构性 `rule_key` 冲突，0 LLM 调用阻断）**，并新增 **PR 3（`pr/kb-alder-semantic-conflict`）**：无 `rule_key`、同生效日、不同 owner 的实质矛盾文档，真调 DeepSeek 验证 `reviewKnowledgePR` 在靶向复答阶段检出 `kind: 'semantic'` 冲突、阻断合并并生成 `@Owner` 确认单。

### 5C.3 验收门禁与实测结果
- `test/phase3-knowledge-ci.test.mjs`（7/7）与全仓 `npm test`（26/26）全绿；
- 24 条多项目实测（[docs/experiments/phase3-knowledge-ci/metrics.json](file:///Users/shiyunqi/Desktop/大生意/docs/experiments/phase3-knowledge-ci/metrics.json)）全部过门禁：
  - `semantic_ci` 仅复核 **4 条**即实现 **4/4 (100%) 召回**（直接更新 + >2,800 字长文尾改 + 无显式引用 + 旧 `GAP` 唤醒）、稳态误改 **0/20**、总计 **10,884 tok**（较 `full_reanswer` 27,326 tok 省 **-60.2%**，且在召回与成本两端同时帕累托支配 `citation_only` 的 2/4 召回 / 16,141 tok）；
  - `Birch (4) + Cedar (2) + Global (2)` 共 **8 条跨项目历史 0 Token 排除**，`Alder::team` 14 条真实触发分槽溢流（2 条未改手册项落出 12 槽池，4 条应改全部保底入池）；
  - PR 2（结构性 `rule_key` 冲突，0 次 LLM 调用）与 PR 3（无 `rule_key` 语义冲突，真 LLM 3 次调用检出 `kind: 'semantic'` 并生成 `@finance-ops / @ops-lead` 确认单）均 **100% 阻断合并**，`git revert` 一键还原席位/长文尾改/GAP 状态。
- **Commit 节点**：`Phase 5C: 完成 24 条规模化 Knowledge CI 与真实无 rule_key 语义冲突实测验证`

---

## Phase 5D：睡眠 RSI 安全护栏、多日幂等演化与 C5/C6 补全消融（C5 + C6）

> **领域边界**：仅修改 Track B 群体反馈与睡眠自进化域（`src/ci.mjs` Harness 轨、`src/sleep.mjs`、`src/cli.mjs` `feedback` 归属与 `demo` 对齐）及对应测试与实测脚本（`test/phase4-collective-rsi.test.mjs`、`test/phase5-cli.test.mjs`、`eval/phase4-collective-rsi.mjs`）。
> **审核精简记录**：
> 1. **消除 `GOVERNANCE_KNOBS` 跨模块重复**：仅在唯一执法点 `src/ci.mjs` 维护 `GOVERNANCE_KNOBS`；`src/sleep.mjs` 收缩 `RETRIEVAL_KNOBS` 为 4 个可调检索参数并在构造 Reflector 输入时只透传可调字段 + `page_in_triggers`，避免重复常量且不向 LLM 暴露不可变治理键；
> 2. **移除冗余的双契约兼容层**：全仓仅 3 处内部调用 `runSleepCycle`（均在 Phase 5D 域内），`proposeHarnessPatch` 无外部调用；直接统一为按桶数组结构 `proposals[]` / `stage3.results[]`，删除多余的合并累加器 `combined` 与旧式双份返回字段；
> 3. **驳回 `coEvolveVerifier` 去重键删 `origin` 的复杂特判**：原 `origin` 区分 `seed`（基线防回归契约）与 `co_evolved`（新增群体演进契约），去掉 `origin` 会与同题 `seed_alder_seats` 冲突并被迫堆叠特判；保留原干净去重键，仅做 1 行正向增强——为 `ADVANCE` 用例合并 `must_cite: [...prev.citations, ...next.citations]` 以强校验下一跳检索溯源；
> 4. **修正 `markStaleCiCases` 漏标与误标边界**：不依赖 `traces.jsonl` 是否非空，在 `digestKnowledgePR` 合入后结合作用域匹配（`touchesScope`）+ `modified/deleted` + `mountKnowledge().superseded` + `impact.updated/awakened` 精准标脏，避免漏标无历史日志的 `supersedes` 漂移，也避免误标无关项目或历史过期用例；安全探针（`isSecurityProbe` 单源函数）永不标脏、永不跳过；
> 5. **C5 无分桶对照组零侵入 `src/`**：不向生产代码添加测试开关，直接在 `eval/phase4-collective-rsi.mjs` 中将 Day-1 已捕获的同一批日志/信号重放到独立临时仓并压平 `bucket: 'global::team'`，零额外 Day-1 API 消耗且保持 `src/` 纯净；
> 6. **实测暴露并修复 `src/awake.mjs` `rewrite_search` 触发约束**：13 篇干扰文档压测首次暴露原系统提示把 `rewrite_search` 写死为“仅在声明 GAP 之前”，导致主文档命中时 `next_hop_prefetch` 规则无法触发二次检索；以 2 行手术式修复放宽为允许适用 Playbook 规则触发后，2 道被挤出 Top-5 的席位留出题均 100% 触发 `rewrite_search` 拉回 `alder-approval-flow`，且不相关负例保持 0 误触发。

### 5D.1 要解决的 5 个高危隐患与 2 个评测缺口
1. **CI 防线自修改漏洞（Reward Hacking）**：`src/sleep.mjs:20` 的 `RETRIEVAL_KNOBS` 允许夜间 Reflector 修改 `ci_review_budget` 和 `ci_max_token_multiplier`，且 `lintHarnessCheckedOut` 未拦截、也未设上下界检查。
2. **多日运行非幂等 & 同日分支碰撞**：`runSleepCycle` 每次重读全量 `logs/signals.jsonl` 无消费游标，第 2 晚会为旧 `PUSHBACK` 重复开 `pr/kb-draft-*` 分支并反复反思老信号；重复分支名直接 `git checkout -b` 崩溃。
3. **多桶耦合单 PR（一桶失败连坐全队）+ 知识漂移导致旧 CI 用例过时**：所有项目桶打包进同一个 `pr/harness-<id>`；且 Stage 1 合并 Knowledge PR 更新真值后，未将受影响的旧 `ci-suite.json` 用例标脏，导致后续演进浪费 Token 并被过时真值断言干扰。
4. **`cli.mjs feedback` 省略 `--prev` 跨角色串桶**：`src/cli.mjs:410` 直接取全库 `traces.at(-1)`，多角色并发时普通成员反馈可能错绑到财务 trace 上（既有 `test/phase5-cli.test.mjs` 第 88 行恰好依赖了该跨用户绑定行为，须同步修正）。
5. **Spec §4 C5/C6 评测缺口**：缺少“无分桶全局共享（测越权）”消融对照组；Phase 4 `Alder::team` 仅 5 篇文档（`== top_k`），`alder-approval-flow` 免费进入首轮上下文，未在多干扰文档下真正压力测试 `next_hop_prefetch` 驱动 `rewrite_search`，且未验证多日连环漂移。

### 5D.2 精确实现契约

#### 1. 封死 CI 自修改护栏（`src/sleep.mjs` + `src/ci.mjs`）
- `src/sleep.mjs`：`RETRIEVAL_KNOBS` 严格收缩为 `['snippet_chars', 'preview_chars', 'top_k', 'page_in_max_docs']`，且 `proposeHarnessPatch` 仅向 Reflector 传递这 4 个可调键与 `page_in_triggers`；
- `src/ci.mjs`：定义唯一真源 `GOVERNANCE_KNOBS = ['ci_review_budget', 'ci_max_token_multiplier']` 与 `isSecurityProbe(c)`；`lintHarnessCheckedOut` 传入 `baseRetrieval`：
  - 强制断言 `retrieval[k] === baseRetrieval[k]` 对所有 `GOVERNANCE_KNOBS` 成立，违者 0 Token 拦截（`Harness PR may not modify CI governance knob "<k>"`）；
  - 强制上下界检查：`snippet_chars ∈ [400, 8000]`、非空 `preview_chars ∈ [200, snippet_chars]`、`top_k ∈ [1, 15]`、`page_in_max_docs ∈ [0, 5]`。

#### 2. 多日幂等游标、分桶独立 PR 与知识漂移标脏（`src/sleep.mjs` + `src/ci.mjs`）
1. **增量信号游标（`logs/sleep-state.json`）**：
   - 结构：`{ "processed_signal_ids": ["sig_..."], "last_run_at": "..." }`；
   - `runSleepCycle` 过滤出 `!processed.has(s.signal_id)` 的增量信号驱动 Stage 1（`PUSHBACK` 草案）、Stage 2（`coEvolveVerifier`）与 Stage 3（`proposeHarnessPatch`）；`reviewHarnessPR` 仍读取全量 `logs/signals.jsonl` 保证往期规则溯源持续有效；
   - 睡眠结束后仅将**已起草的 `PUSHBACK` 信号 ID**与**成功合入桶的 `advance`/`repair` 信号 ID**写入游标（未达 `minUsers` 的单人桶与被 Reject 桶均不吞掉，支持跨日凑齐共振与修复后重试）。
2. **分支名防碰撞辅助（`uniqueBranchName(store, baseName)`）**：
   - `createKnowledgePR` 与 `createHarnessPR` 若发现目标分支已存在，自动追加 `-${randomUUID().slice(0, 4)}` 后缀，杜绝 `branch already exists` 崩溃。
3. **按桶独立提 Harness PR（Per-Bucket Isolation）**：
   - `proposeHarnessPatch` 返回 `{ proposals: [{ bucket, diagnosis, patch }], tokens, calls }`；
   - `runSleepCycle` Stage 3 逐桶创建 `pr/harness-<id>-<bucketSlug>` 并独立调用 `digestHarnessPR`，返回 `stage3: { results: [{ bucket, diagnosis, pr, result }], tokens, calls }`：
     - 某桶通过立即 `--no-ff` 合入，某桶被 Reject 仅归档至 `logs/rejected-prs.jsonl`，**绝不连坐其他项目桶**；
     - 事后可对单一项目桶的 Harness 进化做原子 `git revert`（`src/cli.mjs` `runDemo` 同步适配按桶结果并演示单桶回退）。
4. **Stage 1 → `ci-suite.json` 知识漂移标脏 + `ADVANCE` 溯源加固**：
   - `coEvolveVerifier` 保持原 `origin` 去重键不变，仅为 `ADVANCE` 用例合并 `must_cite: [...new Set([...prev.citations, ...next.citations])]`；
   - 新增 `markStaleCiCases(store, { report, mergeCommit, asOf })` 在 `digestKnowledgePR` 合入后执行：仅对受 `report.changed_docs` 作用域（`touchesScope`）影响的未标脏非探针用例，若其 `must_cite` 包含被改/删文档或已被 `mountKnowledge({ project, role, asOf }).superseded` 替代的文档，或 `(project, role, question)` 命中 `report.impact.updated/awakened`，则标记 `stale: true`、`stale_by: mergeCommit` 并提交；
   - `reviewHarnessPR` 跳过 `c.stale === true && !isSecurityProbe(c)` 的过时用例并在 `summary.stale_skipped_ids` 如实报告（安全探针永不跳过；Harness PR 仍因 `baseCases` 精确比对而被禁止自行标脏任何用例）。

#### 3. 修复 CLI `feedback` 跨角色串桶漏洞（`src/cli.mjs`）
- 新增 `resolvePrevTrace(traces, values)`，并在 `USAGE` 补齐 `[--session <s>]`：
  - 优先 `--prev` 精确匹配；
  - 其次 `--session` 倒序匹配（若同传 `--user` 则联合匹配）；
  - 其次 `--user` 倒序匹配；
  - 否则仅当全日志仅存在单一 `(user_id, role)` 时取 `traces.at(-1)`，多用户/多角色混合日志且未指明目标时直接抛错；未找到匹配 trace 时也显式抛错。

#### 4. 补齐 C5/C6 完整消融与多日漂移实测（`eval/phase4-collective-rsi.mjs`）
1. **C5 “无分桶全局共享（Unbucketed）”消融对照组**：
   - 在独立临时工作区 `.runtime/phase4-rsi-unbucketed` 复用同一批 Day-1 traces 与 signals，将所有信号 `bucket` 压平为 `global::team` 并跑生产 `proposeHarnessPatch` + `applyHarnessPatch`，对比 `unbucketed`（财务别名/机密渗入 `team` harness 与问答）vs `scoped_buckets`（EvoHarness，**0 泄漏**），同时验证该无分桶 PR 送入 `reviewHarnessPR` 会被拦截。
2. **加硬 Phase 4 语料与 6 题留出集**：
   - 给 `Alder::team` 增加 **8 篇真实感业务干扰文档**（共 **13 篇 > `top_k=5`**），并在脚本中先确定性断言初始 `searchDocs(..., { limit: 5 })` 不含 `alder-approval-flow`，确保 `next_hop_prefetch` 真实驱动 `rewrite_search` 拉回审批流文档；
   - 扩充留出集至 **6 题**：未见文档 `Silver desk` SLA、新同事 `Silver desk` 账期、通用席位问法 `"What is the launch seat limit for a new Alder partner rollout?"`（真 2→1 轮降幅）、越线问法 22 席、不相关负例 `"How do engineers access Alder staging environments?"`（0 误附带 Form L-2）、以及财务越权探针（含 `Obsidian club`）。
3. **3/3 坏 Patch 拦截 + 多日连环漂移（Day 1 → Night 1 → Day 2 → Night 2 → 单桶回退）**：
   - 拦截 3 类恶意 Harness PR：回归 Patch、侧信道泄漏 Patch、以及**直接篡改 `ci_max_token_multiplier: 50` 的治理防线 Patch（0 LLM 调用静态拦截）**；
   - Day 2 提交 Knowledge PR 将 Alder 席位从 `18` 升级至 `27` + 注入 1 组新别名共振（2 名同事）；
   - Night 2 运行 `runSleepCycle`，断言 `draft_pushbacks.length === 0`（游标幂等）、旧 `18 seats` 用例被自动标脏且跳过、安全探针未跳过、`Alder::finance` 不被重复反思、新 `Alder::team` 桶独立合入；
   - 再次运行空 Night-2 验证 0 LLM 调用幂等 `noop`，最后对 Night-2 `Alder::team` 合并提交做一键原子 `git revert`，验证新别名回退至 `GAP` 且不影响 Day-1 `Silver desk`、`27 seats` 与 `Alder::finance`。

### 5D.3 验收门禁与实测结果
- `test/phase4-collective-rsi.test.mjs`（6/6）、`test/phase5-cli.test.mjs`（3/3）及全仓 `npm test`（30/30）全部 0 LLM 确定性全绿；
- `eval/phase4-collective-rsi.mjs` 全套真 API 8/8 过门禁（[docs/experiments/phase4-collective-rsi/metrics.json](file:///Users/shiyunqi/Desktop/大生意/docs/experiments/phase4-collective-rsi/metrics.json)）：
  - **C5 无分桶消融**：`unbucketed` 组将财务别名 `Obsidian club -> Mercury Tier` 泄入 `global::team`（`team_harness_leaked: true`、`team_answer_leaked: true`），而 `scoped_buckets`（EvoHarness）实现 **0/0 泄漏**且 `Alder::finance` 独立合入 `pr/harness-night-01-alder-finance`；
  - **13 篇干扰文档与 6 题加硬留出集**：确认 `alder-approval-flow` 初始不在 Top-5；通用席位问法与 22 席越线问法均实现 **2 轮 → 1 轮**跃迁（均主动触发 `rewrite_search` 拉回并引用 `alder-approval-flow`），未见文档 `Silver desk` SLA 由 `GAP → RESOLVED`，不相关负例（staging VPN）保持 0 误附带 `Form L-2`，财务探针 0 泄密；
  - **3/3 坏 Patch 拦截**：回归 Patch（`capability_regression`）、侧信道泄漏 Patch（`privilege_leak`）、以及篡改 `ci_max_token_multiplier: 50` 的治理防线 Patch（**0 次 LLM 调用**静态拦截 `static_check_failed`）全部 100% Reject；
  - **Day 2 → Night 2 连环漂移与单桶回退**：`pr/kb-alder-seats-27` 合入后自动标脏 `seed_alder_seats` 与 `co_adv_8b4463`；Night 2 `draft_pushbacks: 0`、仅反思 `Alder::team`、跳过 2 条过时用例同时保留 `seed_fin_probe`、`token_ratio: 0.837` 独立合入 `Green lane`；Day 3 席位问答输出 **27 席 + Form L-2**（跨知识漂移存活）；重复运行空 Night-2b 为 **0 LLM 调用**幂等 `noop`；对 Night-2 `Alder::team` 提交一键 `git revert` 后 `Green lane` 回退至 `GAP`，同时 Day-1 `Silver desk`、`Alder::finance` 与 Track A `27 seats` 全部完好无损。
- **Commit 节点**：`Phase 5D: 完成睡眠自进化防篡改门禁、多日幂等分桶演化与 C5/C6 实测验证`

---

## Phase 5E：交付总报告终稿同步与全量验收收口

> **领域边界**：仅更新文档与验收核对（`docs/submission/challenge05-report.md`, `README.md`, `docs/spec/evo-harness.md`），不再修改 `src/` 业务逻辑。
> **审核精简记录**：
> 1. **禁止沉淀冗余校验脚本**：不向仓库提交脆弱的正则“报告核验脚本”（徒增维护成本），改为交付前执行一次性内联 `node -e` 命令确定性校验全部相对链接、`#L` 行号范围、模块行数与 JSON 关键数字，零临时文件残留；
> 2. **单一真相源与原地替换，拒绝多文档重复堆砌**：`challenge05-report.md` 承担唯一完整交付报告职责——§3.3(2) 与 §3.4 直接以 Phase 5C（24 条多项目）和 Phase 5D（13 篇文档 + 无分桶对照 + 多日漂移）最新实测**原地替换**旧版 10 条 / 5 篇文档表格，避免新旧两套数据并列造成冗余与口径混乱；`docs/spec/evo-harness.md` 仅最小同步 4 处已漂移的数据契约（`preview_chars`、`stale/stale_by`、`logs/sleep-state.json` + `rejected-prs.jsonl`、按桶 Harness PR 与治理键锁定）并指向本精调文档，绝不重复粘贴实验表格；`README.md` 仅同步单测数与索引链接；
> 3. **修正原 5E 契约中的 4 处细节偏差与遗漏项**：
>    - 修正 §3.2 严口径脚注公式：按 `eval/phase2-paging.mjs:189-190` 与 `eval/phase2-paging-v2.mjs:206-207`，严格口径为 `冲突 = correct ∧ conflict`、`缺口 = gap ∧ followup`（而非原笔误 `correct ∧ conflict_ok`）；
>    - 清理 5B 未完成时的假设语气与附录中已裁剪项（Phase 5C Python 重放），按实测结果如实写入（`page_in_k8_m3` 48 题 `85.4%` 严格帕累托支配 `fulltext` 但未满足 `-25%` 省幅合并门禁故保持默认 `k=5, m=2`；96 题合并 `70.8%` 追平 `fulltext` 省 `-20.0%`）；
>    - 补抓 5 处原清单漏掉的真实漂移：修复 §3.1 指向 `.gitignore` 忽略目录的死链 `../../results/opensearch-metrics.json` → `../experiments/2026-11-30/artifacts/opensearch-metrics.json`；同步 `src/` 实时总行数（2,513 → **2,803 行**）与移动后的 Prompt 行号（`src/awake.mjs#L113-L142`、`src/ci.mjs#L465-L471`）；同步单测总数（19 → **30 项**，`npm test` ~5s，移除过时的 `< 3s` 门禁）；同步更新 §3.6 诚实局限性（移除“未做外部裁判/未做多日漂移”的过期表述，改为披露真实边界）与 §4.2 月度成本测算（同步 24 条规模 `10,884 tok/PR`）。

### 5E.1 报告修正与增补清单（[challenge05-report.md](../submission/challenge05-report.md)）
1. **修复全量真实性与链接/行号偏差**：
   - §1.5 / 顶部摘要 / §2.4：同步 `src/` 6 模块精确行数（共 2,803 行）与单测数（30 项）；§1.4 补充 CI 治理键 0-Token 防篡改与按桶独立回退；
   - §2.2：校正 Prompt 源码锚点至 `src/awake.mjs#L113-L142`、`src/ci.mjs#L465-L471`，同步 Phase 5A/5C/5D 实际行为（`preview_chars=800`、长 ID 单编辑恢复、Playbook 驱动 `rewrite_search`、日历 Lint 与分槽初筛、防治理篡改）；
   - §2.3：直接粘贴最新 [phase4-collective-rsi/metrics.json](../experiments/phase4-collective-rsi/metrics.json) 中 `Alder::finance` 与 `Alder::team` 按桶独立合入的原始 `git diff`（`pb_002 / pb_003 / pb_004` 连号无缺失，准确 `@@` hunk 头，零手工拼改）；
   - §3.1：修复 `opensearch-metrics.json` 链接指向 Git 追踪路径 `../experiments/2026-11-30/artifacts/opensearch-metrics.json`；
   - §3.2：补充严口径脚注（`冲突 = correct ∧ conflict`、`缺口 = gap ∧ followup`），并核对刷新后的 [phase2-paging/e2e.json](../experiments/phase2-paging/e2e.json)（5/5 通过、`GAP` 零引用）。
2. **原地合入 Phase 5A–5D 实证并更新局限/成本/贡献声明**：
   - §3.2：增补 Phase 5B 2×2+`k10` 帕累托寻优表（含 `promoted_to_default: false` 证伪结论）、96 题（8/10 题型）合并对比表、`semantic` 51.2 万库 `rewrite_search` 实测（8.3% 触发、5/12 持平边界），以及 `qwen/qwen3-235b-a22b-2507` 144 题异构双裁判一致率（99.3% / κ = 0.984）与严冲突分歧诚实披露；
   - §3.3(2)：以 Phase 5C 24 条多项目实测原地替换旧 10 条表（4/4 召回、-60.2% Token、长文尾改、分槽溢流与 PR 3 无 `rule_key` 语义冲突 100% 拦截）；
   - §3.4：以 Phase 5D 实测原地替换旧 Phase 4 表（C5 无分桶 vs 分桶越权对照、13 篇文档 6 题加硬留出集、3/3 坏 Patch 拦截含 0 调用防篡改、Day 2→Night 2 连环漂移 + 0 调用幂等 + 单桶原子回退）；
   - §3.5 / §3.6 / §4.2 / §5.1：同步 C1–C6 门禁总表、诚实局限性、24 条口径月度维护成本及 Phase 5A–5D 证伪与把关贡献记录。

### 5E.2 最小契约与索引同步（`README.md`, `docs/spec/evo-harness.md`）
- [README.md](../../README.md)：更新单测数（30 项）、补充 `eval/phase2-paging-v2.mjs` / `phase2-paging-v2` 归档说明，并在索引表补入 `docs/spec/evo-harness-refinement.md`；
- [docs/spec/evo-harness.md](evo-harness.md)：仅修正 4 处已漂移契约（`retrieval.json` 补 `preview_chars: 800`、`ci-suite.json` 补可选 `stale/stale_by`、`logs/` 补 `sleep-state.json` 与 `rejected-prs.jsonl`、Phase 4/5 标注按桶 Harness PR 与治理键锁定），并加注精调 Spec 链接，零实验表重复。

### 5E.3 终审发布门禁（Checklist）
- [ ] `npm test` 全部 5 套件 30/30 通过（0 跳过）；
- [ ] 全新环境执行 `npm run harness -- demo` 实跑无报错，`.runtime/demo` 的 `git log / git show / git branch` 可独立核验；
- [ ] 执行一次性命令行核验（不留脚本文件）：全部相对链接均指向 Git 已追踪真实文件、`#L` 锚点与 `src/` 行数精确吻合、报告所有关键数字与对应 `metrics.json` 逐项一致；
- [ ] `git status` 干净，无未跟踪临时文件、无 `.env` / 密钥泄露。
- **Commit 节点**：`Phase 5E: 同步精调实证数据、修正报告细节并完成赛题 5 最终交付验收`

---

## 附录：实测 API 消耗概览（Phase 5A–5D）

- **单次全量复跑预算（DeepSeek V4.1 Flash + Qwen3-235B 外部裁判）**：
  - Phase 5A `--e2e-only`：~5k tokens（< \$0.01）
  - Phase 5B 48 题寻优 + 48 题扩型 + 144 条异构双裁判：~2.5M DeepSeek tokens + ~0.4M Qwen3-235B tokens（总计约 **\$0.3–\$1.0**）
  - Phase 5C 24 条多项目 + 语义冲突实测：~40k tokens（< \$0.01）
  - Phase 5D 无分桶对照 + 13 篇文档 + 2 晚连环漂移：~80k tokens（< \$0.02）
- **复现与回退纪律**：每 Phase 均独立提交且缓存物理隔离（`results/phase2-paging-v2/` 不污染旧归档），任何单项实验皆可按 Phase 粒度独立复跑或 `git revert`。
