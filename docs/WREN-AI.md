# Wren AI · Wren Coder 7B

Wren AI turns pasted React code into real, editable Wren layers (Import → ✨ Wren AI, or Add → React → layers with Wren AI). It runs on **Wren Coder 7B**, our own model: a fine-tune of [Qwen2.5-Coder-7B-Instruct](https://huggingface.co/Qwen/Qwen2.5-Coder-7B-Instruct) (Apache-2.0), trained on Kaggle's free GPUs with the kit in `ai/kit`.

| Download | What it is | Use it with |
| --- | --- | --- |
| [dhyanam/wren-react-import-7b-r2](https://huggingface.co/dhyanam/wren-react-import-7b-r2) → `gguf/` | 4-bit GGUF (about 4.7 GB) + `Modelfile` | Ollama, LM Studio, llama.cpp: laptops and desktops |
| [dhyanam/wren-coder-7b-w4a16](https://huggingface.co/dhyanam/wren-coder-7b-w4a16) | 4-bit for vLLM (about 5.5 GB) | GPU servers (16 GB cards and up) |
| [dhyanam/wren-coder-7b](https://huggingface.co/dhyanam/wren-coder-7b) | full bf16 weights (15 GB) | retraining, other formats |

Any OpenAI-compatible server works. Wren sends one section at a time with temperature 0.

## A. On your laptop with Ollama (easiest)

Needs about 8 GB of free RAM; a GPU makes it faster but isn't required.

1. Install [Ollama](https://ollama.com).
2. Download the `.gguf` file and the `Modelfile` from the `gguf/` folder of [wren-react-import-7b-r2](https://huggingface.co/dhyanam/wren-react-import-7b-r2/tree/main/gguf) into one folder.
3. In that folder:
   ```bash
   ollama create wren-import -f Modelfile
   ollama run wren-import "Say hi"      # quick check
   ```
4. Let the Wren website talk to your laptop. Ollama only answers pages it trusts, so allow Wren:
   - **Windows:** `setx OLLAMA_ORIGINS "https://wren.osian.tech,http://localhost:*"`, then quit Ollama from the tray and start it again.
   - **macOS:** `launchctl setenv OLLAMA_ORIGINS "https://wren.osian.tech,http://localhost:*"`, then restart Ollama.
   - **Linux:** `sudo systemctl edit ollama`, add `[Service]` + `Environment="OLLAMA_ORIGINS=https://wren.osian.tech,http://localhost:*"`, then `sudo systemctl restart ollama`.
   - Use your own server's address instead of wren.osian.tech if you self-host.
5. In Wren: **Import → ✨ Wren AI** (or Add → React → layers with Wren AI) → **Use my own model** → address `http://localhost:11434/v1`, model `wren-import` → **Check** → paste React → convert.

Nothing leaves your computer in this mode, and it doesn't need a Wren account.

## B. LM Studio or llama.cpp

- **LM Studio:** load the `.gguf`, start the local server (port 1234, enable CORS in its server settings), then use `http://localhost:1234/v1` in Wren.
- **llama.cpp:** `llama-server -m wren-coder-q4_k_m.gguf -c 8192 --port 8080` (use the actual file name) → `http://localhost:8080/v1`.

## C. For everyone on your Wren server (GPU + vLLM)

On a machine with an NVIDIA GPU (16 GB is plenty):

```bash
pip install vllm
vllm serve dhyanam/wren-coder-7b-w4a16 --max-model-len 8192 --enforce-eager --port 8000 --api-key YOUR_KEY
```

Then in your Wren Connect `.env` and restart:

```ini
WREN_AI_URL=http://YOUR_GPU_HOST:8000/v1
WREN_AI_KEY=YOUR_KEY
WREN_AI_MODEL=dhyanam/wren-coder-7b-w4a16
```

Signed-in users then get Wren AI with no setup. Connect queues requests (`WREN_AI_PARALLEL`, `WREN_AI_QUEUE`, `WREN_AI_PER_HOUR` per person).

> Note: vLLM's on-the-fly `--quantization fp8` produced garbage on RTX 40-series cards in our tests (vLLM 0.19.1). Use the W4A16 model above.

## D. Pay only while it's used (Vast.ai Serverless)

This is how wren.osian.tech runs it, at about $0.12/hour only while the model is awake:

1. Vast.ai → Account → environment variable `HF_TOKEN` (only needed for private models).
2. Templates → copy **vLLM (Serverless)** and set:
   - `VLLM_MODEL=dhyanam/wren-coder-7b-w4a16`
   - `VLLM_ARGS="--max-model-len 8192 --enforce-eager --download-dir /workspace/models --host 127.0.0.1 --port 18000"`
   - disk 12 GB; Extra Filters `verified=true num_gpus=1 gpu_ram>=16 cuda_max_good>=12.9 reliability>0.97 storage_cost<=0.21`
3. Serverless → new endpoint (min workers 1, max 1, inactivity 60 s) → worker group with that template, GPU **RTX 4060 Ti**.
4. Wren Connect `.env`:
   ```ini
   WREN_AI_URL=https://openai.vast.ai/YOUR_ENDPOINT_NAME
   WREN_AI_KEY=YOUR_VAST_API_KEY
   WREN_AI_MODEL=dhyanam/wren-coder-7b-w4a16
   ```
   No `/v1` at the end for Vast. The first request after a quiet spell wakes the worker; Connect retries for about 3 minutes, so it just takes longer.

## E. Train your own

`ai/kit` has the Kaggle notebook kit (free T4 GPUs): data, training with resumable sessions, scoring, merging, GGUF export. Start with `ai/kit/README.md`.
