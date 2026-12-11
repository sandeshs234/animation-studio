import { ZipArchive } from 'archiver';
import fs from 'node:fs';
import path from 'node:path';
import { ReleaseArtifact } from '../src/types/workstation.js';
import { sha256File } from './security.js';

const START_BAT = `@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Local AI Workstation Hub - Launcher

REM 1. Locate own installation directory (trailing backslash trimmed)
set "HUB_ROOT=%~dp0"
if "%HUB_ROOT:~-1%"=="\\" set "HUB_ROOT=%HUB_ROOT:~0,-1%"
cd /d "%HUB_ROOT%"

echo ============================================================
echo   Local AI Workstation Hub - Portable Edition v1.0.0
echo   Root: %HUB_ROOT%
echo ============================================================

REM 2. Check OS architecture (Windows 64-bit)
if not "%PROCESSOR_ARCHITECTURE%"=="AMD64" (
  if not "%PROCESSOR_ARCHITEW6432%"=="AMD64" (
    echo [ERROR] Windows 64-bit is required.
    pause
    exit /b 1
  )
)

REM 3. Protect D:\\video agent (explicit read-only guard)
if /i "%HUB_ROOT%"=="D:\\video agent" (
  echo [SECURITY] Refusing to run inside protected directory D:\\video agent.
  pause
  exit /b 1
)

REM 4. Verify required files
if not exist "%HUB_ROOT%\\Hub\\backend\\main.py" (
  echo [ERROR] Missing Hub\\backend\\main.py. Extract the full Portable ZIP first.
  pause
  exit /b 1
)

REM 5. Prevent duplicate instance if port 8765 is already bound by this workstation
set "PID_FILE=%HUB_ROOT%\\Data\\workstation.pid"
if exist "%PID_FILE%" (
  set /p EXISTING_PID=<"%PID_FILE%"
  tasklist /FI "PID eq !EXISTING_PID!" 2>nul | find "!EXISTING_PID!" >nul
  if !errorlevel! equ 0 (
    echo [INFO] Local AI Workstation Hub is already running (PID !EXISTING_PID!).
    start "" "http://127.0.0.1:8765"
    exit /b 0
  ) else (
    del /q "%PID_FILE%" 2>nul
  )
)

REM 6. Locate isolated Python runtime first, fall back to read-only system Python probe
set "PY_BIN="
if exist "%HUB_ROOT%\\Runtime\\Python\\python.exe" (
  set "PY_BIN=%HUB_ROOT%\\Runtime\\Python\\python.exe"
) else (
  for /f "delims=" %%P in ('where python 2^>nul') do (
    if not defined PY_BIN set "PY_BIN=%%P"
  )
)

if not defined PY_BIN (
  echo [ERROR] No Python 3.11 or 3.12 runtime found in Runtime\\Python or PATH.
  echo Place Python 3.12 / 3.11 Windows embeddable inside "%HUB_ROOT%\\Runtime\\Python"
  echo or install Python 3.12 without modifying your D:\\video agent environment.
  pause
  exit /b 1
)

echo [INFO] Using Python: %PY_BIN%
set "WORKSTATION_PORTABLE_ROOT=%HUB_ROOT%"
set "WORKSTATION_HOST=127.0.0.1"
set "WORKSTATION_PORT=8765"
set "PYTHONNOUSERSITE=1"

REM 7. Start isolated backend via PowerShell Start-Process so PID is tracked safely
powershell -NoProfile -Command ^
  "$p = Start-Process -FilePath '%PY_BIN%' -ArgumentList '-m','uvicorn','main:app','--host','127.0.0.1','--port','8765' -WorkingDirectory '%HUB_ROOT%\\Hub\\backend' -WindowStyle Hidden -PassThru; $p.Id | Out-File -FilePath '%PID_FILE%' -Encoding ascii"

timeout /t 2 /nobreak >nul

REM 8. Launch Tauri desktop shell if compiled, otherwise open localhost UI in default browser
if exist "%HUB_ROOT%\\Hub\\desktop\\local-ai-workstation.exe" (
  start "" "%HUB_ROOT%\\Hub\\desktop\\local-ai-workstation.exe"
) else (
  start "" "http://127.0.0.1:8765"
)

echo [READY] Local AI Workstation Hub started on http://127.0.0.1:8765
exit /b 0
`;

