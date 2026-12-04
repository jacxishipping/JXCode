#!/usr/bin/env bash
# Starts run.sh in the background (it keeps going if your SSH / phone disconnects) and shows the log.
cd "$(dirname "$0")"
[ -n "${HF_TOKEN:-}" ] || { read -rp "Paste your Hugging Face write token: " HF_TOKEN; export HF_TOKEN; }
if pgrep -f "bash run.sh" >/dev/null; then echo "Already running."; else setsid nohup bash run.sh > run.log 2>&1 < /dev/null & sleep 1; fi
echo "Running. Watch with: tail -f $(pwd)/run.log   (Ctrl+C only stops watching, not the training)"
tail -f run.log
