<p align="center">
  <img src="docs/assets/logo.svg" width="88" alt="知序 Logo">
</p>

<h1 align="center">知序 EvoHarness</h1>

<p align="center">
  <b>越用越懂团队的知识问答 Agent</b><br>
  回答带出处 · 权限不越界 · 规则改了能跟上 · 团队反馈自动沉淀
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Node.js-22.19%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22.19+">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19">
  <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite 8">
  <img src="https://img.shields.io/badge/SQLite-FTS5-003B57?logo=sqlite&logoColor=white" alt="SQLite FTS5">
  <img src="https://img.shields.io/badge/Git-versioned-F05032?logo=git&logoColor=white" alt="Git">
</p>

<p align="center">
  <a href="http://47.110.3.31:4173/"><b>🚀 在线体验</b></a> ·
  <a href="docs/知序产品介绍.pdf"><b>📄 产品介绍 PDF</b></a> ·
  <a href="#-快速开始"><b>⚡ 快速开始</b></a> ·
  <a href="#-部署到服务器"><b>🛠 部署</b></a>
</p>

<p align="center">
  <img src="docs/assets/hero.png" width="860" alt="知序工作台首页">
</p>

## 💡 知序是什么

团队里的规则散落在 PRD、周会纪要、群聊记录里，还会不断改版。知序把这些文档放进一个 Git 仓库，成员直接用自己的话提问：

- 系统只在**你有权限看、且在你选的日期有效**的文档里找答案；
- 回答里每条结论都有角标，点一下就跳到原文；
- 有人改了规则，系统会自动找出受影响的旧答案重新核对；
- 同事们常用的简称、总会追问的下一步手续，会在夜间被学成团队经验。

## ✨ 四大亮点

| | 亮点 | 一句话说明 | 实测效果 |
| :-: | --- | --- | --- |
| 🔒 | **权限与时效隔离** | 草案、其他项目、无权查看的文档在检索前就被排除，模型根本读不到 | 财务受限文档进入模型上下文：普通检索 5/5 次 → 知序 **0 次** |
| 📖 | **长文档按需展开** | 先看预览，只把真正需要的 1–2 篇展开全文 | 126 道题平均少用 **36.4%** Token |
| 🧪 | **知识变更自动回归** | 改一条规则，只重新核对受影响的旧答案 | 24 条历史问答只需复核 4 条，全部改对，**0 误改**，省 **62.5%** Token |
| 🌙 | **团队反馈夜间自进化** | 至少 2 位同事出现相同信号才学习，每次学习可单独回退 | 审批类问题从平均 **2 轮**降到 **1 轮**，4/4 个坏补丁被拦截 |

更多对比实验（11 种问答方案横评、双模型交叉评分等）见 [产品介绍 PDF](docs/知序产品介绍.pdf)。

## 🧱 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | React 19 · Vite 8 · Radix UI · lucide-react |
| 后端 | Node.js 22（原生 `node:sqlite`）· 同源 HTTP + SSE 流式推送 |
| 检索 | SQLite FTS5 全文检索 + 按需展开全文 |
| 版本管理 | Git：知识与回答策略双轨存储，每次变更走分支、回归、合入 |
| 模型 | [Pi Agent Core](https://www.npmjs.com/package/@earendil-works/pi-agent-core) 经 OpenRouter 调用 DeepSeek V4.1 Flash |

## ⚡ 快速开始

需要 **Node.js 22.19+** 和 **Git**。

```sh
git clone https://github.com/undemo/team-knowledge-harness.git
cd team-knowledge-harness
npm ci
echo "OPENROUTER_API_KEY=你的密钥" > .env
npm run dev
```

打开 <http://127.0.0.1:4173/>，示例工作区会自动播放「亮点导览」。可以先试试：

1. 点首页的演示场景，例如「从长篇周会纪要定位拍板结论」，看左栏一步步检索、展开、引用。
2. 在顶栏把成员从 `周宁 · team` 换成 `许安 · finance`，再问财务问题，看权限如何生效。
3. 在输入框下方切换日期，同一个问题会得到旧版、现行、待生效规则各自的答案。
4. 打开右栏「待审 PR」「进化与缺口」「版本与对照」，体验规则审批、团队学习和版本对比。

示例工作区内置 8 个并行项目、200 份 Markdown 文档，见 [web/sample-kb/](web/sample-kb/)。

## 🛠 部署到服务器

以一台 Linux 云服务器为例（在线体验即按此方式部署）。

**1. 安装依赖**：Node.js 22.19+、Git。

**2. 拉取代码并构建**

```sh
git clone https://github.com/undemo/team-knowledge-harness.git
cd team-knowledge-harness
npm ci
npm run build
echo "OPENROUTER_API_KEY=你的密钥" > .env
```

**3. 启动服务**。默认只监听本机，对外访问需设置 `HOST=0.0.0.0`。推荐用 [pm2](https://pm2.keymetrics.io/) 守护进程：

```sh
npm install -g pm2
HOST=0.0.0.0 PORT=4173 pm2 start npm --name zhixu -- start
pm2 save && pm2 startup   # 开机自启
```

**4. 放行端口**：在云服务器安全组中开放 TCP 4173，然后访问 `http://服务器IP:4173/`。

**更新版本**：

```sh
git pull && npm ci && npm run build && pm2 restart zhixu
```

| 环境变量 | 说明 | 默认值 |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | 模型调用密钥，只在服务端读取，写在 `.env` | 必填 |
| `HOST` | 监听地址 | `127.0.0.1` |
| `PORT` | 监听端口 | `4173` |
| `EVO_WEB_DATA` | 工作区数据目录（每个工作区一个独立 Git 仓库） | `.runtime/web/` |

> 公网部署时，每次提问都会消耗模型额度。建议在前面加一层 Nginx，并配置 HTTPS 或访问控制。

## 💻 命令行

不开网页，也可以在终端里跑完整流程：

```sh
npm run harness -- demo    # 一键演示：问答 → 反馈 → 夜间学习 → 回归 → 回退
npm test                   # 运行全部测试
```

<details>
<summary>全部命令</summary>

```sh
npm run harness -- init
npm run harness -- ingest --id alder-v1 --project Alder --rule-key seats --valid-from 2026-11-01 --body "Up to 18 seats."
npm run harness -- ask --user alice --project Alder "What is the partner launch seat limit?"
npm run harness -- feedback --user alice "How do I submit a VP sign-off request?"
npm run harness -- sleep
npm run harness -- revert <commit>
```

</details>

## 📁 目录结构

```
src/          核心引擎：问答、权限挂载、反馈分类、语义 CI、夜间学习
web/          Web 服务与 React 前端
web/sample-kb 示例知识库（8 个项目，200 份文档）
test/         测试
docs/         产品介绍 PDF 与图片
```

## 📄 许可证

[MIT](LICENSE)
