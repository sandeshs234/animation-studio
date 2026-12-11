import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  AIProvider,
  AssetRecord,
  CharacterReadinessReport,
  CharacterRig,
  ProductionStage,
  ProjectCreditEntry,
  StudioProject,
  StudioScene,
  SubtitleCue,
} from '../src/types/workstation.js';
import { validateExternalUrl } from './security.js';

const execFileAsync = promisify(execFile);

export const PRODUCTION_STAGE_NAMES: { name: string; engine: string }[] = [
  { name: 'Story planning', engine: 'AI Brain / Offline Planner' },
  { name: 'Script generation', engine: 'AI Brain / Offline Planner' },
  { name: 'Scene breakdown', engine: 'Studio Planner' },
  { name: 'Character inventory', engine: 'Animation Workspace' },
  { name: 'Character design', engine: 'Animation Workspace' },
  { name: 'Character identity preservation', engine: 'Rig Identity Lock' },
  { name: 'Reusable rig creation', engine: '2D Puppet Rig Engine' },
  { name: 'Background creation', engine: 'Asset Compositor' },
  { name: 'Dialogue generation', engine: 'Nepali/English Script Engine' },
  { name: 'Voice assignment', engine: 'Voice Studio' },
  { name: 'Voiceover generation', engine: 'Piper TTS / Audio Synth' },
  { name: 'Phoneme alignment', engine: 'Rhubarb Phoneme Aligner' },
  { name: 'Viseme and mouth animation', engine: '2D Puppet Rig Engine' },
  { name: 'Facial expressions', engine: '2D Puppet Rig Engine' },
  { name: 'Body movement', engine: '2D Puppet Rig Engine' },
  { name: 'Character actions', engine: 'Action Library' },
  { name: 'Camera planning', engine: 'Camera Keyframer' },
  { name: 'Sound effects', engine: 'Audio Mixer' },
  { name: 'Background ambience', engine: 'Audio Mixer' },
  { name: 'Music licensing & bed', engine: 'Royalty-Free Audio Track' },
  { name: 'Scene rendering', engine: '2D Compositor' },
  { name: 'Audio synchronization', engine: 'FFmpeg Muxer' },
  { name: 'Continuity checking', engine: 'Quality Control Agent' },
  { name: 'Final quality control', engine: 'Quality Control Agent' },
  { name: 'Final MP4 export', engine: 'FFmpeg' },
];

export function buildPhonemesForText(text: string, durationSec: number): StudioScene['phonemes'] {
  const visemes: StudioScene['phonemes'][number]['viseme'][] = ['M', 'A', 'E', 'O', 'I', 'U', 'REST'];
  const count = Math.max(6, Math.min(24, Math.floor(durationSec * 3)));
  const out: StudioScene['phonemes'] = [];
  for (let i = 0; i < count; i++) {
    const t = Number(((i / count) * durationSec).toFixed(2));
    const charCode = text.charCodeAt(i % Math.max(1, text.length)) || 65;
    const viseme = i === count - 1 ? 'REST' : visemes[charCode % (visemes.length - 1)];
    out.push({ timeSec: t, viseme });
  }
  return out;
}

export function buildStages(completedUpTo = 8): ProductionStage[] {
  return PRODUCTION_STAGE_NAMES.map((s, idx) => ({
    step: idx + 1,
    name: s.name,
    engine: s.engine,
    status: idx < completedUpTo ? 'completed' : 'pending',
  }));
}

