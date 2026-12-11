import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  OnlineAudioCandidate,
  SoundEffectItem,
  StudioProject,
  StudioScene,
  TtsSynthesisResult,
  VoiceProfile,
} from '../src/types/workstation.js';
import { detectBinary } from './hardware.js';
import { validateExternalUrl } from './security.js';

const execFileAsync = promisify(execFile);

const DEVANAGARI_VOWELS: Record<string, { roman: string; f1: number; f2: number; viseme: 'A' | 'E' | 'I' | 'O' | 'U' }> = {
  'अ': { roman: 'a', f1: 710, f2: 1150, viseme: 'A' },
  'आ': { roman: 'aa', f1: 760, f2: 1100, viseme: 'A' },
  'इ': { roman: 'i', f1: 310, f2: 2250, viseme: 'I' },
  'ई': { roman: 'ii', f1: 280, f2: 2350, viseme: 'I' },
  'उ': { roman: 'u', f1: 330, f2: 880, viseme: 'U' },
  'ऊ': { roman: 'uu', f1: 310, f2: 820, viseme: 'U' },
  'ऋ': { roman: 'ri', f1: 420, f2: 1650, viseme: 'I' },
  'ए': { roman: 'e', f1: 450, f2: 1950, viseme: 'E' },
  'ऐ': { roman: 'ai', f1: 540, f2: 1850, viseme: 'E' },
  'ओ': { roman: 'o', f1: 460, f2: 920, viseme: 'O' },
  'औ': { roman: 'au', f1: 520, f2: 980, viseme: 'O' },
};

const DEVANAGARI_MATRAS: Record<string, { roman: string; f1: number; f2: number; viseme: 'A' | 'E' | 'I' | 'O' | 'U' }> = {
  'ा': { roman: 'aa', f1: 760, f2: 1100, viseme: 'A' },
  'ि': { roman: 'i', f1: 310, f2: 2250, viseme: 'I' },
  'ी': { roman: 'ii', f1: 280, f2: 2350, viseme: 'I' },
  'ु': { roman: 'u', f1: 330, f2: 880, viseme: 'U' },
  'ू': { roman: 'uu', f1: 310, f2: 820, viseme: 'U' },
  'े': { roman: 'e', f1: 450, f2: 1950, viseme: 'E' },
  'ै': { roman: 'ai', f1: 540, f2: 1850, viseme: 'E' },
  'ो': { roman: 'o', f1: 460, f2: 920, viseme: 'O' },
  'ौ': { roman: 'au', f1: 520, f2: 980, viseme: 'O' },
};

const DEVANAGARI_CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'w',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
};

interface PhonemeUnit {
  token: string;
  f1: number;
  f2: number;
  viseme: StudioScene['phonemes'][number]['viseme'];
  durationMs: number;
  isPause: boolean;
  isConsonantBurst: boolean;
  intonationBias: number;
}

