# 知序：决策模型接入 + 知识漂移下的策略失效、差分 CI 与夜间自测 Spec

- **仓库与分支**：`/Users/shiyunqi/Desktop/大生意`，分支 `codex/evo-harness-frontend`，基线 `2c7f092`
- **工作树约定**：4 份既有未追踪 `docs/` 文件保持原样，不暂存、不提交
- **范围（主人已定）**：
  - 决策模型接两处：反馈信号分类、新旧答案比对
  - 创新 1：知识更新后，让依据旧文档学到的规则失效
  - 创新 3：夜间召回自测，不含红队攻防
  - 创新 4：策略 CI 差分复用

---

## 〇、总体设计

| Phase | 内容 | 依赖 | 评委可见点 |
| --- | --- | --- | --- |
| 1 | 决策模型适配层与调用日志 | — | 无 |
| 2 | 反馈信号分类改用决策模型 | 1 | 信号带四类概率 |
| 3 | 新旧答案比对改用决策模型 | 1 | 知识 CI 更快、更省 |
| 4 | 规则随文档失效（观察态） | — | 发布文档后列出哪些规则被停用 |
| 5 | 策略 CI 差分复用 | — | 抽屉显示复用了几题、省了多少 token |
| 6 | 夜间召回自测 | — | 睡眠周期自己出题、自己找盲区 |

Phase 4–6 与 1–3 互不依赖，可以并行。每个 Phase 一个本地提交。

**全局约束**：
- 不加 npm 依赖：决策模型用原生 `fetch`。
- 测试按需要加，每个 Phase 最多追加 1 个用例到现有测试文件，测试代码不超过业务代码。
- `npm run build`、`npm test` 和 `git diff --check` 每个 Phase 都要全部通过。

---

## 一、Phase 1：决策模型适配层

### 背景

决策模型是 OpenAI Decisions API，接口为 `POST /v1/decisions`，模型 `gpt-6-luna`。

- **题型**：是非判断（`predicate`，返回 `probability`）、多选一（`choice`，返回 `choice`、各选项的 `probabilities` 和 `confidence`）、分级打分（`score`）。
- **一次请求**：可以带最多 400 个问题，这些问题共用一份 `input`。
- **输出**：不生成文字，输出不计费。

现有生成模型通过注入参数 `complete` 传递，决策模型照同样的方式注入 `decide`。赛后换成自训模型时，只需替换这一个函数。

### 改动

新增 `src/decide.mjs`，预计约 50 行：

```js
export async function decideWithOpenAI(input, questions) {
  // POST https://api.openai.com/v1/decisions
  // { model: 'gpt-6-luna', input, questions }
  // 返回 { answers: Map<name, answer>, tokens }
  // 同时追加一行日志到 logs/decisions.jsonl：{ ts, purpose, input, questions, answers, tokens }
}
export const defaultDecide = process.env.OPENAI_API_KEY ? decideWithOpenAI : null;
```

- **开关**：`decide` 为 `null` 时走原有生成模型路径。它既是「API 与自训模型」之间的切换点，也是论文消融实验的开关，不另设配置项。测试环境没有 Key，自动走原路径，现有 56 项测试不受影响。
- **日志写在哪**：`logs/decisions.jsonl` 写在工作区的 `logs/` 下，与 `signals.jsonl` 同处。日志函数需要 `root`，所以 `decideWithOpenAI` 的第三个参数接收 `{ root, purpose }`。
- **Key 放在哪**：`OPENAI_API_KEY` 写进 `.env`，`npm start` 已经通过 `--env-file-if-exists=.env` 读取。不得提交 `.env`。

### 验收

1. 配置 Key 后，用一个 `predicate` 问题真实调用一次，`logs/decisions.jsonl` 新增一行，内容包含概率和 token 数。
2. 去掉 Key 后，`defaultDecide` 为 `null`。
3. 测试全部通过。

### Commit

`feat(decide): add decisions API adapter with call log`

---

## 二、Phase 2：反馈信号分类

### 现状

`captureSignal`（`src/signals.mjs:77`）对每次同会话追问都调用一次生成模型，既分类（推进、澄清、反驳、无关），又抽取别名、下一步需求和用户声称的事实。

### 改动

`captureSignal` 增加参数 `decide = defaultDecide`：

