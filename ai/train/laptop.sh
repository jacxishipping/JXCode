#!/usr/bin/env bash
# Train Wren Coder on a 6 GB laptop GPU (RTX 4050 / 3060 laptop), for free, overnight.
#   bash ai/train/laptop.sh                 # 1.5B, about 3-5 h on an RTX 4050
#   SMALL=1 bash ai/train/laptop.sh         # 0.5B, about 1-2 h (weaker, good for a first try)
# Safe to stop (Ctrl+C, sleep, shutdown): running it again carries on from the last checkpoint.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [ "${SMALL:-0}" = 1 ]; then export BASE="${BASE:-Qwen/Qwen2.5-Coder-0.5B-Instruct}" NAME="${NAME:-wren-coder-0.5b}"; fi
export QLORA=1 BATCH=1 ACCUM=16 MAX_LEN="${MAX_LEN:-4096}" PREDICT_HF=1 REQS=ai/train/requirements-laptop.txt
export PER_SECTION="${PER_SECTION:-120}" RANDOM_TREES="${RANDOM_TREES:-3000}" EPOCHS="${EPOCHS:-1}"
export PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
nvidia-smi --query-gpu=name,memory.total --format=csv,noheader || { echo "No NVIDIA GPU visible (on Windows: run this inside WSL2 Ubuntu, see README)"; exit 1; }
exec bash ai/train/train.sh
