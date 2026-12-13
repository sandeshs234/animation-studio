# VIDEO PRODUCTION ARCHITECTURE

## High-Level Component Diagram

```
+-------------------------------------------------------------------+
| Frontend Studio (React + Vite + Tailwind)                         |
|  - AutoBuilderView (Mode A / Mode B, Preflight Alerts, QC, Video) |
|  - AnimationWorkspaceView (2-Bone IK, Pole Vectors, Motion Arcs)  |
|  - VideoStudioView / VoiceAudioStudioView / AssetDiscoveryView    |
+---------------------------------+---------------------------------+
                                  | REST JSON + Media Streaming (/api/*)
+---------------------------------v---------------------------------+
| Express Backend (server/app.ts)                                   |
|  +-- server/director/preflight.ts   (Tool/Skill/AI Brain checks)  |
|  +-- server/director/agents.ts      (Agents 1-10 planning & cache)|
|  +-- server/director/orchestrator.ts(14-Stage Checkpoint Engine)  |
|  +-- server/director/renderer-qc.ts (Renderer, Mixer, FFmpeg, QC) |
|  +-- server/tts-engine.ts           (Devanagari/EN WAV + Visemes) |
|  +-- server/asset-engine.ts         (SVG Sanitizer + Library)     |
|  +-- server/db.ts                   (SQLite persistence + v4)     |
|  +-- server/security.ts             (SSRF, Path Guard, AES Vault) |
+---------------------------------+---------------------------------+
                                  | Pipes rawvideo + wav
+---------------------------------v---------------------------------+
| Local Media Binaries (FFmpeg + FFprobe + Optional Ollama/Piper)   |
|  -> H.264 YUV420p MP4 (16:9 1080p & 9:16 1080x1920) + AAC + SRT   |
+-------------------------------------------------------------------+
```

## Data Flow Through SQLite (`autonomous_runs`)
1. `POST /api/autobuilder/runs` creates a `AutonomousProductionRun` row in `autonomous_runs` and starts `executeAutonomousProductionPipeline()` asynchronously.
2. Each stage updates `stageStatuses`, appends concise telemetry to `logs`, and calls `db.upsertAutonomousRun(run)` so progress survives browser reload or server restart.
3. Rendered MP4s, WAV mixes, SRT subtitles, script JSON, dialogue sheets, storyboards, asset manifests, and QC reports are written to `<dataDir>/output/` with unique run-scoped filenames.
4. `GET /api/autobuilder/runs/:id/export/:artifact` returns downloadable JSON/SRT inspection deliverables.
