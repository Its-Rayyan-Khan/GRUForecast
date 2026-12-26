#!/usr/bin/env bash
# Install the backend on first use, then serve the whole app on http://localhost:8000
set -euo pipefail
cd "$(dirname "$0")/backend"
[ -x .venv/bin/python ] || python3 ../setup_project.py
.venv/bin/python -m pip install -q -r requirements.txt
echo "Hybrid GRU-Attention is starting on http://localhost:8000"
exec .venv/bin/python main.py
