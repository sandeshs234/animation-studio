# HARDWARE LIMITATIONS & RESOURCE GUARDRAILS

## Target Workstation Profile
- **GPU**: NVIDIA GeForce RTX 3050 Laptop (4 GB VRAM cap)
- **System RAM**: 16 GB DDR4/DDR5
- **Storage**: Local isolated workstation directory (`D:\video agent` strictly write-blocked)

## Enforced Mitigations
1. **CPU/Memory-Safe 2D Vector/Pixel Pipeline**:
   - The procedural 2D puppet / stickman RGB renderer streams raw frames directly into `ffmpeg` stdin over a tight pipe without allocating full multi-minute frame arrays in RAM.
   - Peak memory stays under ~400 MB even for 1080p renders, well within the 16 GB RAM ceiling.
2. **VRAM Serialization & Model Size Checks**:
   - Heavy diffusion/video models exceeding 4 GB VRAM are blocked by default unless explicitly overridden (`force: true`).
   - Background task queue honors `serializeGpuJobs: true` to prevent simultaneous GPU OOM crashes.
3. **Graceful Resolution Scaling**:
   - Supports `1080p` (`1920x1080` / `1080x1920`), `720p` (`1280x720` / `720x1280`), and `480p` (`854x480` / `480x854`) presets with `yuv420p` pixel format and `ultrafast`/`veryfast` x264 tuning.
4. **Zero Unwanted Paid Cloud Spend**:
   - Preflight verifies local AI connectivity (`Ollama`) and `offlineMode` flags first; paid cloud APIs are skipped unless valid credentials, explicit consent, and budget checks pass, and cached responses are reused deterministically.
