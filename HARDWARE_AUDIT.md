# Hardware Audit Report

Generated from live host scan (`server/hardware-audit.ts`) and bounded safe micro-benchmark.
Classification: **Entry-Level AI Workstation** (`entry_level`)

## Tier Reasoning
Detected 5.0 GB physical RAM (4,316 MB available, `low` pressure), 1 physical / 2 logical CPU threads, and CPU-only runtime without an exposed CUDA/DirectML GPU device — classifying this host environment as `entry_level`, optimized for compact 0.5B–3B Q4 quantized local models, real-time 2D vector / 2-Bone IK Stickman animation, Piper/phonetic audio synthesis, FFmpeg MP4 rendering, and free cloud fallback for heavy diffusion.

## 1. CPU
- **Manufacturer**: AMD
- **Model**: `unknown` (virtualized container CPU identifier)
- **Cores / Threads**: 1 physical / 2 logical threads
- **Instruction Sets**: `FMA`, `SSE4_1`, `SSE4_2`, `AES`, `AVX`, `F16C`, `AVX2`
- **Capabilities**: Vectorized GGUF Quantized Inference; Accelerated Float16/Matrix Math; Hardware Cryptographic Hashing & Vault

## 2. GPU & Acceleration
- **Detected**: No dedicated GPU exposed in current runtime (Container / CPU Host)
- **Dedicated / Available VRAM**: Unavailable
- **CUDA / Compute Capability / Tensor**: No
- **DirectML**: N/A (Linux host)
- **Note**: On Windows 10/11 desktops (e.g., NVIDIA RTX 3050 4GB Laptop GPU or DirectML iGPUs), `nvidia-smi` and Win32 WMI (`Win32_VideoController`) automatically detect VRAM, CUDA version, compute capability, and driver versions to unlock `full_gpu` and `hybrid_gpu_cpu` model placement.

## 3. Memory (RAM) & Storage
- **RAM**: 5,120 MB total · 4,316 MB free · Pressure: `low`
- **Recommended Install Root**: `/app/applet/AI-Workstation-Hub` (`D:\AI-Workstation-Hub` on Windows desktops)
- **Recommended Models Dir**: `/app/applet/AI-Workstation-Hub/Models`
- **Protected Paths (Never Modified)**: `D:\video agent`

| Mount | Type | Total (GB) | Free (GB) | Recommended Role |
|---|---|---:|---:|---|
| `/app/applet` | SSD | 251.8 | 251.5 | Application Runtime & Temporary Render Cache |
| `/` | SSD | 251.8 | 251.5 | Application Runtime & Temporary Render Cache |

## 4. Operating System & AI Runtimes
- **OS**: Debian GNU/Linux 12 (bookworm) (`linux x64`, build `4.19.0-gvisor`)
- **Python**: `Python 3.11.2`
- **Dev Tools**: `Git 2.34.1`, `Node.js v22.24.0`, `npm 10.9.9`

| Tool / Runtime | Detected | Status | Version / Executable |
|---|---|---|---|
| **FFmpeg** | Yes | Active | `ffmpeg 4.4.2` |
| **PyTorch** | No | Idle | `/usr/bin/python3` |
| **ONNX Runtime** | No | Idle | `/usr/bin/python3` |
| **HuggingFace Transformers** | No | Idle | `/usr/bin/python3` |
| Ollama / LM Studio / llama.cpp | No | Idle | Ready for user-approved setup |
| ComfyUI / Stable Diffusion / Whisper / Piper / Blender | No | Idle | Ready for user-approved setup |

## 5. Bottlenecks & Workload Guidance
- **Primary Bottleneck**: No dedicated CUDA GPU exposed in current container runtime — neural image/video diffusion workloads automatically suggest CPU-safe alternatives or free cloud inference.
- **Supported Locally**:
  - 2D Vector & 2-Bone IK Stickman Cartoon Studio + FFmpeg H.264 16:9 / 9:16 MP4 Export
  - Nepali / English Phonetic & Piper ONNX Neural Voiceover + Rhubarb Lip-Sync
  - Compact 0.5B–3B Q4_K_M CPU-Quantized LLMs + Free Cloud LLM Fallback
  - YouTube / TikTok / Authorized Local MP4 Creative Reference Analysis & Original Cartoon Generation
  - Multi-Track Audio Mixing, Bilingual `.SRT` Subtitles & Custom Brand Watermarks
- **Unsupported / Impractical Locally**:
  - Real-time local 1080p neural Text-to-Video diffusion (requires 12–24 GB VRAM)
  - Full >=14B parameter LLMs loaded completely in memory

## 6. Measured Safe Micro-Benchmark (`runSafeHardwareBenchmark`)
- **Duration**: `374 ms` (`safeMode: true`, `<8 MB` footprint, zero thermal load)
- **CPU Single-Thread Throughput**: `37,842,768 ops/sec`
- **CPU Multi-Thread Score**: `54,494`
- **RAM Bandwidth Estimate**: `2,395 MB/s`
- **Temp Disk Write Throughput**: `1,000 MB/s`
- **FFmpeg Micro Frame Encode**: `245 ms`
- **System Stability After Test**: `true`