const STOP_BAT = `@echo off
setlocal EnableExtensions EnableDelayedExpansion
set "HUB_ROOT=%~dp0"
if "%HUB_ROOT:~-1%"=="\\" set "HUB_ROOT=%HUB_ROOT:~0,-1%"
set "PID_FILE=%HUB_ROOT%\\Data\\workstation.pid"

if not exist "%PID_FILE%" (
  echo [INFO] No active workstation PID file found. Nothing to stop.
  exit /b 0
)

set /p TARGET_PID=<"%PID_FILE%"
if "%TARGET_PID%"=="" (
  del /q "%PID_FILE%" 2>nul
  exit /b 0
)

REM Verify process belongs to python/uvicorn/workstation before stopping
powershell -NoProfile -Command ^
  "$proc = Get-CimInstance Win32_Process -Filter \"ProcessId = %TARGET_PID%\" -ErrorAction SilentlyContinue; if ($proc -and ($proc.CommandLine -match 'uvicorn|local-ai-workstation')) { Stop-Process -Id %TARGET_PID% -Force; Write-Host '[OK] Stopped workstation process PID %TARGET_PID%' } else { Write-Host '[SAFEGUARD] PID %TARGET_PID% does not match workstation process; left untouched.' }"

del /q "%PID_FILE%" 2>nul
exit /b 0
`;

const PYTHON_MAIN = `import os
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
            raise HTTPException(status_code=403, detail="Protected directory D:\\\\video agent cannot be modified")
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
        "protectedPathGuard": "D:\\\\video agent",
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
        "protectedPaths": ["D:\\\\video agent"],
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
`;

const PYTHON_TESTS = `import unittest
from pathlib import Path
from fastapi.testclient import TestClient
import main

class TestWorkstationBackend(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)

    def test_health(self):
        r = self.client.get("/api/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "ok")

    def test_path_traversal_blocked(self):
        r = self.client.post("/api/verify-sha256?relative_path=../../Windows/System32/cmd.exe&expected_sha256=abc")
        self.assertEqual(r.status_code, 400)

    def test_hardware_and_shared_registries(self):
        self.assertEqual(self.client.get("/api/hardware").status_code, 200)
        self.assertEqual(self.client.get("/api/assets").status_code, 200)
        self.assertEqual(self.client.get("/api/characters").status_code, 200)
        self.assertEqual(self.client.get("/api/projects").status_code, 200)
        self.assertEqual(self.client.get("/api/storage").status_code, 200)

if __name__ == "__main__":
    unittest.main()
`;

const TAURI_CONF = `{
  "$schema": "https://schema.tauri.app/config/2",
  "productName": "AI Workstation Hub",
  "version": "1.0.0",
  "identifier": "com.localai.workstationhub",
  "build": {
    "frontendDist": "../frontend",
    "devUrl": "http://127.0.0.1:8765"
  },
  "app": {
    "windows": [
      {
        "title": "AI Workstation Hub",
        "width": 1366,
        "height": 840,
        "minWidth": 1100,
        "minHeight": 720,
        "resizable": true
      }
    ],
    "security": {
      "csp": "default-src 'self' http://127.0.0.1:8765; img-src 'self' data: blob:; media-src 'self' blob: http://127.0.0.1:8765"
    }
  }
}`;

const CARGO_TOML = `[package]
name = "local-ai-workstation-hub"
version = "1.0.0"
edition = "2021"

[build-dependencies]
tauri-build = { version = "2", features = [] }

[dependencies]
tauri = { version = "2", features = [] }
serde = { version = "1", features = ["derive"] }
`;

const TAURI_MAIN_RS = `#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Local AI Workstation Hub");
}
`;

const INNO_SETUP_ISS = `; Inno Setup 6 Script for Local-AI-Workstation-Setup.exe
[Setup]
AppName=Local AI Workstation Hub
AppVersion=1.0.0
DefaultDirName=D:\\AI-Workstation-Hub
DefaultGroupName=Local AI Workstation Hub
OutputDir=..\\..\\..\\release
OutputBaseFilename=Local-AI-Workstation-Setup
Compression=lzma2/normal
SolidCompression=yes
PrivilegesRequired=lowest

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Additional icons:"; Flags: unchecked
Name: "startmenu"; Description: "Create a Start &Menu shortcut"; GroupDescription: "Additional icons:"

[Files]
Source: "..\\..\\..\\portable-dist\\Local-AI-Workstation-Hub\\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\\Local AI Workstation Hub"; Filename: "{app}\\START-WORKSTATION.bat"; Tasks: startmenu
Name: "{autodesktop}\\Local AI Workstation Hub"; Filename: "{app}\\START-WORKSTATION.bat"; Tasks: desktopicon

[UninstallDelete]
; Preserves Workspaces, Models, Output, and Data unless user explicitly deletes them
Type: filesandordirs; Name: "{app}\\Cache"
`;

