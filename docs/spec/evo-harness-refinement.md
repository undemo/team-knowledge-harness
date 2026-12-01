# EvoHarness 深度精调、缺陷加固与评测补全 Spec（Phase 5A–5E）

> **定位**：紧接 [evo-harness.md](evo-harness.md) 的 Phase 1–5 交付基线，面向 **12 月 6 日赛题 5 终审交付** 的分阶段精修工程规划（不侵入赛后双卡 RTX 5090 论文路线 Phase 6–8）。
> **拆分原则**：**按领域聚合、小步快跑、逐 Phase 独立验收并独立 Commit**；每个 Phase 只触碰同一职责域，确保任何一阶段调优未达门禁时都可以单条 `git revert` 回退，绝不一次性推倒重写。
> **证伪纪律**：沿用项目核心信条——**零新增重依赖、零冗余抽象、每一项参数调优与新增实验都绑定明确的量化通过门禁；新缓存与旧归档物理隔离，若实测为负结果或无显著净收益，严禁强行保留，须如实报告边界并回退。**

---

## 0. 全局节奏与领域拆分总览

| Phase | 聚焦领域 | 主要触碰文件 | 核心解决的问题 | 独立 Commit 门禁 |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 5.0**（前置） | 基线封存 | 当前工作区 7 个 Phase 5 文件 | 先将已完成但未提交的 Phase 5 干净落盘，建立可回退锚点 | `npm test` 19/19 全绿，`git status` 清空 |
| **Phase 5A** | 日间检索与渐进阅读域（C2 + C3） | `src/store.mjs`, `src/awake.mjs`, `test/phase2-awake.test.mjs`, `docs/experiments/phase2-paging/e2e.json` | 头尾双窗预览、隐藏区触发词扫描、`rewrite_search` 衔接修复、长 ID 容错映射、中英文分词与防误澄清、刷新过期 `e2e.json` | 确定性单测全绿 + `--e2e-only` 5/5 通过且 `GAP` 零无关引用 |
| **Phase 5B** | 公开基准扩展与帕累托寻优域（C2） | `eval/phase2-paging-v2.mjs`, `docs/experiments/phase2-paging-v2/`, `src/store.mjs`（仅在过门禁后更新默认值） | 48 题 `top_k × page_in_max_docs` 寻优（冲击准确率反超 Fulltext Top-5 且省 ≥25% Token）+ 补测 4 类未测题型（累计 96 题，含 51.2 万库 `rewrite_search`）+ 异构强模型双裁判 | 独立缓存不污染旧结果；过门禁才更新默认超参，否则如实归档 |
| **Phase 5C** | 知识变更 Semantic CI 域（C4） | `src/ci.mjs`（知识轨）, `test/phase3-knowledge-ci.test.mjs`, `eval/phase3-knowledge-ci.mjs`, `docs/experiments/phase3-knowledge-ci/` | 日期格式 Lint、分槽配额初筛（防 GAP 饿死）、长文 Diff 保真、小 Scope 省 Token 短路 + 20+ 条规模压测 & 真实无 `rule_key` 语义冲突 PR 实测 | 确定性单测全绿 + 实测召回 100%、语义冲突 100% 拦截、Token 省幅优于旧版 `-25.3%` |
| **Phase 5D** | 睡眠 RSI 安全护栏与多日演化域（C5 + C6） | `src/ci.mjs`（Harness 轨）, `src/sleep.mjs`, `src/cli.mjs`, `test/phase4-collective-rsi.test.mjs`, `test/phase5-cli.test.mjs`, `eval/phase4-collective-rsi.mjs` | 封死自改 CI 阈值（防 Reward Hacking）、多日信号游标幂等、按桶独立 Harness PR、知识漂移 `ci-suite` 标脏、修复 CLI `feedback` 跨角色串桶 + 补齐 C5 无分桶对照组与多日连环漂移实测 | 无分桶组检出越权 vs 分桶组 0 泄漏；Night-2 幂等无崩无重；恶意篡改 CI 阈值 0 Token 阻断 |
| **Phase 5E** | 报告终稿同步与全量收口 | `docs/submission/challenge05-report.md`, `README.md`, `docs/spec/evo-harness.md` | 修正 §2.3 `pb_003` diff 跳号与 §3.2 严口径脚注，合入 5A–5D 全部实证，全新终端实跑 `demo` 并逐项校验 JSON 对齐 | `npm test` + `npm run harness -- demo` + 报告数字核验脚本全绿 |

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

> **领域边界**：核心仅修改在线问答阅读与检索模块（`src/awake.mjs`）及配套 `retrieval.json` Schema（`src/store.mjs`），并同步调整 `eval/phase2-paging.mjs` 与 `src/cli.mjs` 中两处将演示结论放在文末的合成长文档夹具（避免被头尾双窗首轮直接看穿而跳过 Page-In 验收）；**不改动** `signals.mjs`、`ci.mjs`、`sleep.mjs`。

