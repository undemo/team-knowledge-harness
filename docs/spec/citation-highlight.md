# 知序：引用角标定位原文段落并以马克笔标出 Spec

- **仓库与分支**：`/Users/shiyunqi/Desktop/大生意`，分支 `codex/evo-harness-frontend`，基线 `f60d718`
- **工作树约定**：4 份既有未追踪 `docs/` 文件保持原样，不暂存、不提交
- **需求**：点回答里的绿色角标 `[n]` 时，右栏文档自动滚到该句所依据的原文段落，并用马克笔底色标出

---

## 一、对创意天才方案的评估

| 建议 | 结论 | 理由 |
| --- | --- | --- |
| 方案 1：前端取角标所在句，与文档各段做文本相似度对齐 | **采纳** | 零 Token、零延迟、不改 Prompt 和评测基线，历史会话也能用 |
| 方案 2：后端给段落编号 `[doc#p4]` | **暂缓** | 要改核心 Prompt、引用解析和前后端契约，需重跑回归。等方案 1 在真实问答里出现明显误标再做 |
| 方案 3：模型输出原文摘录 | **不做** | 输出 Token 增加，首字和整轮变慢，冲击 Token 预算门禁 |
| 用 CSS Custom Highlight API 画高亮 | **采纳** | 不改 ReactMarkdown 产出的 DOM，不影响复制和重渲染 |
| 「段落底色 + 句内关键词笔触」双层高亮 | **只做一层** | 一层马克笔已经足够突出；第二层要另做关键词抽取，收益小 |
| 段落左侧色条、0.9s 渐亮脉冲 | **不做** | `::highlight()` 只支持底色、字色和下划线，做色条就得改 DOM，与上一条冲突 |
| 点底部文档胶囊时标出全部引用处，加 `1/2 ↑↓` 切换器 | **不做** | 新增一套导航状态。底部胶囊保持现状（打开文档顶部） |
| 左侧被点角标加亮 | **不做** | 右栏已有高亮，配对关系清楚 |
| 长文给末尾拍板段加权 | **不做** | 没有实证，属于猜测性调参 |
| 「准确率 85%–92%」「半天、150–220 行」 | **不作为依据** | 没有测量来源。以下方验收用例为准；预估改动约 80 行，不含 CSS |

另外，代码里已经有一半现成：`DepthStrip` 点开文档时会传 `terms`，`RepoTreePane` 的 `findTextMatch` 用它滚到第一个命中处（`web/client/inspector/RepoTreePane.jsx:19`、`:166`）。本次沿用这条「选择对象带定位线索 → 右栏布局后滚动」的链路，只在选择对象上多带一个 `quote` 字段，不新增状态和组件。

---

## 二、设计

### 数据流

```
AnswerBlock 渲染角标时算出该角标所在句 quote
  → onSelectDoc({ docId, ref, asOf, tail, title, quote })      // 现有对象多一个字段
  → App.handleSelectDocFromStream 原样透传（无需改动）
  → RepoTreePane 布局后：locatePassage(fileText, quote) → Range
       命中：居中滚动 + CSS.highlights.set('zx-cite', new Highlight(range))
       未命中：回到现有行为（terms / tail / 顶部）
```

### 1. 取角标所在句（`AnswerBlock.jsx` 的 `renderWithCitations`）

现在的正则替换已经逐个拿到角标在 `answerText` 中的位置。替换时顺手截取所在句，把句子放进数组，用序号写进链接：`#cite:<docId>:<k>`。

