#!/usr/bin/env bash
# Everything, inside the GPU hours: check the box, set up, score the untrained model, train, score again, upload.
#   BUDGET_MIN  minutes this run may use from now (default 225 = 3h45 of a 4 h rental)
set -uo pipefail
cd "$(dirname "$0")"
BUDGET_MIN=${BUDGET_MIN:-225}
START=$(date +%s); END=$((START + BUDGET_MIN * 60))
left() { echo $(( (END - $(date +%s)) / 60 )); }
say() { echo "[$(date +%H:%M:%S) · $(left) min left] $*"; }
fail() { say "STOPPED: $*"; exit 1; }
say "Wren React-import training, budget ${BUDGET_MIN} min"
[ -n "${HF_TOKEN:-}" ] || fail "set HF_TOKEN first (huggingface.co → Settings → Access Tokens → Write)"
command -v nvidia-smi >/dev/null || fail "no nvidia-smi: this box has no NVIDIA GPU (the CPU 'LLM VPS' is a different product)"
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader
VRAM=$(nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits | head -1)
[ "${VRAM:-0}" -ge 30000 ] || fail "the GPU has ${VRAM} MB; this needs a 32 GB card"
FREE=$(df -Pm . | awk 'NR==2{print $4}'); [ "$FREE" -ge 40000 ] || fail "only $((FREE / 1024)) GB disk free; needs 40 GB"
say "setting up (about 10–15 min)"
bash setup.sh || fail "setup failed (see above)"
. .venv/bin/activate
export HF_HUB_ENABLE_HF_TRANSFER=1
export HF_REPO=${HF_REPO:-$(python -c "from huggingface_hub import whoami; import os; print(whoami(os.environ['HF_TOKEN'])['name'] + '/wren-react-import-7b')")}
python -c "import os; from huggingface_hub import HfApi; HfApi(token=os.environ['HF_TOKEN']).create_repo(os.environ['HF_REPO'], private=True, exist_ok=True)" || fail "couldn't make the Hugging Face repo (is the token a Write token?)"
say "results will go to https://huggingface.co/$HF_REPO (private)"
[ -f data/train.jsonl ] || { say "unpacking the dataset"; for f in data/*.jsonl.gz; do gunzip -kf "$f"; done; }
mkdir -p out
SCORE="node/bin/node score.js data/test.jsonl"
say "scoring the untrained model on 40 examples (the 'before' number)"
python predict.py --out out/base-predictions.jsonl --n 40 --deadline $(( $(date +%s) + 480 )) || say "base scoring failed, carrying on"
[ -s out/base-predictions.jsonl ] && $SCORE out/base-predictions.jsonl > out/base-score.json && say "before: $(python -c "import json;print(json.load(open('out/base-score.json'))['all'])")"
say "training until $(date -d @$((END - 40 * 60)) +%H:%M)"
python train.py --deadline $((END - 40 * 60)) 2>&1 | tee out/train.log; T=${PIPESTATUS[0]}
if [ "$T" != 0 ] && grep -qi "out of memory" out/train.log && [ ! -d out/adapter ]; then
  say "the GPU ran out of memory: trying again with smaller batches"
  python train.py --deadline $((END - 40 * 60)) --batch 1 --accum 16 2>&1 | tee out/train.log; T=${PIPESTATUS[0]}
fi
[ "$T" = 0 ] || [ -d out/adapter ] || fail "training crashed (see out/train.log)"
say "scoring the trained model on 150 examples"
python predict.py --adapter out/adapter --out out/predictions.jsonl --n 150 --deadline $((END - 12 * 60)) || say "scoring failed"
[ -s out/predictions.jsonl ] && $SCORE out/predictions.jsonl > out/score.json && say "after: $(python -c "import json;print(json.load(open('out/score.json'))['all'])")"
cp -f run.log out/run.log 2>/dev/null || true
say "uploading"
python upload.py || say "upload failed: everything is still in $(pwd)/out"
say "DONE. Destroy the GPU instance in hPanel now so billing stops."
