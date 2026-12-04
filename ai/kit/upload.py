"""Put the adapter, predictions, scores and logs in a private Hugging Face repo (made if missing)."""
import os, sys
from huggingface_hub import HfApi
from common import log

repo, token = os.environ.get("HF_REPO", ""), os.environ.get("HF_TOKEN", "")
if not repo or not token:
    log("HF_REPO / HF_TOKEN missing: results stay in ./out only"); sys.exit(1)
api = HfApi(token=token)
api.create_repo(repo, private=True, exist_ok=True)
for attempt in range(3):
    try:
        api.upload_folder(repo_id=repo, folder_path="out", commit_message="Wren React import: adapter + scores", ignore_patterns=["trainer/*", "*.pt", "*.bin.tmp"])
        log(f"uploaded to https://huggingface.co/{repo}"); break
    except Exception as e:
        log(f"upload try {attempt + 1} failed: {e}")
else:
    sys.exit(1)
