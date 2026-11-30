#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data models .tools results
dataset=https://huggingface.co/datasets/onyx-dot-app/EnterpriseRAG-Bench/resolve/69916e31c68aa5963c00248fd7f0bc12d04fd235/data
model=https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9
fetch() {
  if [[ ! -f "$2" ]]; then
    curl -fLsS --retry 3 "$1" -o "$2.part"
    mv "$2.part" "$2"
  fi
}
fetch "$dataset/questions/test.parquet" data/questions.parquet
fetch "$dataset/documents/test.parquet" data/documents.parquet
fetch "$model/qwen2.5-1.5b-instruct-q4_k_m.gguf" models/qwen.gguf
LC_ALL=C shasum -a 256 -c <<'HASHES'
e25066f4eff3843dd0f3df0d1348113471e072e75007ffe390a0aa83f2a80af2  data/questions.parquet
6b0747bf160af9427b12101537d53056ac592ada9831c1a98ae01fa50a8d2a9f  data/documents.parquet
6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e  models/qwen.gguf
HASHES
if [[ ! -x .tools/duckdb ]]; then
  fetch https://install.duckdb.org/v1.4.3/duckdb_cli-osx-universal.zip .tools/duckdb.zip
  unzip -o .tools/duckdb.zip -d .tools
fi
if [[ ! -x .tools/llama-b12855/llama-server ]]; then
  fetch https://github.com/ggml-org/llama.cpp/releases/download/b12855/llama-b12855-bin-macos-arm64.tar.gz .tools/llama.tar.gz
  tar -xzf .tools/llama.tar.gz -C .tools
fi
