# Model Compatibility Report

Generated from `server/model-intelligence.ts` against detected host hardware (`Entry-Level AI Workstation`) under the `balanced` adaptive resource profile.

- **Hardware Baseline**: `1` physical / `2` logical CPU threads (`AVX2`, `F16C`) · `5,120 MB` RAM (`4,316 MB` free) · CPU-only runtime (`0 MB` dedicated VRAM)
- **Adaptive `balanced` Profile Settings**: `batchSize: 1`, `resolution: 1280x720`, `frameCount: 24`, `precision: q4_k_m`, `quantization: Q4_K_M`, `cpuThreads: 2`, `cacheMode: streaming_unload`, `unloadAfterTask: true`

## Discovered Model Compatibility Matrix (13 Evaluated Models)

| Model | Domain | Repository Source | Est. VRAM / RAM | Execution Placement | Score | Rankings |
|---|---|---|---|---|---:|---|
| **Piper ONNX Neural TTS (ne_NP + en_US)** | `voice_audio` | GitHub | `0 MB / 320 MB` | Runs Cleanly on CPU | `96%` | `best_low_resource`, `best_nepali`, `best_offline` |
| **Rhubarb Lip-Sync + 2-Bone IK Puppet Engine** | `animation_lipsync` | GitHub | `0 MB / 180 MB` | Runs Cleanly on CPU | `96%` | `best_low_resource`, `best_nepali`, `best_offline` |
| **Llama 3.2 1B Instruct (Q4_K_M)** | `ai_brain` | Ollama Library | `0 MB / 2,200 MB` | CPU Execution Fallback | `78%` | `best_low_resource`, `best_offline` |
| **NLLB-200 Distilled 600M (EN ↔ NE)** | `story_script` | Hugging Face | `0 MB / 2,400 MB` | CPU Execution Fallback | `78%` | `best_low_resource`, `best_nepali`, `best_offline` |
| **Faster-Whisper Small (CTranslate2 INT8)** | `voice_audio` | Hugging Face | `0 MB / 1,400 MB` | CPU Execution Fallback | `78%` | `best_low_resource`, `best_nepali`, `best_offline`, `best_quality` |
| **MediaPipe Pose & Face Landmarker (TFLite)** | `animation_lipsync` | Official Repo | `0 MB / 450 MB` | CPU Execution Fallback | `78%` | `best_low_resource`, `best_nepali`, `best_offline` |
| **Qwen 2.5 3B Instruct (Q4_K_M)** | `ai_brain` | Ollama Library | `0 MB / 4,200 MB` | Free Cloud Fallback (OpenRouter Free) | `52%` | `best_free_cloud` |
| **Gemma 2 2B IT Multilingual (Q4_K_M)** | `story_script` | Hugging Face | `0 MB / 3,800 MB` | Free Cloud Fallback (Gemini / OpenRouter Free) | `52%` | `best_nepali`, `best_free_cloud` |
| **DreamShaper 8 (SD 1.5 Low-VRAM Cartoon)** | `image_generation` | Civitai | `0 MB / 7,200 MB` | Free Cloud Fallback (HF Spaces Free) | `52%` | `best_free_cloud` |
| **SDXL Turbo (1-Step Fast Concept Art)** | `image_generation` | Hugging Face | `0 MB / 13,500 MB` | Free Cloud Fallback (HF Inference API) | `52%` | `best_free_cloud`, `best_quality` |
| **AnimateDiff v3 Motion Module (SD1.5)** | `video_generation` | GitHub | `0 MB / 9,800 MB` | Free Cloud Fallback (Colab / HF Spaces) | `52%` | `best_free_cloud` |
| **Wan 2.1 14B Video Diffusion** | `video_generation` | Hugging Face | `0 MB / 32,000 MB` | Free Cloud Fallback (Wan Web / HF Spaces) | `52%` | `best_free_cloud`, `best_quality` |
| **Qwen 2.5 Coder 3B (Q4_K_M)** | `ai_brain` | Hugging Face | `2,200 MB / 4,300 MB` | Not Practically Supported Locally | `18%` | — |

## Safe Model Benchmark Verification
- **Model Tested**: `Piper ONNX Neural TTS (ne_NP + en_US)`
- **Execution Mode**: `cpu_only`
- **Measured Latency**: `5 ms` bounded probe
- **Estimated Speed**: `7.6x / audio frames-per-sec`
- **Peak RAM / VRAM**: `272 MB` RAM / `null` VRAM (`status: passed`)
- **Heavy Video Guardrail Verified**: Attempting to install or stage large GPU models (`wan-2.1`, etc.) without explicit `approvedByUser: true` is rejected (`HTTP 400`), and incompatible GPUs show explicit VRAM/RAM explanations plus concrete quantization/offload/cloud alternatives.
