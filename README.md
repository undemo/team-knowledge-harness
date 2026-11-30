# Team Knowledge Harness

面向多项目团队的知识问答研究原型。当前已完成 EnterpriseRAG-Bench 检索基线和小规模问答对照。后续实验以 OpenSearch BM25 为参照，在固定数据和评分口径下验证项目范围、知识版本和证据约束对回答的影响。

| 入口 | 内容 |
| --- | --- |
| [baseline/](baseline/) | 数据准备、SQLite 检索、本地问答、OpenSearch 复现 |
| [实验记录与复跑步骤](docs/experiments/2026-11-30/) | 数据版本、参数、命令、已知限制与逐题结果 |
| [架构设计](docs/architecture.md) | 已实现的实验链路、原型模块边界和下一阶段验收方式 |

正式检索基线在完整 500 题上运行，其中 470 题有文档标注，宏平均 Recall@10 为 **68.409%**。本地生成缓存位于 `data/`、`models/`、`.tools/` 和 `results/`。运行命令时以仓库根目录为工作目录。

## Agent 入口

项目中的 agent loop 统一使用 Pi Agent Core。需要 Node.js 22.19 或以上版本。在仓库根目录执行 `npm ci`，将项目推理密钥设为环境变量 `OPENROUTER_API_KEY`，也可以放在本地 `.env` 中。

```sh
npm run agent -- "你的问题"
```

默认模型为 `deepseek/deepseek-v4.1-flash-1017`，固定走 OpenRouter 的 `pearl-research/fp8`。命令行每次启动一个新会话。业务代码从 [agent/index.mjs](agent/index.mjs) 导入 `createAgent({ systemPrompt, tools })`，在同一个实例上调用 `await agent.prompt(...)` 即可保留多轮上下文；工具调用和续答由 Pi 驱动。