const DOCS: Record<string, string> = {
  'README.md': `# Local AI Workstation Hub (v1.0.0)

Local-first, offline-capable Windows 11 AI Workstation, Application Manager, Model Hub, AI Brain Orchestrator, and Automated 2D Cartoon & Video Production Studio.

## Quick Start (Portable Edition)
1. Extract \`Local-AI-Workstation-Portable.zip\` to \`D:\\AI-Workstation-Hub\` (never inside \`D:\\video agent\`).
2. Double-click \`START-WORKSTATION.bat\`.
3. Complete the read-only First-Run Hardware Audit.
4. Approve only the tools and models you want to install.

## Safe Isolation
- Existing projects at \`D:\\video agent\` are explicitly protected and never modified.
- No global Python, CUDA, or system PATH changes are made.
`,
  'INSTALLATION.md': `# Installation Guide\n\n## Portable Installation\nExtract the ZIP anywhere on Drive D: (recommended: \`D:\\AI-Workstation-Hub\`) and run \`START-WORKSTATION.bat\`.\n\n## Standard Installer (Windows Build)\nCompile \`Hub/desktop/installer/Local-AI-Workstation-Setup.iss\` using Inno Setup 6 on Windows 11 after running \`npm run build\` and \`cargo tauri build\`.`,
  'PORTABLE-MODE.md': `# Portable Mode\n\nAll configuration, SQLite databases, logs, caches, models, and projects stay strictly inside the extracted workstation directory. Zero Windows Registry or global PATH entries are required.`,
  'OFFLINE-MODE.md': `# Offline Mode\n\nAfter downloading desired local engines (Ollama, Piper TTS, Whisper.cpp, Synfig, FFmpeg) and models, enable Offline Mode in Settings. The AI Video Production Studio includes a built-in deterministic offline planner and 2D puppet rig renderer that operate with zero internet access.`,
  'APPLICATION-MANAGER.md': `# Application Manager\n\nSearch across 18 AI & creative categories, inspect verified licenses and GPU suitability, and approve staged installations into isolated directories with health verification and rollback.`,
  'MODEL-MANAGER.md': `# Model Manager\n\nManage GGUF, Ollama, SD 1.5 Checkpoints, LoRA, VAE, Piper TTS, and Whisper models in a single deduplicated \`Models\\\` hierarchy with SHA256 verification and 4GB VRAM warnings.`,
  'AI-PROVIDER-SETUP.md': `# AI Provider Setup (AI Brain)\n\nConfigure Local Ollama (\`127.0.0.1:11434\`), OpenRouter, OmniRoute, or any OpenAI-compatible endpoint. API keys are stored only on the backend vault and never exported or sent back to UI views.`,
  'SECURITY.md': `# Security Architecture\n\n- Localhost-only default binding (\`127.0.0.1\`)\n- Path traversal and ZIP-slip verification on every archive and file operation\n- Explicit protection block for \`D:\\video agent\`\n- Server-side encrypted secret storage\n- No arbitrary AI-generated shell execution`,
  'TROUBLESHOOTING.md': `# Troubleshooting\n\n- **4GB VRAM Out-of-Memory**: Enable Serialized GPU Queue in Settings and prefer 3B Q4_K_M LLMs or 2D puppet rendering.\n- **Port Conflict**: Run \`STOP-WORKSTATION.bat\` before relaunching.`,
  'HARDWARE-COMPATIBILITY.md': `# Hardware Compatibility Report (ASUS TUF A15 / RTX 3050 4GB)\n\n- **Optimal**: FFmpeg, Synfig Studio, Piper TTS, Whisper.cpp Base/Small, Rhubarb Lip Sync, Qwen2.5-3B Q4_K_M.\n- **Constrained (4GB VRAM)**: ComfyUI (SD 1.5 \`--lowvram\`), Krita AI Diffusion (SD 1.5 preset).\n- **Not Recommended**: FLUX.1 12B, unquantized 7B+ LLMs, high-res AnimateDiff clips.`,
  'BUILD-INSTRUCTIONS.md': `# Build Instructions\n\n1. Frontend: \`npm install && npm run build\`\n2. Copy \`dist/\` into \`Hub/frontend/\`\n3. Python Backend: \`pip install -r Hub/backend/requirements.txt\` into isolated \`Runtime/Python\`\n4. Desktop Shell (Windows 11): \`cd Hub/desktop && cargo tauri build\`\n5. Installer: Compile \`Hub/desktop/installer/Local-AI-Workstation-Setup.iss\` with Inno Setup 6.`,
  'CHANGELOG.md': `# Changelog\n\n## v1.0.0\n- Initial release of Local AI Workstation Hub, 18-category App Store, Model Manager, AI Brain, 25-stage AI Video Production Studio, Runtime & Integration Managers, Backup Centre, and Portable ZIP distribution.`,
  'LICENSES.md': `# Third-Party Open-Source Licenses\n\nLocal AI Workstation Hub integrates open-source tools under MIT, Apache-2.0, BSD-3-Clause, LGPL-2.1, and GPL-3.0 licenses. Separately downloadable tools (ComfyUI, Synfig, Krita, Blender, Ollama, FFmpeg, Piper, Whisper.cpp) retain their respective upstream licenses and must be downloaded from official sources.`,
};

