# Local AI Workstation Hub — Autonomous 2D Cartoon & Video Production Studio

[![License: MIT](https://img.shields.io/badge/License-MIT-cyan.svg)](./LICENSE)
[![Node.js >= 22.5](https://img.shields.io/badge/Node.js-%3E%3D22.5-green.svg)](https://nodejs.org/)

**Local AI Workstation Hub** is a local-first, offline-capable AI workstation, model/application manager, and autonomous 2D cartoon & Stickman Pro animation studio. Provide a single story title, short idea, complete script, or prompt and its **12-agent production pipeline** writes, casts, rigs, animates, voices (Nepali, English, or bilingual), lip-syncs, sound-designs, edits, watermarks, quality-checks, and exports finished **16:9** and **9:16 MP4** videos.

---

## Table of Contents

1. [System Requirements & Prerequisites](#1-system-requirements--prerequisites)
2. [How to Clone & Install from Git](#2-how-to-clone--install-from-git)
3. [How to Launch the App & UI (All 4 Methods)](#3-how-to-launch-the-app--ui-all-4-methods)
4. [1-Click Windows 10/11 PC Installer & Portable Edition](#4-1-click-windows-1011-pc-installer--portable-edition)
5. [UI Interface Overview & Navigation](#5-ui-interface-overview--navigation)
6. [Complete User Guide — Every Studio & Tool](#6-complete-user-guide--every-studio--tool)
   - [First-Run Setup & AI Provider Vault](#a-first-run-setup--ai-provider-vault)
   - [Auto Builder · AI Director (1-Input Autonomous MP4 Pipeline)](#b-auto-builder--ai-director-1-input-autonomous-mp4-pipeline)
   - [Video Production Studio (25-Stage Manual Control)](#c-video-production-studio-25-stage-manual-control)
   - [Animation Workspace (Stickman Pro, IK, Squash & Stretch, Motion Arcs & Timeline Zoom)](#d-animation-workspace-stickman-pro-ik-squash--stretch-motion-arcs--timeline-zoom)
   - [Voice & Audio Studio (Nepali / English TTS & Lip-Sync)](#e-voice--audio-studio-nepali--english-tts--lip-sync)
   - [Brand Watermark & Custom Logo Export Panel](#f-brand-watermark--custom-logo-export-panel)
   - [Models, Assets, Backups & Safety Guardrails](#g-models-assets-backups--safety-guardrails)
7. [Environment Variables & Configuration](#7-environment-variables--configuration)
8. [Repository Structure & NPM Commands](#8-repository-structure--npm-commands)
9. [Troubleshooting](#9-troubleshooting)
10. [License & Asset Terms](#10-license--asset-terms)

---

## 1. System Requirements & Prerequisites

Ensure these tools are installed before cloning and launching from Git:

| Requirement | Minimum / Recommended | Purpose |
| --- | --- | --- |
| **Git** | Any recent version | Clone repository and pull updates |
| **Node.js** | **v22.5 or newer** (LTS 22 / 24 recommended) | Required for built-in `node:sqlite`, Express API backend, and Vite React UI |
| **FFmpeg & FFprobe** | FFmpeg 4.4+ / 7.x in system `PATH` | Required to encode MP4s, burn `.srt` subtitles, apply brand watermark alpha overlays, and run Agent 12 verification |
| **OS** | Windows 10/11, Linux, or macOS | Web UI & server run on all OS; 1-Click PC Installer targets Windows 10/11 |
| **Optional: GPU / Local LLM** | NVIDIA GPU (`nvidia-smi`) / Ollama (`127.0.0.1:11434`) | Live VRAM telemetry & local LLM routing (built-in 4 GB VRAM safety limits) |

Verify prerequisites in your terminal:

```bash
git --version
node -v        # Must be v22.5.0 or higher
npm -v
ffmpeg -version
ffprobe -version
```

---

## 2. How to Clone & Install from Git

### Step 1: Clone the Git Repository
Replace `<REPO_URL>` with your repository URL:

```bash
git clone <REPO_URL> local-ai-workstation-hub
cd local-ai-workstation-hub
```

### Step 2: Install Dependencies

```bash
npm install
```

### Step 3: Set Up Environment File (Optional)
Create `.env` from `.env.example` (skip if running 100% offline with built-in synthesis):

```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env

# Windows Command Prompt (CMD)
copy .env.example .env
```

### Step 4: Updating Later from Git
Whenever you pull new updates from your Git repo:

```bash
git pull
npm install
npm run build
```

---

## 3. How to Launch the App & UI (All 4 Methods)

Choose the launch method that matches your workflow:

### Method 1: Development Launch (Recommended After Cloning)
Starts both the Express backend and Vite frontend together on port `3000`:

```bash
npm run dev
```
Then open your browser to: **`http://localhost:3000`**

### Method 2: Production Local Server Launch
Builds the optimized frontend bundle (`./dist`) and serves the full app cleanly:

```bash
npm run build
```

Then start the server:
```bash
# macOS / Linux
NODE_ENV=production npm start

# Windows PowerShell
$env:NODE_ENV="production"; npm start

# Windows Command Prompt (CMD)
set NODE_ENV=production && npm start
```
Then open your browser to: **`http://localhost:3000`**

### Method 3: Windows 10/11 Desktop Launcher (After 1-Click Setup or Portable ZIP)
Once installed on a Windows PC (see Section 4):
- Double-click **`START-WORKSTATION.bat`** inside your installation directory (or use the created Start Menu/Desktop shortcut). It starts the local server automatically and opens the UI in your default browser.
- Double-click **`STOP-WORKSTATION.bat`** to shut down the background workstation process cleanly.

### Method 4: Launch on a Custom Port or Localhost-Only Binding
If port `3000` is busy, override `PORT` and `WORKSTATION_HOST`:

```bash
# macOS / Linux
PORT=8080 WORKSTATION_HOST=127.0.0.1 npm run dev

# Windows PowerShell
$env:PORT="8080"; $env:WORKSTATION_HOST="127.0.0.1"; npm run dev
```
Then open **`http://127.0.0.1:8080`**.

---

## 4. 1-Click Windows 10/11 PC Installer & Portable Edition

To install **Local AI Workstation Hub** onto a Windows 10/11 PC as a standalone local installation:

1. Start the server locally (`npm run dev` or `npm start`).
2. In the UI top header or right-hand Context Inspector, click **1-Click PC Setup** (or visit `http://localhost:3000/api/release/one-click-installer`) to download `Local-AI-Workstation-Setup.cmd`, or click **Portable ZIP** (`./release/Local-AI-Workstation-Portable.zip`).
3. Double-click **`Local-AI-Workstation-Setup.cmd`** on Windows 10/11:
   - Opens a **Windows Forms graphical progress dialog** allowing you to pick an install folder (e.g., `D:\AI-Workstation-Hub`).
   - Enforces protected directory safety (refuses installing inside `D:\video agent` or OS system folders).
   - Verifies SHA-256 checksums, extracts `Hub/app/server.mjs`, writes `Logs\install.log`, and creates `START-WORKSTATION.bat`, `STOP-WORKSTATION.bat`, and `UNINSTALL-WORKSTATION.bat`.
   - For automated silent setup:
     ```bat
     Local-AI-Workstation-Setup.cmd /silent
     ```

---

## 5. UI Interface Overview & Navigation

When you open `http://localhost:3000`, the UI is organized into four clean areas:

1. **Top Header Bar**:
   - **Active View Title & Project Selector (`Project: ...`)**: Switch the active production project across all Creative Production tabs.
   - **Global Search**: Jump directly to apps, AI models, character rigs, or assets.
   - **Quick Installers**: `1-Click PC Setup` (.cmd) and `Portable ZIP` download buttons.
   - **Activity & Theme Controls**: Download Queue counter, Notification Centre bell, Dark/Light Theme toggle, and Context Inspector collapse button.
2. **Left Navigation Sidebar** (4 sections):
   - **`WORKSTATION`**: `Home Dashboard`, `AI Brain`, `AI Applications`, `AI Models`, `Downloads`, `Task Queue`, `Resource Monitor`, `Runtime and Engine Manager`, `Plugins and Skills`, `GitHub Explorer`.
   - **`CREATIVE PRODUCTION`**: `Auto Builder · AI Director`, `Video Production Studio`, `Story and Script Editor`, `Storyboard and AI Director`, `Character Factory`, `Character Library`, `Vector Asset Finder`, `Background and Prop Library`, `Animation Workspace`, `Voice and Audio Studio`, `Integrated Video Editor`, `Subtitles and Translation`, `Production Quality Control`.
   - **`PROJECT AND WORKFLOW MANAGEMENT`**: `Projects`, `Workflow Builder`, `Production Templates`, `Project History and Versions`, `Backup and Restore`, `Storage Manager`.
   - **`SYSTEM`**: `Settings`, `Security and Permissions`, `Updates`, `Notifications`, `Help and Diagnostics`.
3. **Main Workspace Canvas** (center): Interactive editors, live canvas previews, MP4 players, and management tables.
4. **Right Context Inspector** (collapsible): Live active project indicator, RAM/VRAM guardrail caps, disk free space, `D:\video agent` protection status, and Windows 1-Click Installer shortcuts.

---

## 6. Complete User Guide — Every Studio & Tool

### A. First-Run Setup & AI Provider Vault

1. On initial launch, the **First-Run Wizard** offers to register starter local tools and models into your isolated workstation root.
2. Open **AI Brain** or **Settings** to configure:
   - **Offline Mode**: Toggle ON to guarantee zero outbound network calls.
   - **Cloud API Providers** (Gemini, OpenRouter, OpenAI-compatible, Anthropic): API keys are encrypted on disk with **AES-256-GCM** inside `.workstation-vault.json` and are never exposed in UI responses or exported backups.
   - **Hardware Guardrails**: Set GPU VRAM Cap (default `3600 MB`) and serialized GPU job execution.

### B. Auto Builder · AI Director (1-Input Autonomous MP4 Pipeline)

Go to **`CREATIVE PRODUCTION → Auto Builder · AI Director`** to generate complete animated cartoons automatically:

1. **Preflight Check & 1-Click Missing Tool/Skill Installer**:
   - Checks `ffmpeg`, `ffprobe`, voice/lip-sync tools (`piper-tts`, `rhubarb-lipsync`, `whisper-cpp`), and AI Director skills (`nepali-story-skill`, `cartoon-director-skill`, `lipsync-qc-skill`).
   - Click **Install Tool** or **Install Skill** on any missing dependency right from the preflight banner.
2. **Fill in the Production Brief**:
   - **Input Mode**: `Story Title`, `Short Idea`, `Complete Script` (preserves your exact dialogue), or `Prompt`.
   - **Language**: `Nepali`, `English`, or `Bilingual (Nepali + English)`.
   - **Aspect Ratio**: `16:9` (1920x1080), `9:16` (1080x1920), or `Both`.
   - **Production Mode**:
     - **Full Auto**: Runs all 14 stages through final Agent 12 QC automatically.
     - **Pro Control (Mode B)**: Pauses after **Stage 7 (Storyboard & Cinematography)** so you can customize camera shot types, character dialogue turns, emotion tags, and action beats before clicking **Resume Production**.
   - **Export Brand Watermark & Logo Badge** (optional expandable section): Attach a studio text badge or custom uploaded logo before rendering.
3. **Inspect & Download Deliverables**:
   - Stream the finished 16:9 and 9:16 MP4 videos directly in the UI and download `.mp4`, `.srt` subtitles, script JSON, dialogue sheet, storyboard, asset manifest, and Agent 12 FFprobe QC report.

### C. Video Production Studio (25-Stage Manual Control)

Go to **`CREATIVE PRODUCTION → Video Production Studio`** (or jump directly via sidebar tabs):

- **Stage / Timeline**: Preview scenes, transitions, and 25-stage checklist progress.
- **Story & Script**: Rewrite stories, edit dialogue per character, or run **AI Polish**.
- **Storyboard & Director**: Adjust shot types (`establishing`, `wide`, `medium`, `close_up`, `extreme_close_up`, `two_shot`, `over_shoulder`, `reaction`), cast assignments, **Auto-Fetch Story Pack**, and **Auto-Cast Voices**.
- **Post / Subtitles & Credits**: Export `.srt` subtitles, run Rhubarb-compatible lip-sync JSON cues (`X, A..F`), generate escaped SVG thumbnails, and download YouTube/Shorts publish packs.
- **Integrated Video Editor**: Reorder, duplicate, or delete scenes, adjust the **Brand Watermark & Logo Overlay**, and click **Render MP4**.
- **Production QC**: Verify character rig readiness, continuity rules, and commercial asset licensing before distribution.

### D. Animation Workspace (Stickman Pro, IK, Squash & Stretch, Motion Arcs & Timeline Zoom)

Go to **`CREATIVE PRODUCTION → Animation Workspace`** to animate skeletal 2D rigs and Stickman Pro characters:

- **2-Bone IK Rig & Floor Locking**:
  - Drag wrists, ankles, elbows, knees, chest, or hip directly on the SVG stage.
  - Lock feet to the floor (`Lock Feet to Floor`, `Auto-Plant Walk`), toggle limb pins, and aim **IK Pole Vector** handles (or click **Flip Bend**).
- **Automatic Squash & Stretch Curves**:
  - Enable **Auto Squash & Stretch** to automatically compress/elongate limbs and torso during fast jump takeoffs and floor impact frames, with live intensity, volume preservation, and **Bake Curve to Keyframes**.
- **Predictive Motion Path Arcs**:
  - Enable wrist (`handL`, `handR`) and ankle (`footL`, `footR`) **Motion Path Arcs** with speed spacing beads and drag cubic Bezier tangent handles (`in` / `out`), or click **Smooth Arc Handles**.
- **Zoomable Multi-Second Dope Sheet Timeline**:
  - Adjust **Span (`-1s` / `+1s`, `2s`–`30s`)** for multi-second choreography.
  - Use **Zoom Out**, **Zoom In**, **Zoom Slider (`33%`–`233%`)**, **`100%` Reset**, **Fit**, **Focus Playhead (`F...`)**, or `Ctrl`/`Alt` + **Mouse Wheel** to switch effortlessly between multi-second macro timing and frame-accurate keyframe tweaks.
  - Scrub using the **Timecode & Seconds Ruler**, click **Overview Minimap** brackets when zoomed in, set `12fps`/`24fps`, `On 1s`/`2s`/`3s` exposure holds, **Onion Skinning**, smear trails, impact bursts, and prop attachments (`energy_blade`, `staff`, etc.).

### E. Voice & Audio Studio (Nepali / English TTS & Lip-Sync)

Go to **`CREATIVE PRODUCTION → Voice and Audio Studio`**:

- Synthesize **Nepali (Devanagari)** and **English** voice lines with character profiles, emotion (`warm`, `excited`, `sad`, `angry`, `comedy`), speaking speed, and pitch scale.
- Inspect real-time WAV playback and audio-aligned mouth viseme timelines (`X, A–F`).
- Search and preview sound effects and ambient beds (`footsteps`, `forest wind`, `birds`, `comedy boing`, `flute`).

### F. Brand Watermark & Custom Logo Export Panel

Available in **Integrated Video Editor** (`Video Editor & Export`), **Auto Builder · AI Director**, and globally in **Settings**:

- **Studio Brand Badge**: Pure RGBA PNG studio badge with customizable **Badge Text**, **Subtext**, and **6 Accent Swatches / Custom Hex**.
- **Custom Logo Upload**: Upload **PNG, JPG, WebP, or SVG** files (client-side rasterized to clean PNG up to 2 MB and magic-byte validated on server).
- **Alpha & Position Controls**: Choose `Top Left`, `Top Right`, `Bottom Left`, `Bottom Right`, or `Center`, tune **Opacity (`5%–100%`)**, **Scale (`8%–35%`)**, and **Margin (`4–72 px`)** with a live 16:9 / 9:16 preview before FFmpeg alpha compositing.

### G. Models, Assets, Backups & Safety Guardrails

- **Asset & Character Libraries**: Import SVGs safely (scripts & event handlers automatically stripped), deduplicate by SHA-256, quarantine unclear-license items, and promote visual assets directly into rigged characters.
- **Model Hub & Resource Monitor**: Estimates RAM/VRAM load before staging models and guards 4 GB VRAM systems against accidental OOM downloads.
- **Backup & Restore**: Create SHA-256 verified ZIP snapshots of settings, projects, and character rigs; restoring automatically creates a pre-restore safety snapshot first.
- **Protected Path Policy**: `D:\video agent` and OS system folders are strictly write-blocked across Settings, installers, and archive extractors.

---

## 7. Environment Variables & Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | Port for Express API + Web UI |
| `WORKSTATION_HOST` | `0.0.0.0` | Listen address (`127.0.0.1` for strictly local access) |
| `NODE_ENV` | `development` | Set to `production` to serve built `./dist` static UI |
| `GEMINI_API_KEY` | *(empty)* | Optional Gemini API key for cloud AI Brain requests |
| `APP_URL` | *(empty)* | Optional external URL when hosted behind a reverse proxy |
| `WORKSTATION_DATA_DIR` | `./data` | Persistent directory for SQLite (`workstation.db`), vault, audio, assets, backups, and MP4 outputs |
| `WORKSTATION_PROJECT_ROOT` | `process.cwd()` | Project root path |
| `WORKSTATION_SKIP_AUTOBUILD_RELEASE` | unset | Set to `1` to skip auto-building `release/` ZIP on startup |

---

## 8. Repository Structure & NPM Commands

### Key Project Directories
```text
├── server.ts                  # Express + Vite server entry point
├── server/                    # Backend modules (SQLite DB, FFmpeg studio & director engines, watermark, security, portable builder)
├── src/                       # React + TypeScript + Tailwind UI components, skeleton & timeline zoom engines
├── docs/                      # Architecture, agent roles, pipeline stages, and hardware notes
├── tests/workstation.test.ts  # Automated unit, security, FFmpeg MP4, watermark, & installer verification suite
├── release/                   # Generated Windows 1-Click Installer & Portable Edition ZIP + SHA256SUMS
├── data/                      # Local SQLite database, encrypted vault, audio, assets, backups, and output MP4s (gitignored)
├── .env.example               # Template environment variables
├── LICENSE                    # MIT License
└── README.md                  # Documentation (this file)
```

### NPM Commands

| Command | Action |
| --- | --- |
| `npm run dev` | Start dev server (`tsx server.ts`) at `http://localhost:3000` |
| `npm run build` | Build production frontend into `./dist` |
| `npm start` | Start server (`tsx server.ts`; combine with `NODE_ENV=production` after `npm run build`) |
| `npm run lint` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npm test` | Run full Vitest suite (25+ integration & unit checks) |
| `npm run clean` | Clean build artifacts (`dist/`, `server.js`) |

---

## 9. Troubleshooting

- **`Cannot find module 'node:sqlite'` error**:
  - Upgrade Node.js to **v22.5 or newer** (`node -v`). Built-in `node:sqlite` is not present in Node 18 or 20.
- **MP4 rendering or Auto Builder fails**:
  - Confirm `ffmpeg -version` and `ffprobe -version` execute cleanly in the same terminal where you start the server.
- **Port `3000` is already in use**:
  - Run with a custom port, e.g. `PORT=3050 npm run dev`.
- **Browser displays old UI after `git pull`**:
  - Run `npm install && npm run build`, restart the server, and hard-refresh the browser tab.
- **Blocked write to `D:\video agent`**:
  - Intentional protection rule in `server/security.ts`. Pick another root folder such as `D:\AI-Workstation-Hub`.
- **Full health verification after cloning**:
  - Run `npm run lint && npm run build && npm test`.

---

## 10. License & Asset Terms

- **Software License**: Distributed under the **MIT License** — see [`LICENSE`](./LICENSE) for full terms.
- **Bundled Vector/Audio Assets**: Sample built-in studio packs are marked **CC0 1.0** or **CC-BY-4.0**; unclear-license downloads are quarantined by default until reviewed.
- **Third-Party Binaries**: External tools you install or point to locally (such as FFmpeg, Piper TTS, Rhubarb Lip Sync, Whisper.cpp, or Ollama) remain subject to their own respective open-source licenses.
