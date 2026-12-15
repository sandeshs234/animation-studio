import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  AIProvider,
  BrainMemoryItem,
  OriginalAdaptationBrief,
  ReferenceComparisonResult,
  ReferencePlatform,
  ReferenceSceneTimestamp,
  TaskRoutingRule,
  VideoReferenceAnalysis,
  VideoReferenceRecord,
} from '../src/types/workstation.js';
import { detectBinary } from './hardware.js';
import { resolveSafePath, sha256Buffer, validateExternalUrl } from './security.js';
import { invokeRoutedBrainPrompt } from './studio-engine.js';

function isAllowedYouTubeHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'youtube.com' || h === 'www.youtube.com' || h === 'm.youtube.com' || h === 'youtu.be';
}

function isAllowedTikTokHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'tiktok.com' || h === 'www.tiktok.com' || h === 'm.tiktok.com' || h === 'vm.tiktok.com';
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const u = validateExternalUrl(rawUrl, false);
    if (!isAllowedYouTubeHost(u.hostname)) return null;
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      return id || null;
    }
    if (u.pathname.startsWith('/shorts/')) {
      return u.pathname.split('/')[2] || null;
    }
    return u.searchParams.get('v') || u.searchParams.get('list') || null;
  } catch {
    return null;
  }
}

