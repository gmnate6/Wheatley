#!/usr/bin/env bash
ROOT="$(cd "$(dirname "$0")" && pwd)"

cleanup() {
    kill "$FRONTEND_PID" 2>/dev/null
    wait "$FRONTEND_PID" 2>/dev/null
}
trap cleanup EXIT INT TERM

# ── Frontend ──────────────────────────────────────────────────
cd "$ROOT/frontend"
python3 -m http.server 8000 --bind 127.0.0.1 &>/dev/null &
FRONTEND_PID=$!

# ── Backend ───────────────────────────────────────────────────
cd "$ROOT/backend"
if [ ! -d ".venv" ]; then
    python3 -m venv .venv
fi
source .venv/bin/activate
pip install -r requirements.txt -q

echo ""
echo "  Open: http://localhost:8000"
echo ""

python main.py
