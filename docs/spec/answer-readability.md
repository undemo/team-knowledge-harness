# 知序：左栏回答排版可读性 Spec

- **仓库与分支**：`/Users/shiyunqi/Desktop/大生意`，分支 `codex/evo-harness-frontend`，基线 `3ae6924`
- **工作树约定**：4 份既有未追踪 `docs/` 文件保持原样，不暂存、不提交
- **需求**：原文档有表格、分条时，左栏回答也要分段、分条，必要时用表格，不要压成一大段

---

## 一、先看证据

我扫了 `.runtime/web` 里已存的回答，只统计超过 150 字的回答：

| 统计项 | 数量 |
| --- | --- |
| 超过 150 字的回答 | 26 |
| 其中带换行的 | 9 |
| 其中带列表的 | 6 |
| 其中带表格的 | 1 |

截图那条「广告法违禁词」回答是一整段：用 `①②③④` 和分号串起来，第一句还照抄了 `rule_key: ad_law_banned_wordlist` 和 `owner：…`。

由此得出三个结论：

1. **模型能在 JSON 字符串里正常输出换行、列表和表格**，所以 JSON 本身不是塌陷的原因。
2. **真正的原因是 Prompt 没给排版要求。** 系统提示词（`src/awake.mjs:212`）只写了 `Answer concisely`；同时 `formatDoc`（`src/awake.mjs:171`）把 `rule_key: … | owner: …` 拼在文档头，模型就把这些字段照抄进了正文。
3. **前端也少了样式。** `.vb-answer-prose` 只定义了 `p / ul / ol / code`，表格和引用块的样式写在右栏专用的 `.vb-file-prose` 上（`web/client/theme/verbose.css:1929-1953`）。所以模型就算输出了表格，左栏也画不出边框和内边距。

## 二、对创意天才方案的评估

| 方案 | 结论 | 理由 |
| --- | --- | --- |
| 1：Prompt 加排版规则，左栏补样式 | **采纳** | 证据指向的就是这两处，改动最小 |
| 2：改输出协议为「JSON 头 + `---` + 裸 Markdown」 | **不做** | 它要解决 JSON 转义导致塌陷，但已存回答里有 9 条带换行、1 条带表格，这个问题没有出现。改协议要动 Prompt、流式解码和解析三处，还要加回退分支，属于为没发生的问题加代码 |
| 3A：先给结论，再分条 | **采纳**，并入方案 1 的 Prompt | 一句话就能写进 Prompt |
| 3B：左栏只给摘要，完整内容去右栏看 | **不做** | 左栏回答会不完整，复制出去不能用，还可能影响评测里答案完整性的判定 |
| 4：前端把旧回答按 `①②③` 硬拆行 | **不做** | 靠猜测改写历史内容，变不出表格，只是一时观感 |
| 提取角标句时去掉表格的 `\|` | **不需要** | `passage.js` 打分时本来就会滤掉符号。真正要补的是列表前缀：`1. ` 里的数字会按 3 倍权重计分，造成干扰 |

## 三、Phase 1：左栏回答的表格和引用块样式（前端）

### 改动

| 文件 | 改动 |
| --- | --- |
| `web/client/theme/verbose.css` | 把 `.vb-file-prose` 上的 `blockquote`、`pre, table`、`table`、`:is(th, td)` 四条规则的选择器改到 `.vb-answer-prose` 上；再给 `th` 加一层 `var(--bg-elevated)` 底色，给 `table` 加 `border-collapse: collapse` 和上下 `8px` 外边距 |
| `web/client/stream/AnswerBlock.jsx` | 提取 quote 的链末尾加一步 `.replace(/^(?:[-*+]\|\d+\.)\s+/, '')`，去掉列表前缀 |

**为什么是搬样式，而不是复制一份**：右栏文档容器的 class 本来就是 `vb-answer-prose vb-file-prose`（`RepoTreePane.jsx:921`），把规则挂到 `.vb-answer-prose` 上，右栏照样生效，左栏回答和版本对照（`ComparePane.jsx:126`）也一起受益。标题样式留在 `.vb-file-prose` 上，因为 Phase 2 会禁止回答里出现标题。

### 验收

1. 打开已存的那条带表格的历史回答：表格有边框、内边距和表头底色，窄屏下可以横向滚动，不撑破左栏。
2. 右栏文档的表格和引用块与改动前一致，浅色、深色两种主题都截图比对。
3. 点列表项里的角标，仍能定位并高亮对应原文。
4. `npm run build`、`npm test`（56 项）、`git diff --check` 全部通过。

### Commit

`style(web): share table and blockquote prose styles with answers`

## 四、Phase 2：回答排版规则（Prompt）

### 改动

只改 `src/awake.mjs` 的 `buildSystemPrompt`：在 `Answer concisely…` 那一行之后插入一行（措辞可微调，意思不变）：

```
'Format "answer" as scannable Markdown: open with a one-sentence conclusion; when there are 3+ parallel rules, items or steps, use a list with a short **bold** lead-in per item; when the record itself compares items across the same attributes, use a compact Markdown table; separate paragraphs with blank lines; no headings. Place each inline citation right after the line or table cell it supports. Do not echo internal field labels such as rule_key: or owner: unless asked.',
```

- **保留 `concisely`**：既要求排版，又不鼓励写长，Token 预算不受冲击。
- **`formatDoc` 不改**：`rule_key` 供冲突判定使用，生效日期和负责人对用户有用。只需禁止原样复述字段名，不去删数据。
- **流式不改**：`decodeStreamingAnswer` 已经会解出 `\n`，ReactMarkdown 在流式过程中会逐步渲染列表和表格。

### 验收（真实模型，`4173` 隔离环境）

逐条记录改动前后的回答截图和输出 Token 数：

1. 「广告法违禁词清单有哪些」：先给一句结论，四类词分条或成表，正文不出现 `rule_key:` 或 `owner:`。
2. 「邀请码风控分级怎么处置」：四档分级以表格或分条输出，点任意一档的角标都能高亮到右栏对应表格行。
3. 一个简单事实题（如某规则的生效日期）：1–2 句直接回答，不硬套列表。
4. 一个 CONFLICT 题和一个 GAP 题：状态判定与改动前一致，冲突题仍并列两方口径。
5. 同会话追问（签到激励 → 元旦之后呢）：语境承接不受影响。
6. 输出 Token 与改动前相比的增减写进提交说明；第 1、2 题如果增加超过 30%，先回报再提交。
7. `npm run build`、`npm test`（56 项）、`git diff --check` 全部通过。

### Commit

`feat(awake): ask for scannable markdown answers`

两个 Phase 都完成后更新 `4173`，保留现有工作区和会话数据。

---

## 五、不在本次范围

- 历史回答不会重排，需要新排版的话重新提问即可。
- 如果 Phase 2 实测发现模型在 JSON 里输出表格时出现转义错误或解析失败，再单独评估方案 2，并附上失败样本。
