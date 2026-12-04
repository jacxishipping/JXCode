"""Write WrenML predictions for a fixed slice of the test set (sections the model never trained on + random trees)."""
import argparse, json, os, time
from common import BASE_MODEL, log, read_jsonl

ap = argparse.ArgumentParser()
ap.add_argument("--adapter", default="", help="LoRA adapter folder; empty = the untrained base model")
ap.add_argument("--data", default="data")
ap.add_argument("--out", required=True)
ap.add_argument("--n", type=int, default=150)
ap.add_argument("--deadline", type=float, required=True)
ap.add_argument("--batch", type=int, default=8)
ap.add_argument("--max-new", type=int, default=2560)
args = ap.parse_args()

from unsloth import FastLanguageModel  # noqa: E402
from unsloth.chat_templates import get_chat_template  # noqa: E402
import torch  # noqa: E402

rows = read_jsonl(f"{args.data}/test.jsonl")
# Same slice every time: interleave sources so a short run still covers held-out sections and random trees.
by = {}
for r in rows: by.setdefault(r["source"], []).append(r)  # each held-out section + the random trees
pick, i = [], 0
while len(pick) < min(args.n, len(rows)):
    for k in sorted(by):
        if i < len(by[k]) and len(pick) < args.n: pick.append(by[k][i])
    i += 1
model, tok = FastLanguageModel.from_pretrained(model_name=args.adapter or BASE_MODEL, max_seq_length=12288, load_in_4bit=True, dtype=None)
tok = get_chat_template(tok, chat_template="qwen-2.5")
FastLanguageModel.for_inference(model)
tok.padding_side = "left"
if tok.pad_token is None: tok.pad_token = tok.eos_token
prompts = [(r["id"], tok.apply_chat_template(r["messages"][:2], tokenize=False, add_generation_prompt=True)) for r in pick]
prompts.sort(key=lambda x: len(x[1]))
done = 0
with open(args.out, "w", encoding="utf-8") as f:
    for b in range(0, len(prompts), args.batch):
        if time.time() > args.deadline:
            log(f"time's up: scored {done} of {len(prompts)}"); break
        chunk = prompts[b:b + args.batch]
        enc = tok([p for _, p in chunk], return_tensors="pt", padding=True).to("cuda")
        with torch.no_grad():
            out = model.generate(**enc, max_new_tokens=args.max_new, do_sample=False, temperature=None, top_p=None, use_cache=True, pad_token_id=tok.pad_token_id)
        for (rid, _), seq in zip(chunk, out):
            text = tok.decode(seq[enc["input_ids"].shape[1]:], skip_special_tokens=True).strip()
            if text.startswith("```"): text = text.split("\n", 1)[1].rsplit("```", 1)[0]
            f.write(json.dumps({"id": rid, "prediction": text}) + "\n"); done += 1
        f.flush()
        log(f"{done}/{len(prompts)} predictions")
log(f"wrote {done} predictions to {args.out}")
