# Team Knowledge Harness

面向多项目团队的知识问答研究原型。当前已完成 EnterpriseRAG-Bench 检索基线和小规模问答对照。后续实验以 OpenSearch BM25 为参照，在固定数据和评分口径下验证项目范围、知识版本和证据约束对回答的影响。

| 入口 | 内容 |
| --- | --- |
| [baseline/](baseline/) | 数据准备、SQLite 检索、本地问答、OpenSearch 复现 |
| [实验记录与复跑步骤](docs/experiments/2026-11-30/) | 数据版本、参数、命令、已知限制与逐题结果 |
| [架构设计](docs/architecture.md) | 已实现的实验链路、原型模块边界和下一阶段验收方式 |

正式检索基线在完整 500 题上运行，其中 470 题有文档标注，宏平均 Recall@10 为 **68.409%**。本地生成缓存位于 `data/`、`models/`、`.tools/` 和 `results/`。运行命令时以仓库根目录为工作目录。
