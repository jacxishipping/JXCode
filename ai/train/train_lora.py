"""v2.0b: fine-tune an open-weights coder model into Wren's React -> WrenML converter (LoRA, then merged).

  python ai/train/train_lora.py --data ai/data --base Qwen/Qwen2.5-Coder-1.5B-Instruct --out ai/out/wren-coder-1.5b
  python ai/train/train_lora.py ... --qlora --batch 1 --accum 16 --max-len 4096      # 6 GB laptop GPUs (RTX 4050)

Base models: Qwen2.5-Coder 0.5B / 1.5B / 7B Instruct are Apache-2.0, so the tuned weights are ours to ship and serve.
Loss is on the assistant turn only (the WrenML), never on the code we feed in. Examples longer than --max-len are
left out (cutting them would teach the model half answers). Stopping and starting again resumes from the last
checkpoint (every --save-steps), so a laptop can sleep in between.
"""
import argparse, glob, json, os
import torch
from datasets import load_dataset
from peft import LoraConfig
from transformers import AutoTokenizer
from trl import SFTConfig, SFTTrainer

ap = argparse.ArgumentParser()
ap.add_argument("--data", default="ai/data")
ap.add_argument("--base", default="Qwen/Qwen2.5-Coder-1.5B-Instruct")
ap.add_argument("--out", default="ai/out/wren-coder")
ap.add_argument("--epochs", type=float, default=2)
ap.add_argument("--lr", type=float, default=2e-4)
ap.add_argument("--rank", type=int, default=32)
ap.add_argument("--max-len", type=int, default=8192)
ap.add_argument("--batch", type=int, default=4)
ap.add_argument("--accum", type=int, default=4)
ap.add_argument("--qlora", action="store_true", help="load the base in 4-bit (fits 1.5B in about 5 GB of GPU memory)")
ap.add_argument("--save-steps", type=int, default=500)
a = ap.parse_args()

tok = AutoTokenizer.from_pretrained(a.base)
ds = load_dataset("json", data_files={"train": f"{a.data}/train.jsonl", "validation": f"{a.data}/val.jsonl"})
ds = ds.map(lambda r: {"messages": r["messages"]}, remove_columns=[c for c in ds["train"].column_names if c != "messages"])
# Leave out what doesn't fit instead of cutting answers in half.
fits = lambda r: len(tok.apply_chat_template(r["messages"], tokenize=True)) <= a.max_len
before = len(ds["train"])
ds = ds.filter(fits)
print(f"examples: {len(ds['train'])} train ({before - len(ds['train'])} longer than {a.max_len} tokens left out), {len(ds['validation'])} validation")

bf16 = torch.cuda.is_available() and torch.cuda.is_bf16_supported()
model = a.base
model_kwargs = {}
if a.qlora:
    from transformers import AutoModelForCausalLM, BitsAndBytesConfig
    from peft import prepare_model_for_kbit_training
    q = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_use_double_quant=True, bnb_4bit_compute_dtype=torch.bfloat16 if bf16 else torch.float16)
    model = AutoModelForCausalLM.from_pretrained(a.base, quantization_config=q, torch_dtype=torch.bfloat16 if bf16 else torch.float16, device_map={"": 0}, attn_implementation="sdpa")
    model = prepare_model_for_kbit_training(model, use_gradient_checkpointing=True)

cfg = SFTConfig(
    output_dir=a.out + "-lora",
    num_train_epochs=a.epochs,
    learning_rate=a.lr,
    lr_scheduler_type="cosine",
    warmup_ratio=0.03,
    per_device_train_batch_size=a.batch,
    per_device_eval_batch_size=1,
    gradient_accumulation_steps=a.accum,
    gradient_checkpointing=True,
    bf16=bf16,
    fp16=torch.cuda.is_available() and not bf16,
    max_length=a.max_len,
    assistant_only_loss=True,
    packing=False,
    logging_steps=20,
    eval_strategy="steps",
    eval_steps=max(250, a.save_steps),
    save_steps=a.save_steps,
    save_total_limit=2,
    optim="paged_adamw_8bit" if a.qlora else "adamw_torch",
    report_to="none",
)
lora = LoraConfig(r=a.rank, lora_alpha=a.rank * 2, lora_dropout=0.05, target_modules="all-linear", task_type="CAUSAL_LM")
trainer = SFTTrainer(model=model, args=cfg, train_dataset=ds["train"], eval_dataset=ds["validation"], processing_class=tok, peft_config=lora)
resume = bool(glob.glob(os.path.join(a.out + "-lora", "checkpoint-*")))
if resume: print("resuming from the last checkpoint")
trainer.train(resume_from_checkpoint=resume or None)
trainer.save_model(a.out + "-lora")

# Merge the adapter into full weights (what we serve and convert to GGUF). After 4-bit training the adapter goes
# onto a fresh 16-bit copy of the base (on the CPU, so a 6 GB card is enough).
if a.qlora:
    del trainer, model
    torch.cuda.empty_cache()
    from transformers import AutoModelForCausalLM
    from peft import PeftModel
    base = AutoModelForCausalLM.from_pretrained(a.base, torch_dtype=torch.float16, device_map={"": "cpu"})
    merged = PeftModel.from_pretrained(base, a.out + "-lora").merge_and_unload()
else:
    merged = trainer.model.merge_and_unload()
merged.save_pretrained(a.out, safe_serialization=True)
tok.save_pretrained(a.out)
json.dump({"base": a.base, "epochs": a.epochs, "rank": a.rank, "lr": a.lr, "qlora": a.qlora, "max_len": a.max_len, "train": len(ds["train"])}, open(os.path.join(a.out, "wren-train.json"), "w"), indent=2)
print("saved", a.out)