1. **分类**：用 `decide` 发一个 `choice` 问题 `type`，四个选项的 description 直接取自现有 `CLASSIFY_SYSTEM_PROMPT` 里四类的定义；`input` 为现有 `payload` 的 JSON。
2. **无关类直接结束**：结果为 `NEUTRAL` 时不再调用生成模型，`hindsight_hint`、`alias`、`next_hop`、`claimed_fact` 都为 `null`。
3. **其余三类**：照旧调用 `complete(CLASSIFY_SYSTEM_PROMPT, …)` 抽取字段，但 `type` 以决策模型的结果为准。
4. **新字段**：signal 增加 `type_probs`（四类概率）。`tokens` 记两次调用的合计。
5. **透传**：`web/engine.mjs` 的 `classifyTurn` 和 `src/cli.mjs` 调用 `captureSignal` 时不用改，因为默认值已经生效。

**不做**：不用概率去拦截低置信信号。概率只记录下来，供报告和论文使用，因为现在还没有数据支持定多高的阈值。

### 实测须知

`.runtime/web` 现有 9 条信号，其中 8 条是澄清、1 条是无关。所以在演示数据上，**省 token 的主要来源是无关类跳过生成**，比例不大，实测多少就报多少，不要夸大。真实使用中换话题等无关追问会更多。

### 验收

真实模型，同会话里依次构造四种追问：
- 换一个无关话题
- 说出团队黑话
- 反驳上一轮答案里的数字
- 问下一步怎么办

检查以下几点：
1. 四类判定都正确。
2. 无关类只有一次决策调用，没有生成调用。
3. 每条信号都带 `type_probs`。
4. 夜间睡眠周期照常聚合这些信号。
5. 记录改动前后单条信号的 token 和耗时，写进提交说明。

### Commit

`feat(signals): classify feedback with decision model`

---

## 三、Phase 3：新旧答案比对

### 现状

`compareAnswers`（`src/ci.mjs:296`）调用一次生成模型，判断每对新旧答案的实质结论是否改变，并各写一句总结。

### 改动

`reviewKnowledgePR` 增加参数 `decide = defaultDecide`，传给 `compareAnswers`：

1. **一次请求判断全部**：`input` 为全部答案对的 JSON（字段同现有 `payload`）；每对一个 `predicate` 问题，`name` 用该题 `id`，`instructions` 为「Item <id>: the substantive conclusion, numeric value, eligibility, condition, or resolution changed between old_answer and new_answer」。
2. **判定**：概率 ≥ 0.5 记为已改变。返回结构保持 `byId: Map<id, { changed, summary, probability }>`。
3. **只给改变的写总结**：仅对已改变的子集调用现有 `COMPARE_SYSTEM_PROMPT` 生成总结；未改变的总结固定为 `'Substantive answer preserved after re-check'`，与现有回退文案一致。
4. `decide` 为 `null` 时完全走原路径。

### 验收

找一个改了数字的知识 PR（例如把签到规则里的金币数改掉），在 `4173` 隔离环境发布：
1. 结论更新的题数与改动前一致，抽屉里显示的总结正常。
2. 措辞改了但结论没变的题，判为未改变。
3. 记录改动前后比对阶段的 token 和耗时，写进提交说明。

### Commit

`feat(ci): judge answer drift with decision model`

---

## 四、Phase 4：规则随文档失效（创新 1）

### 问题与依据

知识 PR 合入后，`markStaleCiCases`（`src/sleep.mjs:70`）只把 CI 题标成过期；依据旧文档学到的 `playbook` 规则和 `aliases` 别名仍会注入每次回答。

血缘链现成：规则的 `evidence_signal_ids` 指向信号，信号的 `prev_trace_id` 和 `next_trace_id` 指向回答，回答的 `citations` 就是当时依据的文档 ID。

### 改动

1. **`markProbation(store, { report, mergeCommit, asOf })`**（`src/sleep.mjs`，紧挨 `markStaleCiCases`）：
   - **受影响文档**：本次修改或删除的文档 ID，加上被替代的文档 ID。被替代的文档复用 `markStaleCiCases` 里的 `supersededFor`，把它提到两个函数共用。
   - **找规则**：对每条 playbook 规则和每个别名，顺着 `evidence_signal_ids → signals → traces.citations` 找；只要与受影响文档有交集，就写入 `probation: mergeCommit`。
   - **提交**：写回 `harness/` 后单独提交 `Probation N harness rule(s) after <branch>`，返回 `probationRules: [{ id | alias, bucket, kind, trigger | canonical }]`。
   - 在 `recordKnowledgeRelease` 中与 `markStaleCiCases` 并列调用，并把结果加进返回值。
