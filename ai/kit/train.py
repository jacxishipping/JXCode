"""Fine-tune a 4-bit Qwen2.5-Coder-7B with LoRA on React -> WrenML pairs, inside a hard time limit.

The learning rate follows the clock (warm up, then decay to the deadline), so stopping at the deadline still ends
on a low learning rate. The adapter is saved (and uploaded, when HF_REPO is set) every 30 minutes, so nothing is
lost if the box goes away early.
"""
import argparse, os, threading, time
from common import BASE_MODEL, kw, log, now_left

ap = argparse.ArgumentParser()
ap.add_argument("--deadline", type=float, required=True, help="unix time to stop training")
ap.add_argument("--data", default="data")
ap.add_argument("--out", default="out")
ap.add_argument("--model", default=BASE_MODEL)
ap.add_argument("--max-len", type=int, default=8192)
ap.add_argument("--epochs", type=float, default=2.0)
ap.add_argument("--lr", type=float, default=2e-4)
ap.add_argument("--rank", type=int, default=32)
ap.add_argument("--batch", type=int, default=2)
ap.add_argument("--accum", type=int, default=8)
args = ap.parse_args()
t0 = time.time()
os.makedirs(args.out, exist_ok=True)

from unsloth import FastLanguageModel  # noqa: E402  (must come before transformers / trl)
from unsloth.chat_templates import get_chat_template, train_on_responses_only  # noqa: E402
import torch  # noqa: E402
from datasets import load_dataset  # noqa: E402
from transformers import TrainerCallback  # noqa: E402
from trl import SFTConfig, SFTTrainer  # noqa: E402

log(f"GPU: {torch.cuda.get_device_name(0)}, {torch.cuda.get_device_properties(0).total_memory / 2**30:.1f} GB")
model, tok = FastLanguageModel.from_pretrained(model_name=args.model, max_seq_length=args.max_len, load_in_4bit=True, dtype=None)
model = FastLanguageModel.get_peft_model(
    model, r=args.rank, lora_alpha=args.rank, lora_dropout=0, bias="none",
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    use_gradient_checkpointing="unsloth", random_state=7,
)
tok = get_chat_template(tok, chat_template="qwen-2.5")

ds = load_dataset("json", data_files={"train": f"{args.data}/train.jsonl"})["train"]
ds = ds.map(lambda b: {"text": [tok.apply_chat_template(m, tokenize=False) for m in b["messages"]]}, batched=True,
            remove_columns=ds.column_names, num_proc=2)
ds = ds.shuffle(seed=7)
log(f"{len(ds)} training examples")

class Clock(TrainerCallback):
    """Learning rate by wall clock + stop at the deadline + save every 30 min."""
    def __init__(self):
        self.start = time.time(); self.last_save = self.start; self.warm = 0.04
    def factor(self):
        span = max(60.0, args.deadline - self.start)
        f = (time.time() - self.start) / span
        return min(1.0, f / self.warm) if f < self.warm else max(0.05, 1 - (f - self.warm) / (1 - self.warm))
    def on_step_begin(self, a, state, control, optimizer=None, **k):
        if optimizer is not None:
            for g in optimizer.param_groups: g["lr"] = args.lr * self.factor()
    def on_step_end(self, a, state, control, **k):
        if state.global_step % 25 == 0:
            done = state.global_step / max(1, state.max_steps)
            log(f"step {state.global_step}/{state.max_steps} ({done:.0%} of the epoch), {now_left(args.deadline) / 60:.0f} min of training time left")
        if time.time() >= args.deadline:
            log("Deadline reached: stopping training"); control.should_training_stop = True
        if time.time() - self.last_save > 1800:
            self.last_save = time.time(); save(f"checkpoint at step {state.global_step}")

def save(label):
    model.save_pretrained(f"{args.out}/adapter"); tok.save_pretrained(f"{args.out}/adapter")
    log(f"saved {label}")
    if os.environ.get("HF_REPO") and os.environ.get("HF_TOKEN"):
        def up():
            try:
                from huggingface_hub import upload_folder
                upload_folder(repo_id=os.environ["HF_REPO"], folder_path=f"{args.out}/adapter", path_in_repo="adapter", commit_message=label, token=os.environ["HF_TOKEN"])
                log(f"uploaded {label}")
            except Exception as e:  # keep training whatever happens
                log(f"upload failed ({e}); will try again later")
        threading.Thread(target=up, daemon=True).start()

cfg = SFTConfig(**kw(SFTConfig.__init__,
    output_dir=f"{args.out}/trainer", dataset_text_field="text", max_seq_length=args.max_len, max_length=args.max_len,
    per_device_train_batch_size=args.batch, gradient_accumulation_steps=args.accum, num_train_epochs=args.epochs,
    learning_rate=args.lr, lr_scheduler_type="constant", warmup_steps=0, logging_steps=25, save_strategy="no",
    bf16=True, optim="adamw_8bit", weight_decay=0.0, report_to="none", seed=7, dataloader_num_workers=2,
    packing=False, group_by_length=True))
trainer = SFTTrainer(**kw(SFTTrainer.__init__, model=model, tokenizer=tok, processing_class=tok, train_dataset=ds, args=cfg, callbacks=[Clock()]))
trainer = train_on_responses_only(trainer, instruction_part="<|im_start|>user\n", response_part="<|im_start|>assistant\n")
log(f"setup took {time.time() - t0:.0f}s; training until {time.strftime('%H:%M', time.localtime(args.deadline))}")
stats = trainer.train()
log(f"training done: loss {stats.training_loss:.4f}, {stats.global_step} steps, {(time.time() - t0) / 60:.0f} min")
with open(f"{args.out}/train-stats.json", "w") as f:
    import json; json.dump({"loss": stats.training_loss, "steps": stats.global_step, "minutes": (time.time() - t0) / 60, "examples": len(ds)}, f)
save("final adapter")
time.sleep(5)
