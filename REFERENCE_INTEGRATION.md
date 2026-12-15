# Video Reference Integration Report (YouTube, TikTok & Authorized Uploads)

Generated from `server/reference-engine.ts`, `server/director/orchestrator.ts`, and `server/app.ts`.

## 1. Compliance & Safety Architecture
- **YouTube Reference Studio (`/api/references/youtube/search`, `/api/references/analyze-url`)**: Strictly enforces official `youtube.com` / `youtu.be` hosts via `validateExternalUrl`, uses official YouTube oEmbed metadata + user captions/timestamps or fallback structural synthesis. Zero DRM bypass and zero unauthorized scraping.
- **TikTok Reference Studio (`/api/references/analyze-url`)**: Strictly enforces `tiktok.com` / `vm.tiktok.com` hosts, supports official oEmbed + caption/hashtag analysis + 9:16 vertical rhythm & hook breakdown.
- **Authorized Local Upload (`/api/references/upload`)**: Accepts `.mp4`, `.mov`, `.webm`, `.png`, `.jpg`, `.jpeg`, enforces size limits, and inspects authorized video resolution, duration, and stream properties using `ffprobe`.
- **SSRF Guardrails**: Rejects `127.0.0.1`, `localhost`, `169.254.169.254`, private RFC1918 CIDRs, and non-HTTP(S) schemes.

## 2. Structural Reference Analysis & Original Adaptation
- Analyzed sample YouTube reference (`https://www.youtube.com/watch?v=aqz-KE-bpKQ`) and TikTok vertical reference (`https://www.tiktok.com/@blender/video/7200000000000000001`).
- Captured fields: `visualStyle`, `characterDesign`, `characterMovement`, `sceneComposition`, `cameraAngles`, `cameraTransitions`, `lighting`, `backgrounds`, `dialoguePacing`, `animationTechniques`, `soundDesign`, `facialExpressionNotes`, and `suggestedCreativeHooks`.
- Side-by-side comparison (`POST /api/references/compare`) extracts shared creative pacing takeaways and recommends original 16:9 / 9:16 formats.

## 3. End-to-End Reference -> Original Cartoon MP4 Flow
1. User saves/selects a reference in the **Reference Library** and chooses **"Create a new cartoon video using this reference as inspiration."**
2. `POST /api/references/:id/adaptation-brief` invokes `generateOriginalAdaptationBrief()` via the routed AI Brain, producing **100% original characters** (`Muna`, `Rato`), original scenes, camera directions, dialogue, and sound cues without copying third-party IP.
3. `POST /api/references/:id/create-project` spawns a persisted `StudioProject` (`referenceId` + `referenceBrief` linked) and optionally launches an `AutonomousProductionRun` (`server/director/orchestrator.ts`) through FFmpeg to render 16:9 and 9:16 MP4s verified with `ffprobe`.
