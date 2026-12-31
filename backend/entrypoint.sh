#!/usr/bin/env bash
set -euo pipefail

cd /app/backend

echo "[CampusIV] Waiting for database connectivity..."
python - <<'PY'
import sys
import time
from sqlalchemy import text
from app.db.session import engine

max_attempts = 30
for attempt in range(1, max_attempts + 1):
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        print(f"[CampusIV] Database ready (attempt {attempt}).")
        sys.exit(0)
    except Exception as exc:
        print(f"[CampusIV] Database not ready ({attempt}/{max_attempts}): {exc}")
        time.sleep(1)

print("[CampusIV] ERROR: Timed out waiting for database.", file=sys.stderr)
sys.exit(1)
PY

echo "[CampusIV] Running Alembic migrations..."
alembic upgrade head

echo "[CampusIV] Starting Uvicorn API server..."
exec uvicorn app.main:app \
    --host 0.0.0.0 \
    --port "${PORT:-8000}" \
    --proxy-headers \
    --forwarded-allow-ips="*"
