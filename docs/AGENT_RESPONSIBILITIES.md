# AGENT RESPONSIBILITIES (12-AGENT PRODUCTION TEAM)

| Agent ID | Role | Primary Responsibilities | Key Output |
| :--- | :--- | :--- | :--- |
| `creative_director` | Agent 1: Executive Creative Director | Interprets story intent, audience fit, visual style, production strategy, language balance | Strategy brief, genre, pacing & visual coherence |
| `story_writer` | Agent 2: Professional Story Writer | Preserves complete user scripts OR expands titles/ideas into structured story arcs with moral ending | Multi-act story outline + moral takeaway |
| `screenwriter` | Agent 3: Screenwriter & Dialogue Specialist | Splits into scenes with `DialogueTurn[]` (speaker ID, text, language, tone, speed, timing, expression, gesture) | Scene scripts & attributed dialogue sheet |
| `animation_director` | Agent 4: Professional Animation Director | Applies anticipation, squash & stretch, follow-through, reaction beats, foreground/background motion | Per-scene `animationNotes` & motion directives |
| `cinematographer` | Agent 5: Professional Cinematographer | Chooses diverse framing from 18 shot types (`wide_establishing`, `tracking`, `two_shot`, `reaction`, `dolly`, etc.) | Per-scene `shotType`, `cameraMovement`, framing |
| `character_asset_director` | Agent 6: Character & Asset Director | Matches offline rigs/environments/props first, casts reusable hero + support + animal, registers missing assets | Locked cast profiles & `assetManifest` |
| `rigging_animator` | Agent 7: Character Rigging & Animation Specialist | Evaluates rig readiness, 2-bone IK limbs, walk/run gait cycles, head/eye/arm/bird wing kinematics | Frame-by-frame joint transforms & prop rigs |
| `voice_director` | Agent 8: Voice Director & AI Voice Actors | Locks unique consistent voice ID & pitch/tempo per character across scenes (Nepali, English, Mixed) | Synthesized multi-speaker WAV dialogue tracks |
| `lip_sync_specialist` | Agent 9: Lip-Sync Specialist | Extracts RMS energy + phoneme timing from real WAV audio; ensures ONLY the active speaker moves its mouth | Per-speaker `mouthCues` synced to audio clock |
| `sound_designer` | Agent 10: Sound Designer | Schedules ambient beds, ducked music, footsteps, water ripples, chimes, and comedy boing/laughter cues | `sfxCues`, `ambientSound`, balanced WAV master |
| `video_editor` | Agent 11: Professional Video Editor | Encodes scenes with camera motion, crossfades, opening/moral cards, credits, dual 16:9 & 9:16 streams + SRT | Final H.264/AAC MP4 files & deliverables |
| `quality_control` | Agent 12: Quality Control Director | Validates `ffprobe` streams, cast continuity, speaker assignment, RMS audio, and frame variance (auto-repairs low motion) | `AutoQCReport` pass/fail audit & repairs |
