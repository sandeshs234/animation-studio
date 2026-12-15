# MASTER PLAN — Local AI Workstation Hub Ecosystem Extension

## 1. Architectural Vision
Extend the existing **Local AI Workstation Hub** into an integrated, $0-first, local-first AI workstation spanning:
1. **Automatic Hardware Detection & System Audit (`server/hardware-audit.ts`, `src/components/HardwareIntelligenceView.tsx`)**
   - Full CPU (vendor, model, cores/threads, instruction sets), GPU (VRAM, shared RAM, CUDA, compute capability, DirectML, Tensor acceleration, driver), RAM pressure, storage media & free drive space, OS/Python/dev tools, and 12 AI runtimes (Ollama, LM Studio, llama.cpp, ComfyUI, Stable Diffusion, PyTorch, ONNX Runtime, Transformers, Whisper, Piper TTS, FFmpeg, Blender).
   - Holistic workstation classification (`entry_level`, `intermediate`, `advanced`, `professional`) with safe non-destabilizing micro-benchmarks.
2. **Intelligent AI Model Discovery & Hardware Matching (`server/model-intelligence.ts`, `src/components/ModelIntelligenceView.tsx`)**
   - Evaluate models across 6 task domains (`ai_brain`, `story_script`, `image_generation`, `video_generation`, `voice_audio`, `animation_lipsync`) from Hugging Face, GitHub, Ollama Library, Civitai, and official repositories.
   - Classify real execution viability (`full_gpu`, `hybrid_gpu_cpu`, `cpu_only`, `free_cloud`, `not_supported`) with ranking badges (`best_performance`, `best_low_resource`, `best_quality`, `best_nepali`, `best_offline`, `best_free_cloud`) and 4 adaptive resource profiles (`low_resource`, `balanced`, `max_quality`, `offline`).
   - Require explicit user approval before any model staging/installation, with pre-flight resource checks and bounded benchmarking.
3. **YouTube & TikTok Reference Studios + Unified Reference Library (`server/reference-engine.ts`, `src/components/VideoReferenceViews.tsx`)**
   - Compliance-first metadata/captions lookup via official oEmbed endpoints and authorized local MP4/PNG/JPG uploads (`ffprobe` inspection). Zero DRM bypass or scraping behind auth.
   - Structural creative analysis (visual style, framing, camera angles/transitions, dialogue pacing, lighting, expression beats) and side-by-side comparison.
   - Direct AI Brain translation (`generateOriginalAdaptationBrief`) into 100% original `StudioProject` episodes and end-to-end `AutonomousProductionRun` -> FFmpeg MP4 renders.
4. **GitHub Skills Ecosystem & Integrated Tools Registry (`server/github-skills.ts`, `src/components/GitHubSkillsViews.tsx`)**
   - 20 structured discovery categories, deep repository & license inspection, static security scanner (`safe`, `caution`, `blocked`), explicit user approval before isolated staging, isolated self-test verification, enable/disable toggle, and full rollback + `install_logs` audit trail.
5. **AI Brain & Autonomous Pipeline Integration (`server/director/orchestrator.ts`, `server/app.ts`, `src/components/AIBrainView.tsx`)**
   - Shared SQLite persistence (`server/db.ts` Migration v5) and live status endpoint (`/api/brain/status`) synchronizing Hardware Tier, Active Profile, Reference Library, and Enabled Skills across Studio, Auto Builder, Task Queue, and Asset Library.

## 2. Hard Guardrails
- Never read, write, move, or modify `D:\video agent`.
- Never execute unapproved silent model downloads or remote shell install scripts (`curl | sh`).
- Block SSRF/private IPs on all external repository, YouTube, TikTok, and Hugging Face network probes.
- Never fabricate real-time neural video diffusion speeds when hardware lacks sufficient VRAM/CUDA.
