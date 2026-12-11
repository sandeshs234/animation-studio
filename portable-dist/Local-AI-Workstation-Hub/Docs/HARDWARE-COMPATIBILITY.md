# Hardware Compatibility Report (ASUS TUF A15 / RTX 3050 4GB)

- **Optimal**: FFmpeg, Synfig Studio, Piper TTS, Whisper.cpp Base/Small, Rhubarb Lip Sync, Qwen2.5-3B Q4_K_M.
- **Constrained (4GB VRAM)**: ComfyUI (SD 1.5 `--lowvram`), Krita AI Diffusion (SD 1.5 preset).
- **Not Recommended**: FLUX.1 12B, unquantized 7B+ LLMs, high-res AnimateDiff clips.