2. **停用**：`readScopedHarness`（`src/store.mjs:478`）过滤掉带 `probation` 的规则和别名，这些条目当场不再影响回答。
3. **重新学习或删除**：
   - 夜间反思 Prompt（`REFLECT_CURATE_SYSTEM_PROMPT`）加一句：`Rules or aliases marked "probation" were learned from records that have since changed; PATCH them only with fresh evidence, otherwise PRUNE them.`
   - `applyHarnessPatch` 执行 PATCH 时、或对同名别名重新 ADD 时，删除 `probation` 字段。
   - 没有新信号的桶，规则保持停用。默认就是安全的状态，不需要额外处理。
4. **撤销**：`revertCommitWithLedger` 里仿照 `restoreStaleCiCases` 加 `restoreProbation`，撤销该知识变更时恢复这些规则，并返回 `restoredProbationIds`。
5. **界面**：`ChangeAudit`（`web/client/inspector/GitCiPane.jsx:613`）在影响指标里加一项「策略规则停用 N 条」；N > 0 时在下方列出每条规则的类型和触发条件，样式沿用现有 `vb-ci-table`。数据来自 `knowledgeArtifact` 展开的 ledger，无需改接口。

### 验收

用你举的例子造数据：两个成员问灰名单阈值后都追问人工申诉，夜间进化学到一条「答完阈值附带人工申诉」的规则；然后发布一份新文档，内容是取消人工申诉、改为全自动解封，并替代旧文档。

1. 发布后抽屉显示「策略规则停用 1 条」，并列出这条规则。
2. 再问灰名单阈值，回答不再附带人工申诉；`trace` 里生效的规则数减 1。
3. 撤销这次知识变更后，规则恢复生效。
4. 下一轮睡眠里，该桶有新信号时规则被重新学习或删除；没有新信号时保持停用。
5. 与本次文档无关的规则不受影响。
6. 追加 1 个测试用例：桩模型构造「规则 → 信号 → 引用 X 的回答」，删除 X 后断言规则进入观察态且不出现在 `readScopedHarness` 里。

### Commit

`feat(sleep): put harness rules on probation when their source docs change`

---

## 五、Phase 5：策略 CI 差分复用（创新 4）

### 依据

`reviewHarnessPR`（`src/ci.mjs:754`）会把整个题库在 PR 分支和主干各跑一遍。静态检查已经保证策略 PR 只改 `harness/` 文件（`src/ci.mjs:594`），两边的知识库完全相同。所以只要某道题看到的作用域策略相同，两边的答案在定义上就应该一样。

### 改动

1. **指纹**：`evaluateHarnessSuite` 为每道题算 `fingerprint = sha256(JSON.stringify({ case: c, harness: store.readScopedHarness({ project: c.project, role: c.role }) }))`。`readScopedHarness` 已按桶裁剪，并包含全局检索参数。
2. **复用**：先跑 PR 分支（现有顺序），得到 `Map<fingerprint, result>`；切回主干后，指纹相同的题直接复用 PR 分支的结果，不调用 `ask`，也不进裁判。只有指纹变了的题才实际重跑。
3. **账目**：复用题的 `askTokens` 仍计入主干，让 Token 倍率门禁的比较口径不变。`summary` 增加 `reused_case_ids` 和 `saved_tokens`（复用题的 ask token 之和）。
4. **界面**：`ChangeAudit` 的策略指标加一项「差分复用 N 题 · 省 X token」。

**不做**：跨次运行的持久缓存。模型、Prompt 或代码一改就得做缓存失效，复杂度不值得。单次运行内复用已经能省掉主干那一遍里与本次无关的部分。

### 验收

1. 一个只改 `星火增长::team` 规则的策略 PR：其他桶的题全部复用，本桶的题两边都跑；门禁结论与改动前一致。
2. 一个改全局检索参数（`global::team`）的 PR：没有复用，全部重跑。
3. 记录两种情况的 `saved_tokens` 和耗时，写进提交说明。
4. 追加 1 个测试用例：两桶题库，只改一桶规则，断言另一桶的题全部出现在 `reused_case_ids` 中，而且 `ask` 桩没有被调用。

