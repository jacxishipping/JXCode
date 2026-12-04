#!/usr/bin/env bash
# Python env with Unsloth (+ a PyTorch that knows the RTX 5090), Node for the scorer, and the base model downloaded.
set -euo pipefail
cd "$(dirname "$0")"
SUDO=""; [ "$(id -u)" = 0 ] || SUDO="sudo"
export DEBIAN_FRONTEND=noninteractive
$SUDO apt-get update -qq
$SUDO apt-get install -y -qq python3-venv python3-pip python3-dev build-essential curl xz-utils git >/dev/null
[ -d .venv ] || python3 -m venv .venv
. .venv/bin/activate
pip install -q --upgrade pip wheel setuptools
pip install -q --upgrade unsloth unsloth_zoo "huggingface_hub[hf_transfer]" datasets
# The 5090 is Blackwell (sm_120): it needs a PyTorch built with CUDA 12.8 or newer.
if ! python - <<'PY'
import torch, sys
ok = torch.cuda.is_available() and any(a.startswith("sm_12") for a in torch.cuda.get_arch_list())
print("torch", torch.__version__, "cuda", torch.version.cuda, "archs", torch.cuda.get_arch_list()[-3:])
sys.exit(0 if ok else 1)
PY
then
  echo "Switching PyTorch to the CUDA 12.8 build for the 5090…"
  pip install -q --force-reinstall torch torchvision --index-url https://download.pytorch.org/whl/cu128
  pip install -q --upgrade --no-deps unsloth unsloth_zoo
  python -c "import torch; assert torch.cuda.is_available(), 'CUDA still not usable'; print('torch', torch.__version__, torch.cuda.get_device_name(0))"
fi
if [ ! -x node/bin/node ]; then
  curl -fsSL https://nodejs.org/dist/v22.11.0/node-v22.11.0-linux-x64.tar.xz | tar -xJ
  rm -rf node && mv node-v22.11.0-linux-x64 node
fi
export HF_HUB_ENABLE_HF_TRANSFER=1
python -c "from huggingface_hub import snapshot_download; from common import BASE_MODEL; print('model at', snapshot_download(BASE_MODEL))"
