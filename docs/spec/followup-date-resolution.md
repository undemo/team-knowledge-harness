# 知序：追问日期解析回退修复 Spec

- **仓库与分支**：`/Users/shiyunqi/Desktop/大生意`，分支 `codex/evo-harness-frontend`，基线 `078c4ae`
- **工作树约定**：4 份既有未追踪 `docs/` 文件保持原样，不暂存、不提交
- **现象**：同一会话中先问「现在的签到激励是什么？」，再问「那元旦之后呢」，系统仍按 12 月 3 日检索，并错误回答元旦后继续执行旧规则

---

## 一、根因（有证据）

执行者留存的模型原始输出在 `.runtime/answer-readability/diagnostics/`，两版的改写结果都是：

```json
{"question":"星火增长的签到激励在元旦之后是什么？","date":null,"date_expression":"元旦之后","relation":"after"}
```

模型认出了「元旦」这个表达，也认出了「之后」的方向，唯独没把它换算成日期。`followupDate`（`src/awake.mjs:735`）拿不到日期时，会**静默沿用上一轮日期**，于是按 12 月 3 日检索，答错了。

**为什么没换算**：对比 `git log -L711,711:src/awake.mjs`，`e3d7ac8` 重写追问提示词时出现了两处退化：

| `92f9821`（当时实测通过） | `e3d7ac8`（现行） |
| --- | --- |
| `Infer the year of yearless dates or holidays from the wording and these anchors.` | **这句被删了** |
| `Use date:null if … it depends on an unknown business event.` | `Return date:null … when timing depends on a business event in the documents.` |

结果是，模型既不再被告知节日要推算年份，又被告知「取决于文档里的业务事件时给 null」。文档里恰好有「跨年活动」，模型就把元旦当成了业务事件。

回放验证（`jan-02-replay.json`）：只把改写结果的日期补成 `2027-01-01`，两版都按 1 月 2 日检索，排第一的就是跨年签到规则。所以检索和回答都没问题，问题只出在这一个字段。

## 二、方案

| 做法 | 结论 | 理由 |
| --- | --- | --- |
| 恢复被删的节日与年份推算指令，并收紧 null 的条件 | **采纳** | 直接针对退化点，只改一行提示词 |
| 日期认不出时问用户，不再静默沿用上一轮日期 | **采纳**（你已同意） | 模型总有认不出的时候。问一句的代价远小于用错日期给出确定但错误的答案 |
| 代码里内置节日表（元旦、国庆……） | **不做** | 春节等农历节日照样要靠模型，节日表只能覆盖一部分，还会和提示词形成两套逻辑 |
| 改输出协议，或在日期解析之外再调一次模型 | **不做** | 没有必要 |

## 三、Phase 1：恢复节日推算，认不出日期时先问（唯一 Phase）

### 改动 1：提示词（`src/awake.mjs:711`，同一行内修改）

在 `Use requested_as_of as today.` 之后补回：

```
Resolve holidays and yearless dates (e.g. 元旦, 国庆, 12月31日) to their nearest upcoming occurrence from requested_as_of unless the wording points to a past one.
```

把末句改成：

```
Return date:null only when input has no temporal expression (keep this topic’s latest date) or the timing is defined solely by a business event such as launch or settlement.
```

### 改动 2：认不出日期时问（`followupDate` 与 `resolveFollowup`）

- **`followupDate`**：输入里找到了日期表达，却换算不出日期（`boundary` 不是合法日期）时，不再回退到 `latest.as_of`，而是返回 `{ unresolved: expression }`。找不到表达的分支不变，仍沿用话题日期，这是「没说日期就按上次日期」的正常语义。
- **`resolveFollowup`**：`date.unresolved` 存在时，不设置 `source`，只设置
  `resolution.clarification = 中文输入 ? 「${expression}」具体指哪一天？ : Which date does "${expression}" mean?`
  和 `resolution.choices = []`。
  后续流程沿用现有 `context_clarification` 的 CLARIFY 链路（`src/awake.mjs:926`），返回一轮澄清，不检索也不回答。用户回复日期（如「1 月 1 日」）后，它作为针对同一话题的日期追问，走现有改写流程。

预计净改动不超过 15 行，不新增文件。

### 验收

用 `4173` 隔离环境和真实模型，在同一会话里依次提问：

1. 「现在的签到激励是什么？」→「那元旦之后呢」：按 1 月 2 日检索，回答引用跨年签到规则（金币翻倍、刮刮卡已停发、1 月 5 日 23:59 回切常规 v2）。
2. 接着问「1 月 6 日呢」：回到常规 v2。
3. 「那国庆之后呢」：按 2027 年 10 月 2 日检索。验证的是年份推算，答什么以文档为准。
4. 用一个模型大概率认不出的表达（如「那下个大促之后呢」），或在单测里用桩模型返回 `date:null` 加非空 `date_expression`：系统回复「『…』具体指哪一天？」，不检索、不作答；再回复「1 月 2 日」，能接回签到话题并正确作答。
5. 不带日期的追问（如「那宝箱也翻倍吗」）：仍沿用上一轮日期，不触发提问。
6. 回放 `e3d7ac8` 里的同会话追问用例（刷新续问、换话题、「回到签到，1 月 6 日呢」）：全部不受影响。
7. `npm run build`、`npm test`（56 项）和 `git diff --check` 全部通过。现有单测里如果有断言「日期表达认不出时沿用上一轮日期」，按新语义改断言，不新增测试文件。

### Commit

`fix(awake): resolve holiday follow-ups and ask when a date is unclear`

提交后更新 `4173`，保留现有工作区和会话数据。
