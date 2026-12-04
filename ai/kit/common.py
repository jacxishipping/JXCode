"""Shared bits for the Wren React-import fine-tune (v2.0c kit)."""
import inspect, json, os, time

def now_left(deadline: float) -> float:
    return deadline - time.time()

def kw(fn, **kwargs):
    """Pass only the keyword arguments this library version understands (TRL / transformers rename things)."""
    try:
        sig = inspect.signature(fn)
        if any(p.kind == p.VAR_KEYWORD for p in sig.parameters.values()):
            return kwargs
        return {k: v for k, v in kwargs.items() if k in sig.parameters}
    except (TypeError, ValueError):
        return kwargs

def read_jsonl(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(l) for l in f if l.strip()]

def log(msg: str):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)

BASE_MODEL = os.environ.get("WREN_BASE_MODEL", "unsloth/Qwen2.5-Coder-7B-Instruct-bnb-4bit")
