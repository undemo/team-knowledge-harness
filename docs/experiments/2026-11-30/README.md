# 多项目团队知识问答基线

主基准采用 Onyx 的 **EnterpriseRAG-Bench**。同一虚构公司的项目讨论、会议、工单和文档混在同一个候选库里，适合检验“能否找到正确项目的证据”“能否找全矛盾材料”“缺证据时会怎么答”。全部数据为英文。原始数据只有一个 test 快照，项目题的检索成绩无法证明权限隔离、规则时效或反馈更新有效。

[数据与版本](https://huggingface.co/datasets/onyx-dot-app/EnterpriseRAG-Bench/tree/69916e31c68aa5963c00248fd7f0bc12d04fd235) · [论文](https://arxiv.org/abs/2605.05253) · [作者评测方法](https://github.com/onyx-dot-app/EnterpriseRAG-Bench/blob/main/quickstart.md)

## 在本机复跑

在项目目录运行。环境为 Apple Silicon、Node.js 24，使用内置 SQLite FTS5，DuckDB 负责读取 Parquet。下载脚本固定了数据、模型和工具版本。已建好的索引会直接复用。

```sh
./baseline/setup.sh
node baseline/sqlite-bm25.mjs
node baseline/sqlite-bm25.mjs "What are the default size limits for multipart uploads?"
```

检索时仅使用用户问题，取语料中出现文档数最少的 6 个不同词，以 OR 匹配后按 BM25 排序。标题权重为正文的两倍。系统在完整语料中检索，题型、来源标签、参考答案和目标文档 ID 只用于抽样与评估。检索结果保存到 `results/retrieval.jsonl`，包含前十条证据的原始 ID、平台、标题和片段。更换数据或分词器后需移走旧的 `data/search.sqlite` 并重建。

## 本地问答对照

在一个终端启动服务，在另一个终端运行问答。模型为 Qwen2.5-1.5B-Instruct Q4_K_M，推理引擎为 llama.cpp b12855。两组使用相同模型、问题、系统提示、贪心解码和输出上限，RAG 组多提供前 5 条检索片段。回答中的 [1] 到 [5] 对应同一行 evidence 中的条目。

```sh
.tools/llama-b12855/llama-server -m models/qwen.gguf --alias qwen-baseline --host 127.0.0.1 --port 18765 -c 4096 -np 1
```

```sh
node baseline/qa.mjs
```

每次从基础、项目、冲突和缺证据四类中，按 question_id 取前两题。共 8 对回答供逐题回归。记录位于 `results/qa.jsonl`，包含两组原始输出、停止原因、检索证据和参考答案。这个小样本适合查错；用它选择提示或参数后，再用未参与开发的题评估问答质量。[模型发布页](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF)

## 指标与后续实验

Recall@10 是每题前十个结果覆盖其标注文档的比例，先逐题计算，再等权平均。Hit@10 是至少找回一个标注文档的题目占比。两项均仅统计有文档标注的题；高层总结及缺证据题仍执行检索。作者的问答总分还需要裁判评估答案正确性和完整性，本地检索指标与之分开报告。

赛题后续最值得补的是同一项目规则变更的回归用例。可选两份相似项目材料，依次加入草案、确认生效的规则和另一项目的干扰消息。每次重复询问同一问题，记录当前答案、引用版本及另一项目的回答是否被误改。把这些自建用例单列，可保留公开基准的可比性。

如需对所有 500 道题各运行两组问答，可执行 `node baseline/qa.mjs --all`，输出到 `results/qa-all.jsonl`。

数据校验发现 511,962 行中有 4 个文档 ID 各对应两条不同记录。索引保留原始记录，计算召回时，同一标注 ID 每题最多记一次。

## 首次实跑结果

| 题目范围 | 有文档标注的题数 | Recall@10 | Hit@10 |
| --- | ---: | ---: | ---: |
| 全部 | 470 | 47.53% | 52.77% |
| 项目相关 | 40 | 44.62% | 77.50% |
| 冲突信息 | 20 | 72.50% | 85.00% |

在 qst_0412 中，直接问答给出 100%，带检索的回答给出更新后的约 96% 和此前的约 89%，两项都与参考答案一致。qst_0481 展示了相反的情况：直接问答指出缺少账户名单，带检索的回答却把网段当作企业账户，并给出无依据的配额。qst_0341 的带检索回答触及 192 token 输出上限。这 8 对回答只用于诊断，未运行官方答案裁判。

## 复现论文表 6 的 OpenSearch BM25

作者脚本将标题、两个换行和正文拼成单个 `text` 字段，用 `standard` 分析器。输入完整问题，执行 `match` 查询，取前 10 篇文档。索引为 1 个主分片、0 个副本，写入批量为 500。作者脚本未显式设置 BM25 的 k1、b 或查询 operator，本次使用默认值 1.2、0.75、OR。这项实验只比对检索出来的文档 ID。

本地使用 OpenSearch 2.19.3，原文未给出服务端版本。原始字段取自前述固定版 Parquet，经本地 SQLite 原样读取，排序交给 OpenSearch。公开数据中有 4 对重复 ID，本次按 Parquet 顺序保留最后一条，作者按遍历源文件的顺序保留最后一条。作者公布的检索结果仅在检索完成后用来逐题核对。

在本机已有容器的情况下，执行下列命令。第一次建索引时给 Node 命令加上 `--index`。前置条件是已按上文生成 `data/search.sqlite`。

```sh
docker start erb-bm25-repro-684
curl -fsSL https://huggingface.co/spaces/onyx-dot-app/EnterpriseRAG-Bench-Leaderboard/resolve/866fc676c6eca73ccb88b72b026fd7e533f0a119/data/raw_data/answers_bm25.jsonl -o data/official-answers_bm25.jsonl
# 等待这个本地服务就绪后再运行检索
curl --retry 30 --retry-connrefused --retry-delay 2 -fsS http://127.0.0.1:19268/
node baseline/reproduce-bm25.mjs
docker stop erb-bm25-repro-684
```

首次部署可用以下命令创建容器（替代上面的 docker start）。

```sh
docker run -d --name erb-bm25-repro-684 -p 127.0.0.1:19268:9200 \
  -e discovery.type=single-node -e DISABLE_SECURITY_PLUGIN=true \
  -e DISABLE_INSTALL_DEMO_CONFIG=true -e OPENSEARCH_JAVA_OPTS='-Xms768m -Xmx768m' \
  opensearchproject/opensearch:2.19.3
```

[索引源码](https://github.com/onyx-dot-app/EnterpriseRAG-Bench/blob/d36685e273713975ee20299bbf1ab64165575b3c/src/scripts/answer_generation/index_document_bm25.py) · [查询源码](https://github.com/onyx-dot-app/EnterpriseRAG-Bench/blob/d36685e273713975ee20299bbf1ab64165575b3c/src/scripts/answer_generation/bm25_retrieval.py) · [作者公布的逐题输出](https://huggingface.co/spaces/onyx-dot-app/EnterpriseRAG-Bench-Leaderboard/blob/866fc676c6eca73ccb88b72b026fd7e533f0a119/data/raw_data/answers_bm25.jsonl)

本地独立检索 500 题，按 470 道有标注文档的题做宏平均，Recall@10 为 **68.40898345%**。逐题核对，470 道题的召回率全部与作者输出一致；500 题中有 498 题的前十文档集合一致，495 题的顺序也一致。集合有差异的两题为 qst_0065 和 qst_0119。汇总在 `results/opensearch-metrics.json`，逐题文档 ID 在 `results/opensearch-bm25.jsonl`。后续检索实验以本节配置为对照。

## 本轮归档

复跑产生的文件写入项目根目录下的 `results/`。本轮快照保存在本记录旁边，便于用新实验逐题对照。

| 实验 | 汇总 | 逐题输出 |
| --- | --- | --- |
| SQLite 检索 | [指标](artifacts/metrics.json) | [500 题检索记录](artifacts/retrieval.jsonl) |
| 本地 Qwen 对照 | 8 题 × 2 种条件 | [16 条回答和上下文](artifacts/qa.jsonl) |
| OpenSearch 论文复现 | [指标及引擎版本](artifacts/opensearch-metrics.json) | [500 题与作者结果的比对](artifacts/opensearch-bm25.jsonl) |
