# Installation & Security Audit Log Policy

## 1. Approval & Isolation Rules Enforced in Code (`server/app.ts`, `server/github-skills.ts`, `server/model-intelligence.ts`)
- **Explicit User Approval Gate**:
  - `POST /api/models/:id/manage` rejects `action: "install"` with `HTTP 400` unless `approvedByUser === true`.
  - `POST /api/github-skills/install` rejects installation with `HTTP 400` unless `approvedByUser === true`.
- **Security Scanner Before Staging**:
  - `evaluateSecurityRisk()` inspects repository READMEs, commands, and metadata for suspicious patterns (`curl | sh`, `wget | bash`, encoded PowerShell, `Invoke-Expression`). Any `flagged` repository is rejected (`HTTP 400`) before disk staging.
- **Protected Directories**:
  - `D:\video agent` is permanently registered under `settings.protectedPaths` and rejected by `assertNotProtectedPath()` / `resolveSafePath()` across all storage configuration, staging, skill installation, and export routines.

## 2. Seeded Baseline Tools (`skill_registry`)
- `skill-rhubarb-lipsync` — `Rhubarb Lip-Sync Phoneme Engine` (`MIT`, status: `installed`, enabled: `true`, security: `safe`, test: `passed`)
- `skill-ffmpeg-compositor` — `FFmpeg Layered MP4 Compositor` (`LGPL-2.1 / GPL-3.0`, status: `installed`, enabled: `true`, security: `safe`, test: `passed`)
- `skill-piper-tts` — `Piper Neural Offline TTS` (`MIT`, status: `installed`, enabled: `true`, security: `safe`, test: `passed`)
- `skill-rembg-cutout` — `Rembg Character Cutout & Layer Splitter` (`MIT`, status: `discovered`, enabled: `false`, security: `safe`, test: `untested`)

## 3. Audit Trail Persistence (`install_logs`)
Every user-approved model staging/removal, skill installation, isolated self-test verification, enable/disable toggle, and rollback writes an immutable timestamped `InstallAuditEvent` row to SQLite `install_logs` (readable via `GET /api/install-logs` and rendered in the Integrated Tools Manager).
