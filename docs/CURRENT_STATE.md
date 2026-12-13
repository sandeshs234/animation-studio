# CURRENT STATE — Autonomous AI Video Production & Animation Director

## Implemented Subsystems
- **SQLite Persistent Schema (`server/db.ts`)**:
  - Schema v4 with `autonomous_runs` table storing serialized checkpoints, stage progress, blueprints, QC reports, and deliverable URLs across server restarts.
  - Seeded catalog includes tools (`ffmpeg-portable`, `piper-tts`, `rhubarb-lipsync`, `whisper-cpp`, `synfig-studio`, `ollama-local`) and skills (`nepali-story-skill`, `cartoon-director-skill`, `lipsync-qc-skill`).
- **Preflight & Installer (`server/director/preflight.ts`)**:
  - `inspectProductionPreflight()` probes host executables, catalog state, AI Brain provider health, and RAM/VRAM guardrails.
  - `installDependencyInCatalog()` installs missing tools or enables skills cleanly via `/api/autobuilder/install-tool` and `/api/autobuilder/install-skill`.
- **12-Agent Orchestration (`server/director/agents.ts`, `server/director/orchestrator.ts`)**:
  - Sequential 14-stage pipeline with cached AI Brain calls (respecting `offlineMode`, API key presence, and `allowPaidCloudCalls` budget guards), script preservation vs. expansion, reusable character & animal casting, 18-shot cinematography planning, and automatic pause/resume/cancel handling.
- **2D / Stickman Renderer, Audio Mixer & Agent 12 QC (`server/director/renderer-qc.ts`)**:
  - Per-scene WAV voiceover synthesis with pitch/speed/emotion per character, ambient bed, timed SFX (`footsteps`, `comedy_boing`, `water`, `chime`, `laughter`), music ducking, and RMS audio-locked mouth visemes.
  - Real RGB pixel rendering (`renderDirectedSceneFrameRgb`) streamed to `ffmpeg` for 16:9 and 9:16 H.264/AAC MP4 output + SRT subtitles.
  - Agent 12 QC verifies stream codecs/dimensions via `ffprobe`, checks character visibility, speaker assignment, audio peak/RMS levels, and triggers automatic motion re-renders if frame variance falls below threshold.
- **Auto Builder Studio UI (`src/components/AutoBuilderView.tsx`, `src/App.tsx`)**:
  - Top-level **Auto Builder · AI Director** workspace with tool/skill preflight alerts, single-input brief, live 14-stage dashboard, Mode B shot/dialogue editor, QC panel, and embedded MP4 players + JSON/SRT downloads.

## Safety & Isolation Status
- Protected directory `D:\video agent` remains write-blocked in `server/security.ts` and settings defaults.
- All outputs render inside `<dataDir>/output` and are served read-only via `/api/output/:filename`.
