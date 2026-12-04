#!/usr/bin/env bash
# v2.0b: the whole run on one rented GPU box (RunPod / Lambda / Vast, any CUDA image with Python 3.10+).
#   BASE=Qwen/Qwen2.5-Coder-1.5B-Instruct bash ai/train/train.sh
# Leaves: ai/out/wren-coder (merged weights), ai/out/wren-coder-q4.gguf (for llama.cpp on the KVM), ai/out/metrics.json
set -euo pipefail
cd "$(dirname "$0")/../.."
BASE="${BASE:-Qwen/Qwen2.5-Coder-1.5B-Instruct}"
NAME="${NAME:-wren-coder}"
PER_SECTION="${PER_SECTION:-240}"; RANDOM_TREES="${RANDOM_TREES:-6000}"; EPOCHS="${EPOCHS:-2}"
# Laptop knobs (ai/train/laptop.sh sets them): 4-bit training, batch, accumulation, max tokens, transformers predict.
QLORA="${QLORA:-0}"; BATCH="${BATCH:-4}"; ACCUM="${ACCUM:-4}"; MAX_LEN="${MAX_LEN:-8192}"; PREDICT_HF="${PREDICT_HF:-0}"; REQS="${REQS:-ai/train/requirements.txt}"
mkdir -p ai/out

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  SUDO=$([ "$(id -u)" = 0 ] || echo sudo)
  curl -fsSL https://deb.nodesource.com/setup_22.x | $SUDO bash - && $SUDO apt-get install -y nodejs
fi
pip install -q -r "$REQS"

echo "== dataset"
if [ -f ai/data/train.jsonl ] && [ "${REBUILD:-0}" != 1 ]; then echo "(kept the dataset from last time: REBUILD=1 makes a new one)"; else
node --experimental-strip-types --no-warnings scripts/ai/build-dataset.ts --out ai/data --per-section "$PER_SECTION" --random "$RANDOM_TREES"
fi
echo "== train ($BASE)"
python ai/train/train_lora.py --data ai/data --base "$BASE" --out "ai/out/$NAME" --epochs "$EPOCHS" --batch "$BATCH" --accum "$ACCUM" --max-len "$MAX_LEN" $([ "$QLORA" = 1 ] && echo --qlora)
echo "== held-out test"
python ai/train/predict.py --model "ai/out/$NAME" --data ai/data --out ai/out/predictions.jsonl $([ "$PREDICT_HF" = 1 ] && echo --hf)
node --experimental-strip-types --no-warnings scripts/ai/score.ts ai/data/test.jsonl ai/out/predictions.jsonl | tee ai/out/metrics.json
echo "== GGUF (q4_k_m) for CPU serving"
[ -d ai/llama.cpp ] || git clone --depth 1 https://github.com/ggml-org/llama.cpp ai/llama.cpp
pip install -q -r ai/llama.cpp/requirements.txt
python ai/llama.cpp/convert_hf_to_gguf.py "ai/out/$NAME" --outfile "ai/out/$NAME-f16.gguf" --outtype f16
(cd ai/llama.cpp && cmake -B build -DGGML_CUDA=OFF >/dev/null && cmake --build build --target llama-quantize -j >/dev/null)
ai/llama.cpp/build/bin/llama-quantize "ai/out/$NAME-f16.gguf" "ai/out/$NAME-q4.gguf" Q4_K_M
ls -la ai/out
echo "done: copy ai/out/$NAME-q4.gguf to the server (see ai/train/README.md → Serve)"