export function nepaliToPhoneticBreakdown(rawText: string): {
  phoneticText: string;
  syllableCount: number;
  units: PhonemeUnit[];
} {
  const text = (rawText || '').trim();
  const units: PhonemeUnit[] = [];
  const romanParts: string[] = [];
  let syllableCount = 0;

  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    if (/\s/.test(ch)) {
      romanParts.push(' ');
      units.push({
        token: '_',
        f1: 0,
        f2: 0,
        viseme: 'REST',
        durationMs: 75,
        isPause: true,
        isConsonantBurst: false,
        intonationBias: 0,
      });
      continue;
    }

    if (/[।.,!?;:—–]/.test(ch)) {
      romanParts.push(ch === '।' ? '.' : ch);
      const isQuestion = ch === '?';
      const isExclaim = ch === '!';
      if (isQuestion || isExclaim) {
        for (let k = Math.max(0, units.length - 4); k < units.length; k++) {
          units[k].intonationBias = isQuestion ? 0.16 : 0.09;
        }
      }
      units.push({
        token: ch,
        f1: 0,
        f2: 0,
        viseme: 'REST',
        durationMs: /[।.!?]/.test(ch) ? 240 : 145,
        isPause: true,
        isConsonantBurst: false,
        intonationBias: 0,
      });
      continue;
    }

    if (DEVANAGARI_VOWELS[ch]) {
      const v = DEVANAGARI_VOWELS[ch];
      romanParts.push(v.roman);
      syllableCount++;
      units.push({
        token: v.roman,
        f1: v.f1,
        f2: v.f2,
        viseme: v.viseme,
        durationMs: 115,
        isPause: false,
        isConsonantBurst: false,
        intonationBias: 0,
      });
      continue;
    }

    if (DEVANAGARI_CONSONANTS[ch]) {
      const cons = DEVANAGARI_CONSONANTS[ch];
      if (next === '्') {
        romanParts.push(cons);
        units.push({
          token: cons,
          f1: 420,
          f2: 1450,
          viseme: /[m|p|b]/i.test(cons) ? 'M' : 'E',
          durationMs: 65,
          isPause: false,
          isConsonantBurst: true,
          intonationBias: 0,
        });
        i++;
      } else if (next && DEVANAGARI_MATRAS[next]) {
        const m = DEVANAGARI_MATRAS[next];
        romanParts.push(`${cons}${m.roman}`);
        syllableCount++;
        units.push({
          token: `${cons}${m.roman}`,
          f1: m.f1,
          f2: m.f2,
          viseme: m.viseme,
          durationMs: m.roman.length > 1 ? 130 : 105,
          isPause: false,
          isConsonantBurst: true,
          intonationBias: 0,
        });
        i++;
      } else {
        romanParts.push(`${cons}a`);
        syllableCount++;
        units.push({
          token: `${cons}a`,
          f1: 680,
          f2: 1200,
          viseme: 'A',
          durationMs: 95,
          isPause: false,
          isConsonantBurst: true,
          intonationBias: 0,
        });
      }
      continue;
    }

    if (ch === 'ं' || ch === 'ँ') {
      romanParts.push('n');
      units.push({
        token: 'n',
        f1: 350,
        f2: 1300,
        viseme: 'M',
        durationMs: 50,
        isPause: false,
        isConsonantBurst: false,
        intonationBias: 0,
      });
      continue;
    }

    if (/[a-zA-Z0-9]/.test(ch)) {
      romanParts.push(ch);
      const lower = ch.toLowerCase();
      if ('aeiouy'.includes(lower)) {
        syllableCount++;
        const formantMap: Record<string, { f1: number; f2: number; viseme: 'A' | 'E' | 'I' | 'O' | 'U' }> = {
          a: { f1: 730, f2: 1120, viseme: 'A' },
          e: { f1: 480, f2: 1920, viseme: 'E' },
          i: { f1: 300, f2: 2280, viseme: 'I' },
          o: { f1: 470, f2: 920, viseme: 'O' },
          u: { f1: 330, f2: 880, viseme: 'U' },
          y: { f1: 310, f2: 2200, viseme: 'I' },
        };
        const f = formantMap[lower];
        units.push({
          token: lower,
          f1: f.f1,
          f2: f.f2,
          viseme: f.viseme,
          durationMs: 105,
          isPause: false,
          isConsonantBurst: false,
          intonationBias: 0,
        });
      } else {
        units.push({
          token: lower,
          f1: 440,
          f2: 1400,
          viseme: /[mpb]/.test(lower) ? 'M' : 'E',
          durationMs: 55,
          isPause: false,
          isConsonantBurst: true,
          intonationBias: 0,
        });
      }
    }
  }

  return {
    phoneticText: romanParts.join('').replace(/\s+/g, ' ').trim(),
    syllableCount: Math.max(1, syllableCount),
    units,
  };
}

function writeWavPcm16Mono(samples: Int16Array, sampleRate: number, outPath: string): void {
  const dataSize = samples.length * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  const pcmBuf = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.concat([header, pcmBuf]));
}

