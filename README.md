# Local AI Workstation Hub — Autonomous 2D Cartoon & Video Production Studio

**Local AI Workstation Hub** is a local-first, offline-capable AI workstation, model/application manager, and autonomous 2D cartoon & Stickman Pro animation studio. Give it a single story title, idea, complete script, or prompt and its **12-agent production pipeline** plans, writes, casts, rigs, animates, voices (Nepali, English, or bilingual), lip-syncs, sound-designs, edits, watermarks, quality-checks, and exports finished **16:9** and **9:16 MP4** videos.

---

## Table of Contents

1. [System Requirements & Prerequisites](#1-system-requirements--prerequisites)
2. [Install & Run from Git Repository (Developers & All OS)](#2-install--run-from-git-repository-developers--all-os)
3. [1-Click Windows 10/11 PC Installer & Portable Edition](#3-1-click-windows-1011-pc-installer--portable-edition)
4. [Environment Variables & Configuration](#4-environment-variables--configuration)
5. [First-Run Setup & AI Provider Security](#5-first-run-setup--ai-provider-security)
6. [Complete User Guide — Every Workspace Explained](#6-complete-user-guide--every-workspace-explained)
   - [Auto Builder · AI Director (Autonomous MP4 Pipeline)](#a-auto-builder--ai-director-autonomous-mp4-pipeline)
   - [Video Production Studio (25-Stage Manual Control)](#b-video-production-studio-25-stage-manual-control)
   - [Animation Workspace (Stickman Pro, IK, Squash & Stretch, Motion Arcs)](#c-animation-workspace-stickman-pro-ik-squash--stretch-motion-arcs)
   - [Voice & Audio Studio (Nepali / English TTS & Lip-Sync)](#d-voice--audio-studio-nepali--english-tts--lip-sync)
   - [Brand Watermark & Custom Logo Export Settings](#e-brand-watermark--custom-logo-export-settings)
   - [Workstation Hub, Models, Backups & Security](#f-workstation-hub-models-backups--security)
7. [NPM Scripts & Verification Commands](#7-npm-scripts--verification-commands)
8. [Troubleshooting](#8-troubleshooting)

---

## 1. System Requirements & Prerequisites

Before cloning and running from source, ensure these tools are installed on your machine:

| Requirement | Minimum / Recommended | Why It Is Needed |
| --- | --- | --- |
| **Git** | Any recent version | Clone the repository and manage updates |
| **Node.js** | **v22.5 or newer** (LTS 22 / 24 recommended) | Required for built-in `node:sqlite` (`DatabaseSync`), Express backend, and Vite frontend |
| **FFmpeg & FFprobe** | FFmpeg 4.4+ / 7.x in system `PATH` | Required to encode MP4 videos, burn `.srt` subtitles, composite brand watermarks, and run Agent 12 FFprobe checks |
| **OS** | Windows 10/11, Linux, or macOS | Full web UI runs cross-platform; 1-Click Installer targets Windows 10/11 |
| **Optional: GPU / Local LLM** | NVIDIA GPU (`nvidia-smi`) / Ollama (`127.0.0.1:11434`) | Hardware telemetry & local LLM routing (4 GB VRAM guardrails built in) |

> **Verify prerequisites in your terminal:**
> ```bash
> git --version
> node -v        # Must be v22.5.0 or higher
> npm -v
> ffmpeg -version
> ffprobe -version
> ```

---

## 2. Install & Run from Git Repository (Developers & All OS)

### Step 1: Clone the repository
Replace `<REPO_URL>` with your Git repository URL:

```bash
git clone <REPO_URL> local-ai-workstation-hub
cd local-ai-workstation-hub
```

### Step 2: Install Node dependencies

```bash
npm install
```

### Step 3: Configure environment variables (optional for offline mode)
Copy the template file to `.env`:

```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

Edit `.env` if you want Gemini cloud routing or custom ports/paths (the app also works **100% offline** using built-in deterministic studio synthesis and local models without cloud keys).

### Step 4: Start the workstation

**Development mode (Vite middleware + Express API on port 3000):**
```bash
npm run dev
```

**Production build & start:**
```bash
npm run build

# macOS / Linux
NODE_ENV=production npm start

# Windows PowerShell
$env:NODE_ENV="production"; npm start
```

### Step 5: Open the application
Open your browser and go to:

```text
http://localhost:3000
```

On first boot, the server initializes its SQLite database (`data/workstation.db`), builds portable release artifacts in `release/`, and launches the **First-Run Setup Wizard**.

---

## 3. 1-Click Windows 10/11 PC Installer & Portable Edition

If you want to install this app onto a Windows 10/11 PC as a standalone local application with desktop/Start Menu integration and a graphical Windows setup wizard:

1. Start the server (`npm run dev` or `npm start`) or open your deployed workstation URL.
2. Open **Updates** or **Settings** in the sidebar, or download directly from:
   - **1-Click Installer Script**: `http://localhost:3000/api/release/one-click-installer` (`Local-AI-Workstation-Setup.cmd`)
   - **Portable ZIP Archive**: `http://localhost:3000/api/release/download/Local-AI-Workstation-Portable.zip` (also generated in `./release/Local-AI-Workstation-Portable.zip`)
3. Double-click **`Local-AI-Workstation-Setup.cmd`** on Windows 10/11:
   - Opens a **Windows Forms graphical progress dialog** where you choose an install folder (e.g., `D:\AI-Workstation-Hub`).
   - Automatically blocks installing into protected paths such as `D:\video agent` or OS system folders.
   - Downloads `Local-AI-Workstation-Portable.zip`, verifies its **SHA-256 checksum**, extracts files, installs dependencies/launchers, logs to `Logs\install.log`, and creates Start/Stop scripts.
   - Supports silent automation via:
     ```bat
     Local-AI-Workstation-Setup.cmd /silent
     ```
4. Use the generated launchers inside your install folder:
   - `START-WORKSTATION.bat` — Starts the local server and opens the UI
   - `STOP-WORKSTATION.bat` — Cleanly stops the workstation process
   - `UNINSTALL-WORKSTATION.bat` — Removes shortcuts/install cleanly

---

## 4. Environment Variables & Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port for both UI and `/api/*` backend |
| `WORKSTATION_HOST` | `0.0.0.0` | Network interface bind address (`127.0.0.1` for strictly local access) |
| `NODE_ENV` | `development` | Set to `production` to serve static `dist/` bundle instead of Vite dev middleware |
| `GEMINI_API_KEY` | *(empty)* | Optional Google Gemini API key for cloud AI Brain enhancements |
| `APP_URL` | *(empty)* | Optional public origin URL when hosted behind a proxy |
| `WORKSTATION_DATA_DIR` | `./data` | Folder storing `workstation.db`, `.workstation-vault.json`, audio, assets, backups, and rendered MP4s |
| `WORKSTATION_PROJECT_ROOT` | `process.cwd()` | Root project path for reading source/release assets |
| `WORKSTATION_SKIP_AUTOBUILD_RELEASE` | unset | Set to `1` to skip auto-generating `release/` ZIP on server startup |

---

## 5. First-Run Setup & AI Provider Security

1. **First-Run Wizard**: On initial open, review the pre-configured workstation catalog (apps, local voice/video tools, and starter models) and finish onboarding.
2. **Offline Mode vs Cloud AI**:
   - Navigate to **AI Brain** or **Settings** in the left sidebar.
   - Toggle **Offline Mode** ON to prevent all external cloud requests.
   - Cloud provider keys (Gemini, OpenRouter, OpenAI-compatible, Anthropic) entered in **AI Brain** or **Settings** are stored encrypted inside `.workstation-vault.json` using **AES-256-GCM** and are never returned in plaintext or included in config/project exports.
3. **Protected Directory Isolation**:
   - `D:\video agent` and OS system folders are strictly write-blocked across Settings, Storage paths, Archive extraction, and Installers.

---

## 6. Complete User Guide — Every Workspace Explained

### A. Auto Builder · AI Director (Autonomous MP4 Pipeline)

Use **Auto Builder · AI Director** (`CREATIVE PRODUCTION → Auto Builder · AI Director`) to produce an entire animated cartoon MP4 from a single input:

1. **Run the Preflight Check (Tools & Skills)**:
   - At the top of Auto Builder, the preflight panel checks `ffmpeg`, `ffprobe`, local engines (`piper-tts`, `rhubarb-lipsync`, `whisper-cpp`, `ollama-local`), and production skills (`nepali-story-skill`, `cartoon-director-skill`, `lipsync-qc-skill`).
   - If any tool or skill is missing, click its **Install Tool** / **Install Skill** button directly inside the panel before starting.
2. **Enter Your Story Brief**:
   - **Title**: Episode or film title.
   - **Input Mode**: Choose **Story Title**, **Short Idea**, **Complete Script** (preserves user dialogue), or **Natural Prompt**.
   - **Language**: **Nepali**, **English**, or **Bilingual (Nepali + English)**.
   - **Aspect Ratio**: **16:9 Landscape**, **9:16 Vertical Shorts**, or **Both (16:9 + 9:16)**.
   - **Target Duration & Quality**: e.g., `18s`–`120s`, `Preview 480p` / `HD 720p` / `Full HD 1080p`.
   - **Production Mode**:
     - **Full Auto**: Runs all 14 stages end-to-end without interruption.
     - **Pro Control (Mode B)**: Automatically **pauses after Stage 7 (Storyboard & Cinematography)** so you can inspect and edit camera shot types, character dialogue turns, actions, and emotion notes before clicking **Resume Production**.
3. **Optional Export Brand Watermark**:
   - Expand **Export Brand Watermark & Logo Badge** to add a Studio Brand Badge or upload your own PNG/JPG/WebP/SVG logo with custom corner placement and opacity.
4. **Watch the 14 Stages & Agent 12 QC**:
   - The live run tracker displays stages `1` through `14` (Story Development, Screenplay, Character Casting, Environments, Scene Timing, Storyboard, Voice Acting, Audio-Locked Lip-Sync, Animation Rigging, Sound Design Mix, FFmpeg Assembly, Agent 12 QC, Final Deliverables).
   - Once complete, play the **16:9** and **9:16** MP4s directly in the browser and download the MP4s, `.srt` subtitles, script JSON, dialogue sheet, storyboard, asset manifest, and QC report.

---

### B. Video Production Studio (25-Stage Manual Control)

Open **Video Production Studio** (`CREATIVE PRODUCTION → Video Production Studio`) when you want granular manual control across tabs:

- **Stage / Timeline**: Inspect the 25-stage production tracker, scene order, camera transitions, and live canvas stage preview.
- **Story & Script**: Edit moral lesson, language, target duration, dialogue lines, and run **AI Polish** per scene.
- **Storyboard & Director**: Edit camera shot types (`establishing`, `wide`, `medium`, `close_up`, `extreme_close_up`, `two_shot`, `over_shoulder`, `reaction`), cast assignments, and scene durations, plus **Auto-Fetch Story Pack** for characters/backgrounds and **Auto-Cast Voices**.
- **Post / Subtitles & Credits**: Export `.srt` subtitles (Nepali, English, Bilingual), run Whisper-style transcription & Rhubarb lip-sync JSON alignment, and generate SVG thumbnails + YouTube/Shorts publish packs.
- **Video Editor & Export**: Reorder, duplicate, or delete scenes, configure the **Brand Watermark & Logo Overlay**, and click **Render MP4**.
- **Production QC**: Run continuity verification, rig readiness checks, and asset license checks.

---

### C. Animation Workspace (Stickman Pro, IK, Squash & Stretch, Motion Arcs)

Open **Animation Workspace** (`CREATIVE PRODUCTION → Animation Workspace`) to pose and animate skeletal characters and Stickman Pro rigs:

- **Direct Limb Manipulation & 2-Bone IK**:
  - Drag hands, feet, elbows, knees, chest, or hip directly on the interactive stage.
  - Enable **Floor Ground Lock (`y=174`)**, **Pin Feet/Hands** (keeps planted feet anchored during crouching/chest movement), and **IK Pole Vectors** (drag elbow/knee bend direction handles or click **Flip Bend**).
- **Automatic Squash & Stretch Curves**:
  - Enable **Auto Squash & Stretch** to automatically deform Stickman limbs and torso during fast jump takeoffs and floor impact keyframes, with configurable **Intensity**, **Volume Preservation**, **Impact Squash**, and **Velocity Sensitivity**.
- **Predictive Motion Path Arcs**:
  - Toggle wrist (`handL`, `handR`) and ankle (`footL`, `footR`) **Motion Path Arcs** with **Spacing Ticks** to visualize acceleration/deceleration and drag cubic Bezier handles (`in` / `out` tangents) for smooth overlapping arcs.
- **Action Presets & Keyframe Controls**:
  - Load ready-made presets (`Walk Cycle`, `Stickman Combo`, `Heroic Jump`, `Dance`, etc.), scrub frames, set `1s`/`2s`/`3s` exposure holds, enable **Onion Skinning**, attach props (`energy_blade`, `staff`, etc.), and save directly to any scene.

---

### D. Voice & Audio Studio (Nepali / English TTS & Lip-Sync)

Open **Voice and Audio Studio** (`CREATIVE PRODUCTION → Voice and Audio Studio`):

- Test and synthesize **Nepali (Devanagari)** and **English** speech with character voice profiles, **Emotion** (`warm`, `excited`, `sad`, `angry`, `comedy`), **Speaking Speed**, and **Pitch Scale**.
- Preview waveform audio and exact **Viseme Mouth Cues (`X, A, B, C, D, E, F`)** synchronized to real audio energy.
- Browse and discover **Sound Effects & Ambience** (`footsteps`, `forest wind`, `birds`, `comedy boing`, `flute`), with WAV synthesis and playback.

---

### E. Brand Watermark & Custom Logo Export Settings

Configure logos and studio badges in **Integrated Video Editor** (`Video Editor & Export`), inside **Auto Builder · AI Director** (`Export Brand Watermark & Logo Badge`), or set global defaults in **Settings**:

- **Studio Brand Badge**: Pure high-contrast rounded studio badge rendered natively into crisp RGBA PNG with customizable **Badge Text**, **Subtext**, and **6 Accent Swatches / Custom Hex**.
- **Custom Logo Image Upload**: Upload **PNG, JPG, WebP, or SVG** files (client-side rasterized to clean PNG up to 2 MB with server-side magic-byte validation).
- **Placement & Blending Controls**:
  - **5 Corner/Center Anchors**: `Top Left`, `Top Right`, `Bottom Left`, `Bottom Right`, `Center`
  - **Opacity**: `5%` to `100%` (plus quick `25%`, `50%`, `75%`, `100%` presets) — applied directly via FFmpeg `colorchannelmixer` alpha blending
  - **Logo Width (`Scale %`)** & **Edge Margin (`px`)**
  - **Live 16:9 / 9:16 Stage Preview** updates instantaneously before rendering.

---

### F. Workstation Hub, Models, Backups & Security

- **Home Dashboard & Resource Monitor**: Real-time CPU, RAM, disk space, and NVIDIA VRAM usage with job serialization controls for 4 GB VRAM safety.
- **AI Applications & AI Models**: Browse local tools/models, check VRAM estimates before downloading, and stage GGUF/local models safely.
- **Asset & Character Libraries**: Import sanitized SVGs (script/event tags automatically stripped), detect duplicates by SHA-256, quarantine unclear-license assets, and promote assets into rigged characters.
- **Backup & Restore**: Create full ZIP snapshots (settings, projects, character rigs) with SHA-256 verification and safe restore (automatically creates a safety backup first).
- **Project History & Revisions**: Restore earlier revisions of any Studio Project with one click.

---

## 7. NPM Scripts & Verification Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express backend + Vite dev server on `http://localhost:3000` |
| `npm run build` | Build production frontend assets into `./dist` |
| `npm start` | Run server (`tsx server.ts`; set `NODE_ENV=production` to serve `./dist`) |
| `npm run lint` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npm test` | Run the full Vitest suite (security, API, SQLite, Stickman IK/arcs, FFmpeg MP4 & watermark verification, portable release packaging) |
| `npm run clean` | Remove `dist/` and compiled `server.js` artifacts |

---

## 8. Troubleshooting

- **Error `Cannot find module 'node:sqlite'` on startup**:
  - Upgrade Node.js to **v22.5 or newer** (`node -v`). Node 18 and 20 do not include `node:sqlite`.
- **MP4 render or Auto Builder fails during video assembly**:
  - Verify `ffmpeg -version` and `ffprobe -version` work in the same terminal environment where `npm run dev` runs.
- **Browser shows stale UI after pulling Git updates**:
  - Run `npm install && npm run build`, then restart the server (`npm start` or `npm run dev`) and hard-refresh your browser.
- **Downloads / Installs blocked inside `D:\video agent`**:
  - By design, `D:\video agent` is write-protected in `server/security.ts`. Choose another location such as `D:\AI-Workstation-Hub`.
- **Need to verify everything works after cloning**:
  - Run:
    ```bash
    npm run lint && npm run build && npm test
    ```
  - All checks should complete cleanly with zero TypeScript errors and all tests passing.
