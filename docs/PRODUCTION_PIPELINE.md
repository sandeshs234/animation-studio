# 14-STAGE AUTONOMOUS PRODUCTION PIPELINE

1. **Preflight & Tool/Skill Check** (`preflight_check`): Inspects FFmpeg/FFprobe/local engines, AI Brain provider connectivity, RAM/VRAM budget, and missing workstation skills (`nepali-story-skill`, `cartoon-director-skill`, `lipsync-qc-skill`).
2. **Story Development** (`story_development`): Agent 1 & Agent 2 analyze whether input is a complete script (preserve) or title/idea (expand) and define structure + moral lesson.
3. **Screenplay & Dialogue Attribution** (`script_dialogue`): Agent 3 breaks story into balanced scenes and attributes every `DialogueTurn` to an explicit `characterId` + emotional tone + speaking speed.
4. **Character Casting & Rig Verification** (`character_casting`): Agent 6 assigns consistent character IDs (`human` hero, `human` supporting, `animal`/`bird` companion) and binds consistent voice profiles.
5. **Environment, Props & Asset Manifest** (`environment_assets`): Matches distinct environments (`Village Courtyard`, `Pine Forest Trail`, `Mountain Stream Bridge`, `Sunny Meadow`, etc.) and required story props.
6. **Scene Breakdown & Timing** (`scene_breakdown`): Computes speaker turn windows (`startSec`, `endSec`), scene durations, and action beats (`walk`, `run`, `comedy`, `sad`, `interact`, `celebrate`).
7. **Storyboard & Cinematography** (`storyboard_cinematography`): Agent 5 plans varied shot types and camera motions across consecutive scenes. In **Mode B (Pro Control)**, execution pauses cleanly here for human review/edits (`awaiting_approval`).
8. **Voice Acting Generation** (`voice_generation`): Agent 8 synthesizes speaker-attributed dialogue WAV segments + silence pauses preserving character voice continuity.
9. **Audio-Locked Lip-Sync Extraction** (`lipsync_extraction`): Agent 9 computes exact frame-accurate mouth visemes (`X, A..F`) from actual WAV energy so silent listeners keep closed mouths.
10. **Rigging & 2D/Stickman Animation Setup** (`animation_rigging`): Agent 7 prepares pose sequences, 2-bone IK targets, blink cycles, wing/limb arcs, and squash-stretch parameters.
11. **Sound Design & Multi-Track Mix** (`sound_design_mix`): Agent 10 layers ambient environments, timed SFX cues, and ducked musical underscore alongside clear dialogue.
12. **FFmpeg 16:9 / 9:16 Video Assembly** (`video_assembly`): Agent 11 renders animated RGB frames (plus opening card, moral card, and credits), mixes WAV master, and encodes MP4 + SRT.
13. **Agent 12 Quality Control Inspection** (`quality_control`): Verifies MP4 video/audio streams via `ffprobe`, measures frame motion pixel variance, checks audio RMS/peak clipping, and auto-repairs low-motion shots if needed.
14. **Final Export & Deliverables Packaging** (`final_export`): Writes all JSON/SRT inspection files, updates linked `StudioProject` history, and publishes ready-to-play URLs in the UI.