function zipDirectory(sourceDir: string, outZipPath: string, rootFolderName: string, excludeDirs: string[] = []): Promise<void> {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(outZipPath), { recursive: true });
    const output = fs.createWriteStream(outZipPath);
    const archive = new ZipArchive({ zlib: { level: 6 } });

    output.on('close', () => resolve());
    archive.on('error', (err: Error) => reject(err));
    archive.pipe(output);

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (excludeDirs.includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        const rel = path.relative(sourceDir, full).replace(/\\/g, '/');
        if (entry.isDirectory()) {
          // Ensure empty directories are preserved inside portable tree
          archive.append(Buffer.alloc(0), { name: `${rootFolderName}/${rel}/` });
          walk(full);
        } else if (entry.isFile()) {
          archive.file(full, { name: `${rootFolderName}/${rel}` });
        }
      }
    };
    walk(sourceDir);
    archive.finalize();
  });
}

export async function buildPortableRelease(projectRoot: string): Promise<{
  artifacts: ReleaseArtifact[];
  manifestPath: string;
}> {
  const portableRoot = path.join(projectRoot, 'portable-dist', 'Local-AI-Workstation-Hub');
  const releaseDir = path.join(projectRoot, 'release');
  fs.mkdirSync(releaseDir, { recursive: true });

  // Build isolated D:\AI-Workstation-Hub portable folder hierarchy
  const dirs = [
    'Hub/backend/tests',
    'Hub/frontend',
    'Hub/desktop/src-tauri/src',
    'Hub/desktop/installer',
    'Hub/config',
    'Runtime/Python',
    'Runtime/FFmpeg',
    'Runtime/Shared',
    'Applications/ComfyUI',
    'Applications/Synfig',
    'Applications/Krita',
    'Applications/TTS',
    'Applications/Optional-Tools',
    'Models/Checkpoints',
    'Models/AnimateDiff',
    'Models/VAE',
    'Models/LoRA',
    'Models/TTS',
    'Models/LLM',
    'Models/Downloads',
    'Workspaces/Characters',
    'Workspaces/Backgrounds',
    'Workspaces/Assets',
    'Workspaces/Sounds',
    'Workspaces/Actions',
    'Workspaces/Projects',
    'Workspaces/Templates',
    'Output/Images',
    'Output/Animation',
    'Output/Video-9x16',
    'Output/Video-16x9',
    'Output/Audio',
    'Data/database',
    'Data/manifests',
    'Data/settings',
    'Data/installation-state',
    'Cache/Downloads',
    'Cache/Temporary',
    'Cache/Preview',
    'Logs',
    'Backups',
    'Launcher',
    'Docs',
  ];

  for (const d of dirs) {
    fs.mkdirSync(path.join(portableRoot, d), { recursive: true });
  }

  fs.writeFileSync(path.join(portableRoot, 'START-WORKSTATION.bat'), START_BAT, 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'STOP-WORKSTATION.bat'), STOP_BAT, 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Launcher', 'START-WORKSTATION.bat'), START_BAT, 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Launcher', 'STOP-WORKSTATION.bat'), STOP_BAT, 'utf8');

  fs.writeFileSync(path.join(portableRoot, 'Hub/backend/main.py'), PYTHON_MAIN, 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Hub/backend/tests/test_backend.py'), PYTHON_TESTS, 'utf8');
  fs.writeFileSync(
    path.join(portableRoot, 'Hub/backend/requirements.txt'),
    'fastapi==0.115.6\nuvicorn==0.34.0\npsutil==6.1.1\nhttpx==0.28.1\npydantic==2.10.4\n',
    'utf8'
  );

  fs.writeFileSync(path.join(portableRoot, 'Hub/desktop/src-tauri/tauri.conf.json'), TAURI_CONF, 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Hub/desktop/src-tauri/Cargo.toml'), CARGO_TOML, 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Hub/desktop/src-tauri/src/main.rs'), TAURI_MAIN_RS, 'utf8');
  fs.writeFileSync(path.join(portableRoot, 'Hub/desktop/installer/Local-AI-Workstation-Setup.iss'), INNO_SETUP_ISS, 'utf8');

  fs.writeFileSync(
    path.join(portableRoot, 'Hub/config/workstation.default.json'),
    JSON.stringify(
      {
        version: '1.0.0',
        isolatedRoot: 'D:\\AI-Workstation-Hub',
        protectedPaths: ['D:\\video agent'],
        targetHardware: 'ASUS TUF Gaming A15 (RTX 3050 4GB VRAM / 16GB RAM)',
        separatelyDownloadableComponents: [
          'Python 3.12 / 3.11 Windows Embeddable (Runtime/Python)',
          'FFmpeg 7.1 Windows Static Binary (Runtime/FFmpeg)',
          'Ollama / ComfyUI / Synfig / Krita / Piper TTS / Models (via App & Model Manager)',
        ],
      },
      null,
      2
    ),
    'utf8'
  );

  // Copy built dist/ frontend into Hub/frontend if available
  const distDir = path.join(projectRoot, 'dist');
  if (fs.existsSync(distDir)) {
    fs.cpSync(distDir, path.join(portableRoot, 'Hub/frontend'), { recursive: true, force: true });
  } else {
    fs.writeFileSync(
      path.join(portableRoot, 'Hub/frontend/README.txt'),
      'Run `npm run build` from source root and copy `dist/` contents here before launching desktop shell.',
      'utf8'
    );
  }

  for (const [docName, docBody] of Object.entries(DOCS)) {
    if (docName === 'README.md') {
      fs.writeFileSync(path.join(portableRoot, 'README.md'), docBody, 'utf8');
    } else {
      fs.writeFileSync(path.join(portableRoot, 'Docs', docName), docBody, 'utf8');
    }
  }

  const portableZip = path.join(releaseDir, 'Local-AI-Workstation-Portable.zip');
  const sourceZip = path.join(releaseDir, 'Local-AI-Workstation-Source.zip');

  await zipDirectory(portableRoot, portableZip, 'Local-AI-Workstation-Hub');
  await zipDirectory(projectRoot, sourceZip, 'local-ai-workstation-source', [
    'node_modules',
    'release',
    'portable-dist',
    'data',
    '.git',
  ]);

  const portableSha = sha256File(portableZip);
  const sourceSha = sha256File(sourceZip);
  const now = new Date().toISOString();

  const checksumsText = `${portableSha}  Local-AI-Workstation-Portable.zip\n${sourceSha}  Local-AI-Workstation-Source.zip\n`;
  const checksumPath = path.join(releaseDir, 'SHA256SUMS.txt');
  fs.writeFileSync(checksumPath, checksumsText, 'utf8');

  const artifacts: ReleaseArtifact[] = [
    {
      name: 'Portable Edition (Windows 11)',
      filename: 'Local-AI-Workstation-Portable.zip',
      description: 'Complete portable D:\\AI-Workstation-Hub directory layout, START/STOP batch launchers, Python FastAPI backend, Tauri 2 config, Inno Setup script, and all 13 documentation guides.',
      sizeBytes: fs.statSync(portableZip).size,
      sha256: portableSha,
      generatedAt: now,
      downloadUrl: '/api/release/download/Local-AI-Workstation-Portable.zip',
      available: true,
    },
    {
      name: 'Complete Source Code Archive',
      filename: 'Local-AI-Workstation-Source.zip',
      description: 'Full React + TypeScript + Express + SQLite + Python FastAPI + automated test suite source archive.',
      sizeBytes: fs.statSync(sourceZip).size,
      sha256: sourceSha,
      generatedAt: now,
      downloadUrl: '/api/release/download/Local-AI-Workstation-Source.zip',
      available: true,
    },
    {
      name: 'SHA256 Checksums',
      filename: 'SHA256SUMS.txt',
      description: 'Cryptographic SHA256 verification file for release packages.',
      sizeBytes: fs.statSync(checksumPath).size,
      sha256: sha256File(checksumPath),
      generatedAt: now,
      downloadUrl: '/api/release/download/SHA256SUMS.txt',
      available: true,
    },
  ];

  const manifestPath = path.join(releaseDir, 'release-manifest.json');
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        product: 'Local AI Workstation Hub',
        version: '1.0.0',
        generatedAt: now,
        windowsInstallerNote:
          'Local-AI-Workstation-Setup.exe is not precompiled on Linux; reproducible Inno Setup (.iss) and Tauri 2 build scripts are included inside Hub/desktop/.',
        artifacts,
      },
      null,
      2
    ),
    'utf8'
  );

  return { artifacts, manifestPath };
}
