# GitHub Skills & Integrated Tools Catalog

Generated from `server/github-skills.ts` and `skill_registry` SQLite table.

## 20 Discovery Categories
`All Categories`, `Local LLM & Ollama`, `Image Generation`, `Video Generation`, `2D Animation`, `3D Animation & Blender`, `Lip-sync & Audio`, `TTS & Voice`, `Speech Recognition`, `Sound & Music`, `Video Editing & FFmpeg`, `Character Consistency`, `Prompt Engineering`, `Agent Frameworks`, `MCP Servers`, `Workflow Automation`, `Hardware & GPU Monitoring`, `File & System Automation`, `Nepali NLP & Fonts`, `Developer Utilities`.

## Curated GitHub Ecosystem (12 Core Repositories)

| Repository | Category | Classification | License | Est. VRAM / RAM | Windows 11 | Functions / Hooks |
|---|---|---|---|---:|---|---|
| [ggerganov/llama.cpp](https://github.com/ggerganov/llama.cpp) | Local LLM & Ollama | `standalone_app` | MIT | `2048MB / 2800MB` | Yes | `runQuantizedGguf`, `hybridGpuOffload`, `serveOpenAiLocal` |
| [rhasspy/piper](https://github.com/rhasspy/piper) | TTS & Voice | `python_package` | MIT | `0MB / 320MB` | Yes | `synthesizeNepaliSpeech`, `synthesizeEnglishSpeech` |
| [SYSTRAN/faster-whisper](https://github.com/SYSTRAN/faster-whisper) | Speech Recognition | `python_package` | MIT | `950MB / 1400MB` | Yes | `transcribeAudio`, `generateWordTimestamps`, `exportSrt` |
| [DanielSWolf/rhubarb-lip-sync](https://github.com/DanielSWolf/rhubarb-lip-sync) | Lip-sync & Audio | `reusable_skill` | MIT | `0MB / 180MB` | Yes | `generateMouthCues`, `alignDialogueVisemes` |
| [comfyanonymous/ComfyUI](https://github.com/comfyanonymous/ComfyUI) | Image Generation | `workflow_template` | GPL-3.0 | `3500MB / 6800MB` | Yes | `executeDiffusionWorkflow`, `generateCharacterSheet`, `generateBackdrop` |
| [danielgatis/rembg](https://github.com/danielgatis/rembg) | Character Consistency | `python_package` | MIT | `0MB / 1200MB` | Yes | `stripBackground`, `exportTransparentSprite` |
| [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | MCP Servers | `mcp_server` | MIT | `0MB / 180MB` | Yes | `listWorkspaceFiles`, `sequentialReason`, `fetchAuthorizedDocs` |
| [Zulko/moviepy](https://github.com/Zulko/moviepy) | Video Editing & FFmpeg | `python_package` | MIT | `0MB / 900MB` | Yes | `composeClips`, `burnAnimatedSubtitles`, `mixAudioStems` |
| [google-ai-edge/mediapipe](https://github.com/google-ai-edge/mediapipe) | 2D Animation | `agent_tool` | Apache-2.0 | `0MB / 550MB` | Yes | `extractPoseKeypoints`, `trackFacialExpression` |
| [Significant-Gravitas/AutoGPT](https://github.com/Significant-Gravitas/AutoGPT) | Agent Frameworks | `reference_impl` | MIT | `0MB / 1100MB` | Yes | `planTaskGraph`, `executeToolLoop` |
| [guoyww/AnimateDiff](https://github.com/guoyww/AnimateDiff) | Video Generation | `model_repo` | Apache-2.0 | `3800MB / 8500MB` | Yes | `animateKeyframes`, `renderMotionClip` |
| [n00mkrad/flowframes](https://github.com/n00mkrad/flowframes) | 2D Animation | `standalone_app` | GPL-3.0 | `1800MB / 2200MB` | Yes | `interpolateFrames`, `smoothCartoonFps` |

## Pre-Seeded Workstation Registry (`skill_registry`)
- `Rhubarb Lip-Sync Phoneme Engine` (`installed`, `enabled`, `safe`, `passed`)
- `FFmpeg Layered MP4 Compositor` (`installed`, `enabled`, `safe`, `passed`)
- `Piper Neural Offline TTS` (`installed`, `enabled`, `safe`, `passed`)
- `Rembg Character Cutout & Layer Splitter` (`discovered`, `disabled`, `safe`, `untested`)

## Security & Sandbox Controls
- `evaluateSecurityRisk()` flags `curl | bash`, `Invoke-Expression`, and encoded PowerShell strings (`flagged` repos are blocked from automated staging).
- All installations require explicit `approvedByUser: true`, stage isolated manifests under `/data/skills/<slug>/manifest.json` with SHA-256 verification and backup metadata, support `/api/github-skills/:skillId/test`, toggle enable/disable, and execute clean rollback.