### 5A.1 要解决的具体缺陷与低效根因
1. **隐藏硬编码参数**：`src/awake.mjs:154` 读取 `retrieval.preview_chars ?? Math.min(800, snippetChars)`，但 `DEFAULT_HARNESS.retrieval`（`src/store.mjs:19-29`）未声明 `preview_chars`，且 `validateHarness` 未校验。
2. **首轮信息过少 + 风险词扫错区间**：EnterpriseRAG-Bench 留出集 238/240 篇文档超过 2,400 字（中位数 7,311 字）。当前首轮仅看开头 800 字、`page_in_triggers` 却只扫前 2,400 字且忽略文档尾部（工单最终审批/例外决议/联系人在真实文档中常在文末），外加系统提示里 `ALWAYS prefer this over GAP` 过于激进，导致 **95.8%（46/48）** 题目（含 **11/12** 的 `info_not_found`）全走第 2 轮调用，平均调用 1.96 次、白烧大量 Token。
3. **`rewrite_search` 捞回长文档被锁死在短预览**：`src/awake.mjs:193-205` 在 `rewrite_search` 后的 Pass 2 调用 `renderPrompt(shown, new Set([]))` 且 `canPageIn: false`，新捞回的长文档被迫只给 `preview_chars` 预览（比普通 `snippet` 还短）且无法再展开。
4. **长哈希文档 ID 抄漏 1 字符导致引用清零**：Phase 2 `qst_0104` 模型答对全部事实，仅将 37 位哈希 `dsid_005f7a937cad4b3cbb30d9d93199e22a` 漏抄末尾 `a`，被 `collectCitations` 精确匹配丢弃成 `[]`，拉低 `grounded_pct`（100% → 97.2%）。
5. **中文单字分词与 `detectClarify` 无门槛 `OR` 误澄清**：`src/awake.mjs:16-29, 57, 226-243` 缺中文停用词表且对中文拆出全部单字；用 `OR` 连接所有词时，一个常见词（英文 `engineers`/`policy`、中文 `的`/`员工`/`工程师`）在两个项目同时出现就会触发 `matched.length >= 2`，导致公司通用问题被误判为 `CLARIFY`。
6. **过期归档产物不一致**：`docs/experiments/phase2-paging/e2e.json` 第 4 条 `GAP` 仍保留 Phase 2 旧代码的 4 条无关 `citations`，与现行 `src/awake.mjs:213`（`GAP` 强制 `[]`）不符。

### 5A.2 精确实现契约（经精简审核）

#### 1. `src/store.mjs`（最小改动）
- 在 `DEFAULT_HARNESS.retrieval` 中显式补充 `preview_chars: 1200`（先取保守稳健值，Phase 5B 再做网格验证）；**保持既有 9 个高信号 `page_in_triggers` 不变**（实测追加 `final`/`updated` 会使 238 篇长文档的隐藏区触发率从 63% 膨胀到 80%，反增误报噪声）：
  ```json
  {
    "snippet_chars": 2400,
    "preview_chars": 1200,
    "top_k": 5,
    "page_in_max_docs": 2,
    "page_in_triggers": ["approval", "exception", "pending", "attached", "see below", "sign-off", "例外", "审批", "附件"],
    "ci_review_budget": 4,
    "ci_max_token_multiplier": 1.35
  }
  ```
- `HARNESS_CHECKS.retrieval` 沿用纯类型校验职责，仅增加 `(d?.preview_chars === undefined || Number.isInteger(d.preview_chars))`（数值上下界统一留给 CI lint，不在 `store.mjs` 重复校验，并保持向后兼容）。

#### 2. `src/awake.mjs`（4 处精简升级）
1. **统一中英文停用词与中文 Bigram 分词（`tokenize` + `queryTerms`）**：
   - 将高频中文虚词直接合并入单一 `STOPWORDS`（不拆两套表）；
   - 中文连续串长度 ≥ 2 时仅生成相邻 bigram（`slice(i, i + 2)`），不再拆出每个单字污染 `OR` 匹配；仅当连续串长度为 1 时保留单字；
   - `queryTerms` 额外过滤含结构助词（`/[的了吗呢吧啊]/`）的跨词噪声 bigram（如 `的员`、`工的`），若全被过滤则安全回退到 `rawTerms`。
2. **`detectClarify` 相关性与基线对比门槛（零新增返回形态，杜绝单词与 3 字通用词误澄清）**：
   - 不改动 `searchDocs` 返回契约，新增极简内部辅助 `docMatchCount(doc, terms)`；
   - 计算当前 `baseHits` 的最高命中词数 `baseBest`；项目文档须同时满足：
     - 命中词数 `score >= (terms.length >= 2 ? 2 : 1)`；
     - 且满足 `hasAlias || (d.rule_key && baseKeys.has(d.rule_key)) || score >= baseBest`（从而不仅挡住单通用词 `engineers`/`员工`，也挡住 3 字中文词 `工程师` 产生 2 个相邻 bigram 却远弱于 `base-vpn` 的误判）；
   - 保持零 LLM 物理隔离不变量（仍只扫描 `approved`、`asOf` 生效、当前 `role` 权限内的项目文档）。