句子取法：取角标之前的文本，去掉其他角标 `[doc-id]` 和 Markdown 标记（`**`、`` ` ``），去掉末尾标点，再取最后一个 `。！？；\n` 之后的部分。这样可以覆盖「……生效[a]。」「……生效。[a]」和「……生效[a][b]」三种写法，后两种情况里每个角标拿到同一句。

`a` 组件解析出 `k` 后，`onSelectCitation(docId, quotes[k])`；`selectCitation(docId, quote)` 把 `quote` 并入现有对象。底部胶囊和冲突卡片调用时不传 `quote`，行为不变。

### 2. 段落定位（新文件 `web/client/lib/passage.js`，约 40 行）

导出一个函数 `locatePassage(root, quote)`，返回 `Range` 或 `null`：

- **候选单元**：
  - 渲染模式：`root.querySelectorAll('p, li, tr, blockquote, h1, h2, h3')`，每个元素用 `range.selectNodeContents(el)`。
  - 源码模式（`<pre>` 只有一个文本节点）：按 `\n` 切行，每行用文本偏移建 `Range`。
  - 两种模式都整理成 `{ text, range }` 列表，后面共用一个打分。
- **打分**：文本先做 `NFKC`，转小写，去空白和标点，再切中文 2-gram 和英文、数字词。得分为 quote 的 gram 被该单元覆盖的比例；数字类 gram（如 `2小时`、`5台`、`80ms`）计 3 倍权重，因为规章类文档主要靠数字区分段落。
- **取舍**：取最高分单元，分数相同时取文档中靠前的。最高分低于 `0.35` 时返回 `null`，宁可不标也不标错。阈值用验收用例校准，写成文件内常量。

### 3. 滚动与高亮（`RepoTreePane.jsx` 现有 `useLayoutEffect`）

- 在现有 `terms` 分支前加一个分支：有 `selectedFile.quote` 时调用 `locatePassage(fileText.current, quote)`。
- 命中：把目标滚到抽屉正中（`body.scrollTop += rect.top - bodyRect.top - (body.clientHeight - rect.height) / 2`），并设置高亮 `CSS.highlights.set('zx-cite', new Highlight(range))`。
- effect 的清理函数执行 `CSS.highlights?.delete('zx-cite')`。切换文档、切换渲染或源码模式、关闭抽屉时都会自动清掉，因为 effect 依赖里已有 `selectedFile`、`showSource` 和 `fileContent`。
- 浏览器不支持 `CSS.highlights` 时只滚动不高亮，用 `?.` 处理，不加额外的兼容逻辑。

### 4. 样式（`web/client/theme/verbose.css`）

```css
::highlight(zx-cite) { background-color: var(--sig-fact-border); }
```

复用角标已经在用的 `--sig-fact-border`，深浅主题各已定义（深色 `rgba(52,211,153,.32)`，浅色 `rgba(5,150,105,.28)`）。马克笔与左侧角标同色，不引入新颜色。

---

## 三、Phase 1：角标定位与马克笔高亮（唯一 Phase）

### 改动

| 文件 | 改动 |
| --- | --- |
| `web/client/stream/AnswerBlock.jsx` | `renderWithCitations` 生成 quotes 并写入链接序号；`selectCitation` 增加可选 `quote` 参数 |
| `web/client/lib/passage.js` | 新增 `locatePassage` |
| `web/client/inspector/RepoTreePane.jsx` | `useLayoutEffect` 增加 quote 分支、居中滚动、设置和清理高亮 |
| `web/client/theme/verbose.css` | 一条 `::highlight(zx-cite)` 规则 |

不改后端、Prompt、接口，不加依赖，不加测试文件。

### 验收标准

用星火增长样例库，问一个会同时引用《邀请码防薅羊毛风控规范》两处内容的问题（截图里那轮即可）：

1. 点第 2 句的 `[2]`：右栏滚到「1. 适用范围与协同边界」正文，该段带绿色马克笔底色。
2. 点第 3 句的 `[2]`：右栏滚到「4. 误杀申诉与策略回溯」第 1 条（实名认证 + 本机扫码活体核验、2 小时内处理），只有这一条高亮。
3. 引用表格内容的句子（如风险分区间）：高亮落在对应表格行。
4. 切到「源码」：高亮和居中落在对应源码行；切回渲染模式后仍正确。
5. 点底部文档胶囊或冲突卡片「查看原文」：行为与现在一致，没有高亮。
6. 切换到另一篇文档或关闭抽屉后，旧高亮消失。
7. 浅色、深色主题下马克笔都清晰可读，文字对比度不受影响。
8. 打开一条历史会话，点角标同样生效。
9. 找一个对齐不上的句子（如纯概括性的句子）：不高亮，滚动行为与现在相同，不能标错段。
10. `npm run build`、`npm test`（56 项）和 `git diff --check` 全部通过。

验收 1–4 和 9 用于校准 `0.35` 阈值；若不得不改阈值，在提交说明里写明实际分数。

### Commit 节点

- 单个本地提交：`feat(web): highlight cited passage when opening a citation`
- 提交后更新 `4173`，保留现有工作区和会话数据。

---

## 四、留待以后（不在本次范围）

- 真实使用中若频繁出现「对齐不上或标错」，再做方案 2（段落编号引用），`locatePassage` 保留给历史会话兜底。
- 底部胶囊标出全部引用处并支持切换，等有明确需求再做。