export async function testProviderConnection(
  provider: AIProvider,
  apiKey: string | null
): Promise<{
  ok: boolean;
  status: AIProvider['status'];
  models: string[];
  latencyMs: number;
  error: string | null;
}> {
  const start = Date.now();
  try {
    const allowLocal = provider.kind === 'ollama' || provider.kind === 'openai_compatible';
    const baseUrl = validateExternalUrl(provider.endpoint, allowLocal).toString().replace(/\/+$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(provider.timeoutMs || 8000, 10000));

    try {
      if (provider.kind === 'ollama') {
        const res = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
        if (!res.ok) throw new Error(`Ollama returned HTTP ${res.status}`);
        const json = (await res.json()) as { models?: Array<{ name: string }> };
        const models = (json.models || []).map((m) => m.name).filter(Boolean);
        return {
          ok: true,
          status: 'connected',
          models,
          latencyMs: Date.now() - start,
          error: null,
        };
      } else {
        if (!apiKey && provider.isPaidService) {
          return {
            ok: false,
            status: 'unconfigured',
            models: [],
            latencyMs: Date.now() - start,
            error: 'API credential is not configured yet.',
          };
        }
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
        const res = await fetch(`${baseUrl}/models`, { headers, signal: controller.signal });
        if (!res.ok) throw new Error(`Provider returned HTTP ${res.status}`);
        const json = (await res.json()) as { data?: Array<{ id: string }> };
        const models = (json.data || []).slice(0, 40).map((m) => m.id).filter(Boolean);
        return {
          ok: true,
          status: 'connected',
          models,
          latencyMs: Date.now() - start,
          error: null,
        };
      }
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Connection failed';
    return {
      ok: false,
      status: 'offline',
      models: [],
      latencyMs: Date.now() - start,
      error: message,
    };
  }
}

export async function generateDeterministicPlan(params: {
  title: string;
  creationMode: 'title' | 'character' | 'story';
  language: 'nepali' | 'english' | 'bilingual';
  aspectRatio: '9:16' | '16:9' | 'both';
  targetDurationSec: number;
  animationStyle: string;
  storyInput: string;
  characterPrompt: string;
  characters: CharacterRig[];
}): Promise<{ scenes: StudioScene[]; plannerSource: string }> {
  const selectedChars = params.characters.length > 0 ? params.characters : [];
  const mainCharId = selectedChars[0]?.id || 'rig-muna-girl';
  const sideCharId = selectedChars[1]?.id || mainCharId;
  const birdCharId = selectedChars[2]?.id || mainCharId;

  const sceneCount = Math.max(3, Math.min(6, Math.round(params.targetDurationSec / 10)));
  const perSceneDur = Math.max(4, Math.round(params.targetDurationSec / sceneCount));

  const titleText = params.title.trim() || 'The Little Mountain Lantern';
  const rawLines = params.storyInput
    .split(/[\n.।!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const bgs = ['Himalayan Courtyard', 'Pine Forest Trail', 'Sunny Village Meadow', 'Riverbank Bridge', 'Starry Hilltop'];
  const locations = ['Village Courtyard', 'Pine Forest Trail', 'Village Meadow', 'Wooden River Bridge', 'Hilltop Overlook'];
  const times: StudioScene['timeOfDay'][] = ['morning', 'morning', 'afternoon', 'evening', 'evening'];
  const lightings = ['Warm golden morning sun', 'Dappled pine canopy light', 'Clear afternoon sky', 'Soft amber sunset', 'Lantern-lit twilight'];
  const propSets = [
    ['Clay Water Pot', 'Prayer Flags'],
    ['Wooden Walking Stick', 'Wildflowers'],
    ['School Satchel', 'Storybook'],
    ['Wooden Bridge', 'Lantern'],
    ['Mountain Lantern', 'Star Map'],
  ];
  const shotTypes: StudioScene['shotType'][] = ['establishing', 'wide', 'two_shot', 'close_up', 'reaction'];
  const transitions: StudioScene['transition'][] = ['crossfade', 'cut', 'crossfade', 'cut', 'crossfade'];
  const actions: StudioScene['action'][] = ['wave', 'walk', 'jump', 'talk', 'dance', 'turn'];
  const expressions: StudioScene['expression'][] = ['happy', 'curious', 'excited', 'calm', 'surprised'];
  const cameras: StudioScene['camera'][] = ['wide', 'medium', 'pan_left', 'close_up', 'zoom_in'];

  const scenes: StudioScene[] = [];
  for (let i = 0; i < sceneCount; i++) {
    const sceneLang: 'nepali' | 'english' =
      params.language === 'nepali'
        ? 'nepali'
        : params.language === 'english'
          ? 'english'
          : i % 2 === 0
            ? 'nepali'
            : 'english';

    let dialogue = rawLines[i] || '';
    if (!dialogue) {
      if (sceneLang === 'nepali') {
        const nepaliTemplates = [
          `नमस्ते साथीहरू! आज "${titleText}" को रमाइलो कथा सुरु गरौं।`,
          `हेर त, पहाडको बाटोमा सानो चरीले हामीलाई बोलाउँदैछ!`,
          `हामी सबै मिलेर समस्याको समाधान खोज्न सक्छौं।`,
          `वाह! मिहिनेत र मित्रताले आजको दिन अझ उज्यालो भयो।`,
        ];
        dialogue = nepaliTemplates[i % nepaliTemplates.length];
      } else {
        const englishTemplates = [
          `Hello friends! Welcome to our story: ${titleText}.`,
          `Look over there—a bright mountain trail leads to a new discovery!`,
          `When we listen and help each other, every challenge feels smaller.`,
          `Hooray! Kindness and curiosity saved the day in our village.`,
        ];
        dialogue = englishTemplates[i % englishTemplates.length];
      }
    }

    const activeChars =
      i === 0 ? [mainCharId] : i % 2 === 1 ? [mainCharId, sideCharId] : [mainCharId, birdCharId];

    scenes.push({
      id: `scene-${i + 1}`,
      index: i + 1,
      title: `Scene ${i + 1}: ${bgs[i % bgs.length]}`,
      durationSec: perSceneDur,
      background: bgs[i % bgs.length],
      location: locations[i % locations.length],
      timeOfDay: times[i % times.length],
      lighting: lightings[i % lightings.length],
      props: propSets[i % propSets.length],
      shotType: shotTypes[i % shotTypes.length],
      transition: transitions[i % transitions.length],
      camera: cameras[i % cameras.length],
      characterIds: Array.from(new Set(activeChars)),
      action: actions[i % actions.length],
      expression: expressions[i % expressions.length],
      dialogue,
      narration: i === 0 ? `Narrator opens "${titleText}" in the misty Himalayan foothills.` : '',
      language: sceneLang,
      sfx: i === 2 ? 'Gentle chimes & footsteps' : 'Soft footstep tap',
      ambience: 'Himalayan breeze & distant birds',
      phonemes: buildPhonemesForText(dialogue, perSceneDur),
    });
  }

  return {
    scenes,
    plannerSource: 'Built-in Offline Deterministic Story Planner',
  };
}

export function calculateCharacterReadiness(
  char: Partial<CharacterRig>,
  linkedAssets: AssetRecord[]
): CharacterReadinessReport {
  const views = char.views || {
    front: true,
    threeQuarter: false,
    side: false,
    back: false,
    closeUp: false,
    expressionSheet: false,
  };
  const parts = Array.isArray(char.parts) ? char.parts : [];
  const expressions = Array.isArray(char.expressions) ? char.expressions : [];
  const visemes = Array.isArray(char.visemes) ? char.visemes : [];

  const layerSeparation = parts.length >= 6;
  const riggingReady = Boolean(views.front && parts.length >= 5);
  const expressionsReady = Boolean(views.expressionSheet && expressions.length >= 3);
  const mouthVisemesReady = visemes.length >= 5;
  const hasQuarantinedAsset = linkedAssets.some((a) => a.quarantined || a.commercialUse === 'unknown_quarantined');
  const licenseVerified = !hasQuarantinedAsset;

  const missingItems: string[] = [];
  if (!views.front) missingItems.push('Front view');
  if (!views.threeQuarter) missingItems.push('3/4 view');
  if (!views.side) missingItems.push('Side view');
  if (!views.back) missingItems.push('Back view');
  if (!views.closeUp) missingItems.push('Close-up portrait');
  if (!views.expressionSheet) missingItems.push('Expression sheet');
  if (!layerSeparation) missingItems.push('Minimum 6 separated body parts');
  if (!mouthVisemesReady) missingItems.push('Mouth viseme set (A/E/I/O/U/M)');
  if (!licenseVerified) missingItems.push('Clear verified license on linked assets');

  let score = 0;
  if (views.front) score += 20;
  if (views.threeQuarter) score += 12;
  if (views.side) score += 10;
  if (views.back) score += 6;
  if (views.closeUp) score += 10;
  if (views.expressionSheet) score += 12;
  if (layerSeparation) score += 10;
  if (mouthVisemesReady) score += 10;
  if (licenseVerified) score += 10;

  return {
    overallPct: Math.min(100, score),
    assetQuality: score >= 75 && licenseVerified ? 'verified' : 'draft',
    layerSeparation,
    riggingReady,
    expressionsReady,
    mouthVisemesReady,
    licenseVerified,
    missingItems,
    manualNotes:
      char.readiness?.manualNotes ||
      (missingItems.length === 0
        ? 'All character views, body layers, visemes, and licenses verified.'
        : `Missing ${missingItems.join(', ')}. Review manually before 1080p render.`),
  };
}

export function buildSubtitlesForProject(scenes: StudioScene[]): SubtitleCue[] {
  let cursor = 0;
  return scenes.map((s, idx) => {
    const startSec = cursor;
    const endSec = cursor + Math.max(1, s.durationSec);
    cursor = endSec;
    return {
      id: `sub-${idx + 1}`,
      sceneId: s.id,
      startSec,
      endSec,
      nepaliText: s.language === 'nepali' ? s.dialogue : `(${s.title})`,
      englishText: s.language === 'english' ? s.dialogue : s.narration || s.dialogue,
      position: 'bottom',
      fontSize: 24,
    };
  });
}

function formatSrtTimestamp(totalSec: number): string {
  const sec = Math.max(0, totalSec);
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function exportProjectSrt(
  project: StudioProject,
  mode: 'bilingual' | 'nepali' | 'english' = 'bilingual'
): string {
  const cues = project.subtitles?.length ? project.subtitles : buildSubtitlesForProject(project.scenes);
  return cues
    .map((cue, idx) => {
      const lines =
        mode === 'nepali'
          ? cue.nepaliText
          : mode === 'english'
            ? cue.englishText
            : cue.nepaliText === cue.englishText
              ? cue.nepaliText
              : `${cue.nepaliText}\n${cue.englishText}`;
      return `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}\n${lines}\n`;
    })
    .join('\n');
}

export function buildProjectCredits(project: StudioProject, assets: AssetRecord[]): ProjectCreditEntry[] {
  const usedIds = new Set<string>(project.assetIds || []);
  const matched = assets.filter((a) => usedIds.has(a.id) || a.usageCount > 0);
  const pool = matched.length > 0 ? matched : assets.filter((a) => a.status === 'downloaded').slice(0, 4);
  return pool.map((a) => ({
    assetId: a.id,
    title: a.title,
    author: a.author,
    licenseName: a.licenseName,
    attributionText: a.attributionText,
    sourceUrl: a.sourceUrl,
    commercialUse: a.commercialUse,
  }));
}

export function runContinuityCheck(
  project: StudioProject,
  characters: CharacterRig[],
  assets: AssetRecord[]
): { verified: boolean; issues: string[] } {
  const issues: string[] = [];
  if (!project.scenes || project.scenes.length < 2) {
    issues.push('Story has fewer than 2 scenes; add an opening and resolution beat.');
  }

  const projectCharIds = new Set(project.characterIds || []);
  for (let i = 0; i < (project.scenes || []).length; i++) {
    const s = project.scenes[i];
    if (!s.dialogue || !s.dialogue.trim()) {
      issues.push(`Scene ${s.index} (${s.title}) has empty dialogue.`);
    }
    if (!s.characterIds || s.characterIds.length === 0) {
      issues.push(`Scene ${s.index} has no assigned character rig.`);
    } else {
      for (const cid of s.characterIds) {
        if (!projectCharIds.has(cid)) {
          issues.push(`Scene ${s.index} references character "${cid}" not listed in project cast.`);
        }
        const rig = characters.find((c) => c.id === cid);
        if (rig && (s.action === 'walk' || s.action === 'run') && !rig.views?.side) {
          issues.push(`Scene ${s.index} uses "${s.action}" for ${rig.name}, whose side view is marked missing.`);
        }
      }
    }
    if (i > 0) {
      const prev = project.scenes[i - 1];
      if (prev.location !== s.location && s.transition === 'cut') {
        issues.push(
          `Scene ${prev.index} -> ${s.index} jumps location (${prev.location} to ${s.location}) with a hard cut; consider crossfade or bridge beat.`
        );
      }
      if (prev.timeOfDay === 'morning' && s.timeOfDay === 'night') {
        issues.push(
          `Scene ${prev.index} -> ${s.index} jumps directly from morning to night lighting.`
        );
      }
    }
  }

  for (const aid of project.assetIds || []) {
    const asset = assets.find((a) => a.id === aid);
    if (asset && (asset.quarantined || asset.commercialUse === 'unknown_quarantined')) {
      issues.push(`Linked asset "${asset.title}" has an unverified/quarantined license.`);
    }
  }

  return {
    verified: issues.length === 0,
    issues,
  };
}

export async function renderProjectWithFfmpeg(params: {
  project: StudioProject;
  outputDir: string;
}): Promise<{ filePath: string; filename: string; sizeBytes: number }> {
  fs.mkdirSync(params.outputDir, { recursive: true });
  const safeSlug = params.project.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const ratioTag = params.project.aspectRatio === '9:16' ? '9x16' : '16x9';
  const filename = `${safeSlug}_${ratioTag}.mp4`;
  const filePath = path.join(params.outputDir, filename);

  const width = params.project.aspectRatio === '9:16' ? 720 : 1280;
  const height = params.project.aspectRatio === '9:16' ? 1280 : 720;
  const totalDur = Math.max(
    4,
    Math.min(20, params.project.scenes.reduce((acc, s) => acc + s.durationSec, 0) || 8)
  );

  const vf = `color=c=#182436:s=${width}x${height}:r=24:d=${totalDur},` +
    `drawbox=x=0:y=ih*0.60:w=iw:h=ih*0.40:color=#1E4631:t=fill,` +
    `drawbox=x=iw*0.08:y=ih*0.68:w=iw*0.84:h=ih*0.22:color=#0B111A@0.8:t=fill,` +
    `drawbox=x=iw*0.08:y=ih*0.68:w=iw*0.84:h=4:color=#06B6D4@0.9:t=fill`;

  const af = `sine=frequency=440:duration=${totalDur},volume=0.08`;

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-f', 'lavfi', '-i', vf,
      '-f', 'lavfi', '-i', af,
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
      filePath,
    ],
    { timeout: 30000 }
  );

  const stats = fs.statSync(filePath);
  return { filePath, filename, sizeBytes: stats.size };
}
