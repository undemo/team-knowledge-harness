# 知序：回答引用角标降噪与分处编号 Spec

- **仓库与分支**：`/Users/shiyunqi/Desktop/大生意`，分支 `codex/evo-harness-frontend`，基线 `6e2b58a`
- **工作树约定**：4 份既有未追踪 `docs/` 文件保持原样，不暂存、不提交
- **设计参考**：前端优化总监的方案 A（静默微上标 `1·1`）
- **已定**：采用方案 A，保留「悬停段落时角标变亮」

---

## 一、问题

左栏一条回答里可能有 9 个一模一样的 `[1]`，每个都带边框和绿底。这带来三个问题：

- **读起来吵**：满屏角标打断正文。
- **分不清**：每个 `[1]` 其实定位到原文不同的段落，但看不出区别。
- **会孤立换行**：句尾的 `[1]` 和后面的标点常被单独挤到下一行。

## 二、设计

### 编号规则

- 某篇文档在回答里只被引用一次：显示 `1`。
- 被引用多次：按出现顺序显示 `1·1`、`1·2`、`1·3`……
- 圆点用中间点 `·`（U+00B7），不用 `.`，避免和正文里的 `v4.2` 这类版本号混淆。
- 不再显示方括号。

### 三种状态

| 状态 | 何时出现 | 样式 |
| --- | --- | --- |
| 静默 | 默认 | `10px` 上标，`var(--ink-faint)` 灰字，无边框、无底色 |
| 唤醒 | 鼠标停在角标所在的段落、列表项或表格行上 | `var(--sig-fact)` 绿字，`var(--sig-fact-bg)` 浅绿底，`150ms` 过渡 |
| 锁定 | 点开后，右栏正显示这一处的高亮 | `var(--sig-fact)` 实心绿底，`var(--bg-surface)` 字色 |

- **锁定只跟右栏走**：右栏关闭、换文档或点了别的角标，锁定自动转移或消失，不另存状态。
- **唤醒纯用 CSS 实现**：靠 `:hover` 选择器，不加 JS 事件监听。
- **颜色全部复用现有变量**：`--sig-fact`、`--sig-fact-bg`、`--ink-faint`、`--bg-surface`，深浅两套主题都已定义，不引入新颜色。

### 不换行

替换时在角标前后各插一个零宽连字符 U+2060（`⁠`），角标就会和前面的字、后面的标点粘在同一行。

---

## 三、Phase 1：角标编号、三态样式与不换行（唯一 Phase）

### 改动

| 文件 | 改动 |
| --- | --- |
| `web/client/stream/AnswerBlock.jsx` | 见下方 4 条 |
| `web/client/stream/ExecutionFeed.jsx` | 新增 `activeCite` 参数，原样传给历史回答的 `AnswerBlock`（流式中的回答不传） |
| `web/client/App.jsx` | 给 `ExecutionFeed` 传 `activeCite={selectedFile?.cite}` |
| `web/client/theme/verbose.css` | 重写 `.vb-cite-chip`，新增唤醒和锁定两条规则 |

`AnswerBlock.jsx` 的 4 处改动：

1. **编号**：`renderWithCitations` 先统计每个 docId 在正文中出现的次数（用同一个 `citationPattern` 做一次 `matchAll` 计数）。替换时，出现多次的文档显示为 `${num}·${第几次}`，只出现一次的显示为 `${num}`。链接文字直接用这个标签，按钮里去掉方括号。
2. **不换行**：替换结果改成 `⁠[标签](#cite:…)⁠`。
3. **锁定**：点击角标时，`selectCitation` 在选择对象上多带一个字段 `cite: \`${turn.id}:${quoteIndex}\``。按钮加 `aria-pressed={activeCite === 该键}`，CSS 用 `[aria-pressed='true']` 画锁定态，同时兼顾读屏。
4. **悬停提示**：`title` 改为 `${title} · 第 n 处`。

样式规则示意（数值以此为准）：

```css
.vb-cite-chip {
  margin: 0 1px; padding: 0 3px; border: 0; border-radius: 3px;
  background: transparent; color: var(--ink-faint);
  font: 600 10px/1.4 var(--font-mono); vertical-align: super;
  cursor: pointer; transition: color .15s, background-color .15s;
}
.vb-answer-prose :is(p, li, tr):hover .vb-cite-chip,
.vb-cite-chip:hover { color: var(--sig-fact); background: var(--sig-fact-bg); }
.vb-cite-chip[aria-pressed='true'] { color: var(--bg-surface); background: var(--sig-fact); }
```

删掉原规则里的 `height`、`border`、`display: inline-flex`、`.vb-cite-chip:hover { filter }`。

**不改的部分**：
- 底部文档胶囊（`[1] 文档名`）保持原样。
- 角标定位原文的逻辑（quote、`passage.js`）不动。
- 后端和提示词不动。
- 不加依赖、不加测试。

### 验收

用截图里那轮「广告法违禁词」回答（同一篇文档被引用 9 次），浅色、深色两种主题各截图一次：

1. 正文显示 `1·1` 到 `1·9`，没有方括号和边框，默认是浅灰小上标。
2. 只被引用一次的文档显示 `1`，不带后缀。
3. 鼠标移到某个表格行或列表项上，只有该行的角标变绿；移开后恢复灰色。
4. 点 `1·5`：右栏高亮对应原文，`1·5` 变成实心绿；再点 `1·2`，锁定转到 `1·2`；关闭右栏后，锁定消失。
5. 窄屏（390px）和表格单元格里，角标不会单独换行，也不会和后面的「。」分到两行。
6. 历史会话、流式输出中的回答、冲突卡片的「查看原文」都正常，流式中的角标没有锁定态。
7. 键盘 Tab 能聚焦到角标，回车能打开原文。
8. `npm run build`、`npm test`（56 项）和 `git diff --check` 全部通过。

### Commit

`style(web): quiet citation markers with per-passage numbering`

提交后更新 `4173`，保留现有工作区和会话数据。
