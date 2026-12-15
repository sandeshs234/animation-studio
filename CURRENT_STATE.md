# CURRENT STATE — Local AI Workstation Hub

## Integrated Modules & File Inventory

| Module | Backend Engine / Routes | Persistent Storage (`server/db.ts`) | Frontend UI (`src/`) |
|---|---|---|---|
| **Core Workstation, Studio & Auto Builder** | `server/app.ts`, `server/studio-engine.ts`, `server/director/orchestrator.ts`, `server/renderer/ffmpeg-render.ts` | `projects`, `characters`, `assets`, `models`, `apps`, `autonomous_runs`, `settings` | `StudioView.tsx`, `AutoBuilderView.tsx`, `KeyframeTimeline.tsx`, `StickmanStudioView.tsx`, `AssetLibraryView.tsx` |
| **Module 1: Hardware Intelligence & Audit** | `server/hardware-audit.ts` (`/api/hardware/audit`, `/api/hardware/benchmark`, `/api/hardware/export-md`) | `hardware_audits` | `HardwareIntelligenceView.tsx` |
| **Modules 2 & 3: Model Discovery, Matching & Benchmarking** | `server/model-intelligence.ts` (`/api/models/discover`, `/api/models/compatibility-report`, `/api/settings/resource-profile`, `/api/models/preflight`, `/api/models/benchmarks`, `/api/models/benchmark`, `/api/models/:id/manage`) | `model_benchmarks`, `models`, `install_logs` | `ModelIntelligenceView.tsx` |
| **Modules 4, 5, 6 & 9: YouTube, TikTok & Reference Library -> Cartoon Production** | `server/reference-engine.ts` (`/api/references`, `/api/references/youtube/search`, `/api/references/analyze-url`, `/api/references/upload`, `/api/references/compare`, `/api/references/:id/adaptation-brief`, `/api/references/:id/create-project`) | `video_references` | `VideoReferenceViews.tsx` |
| **Module 7: GitHub Skills Explorer & Tools Manager** | `server/github-skills.ts` (`/api/github-skills/categories`, `/api/github-skills/search`, `/api/github-skills/inspect`, `/api/github-skills/registry`, `/api/github-skills/install`, `/api/github-skills/:skillId/test`, `/api/github-skills/:skillId/toggle`, `/api/github-skills/:skillId/rollback`, `/api/install-logs`) | `skill_registry`, `install_logs` | `GitHubSkillsViews.tsx` |
| **Module 8: AI Brain Ecosystem Integration** | `/api/brain/status`, `POST /api/studio/plan`, `POST /api/autobuilder/runs` | `brain_memory`, `ai_providers`, `task_routing` | `AIBrainView.tsx`, `App.tsx` |
| **Installer, Packaging & Live Speech** | `server/release.ts`, `server/installer-gui.ts`, `server/live-translate.ts` | `backups`, `audit_logs` | `ReleaseCenterView.tsx`, `InstallerModal`, `LiveTranslateView.tsx` |

## Current Verification Snapshot
- **TypeScript (`tsc --noEmit`)**: Passing (`0` errors).
- **Vite Production Build (`compile_applet`)**: Passing.
- **Automated Test Suite (`npx vitest run`)**: `31 / 31` tests passing (including hardware audit, safe micro-benchmarks, adaptive model profiles, YouTube/TikTok/local upload references, E2E Reference -> Original Cartoon MP4 render, and GitHub skills install/test/rollback lifecycle).
- **Protected Paths Enforced**: `D:\video agent` explicitly blocked in backend validation & hardware/storage planners.