function synthesizeFormantSpeechSamples(params: {
  text: string;
  voice: VoiceProfile;
  emotion: TtsSynthesisResult['emotion'];
  speed: number;
  pitchScale: number;
  sampleRate?: number;
}): {
  samples: Int16Array;
  sampleRate: number;
  durationSec: number;
  phoneticText: string;
  syllableCount: number;
  visemes: StudioScene['phonemes'];
} {
  const sampleRate = params.sampleRate || 22050;
  const breakdown = nepaliToPhoneticBreakdown(params.text);
  const emotionPitchMap: Record<TtsSynthesisResult['emotion'], number> = {
    warm: 1.0,
    cheerful: 1.09,
    calm: 0.94,
    excited: 1.15,
    storyteller: 1.03,
  };
  const emotionSpeedMap: Record<TtsSynthesisResult['emotion'], number> = {
    warm: 0.98,
    cheerful: 1.06,
    calm: 0.88,
    excited: 1.12,
    storyteller: 0.95,
  };

  const baseF0 =
    (params.voice.gender === 'child' ? 255 : params.voice.gender === 'female' ? 205 : 128) *
    (params.voice.pitch || 1.0) *
    params.pitchScale *
    emotionPitchMap[params.emotion];

  const effectiveRate = Math.max(0.65, Math.min(1.6, (params.voice.rate || 1.0) * params.speed * emotionSpeedMap[params.emotion]));

  const units =
    breakdown.units.length > 0
      ? breakdown.units
      : [
          {
            token: 'a',
            f1: 680,
            f2: 1200,
            viseme: 'A' as const,
            durationMs: 320,
            isPause: false,
            isConsonantBurst: false,
            intonationBias: 0,
          },
        ];

  const totalMs = units.reduce((acc, u) => acc + Math.round(u.durationMs / effectiveRate), 0) + 180;
  const totalSamples = Math.max(Math.round(sampleRate * 0.5), Math.round((totalMs / 1000) * sampleRate));
  const samples = new Int16Array(totalSamples);
  const visemes: StudioScene['phonemes'] = [];

  let cursorSample = Math.round(sampleRate * 0.08);
  let phase0 = 0;
  let phase1 = 0;
  let phase2 = 0;
  let lastViseme: StudioScene['phonemes'][number]['viseme'] = 'REST';

  for (let uIdx = 0; uIdx < units.length; uIdx++) {
    const unit = units[uIdx];
    const unitSamples = Math.max(120, Math.round(((unit.durationMs / effectiveRate) / 1000) * sampleRate));
    if (unit.viseme !== lastViseme) {
      visemes.push({
        timeSec: Number((cursorSample / sampleRate).toFixed(2)),
        viseme: unit.viseme,
      });
      lastViseme = unit.viseme;
    }

    if (unit.isPause) {
      cursorSample += unitSamples;
      continue;
    }

    const phraseProgress = uIdx / Math.max(1, units.length - 1);
    const prosodyContour = 1 + Math.sin(phraseProgress * Math.PI) * 0.07 - phraseProgress * 0.06 + unit.intonationBias;
    const f0 = baseF0 * prosodyContour;
    const f1 = unit.f1;
    const f2 = unit.f2;

    for (let s = 0; s < unitSamples && cursorSample + s < totalSamples; s++) {
      const localT = s / unitSamples;
      const env =
        localT < 0.14
          ? localT / 0.14
          : localT > 0.82
            ? (1 - localT) / 0.18
            : 1.0;

      const vibrato = 1 + 0.006 * Math.sin((cursorSample + s) * 0.0014);
      phase0 += (2 * Math.PI * f0 * vibrato) / sampleRate;
      phase1 += (2 * Math.PI * f1) / sampleRate;
      phase2 += (2 * Math.PI * f2) / sampleRate;

      const glottal =
        0.55 * Math.sin(phase0) +
        0.28 * Math.sin(2 * phase0) +
        0.14 * Math.sin(3 * phase0);
      const formant1 = Math.sin(phase1) * 0.42;
      const formant2 = Math.sin(phase2) * 0.16;
      const burst = unit.isConsonantBurst && localT < 0.18 ? ((Math.sin((cursorSample + s) * 1.7) * 0.12)) : 0;

      const val = (glottal * (0.65 + formant1 * 0.45) + formant2 + burst) * env * 0.34;
      const clamped = Math.max(-0.95, Math.min(0.95, val));
      samples[cursorSample + s] = Math.round(clamped * 32767);
    }

    cursorSample += unitSamples;
  }

  visemes.push({ timeSec: Number((totalSamples / sampleRate).toFixed(2)), viseme: 'REST' });

  return {
    samples,
    sampleRate,
    durationSec: Number((totalSamples / sampleRate).toFixed(2)),
    phoneticText: breakdown.phoneticText || params.text,
    syllableCount: breakdown.syllableCount,
    visemes: visemes.slice(0, 32),
  };
}

