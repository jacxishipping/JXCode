# Wren Coder (v2.0): our own React → app model

A small open-weights coder model, fine-tuned to turn React (any style: Wren's export, plain CSS classes, inline
styles, Tailwind) into Wren layers, written as WrenML (one layer per line, see `packages/ai/src/wrenml.ts`).
Wren cuts a page into sections, converts each one and puts the page back together; the deterministic
importer still runs first, and the model takes the parts it would otherwise keep as code components.

**Weights we own.** Base: Qwen2.5-Coder-1.5B-Instruct (Apache-2.0); 7B for the stronger version. The tuned
weights are ours to ship, serve and keep improving. Nothing is pretrained from zero.

**Data we own.** No scraping, no hand labels: Wren builds layers (49 section presets × seeded variations,
plus random layer trees), its compiler writes the React, the code is rewritten in four human styles (half with
theme variables resolved to plain px / hex), and the layers are the answer. Sections in `HOLDOUT` never enter
training, so the test score shows how it does on layouts it has never seen.

## Train (one GPU, about 1-2 h for 1.5B on an A100 / 4090; 7B about 5-7 h)

```bash
git clone <this repo> && cd <repo>
BASE=Qwen/Qwen2.5-Coder-1.5B-Instruct bash ai/train/train.sh
```
Outputs `ai/out/wren-coder` (merged weights), `ai/out/wren-coder-q4.gguf` (≈1 GB) and `ai/out/metrics.json`.
Knobs: `PER_SECTION` (default 240), `RANDOM_TREES` (6000), `EPOCHS` (2), `BASE`, `NAME`.

## Train for free on a laptop GPU (RTX 4050, 6 GB)

`laptop.sh` trains in 4-bit (QLoRA) one example at a time with a smaller dataset, and carries on from the last
checkpoint if you stop it or the laptop sleeps. 1.5B takes roughly 3-5 h on an RTX 4050 (overnight); `SMALL=1`
trains the 0.5B model in about 1-2 h (weaker, fine as a first try). Plug the charger in and keep the lid open.

On Windows, use WSL2 (the normal NVIDIA Windows driver is enough, nothing to install inside Linux for CUDA):

```powershell
wsl --install -d Ubuntu-24.04        # once, in PowerShell as admin; restart, pick a user name
```
Then in the Ubuntu window:
```bash
nvidia-smi                           # should show the RTX 4050
sudo apt update && sudo apt install -y git cmake build-essential python3-venv curl
# copy wren-ai-kit.zip into Ubuntu (Windows Explorer → Linux → Ubuntu-24.04 → home → <you>), then:
sudo apt install -y unzip && unzip -q wren-ai-kit.zip && cd builder
python3 -m venv ~/wren-venv && source ~/wren-venv/bin/activate
pip install torch --index-url https://download.pytorch.org/whl/cu124
bash ai/train/laptop.sh              # or: SMALL=1 bash ai/train/laptop.sh
```
Run `source ~/wren-venv/bin/activate && bash ai/train/laptop.sh` again after a break to continue. Out of memory?
`MAX_LEN=3072 bash ai/train/laptop.sh`. The results land in `ai/out/` as below; send `ai/out/metrics.json` back
and copy the `.gguf` to the server.

## Score
`metrics.json` has `parse` (it's valid WrenML), `valid` (Wren's validator agrees), `exact`, `structure` (layer
types and nesting), `facts` (props / styles / bindings F1) and `score`, overall and per code style. The
deterministic importer's numbers on the same test set are the bar: `node --experimental-strip-types
scripts/ai/baseline.ts ai/data/test.jsonl`.

## Serve (on the KVM, CPU)
```bash
# once
git clone --depth 1 https://github.com/ggml-org/llama.cpp /opt/llama.cpp && cd /opt/llama.cpp && cmake -B build && cmake --build build --target llama-server -j
# the model
/opt/llama.cpp/build/bin/llama-server -m /opt/wren-ai/wren-coder-q4.gguf --host 127.0.0.1 --port 8090 -c 12288 --parallel 1
```
Then in `/opt/wren-connect/.env`: `WREN_AI_URL=http://127.0.0.1:8090/v1` and restart `wren-connect`. Wren
Connect's `/ai/convert` uses it; until it's set, the studio shows the AI options as Coming soon.
