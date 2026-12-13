# MASTER PLAN — Autonomous AI Video Production & Animation Director

## 1. Mission Statement
Transform the **Local AI Workstation Hub** into a self-contained, autonomous 2D cartoon and stickman animation studio capable of taking a single user input (a story title, short idea, complete script, or natural-language prompt) and executing a coordinated **12-Agent Production Pipeline** across **14 stages** to produce final **16:9 (1920x1080)** and **9:16 (1080x1920)** H.264/AAC MP4 videos, complete with character rigs, lip-synced dialogue, multi-camera cinematography, timed sound effects, ducked background music, bilingual SRT subtitles, and automated Quality Control.

## 2. Core Design Pillars
1. **Zero-Friction Auto Builder Mode (Mode A) & Pro Control Mode (Mode B)**:
   - Default **Full Auto**: Single prompt -> all 14 stages run unattended with persistent SQLite checkpoints (`autonomous_runs` table) and live Pause / Resume / Cancel / Retry recovery.
   - **Pro Control**: Automatically pauses at the `storyboard_cinematography` gate so directors can inspect and override shot types, dialogue timing, speaking speed, expressions, and gestures before voice generation and rendering.
2. **Preflight Tool & Skill Readiness**:
   - Inspects runtime binaries (`ffmpeg`, `ffprobe`, local TTS/lip-sync engines, `ollama`) and catalog skills (`nepali-story-skill`, `cartoon-director-skill`, `lipsync-qc-skill`).
   - Highlights missing tools (`Install Tool`) and prompts the user to install missing skills (`Install Skill`, or interactive modal prior to pipeline start with built-in fallback option).
3. **Reusable Character Rigs & Real Animation**:
   - Deterministic 2-Bone IK limbs with optional pole-vector handles, walk/run ground-collision foot locking, squash-and-stretch impact compression, Bezier arc handles, blink cycles, speaker-attributed mouth visemes, and prop rendering—no static talking slideshows.
4. **Speaker-Attributed Audio & Lip-Sync Accuracy**:
   - `DialogueTurn[]` binds each line to `characterId`, `voiceId`, language (`nepali`, `english`, `bilingual`), `emotionalTone`, `speakingSpeed`, `startSec`, and `endSec`.
   - Lip-sync visemes (`X, A, B, C, D, E, F`) are driven by synthesized WAV RMS energy + phonetic frames and strictly assigned only to the active speaker's rig.
5. **Hardware & Path Safety**:
   - Respects 4 GB VRAM / 16 GB RAM budget caps, enforces sequential GPU rendering, blocks write access to `D:\video agent`, validates external URLs against SSRF, and sanitizes imported SVG geometry.
