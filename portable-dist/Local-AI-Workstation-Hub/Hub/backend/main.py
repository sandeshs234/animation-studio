import os
import json
import sqlite3
import hashlib
import platform
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

try:
    import psutil
except ImportError:
    psutil = None

PORTABLE_ROOT = Path(os.environ.get("WORKSTATION_PORTABLE_ROOT", Path(__file__).resolve().parents[2])).resolve()
DATA_DIR = PORTABLE_ROOT / "Data" / "database"
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "workstation.db"
PROTECTED_PATHS = [Path("D:/video agent").resolve()]

app = FastAPI(title="Local AI Workstation Hub API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:8765", "http://localhost:8765", "tauri://localhost"],
    allow_methods=["*"],
    allow_headers=["*"],
)

def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_conn()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT);
        CREATE TABLE IF NOT EXISTS kv_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS apps (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS models (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS characters (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS project_revisions (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, created_at TEXT NOT NULL, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS production_templates (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS task_queue (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY, timestamp TEXT NOT NULL, level TEXT, category TEXT, message TEXT);
    """)
    conn.commit()
    conn.close()

init_db()

def assert_safe_path(target: str) -> Path:
    resolved = (PORTABLE_ROOT / target).resolve()
    if resolved != PORTABLE_ROOT and PORTABLE_ROOT not in resolved.parents:
        raise HTTPException(status_code=400, detail="Path traversal blocked")
    for p in PROTECTED_PATHS:
        if resolved == p or p in resolved.parents:
            raise HTTPException(status_code=403, detail="Protected directory D:\\video agent cannot be modified")
    return resolved

def read_payload_rows(table_name: str):
    allowed = {"apps", "models", "assets", "characters", "projects", "project_revisions", "production_templates"}
    if table_name not in allowed:
        return []
    conn = get_conn()
    rows = conn.execute(f"SELECT payload FROM {table_name}").fetchall()
    conn.close()
    return [json.loads(r["payload"]) for r in rows]

@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "product": "AI Workstation Hub",
        "pythonVersion": platform.python_version(),
        "portableRoot": str(PORTABLE_ROOT),
        "protectedPathGuard": "D:\\video agent",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

@app.get("/api/hardware")
def hardware():
    ram_total = round(psutil.virtual_memory().total / (1024 * 1024)) if psutil else None
    ram_avail = round(psutil.virtual_memory().available / (1024 * 1024)) if psutil else None
    cpu_pct = psutil.cpu_percent(interval=0.1) if psutil else None
    gpu = {"available": False, "model": "Unavailable", "vramTotalMb": None, "vramUsedMb": None, "tempC": None}
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,utilization.gpu,temperature.gpu,memory.total,memory.used", "--format=csv,noheader,nounits"],
            timeout=2,
            text=True,
        ).strip()
        if out:
            name, util, temp, total, used = [x.strip() for x in out.splitlines()[0].split(",")]
            gpu = {"available": True, "model": name, "utilPct": float(util), "tempC": float(temp), "vramTotalMb": int(total), "vramUsedMb": int(used)}
    except Exception:
        pass
    return {
        "os": f"{platform.system()} {platform.release()}",
        "arch": platform.machine(),
        "cpuPercent": cpu_pct,
        "ramTotalMb": ram_total,
        "ramAvailableMb": ram_avail,
        "gpu": gpu,
    }

@app.get("/api/assets")
def list_assets():
    return {"assets": read_payload_rows("assets")}

@app.get("/api/characters")
def list_characters():
    return {"characters": read_payload_rows("characters")}

@app.get("/api/projects")
def list_projects():
    return {"projects": read_payload_rows("projects")}

@app.get("/api/revisions")
def list_revisions():
    return {"revisions": read_payload_rows("project_revisions")}

@app.get("/api/storage")
def storage_summary():
    return {
        "isolatedRoot": str(PORTABLE_ROOT),
        "protectedPaths": ["D:\\video agent"],
        "appsCount": len(read_payload_rows("apps")),
        "modelsCount": len(read_payload_rows("models")),
        "assetsCount": len(read_payload_rows("assets")),
        "projectsCount": len(read_payload_rows("projects")),
    }

@app.post("/api/verify-sha256")
def verify_sha256(relative_path: str, expected_sha256: str):
    target = assert_safe_path(relative_path)
    if not target.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    digest = hashlib.sha256(target.read_bytes()).hexdigest()
    return {"verified": digest.lower() == expected_sha256.lower(), "actual": digest}

frontend_dist = PORTABLE_ROOT / "Hub" / "frontend"
if (frontend_dist / "index.html").exists():
    app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="frontend")