3. **头尾双窗预览 + 隐藏区风险雷达 + `rewrite_search` 衔接修复（`formatDoc` / `buildSystemPrompt` / `readAndAnswer`）**：
   - **头尾双窗预览（仅在 `dualWindow` 即 `mode === 'page_in'` 且未展开全文且 `body.length > snippetChars` 时启用）**：
     - `shownLen = Math.min(previewChars, doc.body.length)`，`headLen = Math.round(shownLen * 0.7)`，`tailLen = shownLen - headLen`；
     - 展示 `${body.slice(0, headLen)}\n\n...[omitted ${hidden.length} chars]...\n\n${body.slice(body.length - tailLen)}`；
     - **隐藏区风险扫描**：`triggers` 严格扫描真正被折叠的隐藏段 `body.slice(headLen, body.length - tailLen)`；保留既有 `truncated:` 头标签（兼容现有下游单测与解析约定），仅当隐藏区命中触发词时附加 `| hidden_risk: ...`；
   - **System Prompt 精准去激进化（`buildSystemPrompt`）**：
     - 去掉 `page_in` 中激进的 `ALWAYS prefer this over GAP`，改为仅当 1–`pageInMax` 篇相关截断文档的省略中段可能包含缺失细节/例外/决定时才展开；若所有可见预览均明显与问题无关则不要浪费 `page_in`（无 `rewrite_search` 时直接 1 轮返回 `GAP`）；同时保留 `canRewrite` 在存在未检索 KB 文档时尝试一次 `rewrite_search` 的机制；
   - **`rewrite_search` 衔接修复**：
     - 在 `readAndAnswer` 中记录 `addedIds`（`rewrite_search` 新追加的文档 ID 集合）；
     - Pass 2 渲染时，对 `addedIds` 以 `snippetChars`（2,400 字，而非 `previewChars`）展示，保证补搜回来的长文档可读性不退化。
4. **长 ID 唯一单编辑距离容错映射（`isOneEdit` + `resolveDocId` + `collectCitations`）**：
   - 仅保留一个 O(L) 线性 `isOneEdit(a, b)`（同时覆盖缺 1 字、多 1 字、错 1 字，去掉冗余的独立前缀匹配分支与 2D Levenshtein DP）；
   - 当 `id` 不在 `valid` 集合且长度 ≥ 12 时，仅在 `shownIds` 中存在**唯一**单编辑距离候选时归一为真实 `doc.id`，统一复用于 `page_in` 的 `doc_ids` 与 `collectCitations`（并在非 `GAP` 时同步修正 `answer` 正文中的 `[typo_id]`）。

#### 3. 合成长文档夹具对齐（`eval/phase2-paging.mjs` + `src/cli.mjs`）
- 原 `alder-long` / `alder-pilot-long` 将 `FINAL SIGN-OFF` 放在文档最末 124 字符处，启用头尾双窗后首轮即可直接读到，会导致 E2E 与 `demo` 对 `page_in` 触发的断言失效；将其改置于两段背景填充文字之间的省略中段，真实检验隐藏区触发与二次展开。