export async function synthesizeNepaliNaturalSpeech(params: {
  text: string;
  voice: VoiceProfile;
  outputDir: string;
  emotion?: TtsSynthesisResult['emotion'];
  speed?: number;
  pitchScale?: number;
  filenamePrefix?: string;
}): Promise<TtsSynthesisResult> {
  fs.mkdirSync(params.outputDir, { recursive: true });
  const emotion = params.emotion || 'storyteller';
  const speed = params.speed ?? 1.0;
  const pitchScale = params.pitchScale ?? 1.0;
  const safePrefix = (params.filenamePrefix || `tts_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_');

  const synth = synthesizeFormantSpeechSamples({
    text: params.text,
    voice: params.voice,
    emotion,
    speed,
    pitchScale,
  });

  let filename = `${safePrefix}.wav`;
  let filePath = path.join(params.outputDir, filename);
  let engineUsed = 'Nepali Prosody & Formant Synthesizer';

  // If system edge-tts or piper binary is installed on the host/portable Windows hub, try neural synthesis cleanly
  const edgeTtsBin = detectBinary('edge-tts');
  if (edgeTtsBin && params.text.trim().length > 0) {
    try {
      const neuralVoice =
        params.voice.language === 'nepali'
          ? params.voice.gender === 'male'
            ? 'ne-NP-SagarNeural'
            : 'ne-NP-HemkalaNeural'
          : params.voice.gender === 'male'
            ? 'en-US-GuyNeural'
            : 'en-US-JennyNeural';
      const mp3Path = path.join(params.outputDir, `${safePrefix}.mp3`);
      const ratePct = `${speed >= 1 ? '+' : ''}${Math.round((speed - 1) * 100)}%`;
      await execFileAsync(
        edgeTtsBin,
        ['--voice', neuralVoice, `--rate=${ratePct}`, '--text', params.text.trim(), '--write-media', mp3Path],
        { timeout: 12000 }
      );
      if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 256) {
        filename = `${safePrefix}.mp3`;
        filePath = mp3Path;
        engineUsed = `Edge Neural TTS (${neuralVoice})`;
      }
    } catch {
      // Fallback cleanly to deterministic built-in formant WAV synthesizer below
    }
  }

  if (!fs.existsSync(filePath)) {
    writeWavPcm16Mono(synth.samples, synth.sampleRate, filePath);
  }

  const recommendedSceneSec = Math.max(4, Math.ceil(synth.durationSec + 1));
  const stats = fs.statSync(filePath);

  return {
    audioUrl: `/api/audio/${filename}`,
    filename,
    voiceId: params.voice.id,
    voiceName: params.voice.name,
    language: params.voice.language,
    emotion,
    durationSec: synth.durationSec,
    phoneticText: synth.phoneticText,
    syllableCount: synth.syllableCount,
    recommendedSceneSec,
    paceWarning:
      synth.syllableCount > 36
        ? 'Long Nepali line: consider splitting across two camera beats or increasing scene duration.'
        : null,
    engineUsed,
    visemes: synth.visemes,
    sizeBytes: stats.size,
  };
}

export function synthesizeProjectVoiceoverWav(params: {
  project: StudioProject;
  voices: VoiceProfile[];
  outputDir: string;
}): { filePath: string; durationSec: number } {
  fs.mkdirSync(params.outputDir, { recursive: true });
  const sampleRate = 22050;
  const totalDur = Math.max(
    4,
    Math.min(20, params.project.scenes.reduce((acc, s) => acc + s.durationSec, 0) || 8)
  );
  const totalSamples = Math.round(totalDur * sampleRate);
  const mix = new Int16Array(totalSamples);

  let cursorSample = 0;
  for (const scene of params.project.scenes) {
    if (cursorSample >= totalSamples) break;
    const voice =
      params.voices.find((v) => v.language === scene.language) ||
      params.voices.find((v) => v.language === 'nepali') ||
      params.voices[0];

    const sceneSpanSamples = Math.round(scene.durationSec * sampleRate);
    if (voice && scene.dialogue.trim()) {
      const synth = synthesizeFormantSpeechSamples({
        text: scene.dialogue,
        voice,
        emotion: scene.expression === 'excited' ? 'excited' : scene.expression === 'calm' ? 'calm' : 'storyteller',
        speed: 1.0,
        pitchScale: 1.0,
        sampleRate,
      });
      for (let i = 0; i < synth.samples.length && cursorSample + i < totalSamples; i++) {
        mix[cursorSample + i] = synth.samples[i];
      }
    }
    cursorSample += sceneSpanSamples;
  }

  // Gentle soft Himalayan ambient pad bed underneath speech
  for (let i = 0; i < totalSamples; i++) {
    const pad = Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 260 + Math.sin((2 * Math.PI * 330 * i) / sampleRate) * 180;
    const combined = mix[i] + Math.round(pad);
    mix[i] = Math.max(-32767, Math.min(32767, combined));
  }

  const outPath = path.join(params.outputDir, `${params.project.id.replace(/[^a-zA-Z0-9_-]/g, '_')}_mix.wav`);
  writeWavPcm16Mono(mix, sampleRate, outPath);
  return { filePath: outPath, durationSec: totalDur };
}

export const ONLINE_AUDIO_CATALOG: OnlineAudioCandidate[] = [
  {
    id: 'audio-himalayan-flute',
    name: 'Himalayan Bansuri Flute Breeze (BGM Loop)',
    category: 'ambience',
    description: 'Gentle pentatonic bamboo flute melody suited for Nepali village and morning mountain scenes.',
    sourceAdapter: 'Freesound CC0 Pack',
    sourceUrl: 'https://freesound.org',
    audioUrl: 'studio-audio://cc0/himalayan-flute',
    author: 'Mountain Acoustic Collective',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    durationSec: 4.0,
    frequencyHz: 523,
    tags: ['flute', 'bansuri', 'nepali', 'bgm', 'music', 'calm', 'village'],
  },
  {
    id: 'audio-playful-marimba',
    name: 'Cheerful Village Marimba Loop (Cartoon BGM)',
    category: 'laughter',
    description: 'Upbeat wooden marimba ostinato for curious animal discoveries and school scenes.',
    sourceAdapter: 'Freesound CC0 Pack',
    sourceUrl: 'https://freesound.org',
    audioUrl: 'studio-audio://cc0/playful-marimba',
    author: 'Kids Cartoon Foley Archive',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    durationSec: 3.5,
    frequencyHz: 440,
    tags: ['marimba', 'happy', 'cheerful', 'cartoon', 'music', 'bgm'],
  },
  {
    id: 'audio-monsoon-rain',
    name: 'Soft Monsoon Rain & Valley Brook',
    category: 'water',
    description: 'Calming filtered rain droplets and steady Himalayan stream ambience.',
    sourceAdapter: 'Workstation Foley Synth',
    sourceUrl: 'https://commons.wikimedia.org',
    audioUrl: 'studio-audio://cc0/monsoon-rain',
    author: 'Workstation Foley Lab',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    durationSec: 4.5,
    frequencyHz: 320,
    tags: ['rain', 'water', 'river', 'monsoon', 'storm', 'ambience'],
  },
  {
    id: 'audio-temple-school-bell',
    name: 'Brass School & Temple Chime Bell',
    category: 'school',
    description: 'Warm resonant bronze bell ring for transitions, school openings, or magical discoveries.',
    sourceAdapter: 'Freesound CC0 Pack',
    sourceUrl: 'https://freesound.org',
    audioUrl: 'studio-audio://cc0/school-chime-bell',
    author: 'Freesound Bell Contributors',
    licenseName: 'CC-BY 4.0',
    commercialUse: 'allowed',
    quarantined: false,
    durationSec: 2.5,
    frequencyHz: 784,
    tags: ['bell', 'chime', 'school', 'temple', 'sparkle', 'magic'],
  },
  {
    id: 'audio-forest-birds',
    name: 'Dawn Danphe & Forest Chirp Chorus',
    category: 'birds',
    description: 'Lively morning mountain bird calls for pine forest establishing shots.',
    sourceAdapter: 'Workstation Foley Synth',
    sourceUrl: 'https://freesound.org',
    audioUrl: 'studio-audio://cc0/forest-birds',
    author: 'Wildlife Open Audio',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    durationSec: 3.2,
    frequencyHz: 1320,
    tags: ['birds', 'chirp', 'forest', 'animals', 'morning'],
  },
  {
    id: 'audio-wooden-footsteps',
    name: 'Crisp Wooden Trail & Bridge Footsteps',
    category: 'footsteps',
    description: 'Playful rhythmic cartoon footsteps synced for 2D walk cycles.',
    sourceAdapter: 'Workstation Foley Synth',
    sourceUrl: 'https://kenney.nl/assets',
    audioUrl: 'studio-audio://cc0/wooden-footsteps',
    author: 'Kenney Foley Pack',
    licenseName: 'CC0 1.0 Public Domain',
    commercialUse: 'allowed',
    quarantined: false,
    durationSec: 2.2,
    frequencyHz: 165,
    tags: ['footsteps', 'walk', 'bridge', 'wood', 'cartoon'],
  },
];

function classifyAudioLicense(licRaw: string): { commercialUse: OnlineAudioCandidate['commercialUse']; quarantined: boolean } {
  const norm = licRaw.toLowerCase();
  if (norm.includes('cc0') || norm.includes('public domain') || norm.includes('cc-by') || norm.includes('cc by')) {
    return { commercialUse: norm.includes('nc') ? 'restricted' : 'allowed', quarantined: false };
  }
  return { commercialUse: 'unknown_quarantined', quarantined: true };
}

export async function searchOnlineAudioPacks(
  query: string,
  allowLiveNetwork: boolean
): Promise<{
  liveSource: boolean;
  candidates: OnlineAudioCandidate[];
}> {
  const q = query.trim().toLowerCase();
  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
  const catalogMatches = ONLINE_AUDIO_CATALOG.filter((item) => {
    if (tokens.length === 0) return true;
    const hay = `${item.name} ${item.category} ${item.description} ${item.tags.join(' ')}`.toLowerCase();
    return tokens.some((t) => hay.includes(t));
  });

  let liveCandidates: OnlineAudioCandidate[] = [];
  let liveSource = false;

  if (allowLiveNetwork && q.length >= 2) {
    try {
      const apiUrl = validateExternalUrl(
        `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
          `${query.trim()} filetype:audio`
        )}&gsrlimit=5&prop=imageinfo&iiprop=url|extmetadata|mime|size&format=json&origin=*`
      );
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch(apiUrl.toString(), {
          headers: { 'User-Agent': 'Local-AI-Workstation-Hub/1.0' },
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as {
            query?: {
              pages?: Record<
                string,
                {
                  pageid: number;
                  title: string;
                  imageinfo?: Array<{
                    url: string;
                    descriptionurl: string;
                    mime: string;
                    extmetadata?: {
                      LicenseShortName?: { value?: string };
                      Artist?: { value?: string };
                    };
                  }>;
                }
              >;
            };
          };
          const pages = Object.values(data.query?.pages || {});
          for (const p of pages) {
            const info = p.imageinfo?.[0];
            if (!info || !info.url) continue;
            const title = p.title.replace(/^File:/, '').replace(/\.[^.]+$/, '');
            const lic = (info.extmetadata?.LicenseShortName?.value || 'Unknown').replace(/<[^>]+>/g, '');
            const author = (info.extmetadata?.Artist?.value || 'Wikimedia Audio').replace(/<[^>]+>/g, '').slice(0, 72);
            const perm = classifyAudioLicense(lic);
            liveSource = true;
            liveCandidates.push({
              id: `wm-audio-${p.pageid}`,
              name: title.slice(0, 64),
              category: 'ambience',
              description: `Wikimedia Commons public audio (${info.mime || 'audio'}).`,
              sourceAdapter: 'Wikimedia Commons',
              sourceUrl: info.descriptionurl || info.url,
              audioUrl: info.url,
              author,
              licenseName: lic,
              commercialUse: perm.commercialUse,
              quarantined: perm.quarantined,
              durationSec: 4.0,
              frequencyHz: 440,
              tags: tokens,
            });
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      liveSource = false;
    }
  }

  const combined = [...catalogMatches, ...liveCandidates];
  return {
    liveSource,
    candidates: combined.length > 0 ? combined : ONLINE_AUDIO_CATALOG,
  };
}

export function synthesizeSoundEffectWav(params: {
  id: string;
  name: string;
  category: SoundEffectItem['category'];
  durationSec: number;
  frequencyHz: number;
  outputDir: string;
}): { audioUrl: string; filename: string; filePath: string; sizeBytes: number } {
  fs.mkdirSync(params.outputDir, { recursive: true });
  const sampleRate = 22050;
  const duration = Math.max(1.0, Math.min(8.0, params.durationSec || 2.5));
  const totalSamples = Math.round(sampleRate * duration);
  const samples = new Int16Array(totalSamples);
  const safeSlug = params.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${safeSlug}.wav`;
  const filePath = path.join(params.outputDir, filename);

  // Pentatonic notes tuned around frequencyHz for musical/BGM categories
  const baseHz = Math.max(110, Math.min(1800, params.frequencyHz || 440));
  const pentatonic = [1, 1.125, 1.25, 1.5, 1.667, 2.0];

  let seed = 1337;
  const nextNoise = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 1073741823.5) - 1;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const progress = t / duration;
    let val = 0;

    if (params.category === 'water' || params.category === 'wind') {
      const swell = 0.45 + 0.35 * Math.sin(2 * Math.PI * 0.45 * t);
      const tone = Math.sin(2 * Math.PI * (baseHz * 0.6) * t) * 0.14;
      const noise = nextNoise() * 0.32;
      val = (noise + tone) * swell;
    } else if (params.category === 'footsteps') {
      const beatPhase = (t * 2.5) % 1;
      const stepEnv = Math.exp(-beatPhase * 18);
      val = (Math.sin(2 * Math.PI * baseHz * (1 - beatPhase * 0.35) * t) * 0.7 + nextNoise() * 0.2) * stepEnv;
    } else if (params.category === 'school') {
      const decay = Math.exp(-t * 1.4);
      val =
        (Math.sin(2 * Math.PI * baseHz * t) * 0.55 +
          Math.sin(2 * Math.PI * baseHz * 2.0 * t) * 0.25 +
          Math.sin(2 * Math.PI * baseHz * 3.01 * t) * 0.12) *
        decay;
    } else if (params.category === 'birds') {
      const chirpCycle = (t * 3.2) % 1;
      const chirpEnv = chirpCycle < 0.45 ? Math.sin((chirpCycle / 0.45) * Math.PI) : 0;
      const f = baseHz * (1 + 0.32 * Math.sin(chirpCycle * Math.PI * 2));
      val = Math.sin(2 * Math.PI * f * t) * chirpEnv * 0.45;
    } else {
      // Melodic cartoon BGM / flute / marimba / laughter cadence
      const noteDuration = 0.45;
      const noteIdx = Math.floor(t / noteDuration);
      const localT = t % noteDuration;
      const noteEnv = Math.min(1, localT / 0.04) * Math.exp(-localT * 2.8);
      const ratio = pentatonic[(noteIdx * 2 + (noteIdx % 3)) % pentatonic.length];
      const f = baseHz * ratio;
      val = (Math.sin(2 * Math.PI * f * t) * 0.62 + Math.sin(2 * Math.PI * f * 2 * t) * 0.18) * noteEnv;
    }

    const fade =
      progress < 0.03 ? progress / 0.03 : progress > 0.92 ? (1 - progress) / 0.08 : 1.0;
    const clamped = Math.max(-0.92, Math.min(0.92, val * fade * 0.5));
    samples[i] = Math.round(clamped * 32767);
  }

  writeWavPcm16Mono(samples, sampleRate, filePath);
  const stats = fs.statSync(filePath);
  return {
    audioUrl: `/api/audio/${filename}`,
    filename,
    filePath,
    sizeBytes: stats.size,
  };
}