export function extractHashtags(text: string): string[] {
  const matches = text.match(/#[a-zA-Z0-9_\u0900-\u097F]+/g) || [];
  return Array.from(new Set(matches.map((t) => t.toLowerCase()))).slice(0, 14);
}

export async function searchYouTubeReferences(
  query: string,
  allowLiveNetwork: boolean
): Promise<{
  liveSource: boolean;
  notice: string;
  results: Array<{ title: string; creator: string; url: string; durationHint: string; focus: string }>;
}> {
  const cleanQ = query.trim() || '2d cartoon animation storytelling';
  if (allowLiveNetwork) {
    try {
      // Search open Piped / Wikidata / Wikimedia reference metadata safely without scraping protected streams
      const wikiUrl = validateExternalUrl(
        `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(cleanQ + ' animation film')}&limit=4&format=json`
      );
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(wikiUrl.toString(), { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json()) as [string, string[], string[], string[]];
        const titles = json[1] || [];
        const descs = json[2] || [];
        if (titles.length > 0) {
          return {
            liveSource: true,
            notice: 'Paste any public YouTube video or playlist URL directly below for official oEmbed metadata & caption analysis, or upload an authorized clip.',
            results: titles.map((t, i) => ({
              title: `${t} — Animation Study Reference`,
              creator: 'YouTube Search Prompt',
              url: `https://www.youtube.com/results?search_query=${encodeURIComponent(t)}`,
              durationHint: '30s–3m study clip',
              focus: descs[i] || `Study pacing, framing, and visual rhythm for "${t}".`,
            })),
          };
        }
      }
    } catch {
      // fallback below
    }
  }

  return {
    liveSource: false,
    notice: 'Official YouTube oEmbed accepts direct video/Shorts URLs. For restricted videos, upload a local reference clip or screenshots.',
    results: [
      {
        title: `2D Storybook Pacing & Camera Framing (${cleanQ})`,
        creator: 'Creative Reference Pattern',
        url: 'https://www.youtube.com/results?search_query=2d+cartoon+storytelling+camera+framing',
        durationHint: '45s–90s',
        focus: 'Establishing wide shot -> medium dialogue cut -> reaction close-up.',
      },
      {
        title: `Expressive Stickman / Puppet Action Timing (${cleanQ})`,
        creator: 'Animation Timing Reference',
        url: 'https://www.youtube.com/results?search_query=12+principles+animation+anticipation+squash+stretch',
        durationHint: '20s–60s',
        focus: 'Anticipation hold, smear action frames, overshoot settle.',
      },
    ],
  };
}

export async function analyzeVideoUrlReference(params: {
  platform?: 'youtube' | 'tiktok';
  url: string;
  titleHint?: string;
  userCaptionOrTranscript?: string;
  userNotes?: string;
  timestamps?: ReferenceSceneTimestamp[];
  allowLiveNetwork?: boolean;
}): Promise<Omit<VideoReferenceRecord, 'id' | 'createdAt' | 'updatedAt'>> {
  const parsed = validateExternalUrl(params.url.trim(), false);
  const resolvedPlatform: 'youtube' | 'tiktok' =
    params.platform || (isAllowedTikTokHost(parsed.hostname) ? 'tiktok' : 'youtube');
  if (resolvedPlatform === 'youtube' && !isAllowedYouTubeHost(parsed.hostname)) {
    throw new Error('Only official youtube.com or youtu.be URLs are permitted in YouTube Reference Studio.');
  }
  if (resolvedPlatform === 'tiktok' && !isAllowedTikTokHost(parsed.hostname)) {
    throw new Error('Only official tiktok.com or vm.tiktok.com URLs are permitted in TikTok Reference Studio.');
  }

  let title = (params.titleHint || '').trim() || `${resolvedPlatform === 'youtube' ? 'YouTube' : 'TikTok'} Creative Reference`;
  let creator = 'Creator Reference';
  let thumbnailUrl: string | null = null;
  let accessMode: VideoReferenceRecord['accessMode'] = 'metadata_only_fallback';
  let accessNotice =
    'Metadata captured locally. Direct video download is never forced past platform protections; upload authorized clips or screenshots for frame-by-frame inspection.';
  const captionsOrTranscript = (params.userCaptionOrTranscript || '').trim();

  if (params.allowLiveNetwork) {
    try {
      const oembedEndpoint =
        resolvedPlatform === 'youtube'
          ? `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.toString())}&format=json`
          : `https://www.tiktok.com/oembed?url=${encodeURIComponent(parsed.toString())}`;
      const validatedOembed = validateExternalUrl(oembedEndpoint, false);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(validatedOembed.toString(), {
        headers: { 'User-Agent': 'Local-AI-Workstation-Hub/1.0' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (data.title) title = data.title;
        if (data.author_name) creator = data.author_name;
        if (data.thumbnail_url) thumbnailUrl = data.thumbnail_url;
        accessMode = 'official_oembed_captions';
        accessNotice = `Retrieved official ${resolvedPlatform === 'youtube' ? 'YouTube' : 'TikTok'} oEmbed metadata cleanly without bypassing DRM or platform protections.`;
      }
    } catch {
      accessMode = 'metadata_only_fallback';
      accessNotice =
        'Official oEmbed unavailable or offline right now; stored URL, manual captions/notes, and structural creative template. Upload an authorized MP4 or screenshot anytime to extract frame metrics.';
    }
  }

  const hashtags = extractHashtags(`${title} ${captionsOrTranscript} ${params.userNotes || ''}`);
  const isShortFormat = resolvedPlatform === 'tiktok' || parsed.pathname.includes('/shorts/');

  const analysis = synthesizeStructuralAnalysis({
    platform: resolvedPlatform,
    title,
    transcript: captionsOrTranscript,
    notes: params.userNotes || '',
    isVerticalShort: isShortFormat,
    durationSec: isShortFormat ? 30 : 60,
    sceneChangesDetected: isShortFormat ? 6 : 5,
  });

  const selectedTimestamps: ReferenceSceneTimestamp[] =
    params.timestamps && params.timestamps.length > 0
      ? params.timestamps
      : [
          {
            id: 'ts-hook',
            startSec: 0,
            endSec: isShortFormat ? 3 : 6,
            label: 'Opening Hook & Visual Establish',
            visualNotes: analysis.sceneComposition,
            cameraNotes: isShortFormat ? 'Fast punch-in / vertical center framing' : 'Wide establishing shot to medium character intro',
          },
          {
            id: 'ts-turn',
            startSec: isShortFormat ? 3 : 12,
            endSec: isShortFormat ? 18 : 34,
            label: 'Core Character Action & Dialogue Turn',
            visualNotes: analysis.characterMovement,
            cameraNotes: analysis.cameraAngles,
          },
        ];

  return {
    platform: resolvedPlatform,
    title,
    creator,
    sourceUrl: parsed.toString(),
    thumbnailUrl,
    durationSec: isShortFormat ? 30 : 60,
    accessMode,
    accessNotice,
    captionsOrTranscript,
    hashtags,
    selectedTimestamps,
    analysis,
    adaptationBrief: null,
    userNotes: (params.userNotes || '').trim(),
    tags: Array.from(new Set([resolvedPlatform, isShortFormat ? 'short-form' : 'storytelling', ...hashtags.map((h) => h.slice(1))])).slice(0, 8),
    collection: resolvedPlatform === 'youtube' ? 'YouTube Studies' : 'TikTok Hooks',
    favorite: false,
    localUploadPath: null,
    frameSamplesCount: 0,
  };
}

export function analyzeLocalUploadedReference(params: {
  uploadsDir: string;
  filename: string;
  fileBuffer: Buffer;
  title?: string;
  userNotes?: string;
  captionsOrTranscript?: string;
}): Omit<VideoReferenceRecord, 'id' | 'createdAt' | 'updatedAt'> {
  const ext = path.extname(params.filename).toLowerCase();
  const allowedExts = new Set(['.mp4', '.mov', '.webm', '.mkv', '.png', '.jpg', '.jpeg']);
  if (!allowedExts.has(ext)) {
    throw new Error(`Unsupported reference file type "${ext}". Allowed: mp4, mov, webm, mkv, png, jpg.`);
  }
  fs.mkdirSync(params.uploadsDir, { recursive: true });
  const safeSlug = `${Date.now()}-${path.basename(params.filename).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const targetPath = resolveSafePath(params.uploadsDir, safeSlug);
  fs.writeFileSync(targetPath, params.fileBuffer);

  const isVideo = ['.mp4', '.mov', '.webm', '.mkv'].includes(ext);
  let durationSec: number | null = isVideo ? 15 : 5;
  let width = 1280;
  let height = 720;
  let sceneChangesDetected = isVideo ? 3 : 1;
  let frameSamplesCount = 1;
  let probeNote = 'Analyzed uploaded reference file safely inside isolated workspace.';

  if (isVideo && detectBinary('ffprobe')) {
    try {
      const probeJson = execFileSync(
        'ffprobe',
        ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', targetPath],
        { encoding: 'utf8', timeout: 4000 }
      );
      const parsed = JSON.parse(probeJson) as {
        format?: { duration?: string };
        streams?: Array<{ codec_type?: string; width?: number; height?: number; nb_frames?: string }>;
      };
      const vStream = parsed.streams?.find((s) => s.codec_type === 'video');
      if (vStream?.width && vStream?.height) {
        width = vStream.width;
        height = vStream.height;
      }
      if (parsed.format?.duration) {
        const d = Number(parsed.format.duration);
        if (Number.isFinite(d) && d > 0) durationSec = Number(d.toFixed(1));
      }
      const frames = Number(vStream?.nb_frames || 0);
      frameSamplesCount = frames > 0 ? Math.min(frames, 120) : Math.max(4, Math.round((durationSec || 10) * 2));
      sceneChangesDetected = Math.max(2, Math.min(12, Math.round((durationSec || 12) / 4)));
      probeNote = `FFprobe inspected authorized upload (${width}x${height}, ${durationSec}s, hash ${sha256Buffer(params.fileBuffer).slice(0, 10)}).`;
    } catch {
      probeNote = 'Uploaded reference saved safely; fallback duration heuristics used.';
    }
  }

  const isVertical = height > width;
  const title = (params.title || path.basename(params.filename, ext)).trim();
  const analysis = synthesizeStructuralAnalysis({
    platform: 'local_upload',
    title,
    transcript: params.captionsOrTranscript || '',
    notes: `${params.userNotes || ''} ${width}x${height} ${probeNote}`,
    isVerticalShort: isVertical,
    durationSec: durationSec || 12,
    sceneChangesDetected,
  });

  return {
    platform: 'local_upload',
    title,
    creator: 'Authorized Local Upload',
    sourceUrl: `local-upload://${safeSlug}`,
    thumbnailUrl: !isVideo && (ext === '.png' || ext === '.jpg' || ext === '.jpeg')
      ? `data:image/${ext === '.png' ? 'png' : 'jpeg'};base64,${params.fileBuffer.toString('base64')}`
      : null,
    durationSec,
    accessMode: 'authorized_local_upload',
    accessNotice: probeNote,
    captionsOrTranscript: (params.captionsOrTranscript || '').trim(),
    hashtags: extractHashtags(`${title} ${params.userNotes || ''}`),
    selectedTimestamps: [
      {
        id: 'ts-upload-1',
        startSec: 0,
        endSec: Math.min(durationSec || 5, 4),
        label: 'Opening Framing & Visual Tone',
        visualNotes: `${width}x${height} ${isVertical ? '9:16 vertical' : '16:9 widescreen'} framing`,
        cameraNotes: analysis.cameraAngles,
      },
    ],
    analysis,
    adaptationBrief: null,
    userNotes: (params.userNotes || '').trim(),
    tags: ['local-upload', isVertical ? '9:16' : '16:9', isVideo ? 'video' : 'storyboard-frame'],
    collection: 'Authorized Uploads',
    favorite: false,
    localUploadPath: targetPath,
    frameSamplesCount,
  };
}

export function synthesizeStructuralAnalysis(input: {
  platform: ReferencePlatform;
  title: string;
  transcript: string;
  notes: string;
  isVerticalShort: boolean;
  durationSec: number;
  sceneChangesDetected: number;
}): VideoReferenceAnalysis {
  const combined = `${input.title} ${input.transcript} ${input.notes}`.toLowerCase();
  const isComedy = /funny|comedy|laugh|meme|joke|prank|silly/.test(combined);
  const isTutorial = /learn|school|teach|how|explain|story|moral/.test(combined);
  const isFastCut = input.isVerticalShort || input.platform === 'tiktok';

  return {
    visualStyle: /anime|stickman|vector|2d|cartoon/.test(combined)
      ? 'Clean high-contrast 2D cartoon / stylized vector silhouettes with expressive key poses'
      : isFastCut
        ? 'High-clarity foreground subject framing with bold readability at mobile scale'
        : 'Warm layered 2D storybook framing with clear foreground-midground separation',
    characterDesign:
      'Original expressive proportions (1:4 to 1:5 stylized cartoon ratio), distinct silhouette accessories, readable eye/brow arcs',
    characterMovement: isComedy
      ? 'Snappy anticipation poses, quick squash-and-stretch reaction jumps, exaggeration on punchlines'
      : 'Purposeful walk cycles, clear gesturing while speaking, listening head-nods on off-dialogue characters',
    sceneComposition: input.isVerticalShort
      ? 'Center-weighted 9:16 vertical focal zone leaving top 15% clear for title and bottom 20% clear for subtitles'
      : 'Rule-of-thirds 16:9 widescreen staging with layered backdrop parallax',
    cameraAngles: isFastCut
      ? 'Punch-in medium close-ups alternating with energetic tracking/zoom beats'
      : 'Establishing wide shot -> conversational two-shot -> emotional close-up',
    cameraTransitions: isFastCut
      ? 'Crisp cut-on-action every 2.0–3.5s with punch zoom cues'
      : 'Story-driven cut and gentle crossfade between location shifts',
    lighting: /night|moon|dark|lantern/.test(combined)
      ? 'Cool indigo night contrast accented with warm lantern rim lighting'
      : 'Balanced warm daylight key with soft ground contact shadows',
    backgrounds: /village|nepal|mountain|forest|river/.test(combined)
      ? 'Layered Himalayan village / hillside & nature depth planes'
      : 'Clean uncluttered cartoon environment layers so character action reads immediately',
    dialoguePacing: isFastCut
      ? 'Hook line in first 2.5s; brisk 1.5–3s alternating dialogue turns with rhythmic pauses'
      : isTutorial
        ? 'Warm storyteller cadence (~125 WPM) with clear breathing room for bilingual subtitles'
        : 'Conversational cartoon pacing with expressive reaction beats',
    animationTechniques:
      '12-principles anticipation + follow-through, smear frames on fast turns, phoneme viseme lip-sync, subtle secondary scarf/prop motion',
    soundDesign:
      'Focused clean voice stem (-1dB peak), subtle ambient bed (-20dB), playful SFX punctuating movement & comedic/emotional reveals',
    sceneChangesDetected: input.sceneChangesDetected,
    facialExpressionNotes:
      'Clear eyebrow shifts, blink cycles every ~2.8s, mouth REST lock when listening and active visemes when speaking',
    trendOrFormatNotes:
      input.platform === 'tiktok'
        ? 'Short-form retention structure: immediate visual hook -> escalating beat -> clear payoff/moral loop'
        : undefined,
    suggestedCreativeHooks: [
      isComedy
        ? 'Open with an unexpected visual gag before explaining the premise'
        : 'Open with a striking silhouette question or visual curiosity hook in the first 3 seconds',
      'Use original characters and a fresh cultural setting inspired only by the pacing and framing structure',
      'Pair key dialogue reveals with matched camera zoom and playful sound cues',
    ],
  };
}

export async function generateOriginalAdaptationBrief(params: {
  reference: VideoReferenceRecord;
  userDirectionPrompt: string;
  targetLanguage: 'nepali' | 'english' | 'bilingual';
  aspectRatio: '9:16' | '16:9' | 'both';
  providers: AIProvider[];
  routingRules: TaskRoutingRule[];
  memory: BrainMemoryItem[];
  offlineMode: boolean;
  getSecret: (id: string) => string | null;
}): Promise<{ brief: OriginalAdaptationBrief; brainProvider: string; liveLlmUsed: boolean }> {
  const prompt = [
    `Create an 100% ORIGINAL 2D cartoon episode brief inspired strictly by the creative techniques (NOT characters, audio, or copyrighted plot) of reference "${params.reference.title}" (${params.reference.platform}).`,
    `User request: ${params.userDirectionPrompt || 'Create a new cartoon video using this reference as inspiration.'}`,
    `Visual style note: ${params.reference.analysis.visualStyle}`,
    `Pacing & camera note: ${params.reference.analysis.dialoguePacing} | ${params.reference.analysis.cameraAngles}`,
    `Language: ${params.targetLanguage}. Aspect: ${params.aspectRatio}.`,
  ].join('\n');

  const brainRes = await invokeRoutedBrainPrompt({
    taskRole: 'story_writing',
    prompt,
    systemContext:
      'Never copy copyrighted characters, verbatim scripts, or music. Translate pacing, framing, lighting, and storytelling energy into original Nepali/English cartoon scenes.',
    providers: params.providers,
    routingRules: params.routingRules,
    memory: params.memory,
    offlineMode: params.offlineMode,
    getSecret: params.getSecret,
  });

  const cleanTopic = (params.userDirectionPrompt || params.reference.title)
    .replace(/create a new cartoon video using this reference as inspiration/i, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^[.,:\-\s]+|[.,:\-\s]+$/g, '')
    .trim();

  const isNepali = params.targetLanguage === 'nepali' || params.targetLanguage === 'bilingual';
  const projectTitle =
    cleanTopic.length >= 3
      ? `Original Cartoon: ${cleanTopic.slice(0, 44)}`
      : isNepali
        ? 'Original Himalayan Tale: Muna & the Curious Fox'
        : 'Original Tale: Muna & the Singing Bridge';

  const brief: OriginalAdaptationBrief = {
    generatedAt: new Date().toISOString(),
    projectTitle,
    targetLanguage: params.targetLanguage,
    aspectRatio: params.aspectRatio,
    originalCharacters: [
      {
        name: 'Muna',
        role: 'Curious young problem-solver',
        visualTraits: 'Original crimson kurta, mustard patuka, blue ribbon — studio-owned 2D rig',
        personality: 'Cheerful, observant, kind-hearted',
      },
      {
        name: 'Rato',
        role: 'Playful mountain red fox companion',
        visualTraits: 'Cinnamon coat with electric-cyan scarf — studio-owned 2D rig',
        personality: 'Quick-witted, expressive, comedic timing',
      },
    ],
    storyPremise: `Inspired by the ${params.reference.analysis.dialoguePacing.toLowerCase()} and ${params.reference.analysis.cameraAngles.toLowerCase()}, this original episode follows Muna and Rato discovering a clever way to help their village neighbors before sunset. (${brainRes.output.slice(0, 220)})`,
    scriptBeats: [
      {
        sceneNumber: 1,
        setting: 'Himalayan Village Courtyard (Morning)',
        action: 'Muna notices a missing lantern clue; Rato leaps in with comical anticipation.',
        dialogue: isNepali
          ? 'Muna: "हेर्नुहोस् त रातो, आज गाउँमा नयाँ रहस्य भेटियो!"'
          : 'Muna: "Look closely, Rato! Something playful is happening across the courtyard today!"',
        camera: params.reference.analysis.cameraAngles,
      },
      {
        sceneNumber: 2,
        setting: 'Pine Forest Trail (Afternoon)',
        action: 'Dynamic walk-and-talk following rhythmic pacing cues and smear reaction turns.',
        dialogue: isNepali
          ? 'Rato: "हामी सँगै मिल्यौं भने हरेक काम सजिलो र रमाइलो हुन्छ!"'
          : 'Rato: "When we team up and stay curious, every twist turns into an adventure!"',
        camera: 'Tracking medium two-shot -> reaction close-up',
      },
      {
        sceneNumber: 3,
        setting: 'Mountain Stream Bridge (Golden Hour)',
        action: 'Expressive jump & celebration pose matching the reference climax beat.',
        dialogue: isNepali
          ? 'Muna: "धैर्य र सहकार्यले नै साँचो खुशी ल्याउँछ!"'
          : 'Muna: "Patience and teamwork always bring the brightest ending!"',
        camera: 'Low-angle hero reveal -> warm wide fade-out',
      },
    ],
    cameraDirections: [
      params.reference.analysis.cameraAngles,
      params.reference.analysis.cameraTransitions,
      params.reference.analysis.sceneComposition,
    ],
    animationInstructions: [
      params.reference.analysis.animationTechniques,
      params.reference.analysis.characterMovement,
      params.reference.analysis.facialExpressionNotes,
    ],
    soundDesignPlan: params.reference.analysis.soundDesign,
    copyrightSafetyNote:
      '100% original studio characters, script, dialogue, backgrounds, and synthesized audio. Reference used strictly for non-infringing creative structure, camera pacing, and visual technique.',
  };

  return {
    brief,
    brainProvider: brainRes.providerName,
    liveLlmUsed: brainRes.liveLlmUsed,
  };
}

export function compareVideoReferences(refs: VideoReferenceRecord[]): ReferenceComparisonResult {
  const pacingComparison = refs.map((r) => ({
    id: r.id,
    title: r.title,
    platform: r.platform,
    pacing: r.analysis.dialoguePacing,
    camera: r.analysis.cameraAngles,
  }));

  const sharedStrengths = [
    refs.some((r) => r.platform === 'tiktok')
      ? 'Combines short-form immediate hook structure (0–3s visual grab) with structured storytelling.'
      : 'Balances establishing wide framing with expressive medium-close character dialogue beats.',
    'Consistent emphasis on clear character silhouette readability and deliberate sound punctuation.',
    `Total selected timestamp beats across compared references: ${refs.reduce((acc, r) => acc + r.selectedTimestamps.length, 0)}.`,
  ];

  const recommendedSynthesis =
    refs.length >= 2
      ? `Blend the fast opening hook from "${refs[0].title}" with the visual staging & pacing rhythm of "${refs[1].title}" using original workstation characters.`
      : 'Pair with a second reference to synthesize hook pacing + storytelling structure.';

  return {
    references: refs,
    sharedStrengths,
    pacingComparison,
    recommendedSynthesis,
  };
}

export function renderReferenceIntegrationMarkdown(refs: VideoReferenceRecord[]): string {
  return `# Video Reference Integration Report (YouTube, TikTok & Local Uploads)

Generated: ${new Date().toISOString()}
Total Saved References: ${refs.length}

## Compliance & Safeguards
- YouTube & TikTok metadata use official oEmbed / accessible captions or explicit user-uploaded authorized media only.
- No DRM bypass, no scraping behind authentication, and zero direct copying of third-party characters, audio, or copyrighted artwork.
- AI Brain translates reference visual style, camera pacing, and structure into 100% original cartoon production briefs.

## Saved References
${
  refs.length === 0
    ? '- No references saved yet. Add a YouTube URL, TikTok URL, or authorized local MP4 in Reference Studios.'
    : refs
        .map(
          (r) => `### ${r.title} (\`${r.platform}\`)
- **Creator**: ${r.creator}
- **Access Mode**: \`${r.accessMode}\` — ${r.accessNotice}
- **URL / Source**: ${r.sourceUrl}
- **Visual Style**: ${r.analysis.visualStyle}
- **Camera & Transitions**: ${r.analysis.cameraAngles} | ${r.analysis.cameraTransitions}
- **Dialogue Pacing**: ${r.analysis.dialoguePacing}
- **Original Adaptation Generated**: ${r.adaptationBrief ? `Yes — "${r.adaptationBrief.projectTitle}"` : 'Not generated yet'}`
        )
        .join('\n\n')
}
`;
}