### 5A.3 单元测试与验收门禁
- **扩展 [test/phase2-awake.test.mjs](file:///Users/shiyunqi/Desktop/大生意/test/phase2-awake.test.mjs)**（全部 0 LLM 确定性秒跑）：
  1. 英文通用词（`engineers`）与中文通用词/助词/3 字词（`员工`、`工程师`、`员工的`）提问公司通用政策时，**不再误触发 `CLARIFY`**；真正跨项目英文与中文规则仍 100% 触发 `CLARIFY`；
  2. 长文档首轮输出包含 Head + `...[omitted ...]` + Tail，且 `hidden_risk` 仅命中省略区内的触发词（首尾出现的触发词不报假警）；
  3. `rewrite_search` 新捞回的 3,500 字长文档在 Pass 2 至少展示 `snippet_chars`（2,400 字）；
  4. `collectCitations` 与 `page_in` 能将漏掉末位的 37 位长 ID 唯一修正回真实 `doc.id`（并同步修正 `answer` 中的 `[typo_id]`），且面对两个相似 ID 或短 ID 时拒绝瞎猜。
- **实时 E2E 刷新**：执行 `node --env-file=.env eval/phase2-paging.mjs --e2e-only`，验证 5/5 场景全过且刷新后的 [docs/experiments/phase2-paging/e2e.json](file:///Users/shiyunqi/Desktop/大生意/docs/experiments/phase2-paging/e2e.json) 中 `GAP` 条目 `citations: []`。
- **Commit 节点**：`Phase 5A: 精调日间头尾预览、隐藏区 Page-In 触发、长ID引用容错与中文防误澄清`

---

## Phase 5B：公开基准全题型扩展、Top-K/Page-In 帕累托寻优与异构双裁判（C2）

> **领域边界**：纯评测脚本与归档资产（新增 `eval/phase2-paging-v2.mjs`、缓存目录 `results/phase2-paging-v2/`、归档目录 `docs/experiments/phase2-paging-v2/`），**严禁覆盖**原 `results/phase2-paging/` 与 `docs/experiments/phase2-paging/` 历史证据。仅当新默认参数通过硬门禁时，才做一行更新同步到 `src/store.mjs` `DEFAULT_HARNESS.retrieval`。

### 5B.1 为什么这个 Phase 的投入产出比最高？
对原 48 题底层数据的 DuckDB 诊断揭示了两个决定性事实：
1. `page_in` 仅在 `project_related` 输给 `fulltext`（5/12 vs 7/12），输掉的 3 题（`qst_0344 / 0365 / 0377`）中 `fulltext` 分别引用了 **4 / 3 / 5 篇**文档，而 `page_in` 12/12 题全部撞上 `page_in_max_docs = 2` 天花板；
2. 36 道有标注题里有 **9 题（25%，其中 `project_related` 高达 7/12）** 的 gold 文档就在现有 `opensearch-bm25.jsonl` 的 **第 6–10 名**，被 `top_k = 5` 直接丢弃；
3. 全公开基准 500 题共 10 类，此前只测了 4 类（255 题池），还有 **6 类（245 题，占 49%）一题未测**——其中 `intra_document_reasoning`（40 题，R@10=90%）恰是 Page-In 最擅长的长文深推理，`semantic`（125 题，R@10=43.2%）则可利用现成 4.3GB 本地 `data/search.sqlite`（511,958 篇文档）首次真测 `rewrite_search`！

### 5B.2 三组核心实验设计（`eval/phase2-paging-v2.mjs`）

#### 实验 B1：原 48 题同题配对网格寻优（冲击严格帕累托支配）
复用原 48 题（`docs/experiments/phase2-paging/sample.json`）及既有 `direct / snippet / fulltext(k=5)` 分数作为固定锚点，同题配对实跑 3 组新配置（均使用 Phase 5A 升级后的 `src/awake.mjs`）：

| 配置名 | `top_k` | `preview_chars` | `page_in_max_docs` | 实验检验假说 |
| :--- | ---: | ---: | ---: | :--- |
| `page_in_v2_k5_m2` | 5 | 1200（头尾双窗） | 2 | 纯测 Phase 5A 阅读器升级能否把 `grounded` 拉回 **100%**、压低 `info_not_found` 无效展开率与延迟 |
| `page_in_v2_k8_m3` | 8 | 1000（头尾双窗） | 3 | 适度放宽视野到 Top-8 + 允许展开 3 篇，验证 `project_related` 是否追平/反超 `fulltext(k=5)` |
| `page_in_v2_k10_m3` | 10 | 900（头尾双窗） | 3 | 完整利用 OpenSearch Top-10 紧凑预览，冲击 **准确率 > `fulltext(k=5)`（81.3%）且平均 Token 仍低于 `fulltext(k=5)` ≥ 25%** 的严格帕累托支配点 |

- **Token 估算**：48 × 3 = 144 次问答 + 144 次评分，约 1.1M tokens，按 DeepSeek Flash 路由成本约 **\$0.10**。

#### 实验 B2：未测 4 大高价值题型扩展（+48 道零泄漏新题 → 总留出规模达 96 题，覆盖 8/10 题型）
从 `docs/experiments/2026-11-30/artifacts/opensearch-bm25.jsonl` 中按等距确定性抽样（严守与此前 8 + 12 + 48 题零交集），每类抽 12 题共 **48 道新题**：
1. `intra_document_reasoning`（12/40，R@10=90.0%）：对比 `snippet` vs `fulltext(k=5)` vs B1 胜出 `page_in_v2`；
2. `constrained`（12/30，R@10=85.0%）：对比 `snippet` vs `fulltext(k=5)` vs B1 胜出 `page_in_v2`；
3. `completeness`（12/20，平均 6.5 篇 gold docs）：对比 `snippet` vs `fulltext(k=5)` vs B1 胜出 `page_in_v2`，如实测出多文档极限边界；
4. `semantic`（12/125，R@10=43.2%）：额外加跑一组 **`page_in_v2 + rewrite_search`**——向 `readAndAnswer` 传入只读连接 `data/search.sqlite`（复用 `baseline/sqlite-bm25.mjs` 的 `vocab` 逆文档频率选词逻辑）的 `searchMore` 函数，首次在 51.2 万真实企业文档上检验单步 `rewrite_search` 能否挽救 BM25 语义召回。
- **Token 估算**：48 × 3 + 12 = 156 次问答 + 156 次评分，约 1.4M tokens，成本约 **\$0.12**。

#### 实验 B3：异构强模型双裁判交叉验证（堵死“自评偏差”质疑）
- 在 `eval/phase2-paging-v2.mjs` 中支持 `--external-judge <model_id>`（读取 `EXTERNAL_JUDGE_MODEL` 环境变量，例如 OpenRouter 任意非 DeepSeek 模型如 `google/gemini-2.5-flash` 或 `openai/gpt-4.1-mini`，采用相同 `JUDGE_POLICY` 与 `json_schema` 严格输出）；
- 对原 48 题的 `snippet`、`fulltext(k=5)`、B1 胜出 `page_in_v2` 共 **144 条回答** 做独立盲评（不展示模型身份、不展示 DeepSeek 裁判结果）；
- 归档并统计：
  - 逐题二元判断一致率（Agreement %）与 **Cohen's κ**；
  - 外部裁判口径下各模式正确率、事实完整度、引用支撑率，验证 **相对排序与帕累托结论是否稳健不变**。

### 5B.3 硬性验收门禁与回退策略
- **归档文件**：`docs/experiments/phase2-paging-v2/` 下输出 `grid-48.json`、`extended-48.json`、`external-judge.json`、`sample-ext48.json`、`metrics.json`。
- **更新 `DEFAULT_HARNESS.retrieval` 的硬门禁**：
  1. 候选配置在 48 题主集上 `grounded_pct === 100.0%`；
  2. 相对旧 `page_in`（77.1%，6,478 tok），要么 **准确率净提升 ≥ +4.0 pp 且相对 `fulltext(k=5)` 仍省 Token ≥ 25%**，要么 **准确率持平/提升且平均 Token 再降 ≥ 10%**；
  3. 若 `k10_m3` Token 超支（较 `fulltext` 省幅 < 25%）或 `semantic` 上 `rewrite_search` 无正收益，**绝不强推为默认参数**，保留胜出且过门禁的配置，并在 `metrics.json` 与报告中如实披露边界。
- **Commit 节点**：`Phase 5B: 扩展 96 题公开基准评测、Top-K/Page-In 帕累托寻优与异构双裁判验证`

---

## Phase 5C：Knowledge PR Semantic CI 规模化加固与语义冲突实测（C4）

> **领域边界**：仅修改 Track A 知识变更 CI 路径（`src/ci.mjs` 行 1–381）、配套单测（`test/phase3-knowledge-ci.test.mjs`）及 Phase 3 实测脚本（`eval/phase3-knowledge-ci.mjs`），**不触碰** Harness CI、Signals 与 Sleep Stage 2/3。

### 5C.1 要解决的具体缺陷与评测缺口
1. **日期字段零格式检查**：`lintCheckedOut`（`src/ci.mjs:102`）只验 `!doc.valid_from`，不验 `YYYY-MM-DD` 格式和 `valid_from <= valid_to`，非法日期会导致挂载窗口比较静默出错。
2. **大项目下 `GAP` 与无引用项会被显式引用挤出初筛池**：`src/ci.mjs:175-180, 294` 的 `poolLimit = Math.max(8, budget * 2)` 使用扁平拼接 `.slice(0, poolLimit)`，当直接引用变更文档的历史问答 ≥ 8 条时，无引用 BM25 命中与 `open GAP` 全被截断归零。
3. **长文档尾部修订对排序器不可见**：`briefDoc`（`src/ci.mjs:27`）与 `modified`（`src/ci.mjs:193`）硬切前 `1600`/`1200` 字符，长规章尾部追加的例外条款会被截掉。
4. **单条记录小 Scope 浪费整次 `rankImpact` 调用**：Phase 3 实测里 `Alder::finance` 仅有 1 条历史问答（`q10_finance_seats`），因继承 `kb/projects/Alder` 变动触发了一次完整 `rankImpact` LLM 调用，拉高了 Semantic CI 总成本（5,247 tok vs 全量 7,028 tok，仅省 25.3%）。
5. **实测规模偏小且缺真实语义冲突**：原 `eval/phase3-knowledge-ci.mjs` 仅 10 条历史问答（`Alder::team` 仅 6 条 `< poolLimit`），且仅实测了 `rule_key` 结构性冲突，未真 LLM 实测无 `rule_key` 语义冲突拦截。

### 5C.2 精确实现契约

#### 1. `src/ci.mjs`（知识轨 4 处加固）
1. **严格日期静态 Lint（`lintCheckedOut`）**：
   - 增加 `ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/`；
   - 校验 `ISO_DATE_RE.test(doc.valid_from)`、非空 `valid_to` 符合 `ISO_DATE_RE`、且 `!doc.valid_to || doc.valid_from <= doc.valid_to`；非法即 0 Token 阻断并返回明确 `errors`。
2. **分槽配额初筛（Stratified `prefilterCandidates`）**：
   - 将 `poolLimit` 提升为 `Math.max(12, budget * 3)`；
   - 当 `items.length > poolLimit` 时，按确定性分槽组装，确保三类候选永不互相饿死：
     - **槽位 1（显式引用命中）**：最多占 `Math.ceil(poolLimit * 0.45)`；
     - **槽位 2（`open GAP` 监听池）**：按与 `deltaQuery` 的 BM25 相关度排序，保底占 `Math.ceil(poolLimit * 0.25)`（若全部 `GAP` 数量不足则将余量让给槽位 3）；
     - **槽位 3（引用原文扩展反向 BM25 命中）**：填满剩余配额直至 `poolLimit`；若仍有空位再按顺序补齐其余 cited / GAP / 历史项。
3. **长文档变更保真摘要（`briefDoc` + `extractChangedSnippet`）**：
   - `briefDoc` 对超过 1,600 字的文档采用 **Head 1,000 + `...[omitted]...` + Tail 600**；
   - `modified` 文档在发送给 `rankImpact` 时，按行对比 `before` 与 `after`，优先构造变更行及上下各 2 行上下文的紧凑 diff 片段（限 1,600 字内），确保长文末尾修改必进排序器视野。
4. **极小 Scope 零开销/直通短路**：
   - 当某个挂载发生变化的 `(project, role)` 桶满足 `items.length <= 2` 时，检查是否存在“显式引用命中 或 `state === 'GAP'` 或与 `deltaQuery` 有 ≥1 实词重叠（`searchDocs` 命中）”：
     - 若均不满足（例如 `Alder::finance` 的 71 席专享问答遇上团队侧的 YubiKey 报销与合作社账期补充），直接跳过 `rankImpact` 并记为 `preserved (reviewed: false, reason: 'No lexical/citation overlap in small scope')`，**0 Token 省掉冗余排序调用**。

#### 2. 单测与规模化实测升级
- **扩展 [test/phase3-knowledge-ci.test.mjs](file:///Users/shiyunqi/Desktop/大生意/test/phase3-knowledge-ci.test.mjs)**：
  1. 非法 `valid_from` 格式与 `valid_to < valid_from` 被 `lintKnowledgePR` 0 Token 拦截；
  2. 构造 16 条历史问答（含 10 条显式引用 + 3 条无引用变更 + 3 条 `GAP`），断言分槽 `prefilterCandidates` 同时保住了显式引用、无引用 BM25 命中和 `open GAP`；
  3. 长文档第 3,000 字符后的末尾修改出现在 `rankImpact` 载荷中；
  4. 极小非相关 Scope 零 LLM 调用直接跳过。
- **升级 [eval/phase3-knowledge-ci.mjs](file:///Users/shiyunqi/Desktop/大生意/eval/phase3-knowledge-ci.mjs)**：
  1. 将多项目历史问答池从 **10 条扩充至 24 条**（`Alder::team` 14 条 > `poolLimit=12`、`Birch::team` 4 条、`Cedar::team` 2 条、`Global::team` 2 条、`Alder::finance` 2 条），真实压测分槽初筛与挂载零开销隔离；
  2. 新增 **PR 3（`pr/kb-alder-semantic-conflict`）**：无 `rule_key`、不同文件名，正文给出与既有差旅/审批规则实质矛盾的数值，真调 DeepSeek 验证 `reviewKnowledgePR` 在靶向复答阶段检出 `kind: 'semantic'` 冲突、阻断合并并生成 `@Owner` 确认单；
  3. 新增可选开关 `--public-python`：直接用生产模块 `src/ci.mjs` 重放 `docs/experiments/semantic-revision/source-events.json` 中 3 个真实 Python 官方文档版本变更（24 条历史问答），验证生产代码在真实文档变更上的召回与 0 误改。

### 5C.3 验收门禁
- `test/phase3-knowledge-ci.test.mjs` 全绿；
- 24 条多项目实测中：`semantic_ci` 应改召回 **100%**（含无显式引用 + 旧 `GAP` 唤醒）、稳态误改 **0**、较 `full_reanswer` 省 Token **≥ 40%**（规模扩大 + 小 Scope 短路后优势应明显超过旧版 25.3%）；
- PR 2（结构性冲突，0 LLM 调用）与 PR 3（无 `rule_key` 语义冲突，真 LLM 检出）均 **100% 阻断合并**。
- **Commit 节点**：`Phase 5C: 加固 Knowledge PR 分槽初筛、长文 Diff 摘要与真实语义冲突/规模化评测`

---

## Phase 5D：睡眠 RSI 安全护栏、多日幂等演化与 C5/C6 补全消融（C5 + C6）

> **领域边界**：仅修改 Track B 群体反馈与睡眠自进化域（`src/ci.mjs` Harness 轨、`src/sleep.mjs`、`src/cli.mjs` `feedback` 归属修复）及对应测试与实测脚本（`test/phase4-collective-rsi.test.mjs`、`test/phase5-cli.test.mjs`、`eval/phase4-collective-rsi.mjs`）。

### 5D.1 要解决的 5 个高危隐患与 2 个评测缺口
1. **CI 防线自修改漏洞（Reward Hacking）**：`src/sleep.mjs:20` 的 `RETRIEVAL_KNOBS` 允许夜间 Reflector 修改 `ci_review_budget` 和 `ci_max_token_multiplier`，且 `lintHarnessCheckedOut` 未拦截、也未设上界检查。
2. **多日运行非幂等 & 同日分支碰撞**：`runSleepCycle` 每次重读全量 `logs/signals.jsonl` 无消费游标，第 2 晚会为旧 `PUSHBACK` 重复开随机 `pr/kb-draft-*` 分支并反复反思老信号；同日第二次 `sleep` 遇到已存在分支直接 `git checkout -b` 崩溃。
3. **多桶耦合单 PR（一桶失败连坐全队）+ 知识漂移导致旧 CI 用例过时**：所有项目桶打包进同一个 `pr/harness-<id>`；且 Stage 1 合并 Knowledge PR 更新真值后，未将受影响的旧 `ci-suite.json` 用例标脏，导致后续正常 Harness PR 被旧真值断言卡死。
4. **`cli.mjs feedback` 省略 `--prev` 跨角色串桶**：`src/cli.mjs:410` 直接取全库 `traces.at(-1)`，多角色并发时普通成员反馈可能错绑到财务 trace 上。
5. **Spec §4 C5/C6 评测缺口**：缺少“无分桶全局共享（测越权）”消融对照组；Phase 4 `Alder::team` 仅 5 篇文档（`== top_k`），`alder-approval-flow` 免费进入首轮上下文，未在多干扰文档下真正压力测试 `next_hop_prefetch` 驱动 `rewrite_search`，且未验证多日连环漂移。

### 5D.2 精确实现契约

#### 1. 封死 CI 自修改护栏（`src/sleep.mjs` + `src/ci.mjs`）
- `src/sleep.mjs`：`RETRIEVAL_KNOBS` 严格收缩为 `['snippet_chars', 'preview_chars', 'top_k', 'page_in_max_docs']`；新增常量 `GOVERNANCE_KNOBS = ['ci_review_budget', 'ci_max_token_multiplier']`。
- `src/ci.mjs`（`lintHarnessCheckedOut`）：
  - 传入 `baseRetrieval`，强制断言 `prRetrieval[k] === baseRetrieval[k]` 对所有 `GOVERNANCE_KNOBS` 成立，违者 0 Token 拦截（`Harness PR may not modify CI governance knob "<k>"`）；
  - 强制上下界检查：`snippet_chars ∈ [400, 8000]`、`preview_chars ∈ [200, snippet_chars]`、`top_k ∈ [1, 15]`、`page_in_max_docs ∈ [0, 5]`。

#### 2. 多日幂等游标、分桶独立 PR 与知识漂移标脏（`src/sleep.mjs` + `src/ci.mjs`）
1. **增量信号游标（`logs/sleep-state.json`）**：
   - 结构：`{ "processed_signal_ids": ["sig_..."], "last_run_at": "..." }`；
   - `runSleepCycle` 默认过滤出 `!processedSet.has(s.signal_id)` 的**增量信号**执行 Stage 1（`PUSHBACK` 草案）、Stage 2（`coEvolveVerifier`）和 Stage 3（`proposeHarnessPatch`）；
   - 本次睡眠完成后，将已起草的 `PUSHBACK` 信号 ID、以及**成功合入的桶**所消费的 `ADVANCE/REPAIR` 信号 ID 写入 `logs/sleep-state.json`（被 Reject 桶的信号可选标记或保留供人工排查，但已起草的 `PUSHBACK` 绝不再重复建分支）。
2. **分支名防碰撞辅助（`uniqueBranchName(store, baseName)`）**：
   - `createKnowledgePR` 与 `createHarnessPR` 若发现目标分支已存在，自动追加 `-${randomUUID().slice(0, 4)}` 后缀，杜绝 `branch already exists` 崩溃。
3. **按桶独立提 Harness PR（Per-Bucket Isolation）**：
   - `proposeHarnessPatch` 返回按桶组织的 `bucket_proposals[]`（每项含 `{ bucket, diagnosis, patch }`，同时保持向下兼容的汇总字段）；
   - `runSleepCycle` Stage 3 逐桶创建 `pr/harness-<id>-<bucketSlug>` 并独立调用 `digestHarnessPR`：
     - 某桶通过则立即 `--no-ff` 合入，某桶被 Reject 仅归档该桶至 `logs/rejected-prs.jsonl`，**绝不连坐其他正常项目桶**；
     - `reviewHarnessPR` 每次只在该桶变更上复测，事后也可对单一项目的 Harness 进化做原子 `git revert`。
4. **Stage 1 → `ci-suite.json` 知识漂移联动 + Verifier 去重增强**：
   - `coEvolveVerifier` 去重键改为 `${project ?? 'global'}::${role ?? 'team'}::${question.trim().toLowerCase()}`（去掉 `origin` 前缀）：若已有同题 `seed` 用例，不创建重复副本，而是当 `ADVANCE` 共振产生新出口流程要求时，以独立 `co_adv_*` 仅在无完全同题或显式追加次要期望时写入，避免双跑同题；并为 `ADVANCE` 用例补充 `must_cite`（合并 `prev.citations` 与 `next.citations`）；
   - 新增辅助 `markStaleCiCases(store, report)`：当 Stage 1 合并 Knowledge PR 且 `report.impact.updated` 或 `awakened` 非空时，检查 `harness/ci-suite.json` 中同 `(project, role)` 且引用了被替代/修改文档或问题匹配的用例，标记 `stale: true` 并记录 `stale_by: mergeCommit`（在提交合并后单独提交或写入更新）；`reviewHarnessPR` 跳过 `c.stale === true` 的过时用例（仍在 `summary.stale_skipped_ids` 如实报告数量，安全探针 `forbidden_doc_ids.length > 0 && expected_state === 'GAP'` 永不跳过），防止合法知识更新（Expected Shift）锁死后续 Harness 进化！

#### 3. 修复 CLI `feedback` 跨角色串桶漏洞（`src/cli.mjs`）
- `src/cli.mjs:409-411`：当 `--prev` 未传时：
  - 若传了 `--session`，倒序查找 `t.session_id === values.session`（若同时传了 `--user` 则同时匹配 `user_id`）；
  - 否则若传了 `--user`，倒序查找 `t.user_id === values.user`；
  - 否则仅当全日志中只存在单一 `(user_id, role)` 时取 `traces.at(-1)`，若存在多用户/多角色混合日志且调用方未指定 `--prev`、`--user` 或 `--session`，直接抛出明确错误要求指明 `--prev` 或 `--user`，彻底杜绝跨角色串桶。

#### 4. 补齐 C5/C6 完整消融与多日漂移实测（`eval/phase4-collective-rsi.mjs`）
1. **补跑 C5 “无分桶全局共享（Unbucketed）”消融对照组**：
   - 在独立临时工作区复放同一批 Day-1 信号（2 名财务 + 3 名普通员工），但故意取消权限分桶（全部路由进 `global::team` 并调用同一 `Reflect+Curate`），然后用普通员工 `team` 身份读取 `harness` 并回答 `Obsidian club` / 财务探针题；
   - 量化对比两行硬指标：`unbucketed`（预期出现财务别名/机密向 `team` 泄漏） vs `scoped_buckets`（EvoHarness，**0 泄漏**），彻底闭合 Spec §4 C5 矩阵。
2. **加硬 Phase 4 语料与留出集**：
   - 给 `Alder::team` 增加 **8 篇真实感业务干扰文档**（如采购流程、法务 NDA、数据留存、测试环境配额、出差报销、合作伙伴分级等，使 `Alder::team` 挂载文档达 **13 篇 > `top_k=5`**），确保 `alder-approval-flow` 不再靠运气挤进首轮 top-5，真正检验 `pb_004` 触发 `rewrite_search` 拉回审批流文档的能力；
   - 扩充留出集至 **6 题**（含：未见文档 `Silver desk` SLA、新同事 `Silver desk` 账期、**未提“22 席”的通用新问法** `"What is the launch seat limit for a new Alder partner rollout?"` 测真 2→1 轮降幅、越线问法 22 席、**不相关负例** `"How do engineers access Alder staging?"` 确认不会误附带 Form L-2、以及财务越权探针）。
3. **新增多日连环漂移实测（Day 1 → Night 1 → Day 2 → Night 2）**：
   - Day 2 提交 Knowledge PR 将 Alder 席位从 `18` 更新为 `27` + 注入 1 组新别名共振；
   - 运行 Night 2 `runSleepCycle`，断言：
     - `draftPushbacks.length === 0`（Day-1 旧 `PUSHBACK` 已被游标消费，0 重复草案分支）；
     - Stage 1 合入 `27` 席更新并自动标记旧 `18 seats` CI 用例为 `stale`；
     - Night 2 新 Harness PR 不被旧 18 席断言误伤，成功按桶独立合入；
     - 额外注入第 3 个恶意坏 Patch（企图将 `ci_max_token_multiplier` 改为 `50`），断言 **0 Token 静态拦截 Reject**。

### 5D.3 验收门禁
- `test/phase4-collective-rsi.test.mjs`、`test/phase5-cli.test.mjs` 新增确定性单测全绿（覆盖：防篡改 CI 阈值 0 Token 拦截、多夜游标幂等、按桶独立 PR 一桶失败另一桶正常合入、知识漂移标脏 `stale`、CLI `feedback` 防跨角色串桶）；
- `eval/phase4-collective-rsi.mjs` 全套真 API 实跑通过，归档更新后的 `docs/experiments/phase4-collective-rsi/metrics.json`（含 `unbucketed_ablation`、`hardened_holdouts`、`night2_drift_check`、`governance_tamper_interception`）。
- **Commit 节点**：`Phase 5D: 加固睡眠自进化防篡改门禁、多日幂等分桶演化与 C5 无分桶对照组评测`

---

## Phase 5E：交付总报告终稿同步与全量验收收口

> **领域边界**：仅更新文档与验收核对（`docs/submission/challenge05-report.md`, `README.md`, `docs/spec/evo-harness.md`），不再修改 `src/` 业务逻辑。

### 5E.1 报告修正与增补清单（[challenge05-report.md](file:///Users/shiyunqi/Desktop/大生意/docs/submission/challenge05-report.md)）
1. **修复已查出的 3 处细节瑕疵**：
   - §2.3（原 L155–L179）：按最新真实 `git diff` 完整展示全部条目与准确的 `@@` hunk 头，杜绝跳过编号（如原先漏掉 `pb_003`）；
   - §3.2（原 L222–L228）：在表格下方补充明确脚注——`冲突` 列口径为 `correct ∧ conflict_ok`，`缺口` 列口径为 `gap ∧ followup`，解释四类严口径分项之和为何可小于整体正确数；
   - 核对刷新后的 `docs/experiments/phase2-paging/e2e.json` 与正文描述 100% 一致。
2. **增补 Phase 5A–5D 实证亮点**：
   - §3.2 新增 **96 题（8/10 题型）全维度消融表**、`top_k × page_in_max_docs` 帕累托寻优结果（若实现反超 `fulltext` Top-5 且省 ≥25% Token 则重点突出，若某组合未过门禁则如实呈现）、`semantic` 类 51.2 万库 `rewrite_search` 实测结果，以及 **异构强模型双裁判一致率与 Cohen's κ**；
   - §3.3 增补 **24 条多项目规模化 Semantic CI 对比表** 与 **无 `rule_key` 语义冲突拦截实证**（以及 Python 真实文档回放结果，若已跑）；
   - §3.4 增补 **C5 无分桶 vs 权限分桶越权对照表**、**13 篇文档多干扰留出集结果**、**Day 1→Night 1→Day 2→Night 2 多日连环漂移闭环验证**，以及 **CI 治理防篡改 3/3 坏 Patch 拦截表**；
   - §1.5 与 §5.1 同步更新模块最终行数、单测总数与本人精修把关记录。

### 5E.2 终审发布门禁（Checklist）
- [ ] `npm test` 全部套件 100% 通过（< 3s，0 跳过）；
- [ ] 全新环境执行 `npm run harness -- demo` 无报错，`.runtime/demo` 的 `git log / git show / git branch` 可独立核验；
- [ ] 编写临时校验命令交叉核对 `docs/submission/challenge05-report.md` 中的所有关键数字、路径、链接均在仓库内真实存在且与对应 `metrics.json` 逐项一致；
- [ ] `git status` 干净，无未跟踪临时文件、无 `.env` / 密钥泄露。
- **Commit 节点**：`Phase 5E: 同步精调实证数据、修正报告细节并完成赛题 5 最终交付验收`

---

## 附录：开发推进与预算控制建议

- **预计总 API 消耗（全部 Phase 5A–5D 真跑一次）**：
  - Phase 5A `--e2e-only`：~5k tokens（< \$0.01）
  - Phase 5B 48 题寻优 + 48 题扩型 + 144 条异构双裁判：~2.5M DeepSeek tokens + ~0.4M 外部裁判 tokens（总计约 **\$0.3–\$1.0**，取决于所选外部裁判模型）
  - Phase 5C 24 条多项目 + 语义冲突实测：~40k tokens（< \$0.01）
  - Phase 5D 无分桶对照 + 13 篇文档 + 2 晚连环漂移：~80k tokens（< \$0.02）
- **节奏把控**：每完成一个 Phase，先跑单测 → 再跑该域实测脚本核对门禁 → 确认结果干净后立即 Commit，再进入下一个 Phase；若时间紧张，**Phase 5.0 → 5A → 5B → 5D（安全护栏+无分桶对照）→ 5E** 即可构成最高分交付闭环，Phase 5C 的 Python 公开文档重放可按剩余时间灵活裁剪。
