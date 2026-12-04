# Wren React-import model: training kit (v2.0c)

Teaches Qwen2.5-Coder-7B (Apache-2.0, so the result is yours) to turn React code into Wren layers (WrenML).
15.8k examples made by Wren itself: every section written 4 ways (Wren export, renamed classes, inline styles,
Tailwind), plus random layouts; some sections are kept out of training to test on layouts it has never seen.

## Before you deploy the GPU (the meter starts at deploy and only Destroy stops it)
1. Make a free account at huggingface.co → Settings → Access Tokens → New token → type **Write**. Copy it.
2. In hPanel deploy the **RTX 5090 (32 GB)** instance, Ubuntu, at least **60 GB disk**.

## On the GPU box (SSH or the hPanel terminal)
```
curl -L "<kit link>" -o kit.zip && python3 -m zipfile -e kit.zip . && cd wren-kit
HF_TOKEN=hf_xxx bash start.sh
```
That's it. It checks the GPU, sets up (~15 min), scores the untrained model, trains until 40 min before the
end, scores again, uploads everything to a private Hugging Face repo, and prints DONE.
If the connection drops, training keeps going: reconnect and run `tail -f ~/wren-kit/run.log`.
When it says DONE, **Destroy the instance in hPanel**.

Settings (optional, put before `bash start.sh`): `BUDGET_MIN=225` minutes this run may use (default 3h45),
`WREN_BASE_MODEL=unsloth/Qwen2.5-Coder-14B-Instruct-bnb-4bit` for the bigger model (slower: about half the examples).