### Commit

`perf(ci): reuse unaffected harness CI cases by scoped fingerprint`

---

## 六、Phase 6：夜间召回自测（创新 3）

### 设计

睡眠周期对最近变更的文档自动出题、自己作答，用「原文有没有被引用」做客观判定。没通过的题就是检索盲区，自动加入 CI 题库。等下一个策略 PR 修好它们时，会计为净修复用例，形成闭环。

- **判定只看检索和引用**，不评判回答内容，也就不需要裁判模型。
- **题目质量由代码确定性校验**：出题时要求附上原文摘录 `evidence`，代码检查它确实是原文的子串（忽略空白差异），对不上的题直接丢弃。这样能防止模型出原文答不了的题、制造假盲区。

### 改动

1. **`selfTestDocs(store, { docs, asOf, complete })`**（`src/sleep.mjs`）：
   - **出题**：每篇文档调用一次 `complete(SELF_TEST_PROMPT, doc)`，出 3 道题。风格分别为：口语化改写、省略前提、问文末细节。
   - **返回格式**：`{"questions":[{"style":"colloquial|omitted_premise|tail_detail","question":"…","evidence":"<verbatim span>"}]}`。
   - **作答**：每题调用 `ask(store, { question, project: doc.project, role: doc.role, asOf: max(asOf, doc.valid_from), record: false, complete })`。
   - **记录**：每题记 `recalled`（`retrieved_doc_ids` 包含该文档）、`cited`（`citations` 包含该文档）和 token，写入 `logs/self-tests.jsonl`。
2. **选哪些文档**：`sleep-state.json` 增加 `self_test_head`。每轮取 `self_test_head..main` 之间改过的 `kb/` 文档，只要正式版（`approved`），且在 `scope` 范围内（有 `scope` 时）。按最近变更排序取前 3 篇，跑完把 `self_test_head` 更新为当前主干。首次运行没有 head 时从首个提交算起，同样只取最近 3 篇。
3. **接入**：`runSleepCycle` 在 Stage 2 之前调用。未引用该文档的题转成 CI 题：`{ origin: 'self_test', project, role, as_of, question, expected_state: 'RESOLVED', must_cite: [doc.id], expected_answer: evidence, evidence_signal_ids: [] }`，作为 `extraCases` 传给 `planVerifierCases` 的 `pushCase`，复用其去重逻辑，和 Verifier 用例一起提交。
4. **界面**：`verifierArtifact` 增加 `selfTest: { tested, cited, recalled }`。Verifier 抽屉加一行「夜间自测 tested 题 · 引用命中 cited · 召回 recalled」。新增的自测题出现在现有用例表中，`origin` 显示为 `self_test`。

**成本**：每篇文档 1 次出题加 3 次作答，每轮最多 3 篇。上限写成代码常量，不进 `retrieval.json`。

### 验收

1. 发布一份新文档，并刻意把关键细节写在文末，然后在 `4173` 隔离环境运行一次夜间进化：
   - 抽屉显示自测 3 题。
   - `logs/self-tests.jsonl` 中每题都有 `evidence`，并且都是原文子串。
2. 未引用该文档的题出现在新增 CI 用例里。
3. 再运行一次夜间进化，没有新文档，不再出题。
4. 带 `scope` 运行时，只测该作用域的文档。
5. 记录每轮自测的 token 和耗时，写进提交说明。

### Commit

`feat(sleep): self-test recall of newly changed docs during sleep`

---

## 七、全部完成后

- 更新 `4173`，保留现有工作区和会话数据。
- 给主人一份人工验收脚本，按 Phase 4 → 6 → 5 → 2/3 的顺序在界面上走一遍。它也是演示给评委看的顺序。
- 各 Phase 提交说明里的 token 和耗时数据汇总成一张表，供报告引用。报告本身是否修改由主人另定，不在本次范围。

## 八、不在本次范围

- 决策模型的其余接入点：知识影响排序、策略门禁评分、追问前判断、白天是否展开全文。
- 规则「毕业」进原文（创新 2）、红队攻防、跨次 CI 持久缓存、自训决策模型。以上写进报告第四章，作为演进规划。
