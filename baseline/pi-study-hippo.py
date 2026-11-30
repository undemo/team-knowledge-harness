"""Run the upstream HippoRAG 2 index and retriever on the shared evidence pool."""
import json
import subprocess
import time
from string import Template
from pathlib import Path

from hipporag import HippoRAG
from hipporag.utils.config_utils import BaseConfig

out = Path("docs/experiments/pi-bm25/artifacts")
docs = json.loads((out / "corpus.json").read_text())
sample = set(json.loads((out / "sample.json").read_text()))
questions = json.loads(subprocess.check_output([
    ".tools/duckdb", "-json", "-c",
    "SELECT question_id, question FROM 'data/questions.parquet' ORDER BY question_id",
]))
passages = [f"{doc['title']}\n{doc['body']}\nSource ID: {doc['id']}" for doc in docs]
indices = {passage: i for i, passage in enumerate(passages)}
assert len(indices) == len(passages)
api = "https://openrouter.ai/api/v1"
config = BaseConfig(
    save_dir="results/pi-study-deepseek/hipporag-index",
    llm_name="deepseek/deepseek-v4.1-flash-1017",
    llm_base_url=api, llm_api_key_env="OPENROUTER_API_KEY",
    embedding_model_name="baai/bge-m3",
    embedding_base_url=api, embedding_api_key_env="OPENROUTER_API_KEY",
    response_format={"type": "json_object"}, embedding_provider="openai", embedding_batch_size=24, openie_max_workers=10,
)
with HippoRAG(global_config=config) as rag:
    rag.extraction_llm.llm_config.generate_params["extra_body"] = {
        "provider": {"only": ["pearl-research/fp8"], "allow_fallbacks": False},
        "reasoning": {"effort": "none"},
    }
    prompts = rag.openie.prompt_template_manager.templates
    for name, field in [("ner", "named_entities"), ("triple_extraction", "triples")]:
        system = prompts[name][0]["content"].template
        prompts[name][0]["content"] = Template(system + f'\nReturn one JSON object with the array under the exact key "{field}". Use at most 24 entries.')
    started = time.monotonic()
    rag.index(passages)
    index_seconds = time.monotonic() - started
    rankings = {}
    for q in questions:
        if q["question_id"] in sample:
            started = time.monotonic()
            result, = rag.retrieve([q["question"]], num_to_retrieve=10)
            rankings[q["question_id"]] = {
                "ranking": [indices[p] for p in result.docs],
                "seconds": time.monotonic() - started,
                "scores": result.doc_scores.tolist(),
                "seeds": [list(seed) for seed in result.graph_seeds or []],
            }
    output = {"index_run_seconds": index_seconds, "rankings": rankings}
    (out / "hipporag.json").write_text(json.dumps(output, indent=2, default=lambda value: value.item()) + "\n")
