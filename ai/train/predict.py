"""v2.0b: run a model over the held-out test set and write predictions.jsonl (scored by scripts/ai/score.ts).

  python ai/train/predict.py --model ai/out/wren-coder-1.5b --data ai/data --out ai/out/predictions.jsonl
  python ai/train/predict.py --api http://127.0.0.1:8090/v1 --data ai/data ...   # any OpenAI-compatible server
"""
import argparse, json, urllib.request

ap = argparse.ArgumentParser()
ap.add_argument("--model")
ap.add_argument("--api")
ap.add_argument("--data", default="ai/data")
ap.add_argument("--out", default="ai/out/predictions.jsonl")
ap.add_argument("--limit", type=int, default=0)
ap.add_argument("--max-new", type=int, default=4096)
ap.add_argument("--hf", action="store_true", help="use plain transformers instead of vLLM")
a = ap.parse_args()
rows = [json.loads(l) for l in open(f"{a.data}/test.jsonl")]
if a.limit: rows = rows[: a.limit]
prompts = [r["messages"][:2] for r in rows]

def via_api(msgs):
    body = json.dumps({"model": "wren-coder", "messages": msgs, "temperature": 0, "max_tokens": a.max_new}).encode()
    req = urllib.request.Request(a.api.rstrip("/") + "/chat/completions", body, {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=600))["choices"][0]["message"]["content"]

if a.api:
    outs = [via_api(m) for m in prompts]
else:
    try:
        if a.hf: raise ImportError
        from vllm import LLM, SamplingParams
        llm = LLM(a.model, max_model_len=12288)
        res = llm.chat(prompts, SamplingParams(temperature=0, max_tokens=a.max_new))
        outs = [r.outputs[0].text for r in res]
    except ImportError:
        # No vLLM (Windows, small laptop GPUs): plain transformers, one test at a time. Slower, same answers.
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer
        tok = AutoTokenizer.from_pretrained(a.model)
        model = AutoModelForCausalLM.from_pretrained(a.model, torch_dtype=torch.float16, device_map="auto")
        outs = []
        for i, m in enumerate(prompts):
            ids = tok.apply_chat_template(m, add_generation_prompt=True, return_tensors="pt").to(model.device)
            with torch.no_grad():
                gen = model.generate(ids, max_new_tokens=a.max_new, do_sample=False, pad_token_id=tok.eos_token_id)
            outs.append(tok.decode(gen[0][ids.shape[1]:], skip_special_tokens=True))
            print(f"  {i + 1}/{len(prompts)}", flush=True)
with open(a.out, "w") as f:
    for r, o in zip(rows, outs):
        f.write(json.dumps({"id": r["id"], "prediction": o}) + "\n")
print("wrote", len(outs), "predictions to", a.out)
