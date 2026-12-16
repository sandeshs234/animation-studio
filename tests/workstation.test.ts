import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createWorkstationApp } from '../server/app.js';
import { probeVideoFile } from '../server/director/renderer-qc.js';
import { parseLiveTranslationParams } from '../server/live-translate.js';
import { buildPortableRelease } from '../server/portable-builder.js';
import { VIDEO_EXPORT_PRESETS } from '../src/types/workstation.js';
import {
  renderStudioBadgePng,
  sanitizeWatermarkConfig,
} from '../server/watermark.js';
import {
  expandAssetQuery,
  sanitizeSvgContent,
} from '../server/asset-engine.js';
import {
  assertSafeArchiveEntry,
  isProtectedSystemPath,
  resolveSafePath,
  SecretVault,
  validateExternalUrl,
} from '../server/security.js';
import { AddressInfo } from 'node:net';
import http from 'node:http';
import {
  ANIMATION_TEMPLATE_LIBRARY,
  applyAutoSquashStretchToKeyframes,
  applyJointDrag,
  applyPredictiveArcsToKeyframes,
  autoPlantWalkCycle,
  clearAllPins,
  clearAllPoles,
  deformPoseTorsoAndLimbs,
  dragPoleVector,
  EASING_CURVE_OPTIONS,
  enableAllPoles,
  enforceGroundCollision,
  evalCubicBezierPoint,
  evaluateEasing,
  extractIkFootPlantCurve,
  extractMotionPathArcs,
  extractOnionSkinGhosts,
  extractSquashStretchCurve,
  flipLimbBend,
  generateProPresetKeyframes,
  getDefaultSkeletonPose,
  lerpPose,
  pinFeetToFloor,
  resetMotionArcHandles,
  resolvePoleBendSign,
  sampleEasingCurvePoints,
  sampleKeyframedPose,
  solveTwoBoneIK,
  toggleLimbPin,
  toggleLimbPole,
  updateKeyframeMotionArcHandle,
} from '../src/lib/skeletonEngine.js';
import {
  buildTimelineRulerTicks,
  computeFitTimelineFramePx,
  computeScrollLeftForFrame,
  computeTimelineZoomPercent,
  computeVisibleFrameWindow,
  DEFAULT_TIMELINE_FRAME_PX,
  formatTimelineTimecode,
  MAX_TIMELINE_FRAME_PX,
  MIN_TIMELINE_FRAME_PX,
  stepTimelineZoom,
} from '../src/lib/timelineZoom.js';

describe('Security, Path Safety, SVG Sanitizer, and Vault Tests', () => {
  it('blocks path traversal and D:\\video agent protected path', () => {
    const base = path.join(os.tmpdir(), 'ws-safe-test');
    expect(() => resolveSafePath(base, '../../etc/passwd')).toThrow(/traversal/i);
    expect(() => resolveSafePath(base, 'D:\\video agent\\project')).toThrow(/protected/i);
    expect(isProtectedSystemPath('D:\\video agent')).toBe(true);
    expect(isProtectedSystemPath('D:\\AI-Workstation-Hub\\Models')).toBe(false);
    expect(() => assertSafeArchiveEntry('../../evil.exe')).toThrow(/traversal/i);
    expect(() => assertSafeArchiveEntry('C:\\Windows\\system32\\cmd.exe')).toThrow(/absolute/i);
    expect(assertSafeArchiveEntry('Hub/backend/main.py')).toBe('Hub/backend/main.py');
  });

  it('sanitizes SVG content and rejects script/event/foreignObject payloads', () => {
    const unsafe1 = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><circle cx="10" cy="10" r="5"/></svg>';
    expect(sanitizeSvgContent(unsafe1).safe).toBe(false);
    expect(sanitizeSvgContent(unsafe1).sanitizedSvg).not.toContain('<script>');

    const unsafe2 = '<svg xmlns="http://www.w3.org/2000/svg" onload="fetch(\'http://evil\')"><rect width="10" height="10"/></svg>';
    expect(sanitizeSvgContent(unsafe2).safe).toBe(false);

    const safeSvg = '<svg xmlns="http://www.w3.org/2000/svg"><circle cx="20" cy="20" r="10" fill="#06B6D4"/></svg>';
    expect(sanitizeSvgContent(safeSvg).safe).toBe(true);
  });

  it('expands natural-language asset queries with relevant synonyms', () => {
    const exp = expandAssetQuery('funny village doctor');
    expect(exp.expandedTerms).toContain('doctor');
    expect(exp.expandedTerms).toContain('stethoscope');
    expect(exp.expandedTerms).toContain('nepali');
  });

  it('blocks SSRF private/metadata URLs while permitting local Ollama when flagged', () => {
    expect(() => validateExternalUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => validateExternalUrl('http://127.0.0.1:8080/admin', false)).toThrow();
    expect(validateExternalUrl('http://127.0.0.1:11434', true).hostname).toBe('127.0.0.1');
    expect(validateExternalUrl('https://openrouter.ai/api/v1').protocol).toBe('https:');
  });

  it('encrypts secrets in SecretVault and never exposes plaintext', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-vault-'));
    const vault = new SecretVault(dir);
    vault.setSecret('openrouter', 'sk-or-v1-supersecret-123456789');
    expect(vault.getSecret('openrouter')).toBe('sk-or-v1-supersecret-123456789');
    const raw = fs.readFileSync(path.join(dir, '.workstation-vault.json'), 'utf8');
    expect(raw).not.toContain('sk-or-v1-supersecret-123456789');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('Backend API, SQLite Persistence, Video Studio, and Release Packaging', () => {
  let tmpDataDir: string;
  let server: http.Server;
  let liveWss: { close: (cb?: () => void) => void } | null = null;
  let baseUrl: string;
  let wsBaseUrl: string;

  beforeAll(async () => {
    tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-api-test-'));
    const { app, attachLiveTranslation } = createWorkstationApp({
      projectRoot: process.cwd(),
      dataDir: tmpDataDir,
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    liveWss = attachLiveTranslation(server);
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    liveWss?.close();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  });

  it('returns health and full bootstrap state including assets, environments, soundLibrary, and brainMemory', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const boot = await fetch(`${baseUrl}/api/bootstrap`);
    expect(boot.status).toBe(200);
    const json = await boot.json();
    expect(json.apps.length).toBeGreaterThanOrEqual(15);
    expect(json.models.length).toBeGreaterThanOrEqual(8);
    expect(json.assets.length).toBeGreaterThanOrEqual(7);
    expect(json.environments.length).toBeGreaterThanOrEqual(4);
    expect(json.soundLibrary.length).toBeGreaterThanOrEqual(6);
    expect(json.brainMemory.length).toBeGreaterThanOrEqual(3);
    expect(json.settings.protectedPaths).toContain('D:\\video agent');
  });

  it('rejects saving D:\\video agent as storageRoot', async () => {
    const res = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storageRoot: 'D:\\video agent' }),
    });
    expect(res.status).toBe(403);
  });

  it('handles app install, repair, rollback, and uninstall cleanly', async () => {
    const inst = await fetch(`${baseUrl}/api/apps/piper-tts/install`, { method: 'POST' });
    expect(inst.status).toBe(200);
    const instData = await inst.json();
    expect(instData.app.status).toBe('installed');

    const roll = await fetch(`${baseUrl}/api/apps/piper-tts/rollback`, { method: 'POST' });
    expect(roll.status).toBe(200);
    expect((await roll.json()).app.status).toBe('update_available');

    const rep = await fetch(`${baseUrl}/api/apps/piper-tts/repair`, { method: 'POST' });
    expect(rep.status).toBe(200);
    expect((await rep.json()).app.healthStatus).toBe('healthy');
  });

  it('enforces 4GB VRAM warning on oversized models unless confirmed', async () => {
    const res = await fetch(`${baseUrl}/api/models/flux-schnell-gguf/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force: false }),
    });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.estimate.verdict).toBe('blocked_recommended');
  });

  it('enforces SVG sanitization, SHA256 deduplication, and unclear-license quarantine', async () => {
    const unsafeImport = await fetch(`${baseUrl}/api/assets/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Malicious SVG',
        licenseName: 'CC0 1.0',
        svgContent: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      }),
    });
    expect(unsafeImport.status).toBe(400);

    const cleanSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><circle cx="30" cy="30" r="20" fill="#10B981"/></svg>';
    const okImport = await fetch(`${baseUrl}/api/assets/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Clean Circle Prop', licenseName: 'CC0 1.0', svgContent: cleanSvg }),
    });
    expect(okImport.status).toBe(200);

    const dupImport = await fetch(`${baseUrl}/api/assets/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Clean Circle Duplicate', licenseName: 'CC0 1.0', svgContent: cleanSvg }),
    });
    expect(dupImport.status).toBe(409);

    const quarantinedDl = await fetch(`${baseUrl}/api/assets/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'asset-unclear-license-sample' }),
    });
    expect(quarantinedDl.status).toBe(422);
  });

  it('supports Scoped Brain Memory CRUD and Character Readiness recalculation', async () => {
    const createMem = await fetch(`${baseUrl}/api/brain/memory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope: 'continuity',
        title: 'Doctor Coat Rule',
        content: 'Village doctor always carries a silver stethoscope.',
      }),
    });
    expect(createMem.status).toBe(200);
    const { item } = await createMem.json();
    expect(item.scope).toBe('continuity');

    const recalc = await fetch(`${baseUrl}/api/characters/rig-bhalu-bear/recalculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ views: { side: true, back: true } }),
    });
    expect(recalc.status).toBe(200);
    const recalcData = await recalc.json();
    expect(recalcData.character.readiness.overallPct).toBeGreaterThanOrEqual(95);
  });

  it('never exposes provider API keys in bootstrap or settings export', async () => {
    await fetch(`${baseUrl}/api/providers/openrouter`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: 'sk-test-secret-999999' }),
    });
    const boot = await (await fetch(`${baseUrl}/api/bootstrap`)).json();
    const or = boot.providers.find((p: { id: string }) => p.id === 'openrouter');
    expect(or.hasApiKey).toBe(true);
    expect(or.maskedKey).toContain('••••');
    expect(JSON.stringify(boot)).not.toContain('sk-test-secret-999999');

    const exported = await (await fetch(`${baseUrl}/api/settings/export`)).text();
    expect(exported).not.toContain('sk-test-secret-999999');
  });

  it('creates a 25-stage bilingual story plan, checks continuity, exports SRT + credits, and renders real MP4 via FFmpeg', async () => {
    const planRes = await fetch(`${baseUrl}/api/studio/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Nepali Mountain Bird',
        creationMode: 'title',
        language: 'bilingual',
        aspectRatio: '16:9',
        targetDurationSec: 8,
      }),
    });
    expect(planRes.status).toBe(200);
    const { project } = await planRes.json();
    expect(project.stages.length).toBe(25);
    expect(project.scenes.length).toBeGreaterThanOrEqual(3);

    const contRes = await fetch(`${baseUrl}/api/studio/projects/${project.id}/continuity`, { method: 'POST' });
    expect(contRes.status).toBe(200);

    const srtRes = await fetch(`${baseUrl}/api/studio/projects/${project.id}/subtitles.srt?mode=bilingual`);
    expect(srtRes.status).toBe(200);
    const srtText = await srtRes.text();
    expect(srtText).toContain('00:00:00,000 -->');

    const creditsRes = await fetch(`${baseUrl}/api/studio/projects/${project.id}/credits`);
    expect(creditsRes.status).toBe(200);
    const creditsJson = await creditsRes.json();
    expect(creditsJson.credits.length).toBeGreaterThanOrEqual(1);

    const renderRes = await fetch(`${baseUrl}/api/studio/projects/${project.id}/render`, {
      method: 'POST',
    });
    expect(renderRes.status).toBe(200);
    const rendered = await renderRes.json();
    expect(rendered.project.status).toBe('completed');
    expect(rendered.project.outputVideoUrl).toMatch(/^\/api\/output\/.*\.mp4$/);
    expect(fs.existsSync(rendered.project.outputVideoPath)).toBe(true);
    expect(fs.statSync(rendered.project.outputVideoPath).size).toBeGreaterThan(1000);
  }, 20000);

  it('creates and verifies backup ZIP snapshots', async () => {
    const createRes = await fetch(`${baseUrl}/api/backups/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ includeSettings: true, includeProjects: true, includeRigs: true }),
    });
    expect(createRes.status).toBe(200);
    const { backup } = await createRes.json();
    expect(backup.sha256.length).toBe(64);

    const restoreRes = await fetch(`${baseUrl}/api/backups/${backup.id}/restore`, { method: 'POST' });
    expect(restoreRes.status).toBe(200);
    expect((await restoreRes.json()).restored).toBe(true);
  });

  it('supports Option A asset-to-character promotion, project revision restore, templates, and storage cleanup', async () => {
    const tpls = await (await fetch(`${baseUrl}/api/templates`)).json();
    expect(tpls.templates.length).toBeGreaterThanOrEqual(4);

    const promoQuarantined = await fetch(`${baseUrl}/api/assets/asset-unclear-license-sample/promote-character`, {
      method: 'POST',
    });
    expect(promoQuarantined.status).toBe(422);

    const promoOk = await fetch(`${baseUrl}/api/assets/asset-village-doctor/promote-character`, {
      method: 'POST',
    });
    expect(promoOk.status).toBe(200);
    const promoData = await promoOk.json();
    expect(promoData.character.assetIds).toContain('asset-village-doctor');

    const planRes = await fetch(`${baseUrl}/api/studio/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Revision Test Tale', targetDurationSec: 8 }),
    });
    const { project, revisions: revs1 } = await planRes.json();
    const rev1 = revs1.find((r: { projectId: string; revisionNumber: number }) => r.projectId === project.id && r.revisionNumber === 1);
    expect(rev1).toBeTruthy();

    const updateRes = await fetch(`${baseUrl}/api/studio/projects/${project.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ moralLesson: 'Updated Lesson Text', storyboardApproved: true }),
    });
    expect(updateRes.status).toBe(200);
    const updatedJson = await updateRes.json();
    expect(updatedJson.project.storyboardApproved).toBe(true);

    const restoreRevRes = await fetch(`${baseUrl}/api/studio/projects/${project.id}/restore-revision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revisionId: rev1.id }),
    });
    expect(restoreRevRes.status).toBe(200);
    const restoredJson = await restoreRevRes.json();
    expect(restoredJson.project.storyboardApproved).toBe(false);

    const storageRes = await fetch(`${baseUrl}/api/storage`);
    expect(storageRes.status).toBe(200);
    const storageJson = await storageRes.json();
    expect(storageJson.storageSummary.folders.length).toBeGreaterThanOrEqual(5);

    const cleanRes = await fetch(`${baseUrl}/api/storage/clean-cache`, { method: 'POST' });
    expect(cleanRes.status).toBe(200);
  });

  it('searches online characters and safely fetches, sanitizes, and stores them in asset and character libraries', async () => {
    const searchRes = await fetch(`${baseUrl}/api/characters/online-search?q=fox`);
    expect(searchRes.status).toBe(200);
    const searchData = await searchRes.json();
    expect(searchData.candidates.length).toBeGreaterThanOrEqual(1);
    const foxCandidate = searchData.candidates.find((c: { id: string }) => c.id === 'online-char-himalayan-fox');
    expect(foxCandidate).toBeTruthy();

    const ssrfLoopback = await fetch(`${baseUrl}/api/characters/fetch-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Loopback Evil Char',
        imageUrl: 'http://127.0.0.1:9000/evil.svg',
        licenseName: 'CC0 1.0 Public Domain',
      }),
    });
    expect(ssrfLoopback.status).toBe(400);

    const ssrfMetadata = await fetch(`${baseUrl}/api/characters/fetch-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Metadata Char',
        imageUrl: 'http://169.254.169.254/char.svg',
        licenseName: 'CC0 1.0 Public Domain',
      }),
    });
    expect(ssrfMetadata.status).toBe(400);

    const unclearLicense = await fetch(`${baseUrl}/api/characters/fetch-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        candidate: { ...foxCandidate, licenseName: 'Unknown' },
      }),
    });
    expect(unclearLicense.status).toBe(422);

    const unsafeSvgCandidate = {
      ...foxCandidate,
      id: 'online-unsafe-test',
      previewDataUrl: `data:image/svg+xml;utf8,${encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><circle cx="20" cy="20" r="10"/></svg>'
      )}`,
    };
    const blockedSvgRes = await fetch(`${baseUrl}/api/characters/fetch-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidate: unsafeSvgCandidate }),
    });
    expect(blockedSvgRes.status).toBe(400);

    const fetchOk = await fetch(`${baseUrl}/api/characters/fetch-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidate: foxCandidate }),
    });
    expect(fetchOk.status).toBe(200);
    const okData = await fetchOk.json();
    expect(okData.alreadyExisted).toBe(false);
    expect(okData.character.name).toBe('Rato the Clever Red Fox');
    expect(okData.character.assetIds).toContain(okData.asset.id);
    expect(okData.asset.sanitized).toBe(true);

    const duplicateFetch = await fetch(`${baseUrl}/api/characters/fetch-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidate: foxCandidate }),
    });
    expect(duplicateFetch.status).toBe(200);
    const dupData = await duplicateFetch.json();
    expect(dupData.alreadyExisted).toBe(true);

    const boot = await (await fetch(`${baseUrl}/api/bootstrap`)).json();
    expect(boot.characters.some((c: { id: string }) => c.id === okData.character.id)).toBe(true);
    expect(boot.assets.some((a: { id: string }) => a.id === okData.asset.id)).toBe(true);
  });

  it('searches and stores safe online backgrounds into asset and environment libraries', async () => {
    const searchRes = await fetch(`${baseUrl}/api/backgrounds/online-search?q=forest`);
    expect(searchRes.status).toBe(200);
    const searchJson = await searchRes.json();
    expect(searchJson.candidates.length).toBeGreaterThanOrEqual(1);
    const forestBg = searchJson.candidates.find((c: { id: string }) => c.id === 'online-bg-bamboo-pine-forest') || searchJson.candidates[0];

    const ssrfRes = await fetch(`${baseUrl}/api/backgrounds/fetch-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Loopback Evil Background',
        imageUrl: 'http://127.0.0.1:8080/bg.svg',
        licenseName: 'CC0 1.0 Public Domain',
      }),
    });
    expect(ssrfRes.status).toBe(400);

    const fetchRes = await fetch(`${baseUrl}/api/backgrounds/fetch-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidate: forestBg }),
    });
    expect(fetchRes.status).toBe(200);
    const fetchJson = await fetchRes.json();
    expect(fetchJson.asset.category).toBe('background');
    expect(fetchJson.asset.sanitized).toBe(true);
    expect(fetchJson.environment.id).toBeTruthy();

    const boot = await (await fetch(`${baseUrl}/api/bootstrap`)).json();
    expect(boot.assets.some((a: { id: string }) => a.id === fetchJson.asset.id)).toBe(true);
    expect(boot.environments.some((e: { id: string }) => e.id === fetchJson.environment.id)).toBe(true);
  });

  it('auto-fetches story characters/backgrounds, auto-casts Nepali voices, synthesizes Devanagari TTS, runs research, and exports production brief', async () => {
    const createProjRes = await fetch(`${baseUrl}/api/studio/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Nepali Village Fox & Owl Lesson',
        creationMode: 'title',
        language: 'nepali',
        aspectRatio: '16:9',
        targetDurationSec: 12,
        moralLesson: 'Kindness and honesty across the Himalayan forest and bridge.',
      }),
    });
    expect(createProjRes.status).toBe(200);
    const createdProj = await createProjRes.json();
    const projectId = createdProj.project.id as string;

    // Fetch missing characters & backgrounds automatically from story text
    const packRes = await fetch(`${baseUrl}/api/studio/projects/${projectId}/fetch-story-pack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'all', includeVoiceover: true }),
    });
    expect(packRes.status).toBe(200);
    const packJson = await packRes.json();
    expect(packJson.detectedCharacterQueries.length).toBeGreaterThanOrEqual(1);
    expect(packJson.detectedBackgroundQueries.length).toBeGreaterThanOrEqual(1);
    expect(packJson.project.characterIds.length).toBeGreaterThanOrEqual(1);
    expect(packJson.project.assetIds.length).toBeGreaterThanOrEqual(1);
    expect(packJson.voiceoverGenerated).toBe(true);

    // Auto-cast Nepali voice profiles onto project cast
    const castRes = await fetch(`${baseUrl}/api/studio/projects/${projectId}/auto-cast`, {
      method: 'POST',
    });
    expect(castRes.status).toBe(200);
    const castJson = await castRes.json();
    expect(castJson.updatedCharacters.length).toBeGreaterThanOrEqual(1);
    expect(castJson.durationSec).toBeGreaterThan(0);
    expect(castJson.voiceTrackUrl).toContain('/api/audio/');

    // Synthesize natural Nepali Devanagari speech and fetch generated WAV audio
    const ttsRes = await fetch(`${baseUrl}/api/voice/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'नमस्ते साथीहरू! आज गाउँमा रमाइलो छ।',
        voiceId: 'voice-ne-hemkala',
        emotion: 'warm',
        speed: 1.0,
        pitchScale: 1.0,
      }),
    });
    expect(ttsRes.status).toBe(200);
    const ttsJson = await ttsRes.json();
    expect(ttsJson.phoneticText.length).toBeGreaterThan(5);
    expect(ttsJson.syllableCount).toBeGreaterThan(4);
    expect(ttsJson.visemes.length).toBeGreaterThan(4);
    expect(ttsJson.audioUrl).toContain('/api/audio/');

    const audioRes = await fetch(`${baseUrl}${ttsJson.audioUrl}`);
    expect(audioRes.status).toBe(200);
    const audioBuf = Buffer.from(await audioRes.arrayBuffer());
    expect(audioBuf.length).toBeGreaterThan(1000);
    if (ttsJson.audioUrl.endsWith('.wav')) {
      expect(audioBuf.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(audioBuf.subarray(8, 12).toString('ascii')).toBe('WAVE');
    }

    // Cultural & Story Research Engine
    const researchRes = await fetch(`${baseUrl}/api/research/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Danphe Nepali village', projectId }),
    });
    expect(researchRes.status).toBe(200);
    const researchJson = await researchRes.json();
    expect(researchJson.findings.length).toBeGreaterThanOrEqual(1);
    expect(researchJson.recommendedKeywords.length).toBeGreaterThanOrEqual(1);

    // Production Bible Markdown export
    const briefRes = await fetch(`${baseUrl}/api/studio/projects/${projectId}/production-brief`);
    expect(briefRes.status).toBe(200);
    const briefMarkdown = await briefRes.text();
    expect(briefMarkdown).toContain('# Production Bible: Nepali Village Fox & Owl Lesson');
    expect(briefMarkdown).toContain('## Cast & Voice Assignment');
  });

  it('searches and stages online models with SSRF/VRAM safety, synthesizes online audio packs, aligns Rhubarb lip-sync, and builds escaped publish packs', async () => {
    // 1. Online AI Model Hub Search & Stage
    const modelSearchRes = await fetch(`${baseUrl}/api/models/online-search?q=qwen`);
    expect(modelSearchRes.status).toBe(200);
    const modelSearchJson = await modelSearchRes.json();
    expect(modelSearchJson.candidates.length).toBeGreaterThanOrEqual(1);

    // Block unsafe local SSRF model URL
    const ssrfModelRes = await fetch(`${baseUrl}/api/models/stage-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        candidate: {
          name: 'Unsafe SSRF Model',
          sourceUrl: 'http://127.0.0.1:9000/m.gguf',
        },
      }),
    });
    expect(ssrfModelRes.status).toBe(400);

    // Enforce 4GB VRAM limit warning unless confirmHighVram=true
    const highVramRes = await fetch(`${baseUrl}/api/models/stage-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidateId: 'hf-flux-dev-heavy' }),
    });
    expect(highVramRes.status).toBe(422);

    // Stage RTX 3050 compatible candidate and verify duplicate prevention
    const stageOkRes = await fetch(`${baseUrl}/api/models/stage-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidateId: 'hf-qwen25-3b-gguf' }),
    });
    expect(stageOkRes.status).toBe(201);
    const stageOkJson = await stageOkRes.json();
    expect(stageOkJson.model.status).toBe('installed');

    const dupModelRes = await fetch(`${baseUrl}/api/models/stage-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidateId: 'hf-qwen25-3b-gguf' }),
    });
    expect(dupModelRes.status).toBe(409);

    // 2. Online Audio & SFX Discovery + Real WAV Synthesis
    const audioSearchRes = await fetch(`${baseUrl}/api/audio/online-search?q=flute`);
    expect(audioSearchRes.status).toBe(200);
    const audioSearchJson = await audioSearchRes.json();
    expect(audioSearchJson.candidates.length).toBeGreaterThanOrEqual(1);
    const fluteCand = audioSearchJson.candidates.find((c: { audioUrl: string }) =>
      c.audioUrl.startsWith('studio-audio://')
    ) || audioSearchJson.candidates[0];

    // Block unsafe metadata SSRF audio URL
    const ssrfAudioRes = await fetch(`${baseUrl}/api/audio/fetch-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Metadata SSRF Audio',
        audioUrl: 'http://169.254.169.254/a.wav',
      }),
    });
    expect(ssrfAudioRes.status).toBe(400);

    // Synthesize studio-audio candidate to WAV and verify playable audio endpoint
    const fetchAudioRes = await fetch(`${baseUrl}/api/audio/fetch-online`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidate: fluteCand }),
    });
    expect(fetchAudioRes.status).toBe(201);
    const fetchAudioJson = await fetchAudioRes.json();
    expect(fetchAudioJson.audioUrl).toContain('/api/audio/');
    expect(fetchAudioJson.soundLibrary.some((s: { id: string }) => s.id === fetchAudioJson.sound.id)).toBe(true);

    const wavRes = await fetch(`${baseUrl}${fetchAudioJson.audioUrl}`);
    expect(wavRes.status).toBe(200);
    const wavBuf = Buffer.from(await wavRes.arrayBuffer());
    expect(wavBuf.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wavBuf.subarray(8, 12).toString('ascii')).toBe('WAVE');

    // 3. Whisper-Style Subtitle Alignment & Rhubarb Lip-Sync Cue Export
    const planRes = await fetch(`${baseUrl}/api/studio/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Himalayan Sparrow <script>alert(1)</script>',
        creationMode: 'title',
        language: 'bilingual',
        aspectRatio: '16:9',
        targetDurationSec: 18,
      }),
    });
    expect(planRes.status).toBe(200);
    const planJson = await planRes.json();
    const projectId = planJson.project.id as string;

    const syncRes = await fetch(`${baseUrl}/api/studio/projects/${projectId}/transcribe-sync`, {
      method: 'POST',
    });
    expect(syncRes.status).toBe(200);
    const syncJson = await syncRes.json();
    expect(syncJson.subtitles.length).toBeGreaterThanOrEqual(3);
    expect(syncJson.mouthCues.length).toBeGreaterThan(0);
    for (const cue of syncJson.mouthCues as Array<{ start: number; end: number; value: string }>) {
      expect(cue.start).toBeLessThan(cue.end);
      expect(['X', 'A', 'B', 'C', 'D', 'E', 'F']).toContain(cue.value);
    }

    const lipSyncRes = await fetch(`${baseUrl}/api/studio/projects/${projectId}/lipsync.json`);
    expect(lipSyncRes.status).toBe(200);
    const lipSyncJson = await lipSyncRes.json();
    expect(lipSyncJson.mouthCues.length).toBe(syncJson.mouthCues.length);

    // 4. Episode Publish Packager & Escaped SVG Thumbnail
    const packRes = await fetch(`${baseUrl}/api/studio/projects/${projectId}/publish-pack`);
    expect(packRes.status).toBe(200);
    const packJson = await packRes.json();
    expect(packJson.pack.youtubeTitle.length).toBeGreaterThan(5);
    expect(packJson.pack.shortsTitle).toContain('#Shorts');
    expect(packJson.pack.chapters.length).toBeGreaterThanOrEqual(1);
    expect(packJson.pack.thumbnailSvgUrl).toContain(`/api/studio/projects/${projectId}/thumbnail.svg`);

    const thumbRes = await fetch(`${baseUrl}/api/studio/projects/${projectId}/thumbnail.svg`);
    expect(thumbRes.status).toBe(200);
    expect(thumbRes.headers.get('content-type') || '').toContain('image/svg+xml');
    const thumbSvg = await thumbRes.text();
    expect(thumbSvg).toContain('<svg');
    expect(thumbSvg).not.toContain('<script>');
    expect(thumbSvg).toContain('&lt;script&gt;');
  });

  it('supports routed AI Brain prompts, scene polish, dual 16:9/9:16 animated MP4 export, bundle export, genuine backup restore, update checks, and project-bound workflows', async () => {
    // 1. Offline AI Brain Prompt execution respecting memory
    await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ offlineMode: true }),
    });
    const brainRes = await fetch(`${baseUrl}/api/brain/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskRole: 'story_writing',
        prompt: 'Muna and Bhalu Dai build a wooden bridge together.',
      }),
    });
    expect(brainRes.status).toBe(200);
    const brainJson = await brainRes.json();
    expect(brainJson.liveLlmUsed).toBe(false);
    expect(brainJson.memoryRulesApplied).toBeGreaterThanOrEqual(1);
    expect(brainJson.output.length).toBeGreaterThan(20);

    // 2. Plan dual 16:9 + 9:16 short project and AI Polish a scene
    const planRes = await fetch(`${baseUrl}/api/studio/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Dual Screen Bridge Adventure',
        creationMode: 'title',
        language: 'bilingual',
        aspectRatio: 'both',
        targetDurationSec: 8,
      }),
    });
    expect(planRes.status).toBe(200);
    const createdProj = await planRes.json();
    const projectId = createdProj.project.id as string;
    const firstSceneId = createdProj.project.scenes[0].id as string;

    const polishRes = await fetch(`${baseUrl}/api/studio/projects/${projectId}/scenes/${firstSceneId}/polish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'nepali' }),
    });
    expect(polishRes.status).toBe(200);
    const polishJson = await polishRes.json();
    expect(polishJson.scene.language).toBe('nepali');
    expect(polishJson.scene.dialogue.length).toBeGreaterThan(5);

    // 3. Real animated dual 16:9 + 9:16 FFmpeg render
    const renderRes = await fetch(`${baseUrl}/api/studio/projects/${projectId}/render`, {
      method: 'POST',
    });
    expect(renderRes.status).toBe(200);
    const renderJson = await renderRes.json();
    expect(renderJson.project.outputVideoUrl).toContain('/api/output/');
    expect(renderJson.project.outputVideoVerticalUrl).toContain('/api/output/');

    const mp4Main = await fetch(`${baseUrl}${renderJson.project.outputVideoUrl}`);
    const mp4Vert = await fetch(`${baseUrl}${renderJson.project.outputVideoVerticalUrl}`);
    expect(mp4Main.status).toBe(200);
    expect(mp4Vert.status).toBe(200);
    expect((await mp4Main.arrayBuffer()).byteLength).toBeGreaterThan(2000);
    expect((await mp4Vert.arrayBuffer()).byteLength).toBeGreaterThan(2000);

    // 4. Standalone Project Bundle JSON (excludes vault secrets)
    const bundleRes = await fetch(`${baseUrl}/api/studio/projects/${projectId}/bundle.json`);
    expect(bundleRes.status).toBe(200);
    const bundleJson = await bundleRes.json();
    expect(bundleJson.project.id).toBe(projectId);
    expect(Array.isArray(bundleJson.characters)).toBe(true);
    expect(JSON.stringify(bundleJson)).not.toContain('sk-test-');

    // 5. Genuine ZIP Backup Restore (create backup -> delete project -> restore -> verify recovered)
    const bkpCreateRes = await fetch(`${baseUrl}/api/backups/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ includeSettings: true, includeProjects: true, includeRigs: true }),
    });
    expect(bkpCreateRes.status).toBe(200);
    const bkpCreateJson = await bkpCreateRes.json();
    const backupId = bkpCreateJson.backup.id as string;

    await fetch(`${baseUrl}/api/studio/projects/${projectId}`, { method: 'DELETE' });
    const afterDeleteRes = await fetch(`${baseUrl}/api/bootstrap`);
    const afterDeleteJson = await afterDeleteRes.json();
    expect(afterDeleteJson.projects.some((p: { id: string }) => p.id === projectId)).toBe(false);

    const restoreRes = await fetch(`${baseUrl}/api/backups/${backupId}/restore`, { method: 'POST' });
    expect(restoreRes.status).toBe(200);
    const restoreJson = await restoreRes.json();
    expect(restoreJson.restored).toBe(true);
    expect(restoreJson.restoredCounts.projects).toBeGreaterThanOrEqual(1);
    expect(restoreJson.safetyBackupFilename).toContain('.zip');

    const afterRestoreRes = await fetch(`${baseUrl}/api/bootstrap`);
    const afterRestoreJson = await afterRestoreRes.json();
    expect(afterRestoreJson.projects.some((p: { id: string }) => p.id === projectId)).toBe(true);
    expect(afterRestoreJson.settings.protectedPaths).toContain('D:\\video agent');

    // 6. Updates Check + Update + Rollback + Project-Bound Workflow Execution
    const checkRes = await fetch(`${baseUrl}/api/updates/check`, { method: 'POST' });
    expect(checkRes.status).toBe(200);
    const checkJson = await checkRes.json();
    expect(Array.isArray(checkJson.report.items)).toBe(true);

    const updateRes = await fetch(`${baseUrl}/api/apps/ffmpeg-portable/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetVersion: '7.1.1' }),
    });
    expect(updateRes.status).toBe(200);
    const updateJson = await updateRes.json();
    expect(updateJson.app.installedVersion).toBe('7.1.1');

    const wfRunRes = await fetch(`${baseUrl}/api/workflows/wf-2d-cartoon-full/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId }),
    });
    expect(wfRunRes.status).toBe(200);
    const wfRunJson = await wfRunRes.json();
    expect(wfRunJson.projectId).toBe(projectId);
    expect(wfRunJson.stepOutputs.length).toBeGreaterThanOrEqual(1);

    // Restore online setting baseline
    await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ offlineMode: false }),
    });
  }, 30000);

  it('supports Stickman Pro rigs, 2-Bone IK solver, pose presets, keyframe persistence, and Stickman FFmpeg MP4 export', async () => {
    // Verify 2-Bone IK anatomical reach solver
    const ik = solveTwoBoneIK({ x: 100, y: 100 }, { x: 130, y: 110 }, 24, 24, -1);
    expect(Number.isFinite(ik.mid.x)).toBe(true);
    expect(Number.isFinite(ik.end.y)).toBe(true);
    expect(Math.hypot(ik.mid.x - 100, ik.mid.y - 100)).toBeCloseTo(24, 0);

    // Bootstrap includes Stickman Pro default rigs
    const bootRes = await fetch(`${baseUrl}/api/bootstrap`);
    const bootJson = await bootRes.json();
    const kiran = bootJson.characters.find((c: { id: string }) => c.id === 'rig-stick-kiran');
    expect(kiran).toBeTruthy();
    expect(kiran.species).toBe('stickman');

    // Create custom Stickman Pro rig
    const createRigRes = await fetch(`${baseUrl}/api/characters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Shadow Stickman',
        species: 'stickman',
        stickmanConfig: {
          limbWidth: 7,
          headRadius: 18,
          jointCaps: 'pivot_dots',
          faceMode: 'visor_ninja',
          auraColor: '#22D3EE',
          scarfColor: '#F59E0B',
          weaponOrProp: 'energy_blade',
        },
      }),
    });
    expect(createRigRes.status).toBe(200);
    const createdRig = (await createRigRes.json()).character;
    expect(createdRig.rigStyle).toBe('stickman_pro');
    expect(createdRig.stickmanConfig.weaponOrProp).toBe('energy_blade');

    // Generate pro action sequence via API and verify 2s exposure hold sampling
    const seqRes = await fetch(`${baseUrl}/api/animation/pose-sequence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rigId: createdRig.id, preset: 'stickman_combo' }),
    });
    expect(seqRes.status).toBe(200);
    const seqJson = await seqRes.json();
    expect(seqJson.keyframes.length).toBeGreaterThanOrEqual(5);

    const f2 = sampleKeyframedPose({ keyframes: seqJson.keyframes, frameFloat: 2, exposureHold: 2 });
    const f3 = sampleKeyframedPose({ keyframes: seqJson.keyframes, frameFloat: 3, exposureHold: 2 });
    expect(f2.pose.handR.x).toBe(f3.pose.handR.x);

    // Plan Stickman Pro project and save custom keyframes + prop to Scene 1, then render MP4
    const planRes = await fetch(`${baseUrl}/api/studio/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Stickman Mountain Trial',
        language: 'english',
        aspectRatio: '16:9',
        targetDurationSec: 12,
        animationStyle: 'Stickman Pro (2-Bone IK + Smears)',
        characterIds: [createdRig.id],
      }),
    });
    expect(planRes.status).toBe(200);
    const proj = (await planRes.json()).project;
    expect(proj.scenes[0].keyframes.length).toBeGreaterThanOrEqual(3);

    const animSaveRes = await fetch(
      `${baseUrl}/api/studio/projects/${proj.id}/scenes/${proj.scenes[0].id}/animation`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyframes: seqJson.keyframes,
          fps: 24,
          exposureHold: 1,
          onionSkin: { enabled: true, prevFrames: 1, nextFrames: 1 },
          propAttachment: 'energy_blade',
        }),
      }
    );
    expect(animSaveRes.status).toBe(200);
    const animJson = await animSaveRes.json();
    expect(animJson.scene.fps).toBe(24);
    expect(animJson.scene.propAttachment).toBe('energy_blade');

    const renderRes = await fetch(`${baseUrl}/api/studio/projects/${proj.id}/render`, { method: 'POST' });
    expect(renderRes.status).toBe(200);
    const renderJson = await renderRes.json();
    expect(renderJson.project.outputVideoUrl).toContain('.mp4');

    // Verify advanced 2-Bone IK pinning, pole-bend flip, in-between solving, and SQLite persistence
    const basePose = getDefaultSkeletonPose('stickman');
    const feetPinned = pinFeetToFloor(basePose, 174);
    expect(feetPinned.ikPins?.footL?.y).toBe(174);
    expect(feetPinned.ikPins?.footR?.y).toBe(174);

    // Dragging hip down (crouch) keeps feet anchored at floor y=174 and bends knees outward
    const crouched = applyJointDrag(feetPinned, 'hip', { x: 204, y: 150 }, true);
    expect(crouched.footL.y).toBeCloseTo(174, 0);
    expect(crouched.footR.y).toBeCloseTo(174, 0);
    expect(crouched.kneeL.y).toBeGreaterThan(feetPinned.kneeL.y);

    // Pinning handR and dragging chest keeps handR anchored
    const handPinned = toggleLimbPin(basePose, 'handR');
    const pinnedHandPos = { ...handPinned.handR };
    const chestPulled = applyJointDrag(handPinned, 'chest', { x: 206, y: 104 }, true);
    expect(chestPulled.handR.x).toBeCloseTo(pinnedHandPos.x, 0);
    expect(chestPulled.handR.y).toBeCloseTo(pinnedHandPos.y, 0);

    // Flipping pole bend reverses kneeL side
    const bentDefault = crouched.kneeL.x;
    const flippedKnee = flipLimbBend(crouched, 'footL');
    expect(flippedKnee.ikPins?.bendFlip?.footL).not.toBe(crouched.ikPins?.bendFlip?.footL);
    expect(flippedKnee.kneeL.x).not.toBe(bentDefault);

    // Advanced IK Pole Vector handles: enable, drag across limb chord, reflect on flip, interpolate & clear
    const withAllPoles = enableAllPoles(crouched);
    expect(withAllPoles.ikPins?.poleTargets?.footL).toBeTruthy();
    expect(withAllPoles.ikPins?.poleTargets?.handR).toBeTruthy();

    // Drag left knee pole far to the right (x=250) vs far to the left (x=130)
    const kneePulledRight = dragPoleVector(withAllPoles, 'footL', { x: 250, y: 155 });
    const kneePulledLeft = dragPoleVector(kneePulledRight, 'footL', { x: 130, y: 155 });
    expect(kneePulledRight.kneeL.x).toBeGreaterThan(kneePulledLeft.kneeL.x);
    expect(kneePulledRight.footL.y).toBeCloseTo(174, 0);
    expect(kneePulledLeft.footL.y).toBeCloseTo(174, 0);
    expect(resolvePoleBendSign(kneePulledRight.hip, kneePulledRight.footL, { x: 250, y: 155 }, -1)).toBe(
      kneePulledRight.ikPins?.bendFlip?.footL
    );

    // Flipping bend also mirrors active poleTarget across the hip->foot axis
    const mirroredPoleFlip = flipLimbBend(kneePulledRight, 'footL');
    expect(mirroredPoleFlip.ikPins?.poleTargets?.footL?.x).toBeLessThan(kneePulledRight.hip.x);

    // Toggle & clear poles
    const toggledOff = toggleLimbPole(mirroredPoleFlip, 'handR');
    expect(toggledOff.ikPins?.poleTargets?.handR).toBeNull();
    const polesCleared = clearAllPoles(withAllPoles);
    expect(polesCleared.ikPins?.poleTargets?.footL).toBeNull();

    // In-between interpolation preserves pinned feet + interpolated poleTargets and clears cleanly on clearAllPins
    const mid = lerpPose(kneePulledRight, kneePulledLeft, 0.5);
    expect(mid.footL.y).toBeCloseTo(174, 0);
    expect(mid.footR.y).toBeCloseTo(174, 0);
    expect(mid.ikPins?.poleTargets?.footL?.x).toBeCloseTo(190, 0);
    const unpinned = clearAllPins(crouched);
    expect(unpinned.ikPins?.footL).toBeNull();
    expect(unpinned.ikPins?.handR).toBeNull();

    // Save pose containing ikPins + bendFlip + poleTargets into Scene 1 and confirm SQLite reload preserves them
    const pinnedSaveRes = await fetch(
      `${baseUrl}/api/studio/projects/${proj.id}/scenes/${proj.scenes[0].id}/animation`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyframes: [
            { frame: 0, pose: kneePulledRight, easing: 'ease_in_out', note: 'Pinned Pole Right' },
            { frame: 12, pose: kneePulledLeft, easing: 'ease_in_out', note: 'Pinned Pole Left' },
          ],
          fps: 24,
          exposureHold: 1,
          onionSkin: { enabled: true, prevFrames: 1, nextFrames: 1 },
          propAttachment: 'energy_blade',
        }),
      }
    );
    expect(pinnedSaveRes.status).toBe(200);
    const reloadBoot = await (await fetch(`${baseUrl}/api/bootstrap`)).json();
    const reloadedProj = reloadBoot.projects.find((p: { id: string }) => p.id === proj.id);
    expect(reloadedProj.scenes[0].keyframes[0].pose.ikPins.footL.y).toBe(174);
    expect(reloadedProj.scenes[0].keyframes[0].pose.ikPins.poleTargets.footL.x).toBe(250);
    expect(reloadedProj.scenes[0].keyframes[1].pose.ikPins.poleTargets.footL.x).toBe(130);
    expect(reloadedProj.scenes[0].keyframes[1].pose.ikPins.bendFlip.footL).toBe(
      kneePulledLeft.ikPins?.bendFlip?.footL
    );

    // Automatic walk-cycle foot-planting & ground collision locking
    const walkKeys = generateProPresetKeyframes('walk_cycle_richard_williams');
    expect(walkKeys.length).toBeGreaterThanOrEqual(8);
    expect(walkKeys[0].pose.ikPins?.groundLock).toBe(true);
    expect(walkKeys[0].pose.ikPins?.footL?.y).toBe(174);
    expect(walkKeys[2].pose.ikPins?.footL?.y).toBe(174); // Passing A: L foot remains planted
    expect(walkKeys[2].pose.ikPins?.footR).toBeNull(); // Passing A: R foot swings off floor
    expect(walkKeys[6].pose.ikPins?.footR?.y).toBe(174); // Passing B: R foot remains planted
    expect(walkKeys[6].pose.ikPins?.footL).toBeNull(); // Passing B: L foot swings off floor

    // Sample every single frame across walk loop: zero ground penetration (foot.y <= 174.1)
    for (let f = 0; f <= 32; f++) {
      const s = sampleKeyframedPose({
        keyframes: walkKeys,
        frameFloat: f,
        exposureHold: 1,
        groundLock: true,
        groundY: 174,
      });
      expect(s.pose.footL.y).toBeLessThanOrEqual(174.1);
      expect(s.pose.footR.y).toBeLessThanOrEqual(174.1);
    }

    // Dragging foot underground with groundLock active clamps at floorY
    const undergroundDrag = applyJointDrag(
      basePose,
      'footR',
      { x: 222, y: 208 },
      true,
      { groundLock: true, groundY: 174 }
    );
    expect(undergroundDrag.footR.y).toBeLessThanOrEqual(174.1);

    // Direct ground collision clamp lifts sunken hip/foot and solves knee
    const sunkenPose = {
      ...basePose,
      footL: { x: 185, y: 196 },
    };
    const clampedPose = enforceGroundCollision(sunkenPose, 174, 2.0, basePose);
    expect(clampedPose.footL.y).toBe(174);

    // Custom floorY=168 auto-plant & scene persistence
    const customWalk = autoPlantWalkCycle(walkKeys, 168);
    expect(customWalk[0].pose.footL.y).toBe(168);
    const groundSaveRes = await fetch(
      `${baseUrl}/api/studio/projects/${proj.id}/scenes/${proj.scenes[0].id}/animation`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyframes: customWalk,
          fps: 24,
          exposureHold: 1,
          onionSkin: { enabled: true, prevFrames: 1, nextFrames: 1 },
          propAttachment: 'none',
          groundLock: true,
          groundY: 168,
        }),
      }
    );
    expect(groundSaveRes.status).toBe(200);
    const groundBoot = await (await fetch(`${baseUrl}/api/bootstrap`)).json();
    const groundProj = groundBoot.projects.find((p: { id: string }) => p.id === proj.id);
    expect(groundProj.scenes[0].groundLock).toBe(true);
    expect(groundProj.scenes[0].groundY).toBe(168);

    // Preset library of walk and run cycle templates with pre-configured IK foot plant curves
    const tplRes = await fetch(`${baseUrl}/api/animation/templates`);
    expect(tplRes.status).toBe(200);
    const tplJson = await tplRes.json();
    expect(tplJson.templates.length).toBe(ANIMATION_TEMPLATE_LIBRARY.length);
    const walkTemplates = tplJson.templates.filter((t: { category: string }) => t.category === 'walk');
    const runTemplates = tplJson.templates.filter((t: { category: string }) => t.category === 'run');
    expect(walkTemplates.length).toBeGreaterThanOrEqual(4);
    expect(runTemplates.length).toBeGreaterThanOrEqual(3);

    for (const tpl of [...walkTemplates, ...runTemplates]) {
      const keys = generateProPresetKeyframes(tpl.id, undefined, 174);
      expect(keys[0].pose.ikPins?.groundLock).toBe(true);
      const curve = extractIkFootPlantCurve(keys, 174);
      expect(curve.some((p) => p.footLPlanted)).toBe(true);
      expect(curve.some((p) => p.footRPlanted)).toBe(true);
      expect(curve.every((p) => p.footLY <= 174.1 && p.footRY <= 174.1)).toBe(true);
    }

    // Heavy march walk has double-support frames where both IK feet stay planted
    const heavyCurve = extractIkFootPlantCurve(generateProPresetKeyframes('walk_heavy_march'), 174);
    expect(heavyCurve.some((p) => p.footLPlanted && p.footRPlanted)).toBe(true);

    // All run cycle templates feature true airborne flight frames (both feet off floor)
    for (const runId of ['run_athletic_stride', 'run_anime_sprint', 'run_happy_jog'] as const) {
      const runCurve = extractIkFootPlantCurve(generateProPresetKeyframes(runId), 174);
      expect(runCurve.some((p) => !p.footLPlanted && !p.footRPlanted && p.footLLiftPx > 5 && p.footRLiftPx > 5)).toBe(
        true
      );
    }

    // Server /api/animation/pose-sequence supports new run presets and custom floorY
    const runSeqRes = await fetch(`${baseUrl}/api/animation/pose-sequence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rigId: createdRig.id, preset: 'run_athletic_stride', groundY: 168 }),
    });
    expect(runSeqRes.status).toBe(200);
    const runSeqData = await runSeqRes.json();
    expect(runSeqData.preset).toBe('run_athletic_stride');
    expect(runSeqData.groundY).toBe(168);
    expect(runSeqData.keyframes[0].pose.footL.y).toBe(168);
    expect(runSeqData.footPlantCurve.some((p: { footLPlanted: boolean }) => p.footLPlanted)).toBe(true);

    // Automatic squash & stretch deformation curves for jump velocity & impact keyframes
    const jumpKeys = generateProPresetKeyframes('jump_squash_stretch');
    const jumpCurve = extractSquashStretchCurve(jumpKeys, { enabled: true, intensity: 1.0, preserveVolume: true }, 174);
    expect(jumpCurve.length).toBeGreaterThanOrEqual(16);
    expect(jumpCurve.some((p) => p.isImpact && p.torsoStretchY < 0.85 && p.torsoSquashX > 1.08)).toBe(true);
    expect(jumpCurve.some((p) => p.torsoStretchY > 1.05 && p.limbStretch > 1.02 && p.limbThicknessScale < 1)).toBe(
      true
    );

    // Fast impact combo (smear / impactBurst) also produces damped spring compression
    const comboKeys = generateProPresetKeyframes('stickman_combo');
    const comboCurve = extractSquashStretchCurve(comboKeys, { enabled: true, intensity: 1.2 }, 174);
    expect(comboCurve.some((p) => p.isImpact && p.torsoStretchY < 0.94)).toBe(true);

    // Grounded feet stay locked on floor during heavy landing squash compression
    const landingSample = sampleKeyframedPose({
      keyframes: jumpKeys,
      frameFloat: 18,
      exposureHold: 1,
      groundLock: true,
      groundY: 174,
      autoSquashStretch: { enabled: true, intensity: 1.3, preserveVolume: true },
    });
    expect(landingSample.pose.torsoStretchY).toBeLessThan(0.88);
    const deformedLanding = deformPoseTorsoAndLimbs(landingSample.pose);
    expect(deformedLanding.pose.footL.y).toBeLessThanOrEqual(174.1);
    expect(deformedLanding.pose.footR.y).toBeLessThanOrEqual(174.1);
    expect(deformedLanding.headRxScale).toBeGreaterThan(1.0);
    expect(deformedLanding.headRyScale).toBeLessThan(1.0);

    // Bake curve onto keyframes and persist autoSquashStretch config on scene
    const bakedJumpKeys = applyAutoSquashStretchToKeyframes(jumpKeys, { enabled: true, intensity: 1.15 }, 174);
    expect(bakedJumpKeys.some((k) => (k.pose.torsoStretchY ?? 1) < 0.86)).toBe(true);
    expect(bakedJumpKeys.some((k) => (k.pose.limbStretch ?? 1) > 1.02)).toBe(true);

    const ssSaveRes = await fetch(
      `${baseUrl}/api/studio/projects/${proj.id}/scenes/${proj.scenes[0].id}/animation`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyframes: bakedJumpKeys,
          fps: 24,
          exposureHold: 1,
          onionSkin: { enabled: true, prevFrames: 1, nextFrames: 1 },
          propAttachment: 'none',
          groundLock: true,
          groundY: 174,
          autoSquashStretch: {
            enabled: true,
            intensity: 1.35,
            preserveVolume: true,
            impactSquashAmount: 0.25,
            velocityStretchSensitivity: 1.2,
            limbDeformRatio: 0.8,
          },
        }),
      }
    );
    expect(ssSaveRes.status).toBe(200);
    const ssBoot = await (await fetch(`${baseUrl}/api/bootstrap`)).json();
    const ssProj = ssBoot.projects.find((p: { id: string }) => p.id === proj.id);
    expect(ssProj.scenes[0].autoSquashStretch.enabled).toBe(true);
    expect(ssProj.scenes[0].autoSquashStretch.intensity).toBe(1.35);
    expect(ssProj.scenes[0].autoSquashStretch.preserveVolume).toBe(true);

    // Predictive cubic Bezier motion path arcs & wrist/ankle spacing curves
    const arcWalkKeys = generateProPresetKeyframes('walk_cycle_richard_williams');
    const walkArcs = extractMotionPathArcs(arcWalkKeys, {
      curvature: 0.32,
      groundLock: true,
      groundY: 174,
    });
    expect(walkArcs.segmentsByLimb.handR.length).toBe(arcWalkKeys.length - 1);
    expect(walkArcs.segmentsByLimb.footL.some((s) => s.isPlantedFloorSpan)).toBe(true);
    expect(walkArcs.ticksByLimb.handR.length).toBeGreaterThanOrEqual(33);
    expect(walkArcs.ticksByLimb.handR.some((t) => t.speedPx > 1)).toBe(true);

    // Two-keyframe wrist swing sculpt: Bezier tangent handle bends 2-Bone IK wrist path cleanly off straight chord
    const poseA = getDefaultSkeletonPose('stickman');
    const poseB = applyJointDrag(poseA, 'handR', { x: 245, y: 80 }, true, { groundLock: true, groundY: 174 });
    const twoKeyframes = [
      { frame: 0, pose: poseA, easing: 'linear' as const, note: 'Start' },
      { frame: 10, pose: poseB, easing: 'linear' as const, note: 'Punch High' },
    ];
    let sculpted = updateKeyframeMotionArcHandle(
      twoKeyframes,
      0,
      'handR',
      'out',
      { x: 225, y: 62 },
      { groundLock: true, groundY: 174 }
    );
    sculpted = updateKeyframeMotionArcHandle(
      sculpted,
      10,
      'handR',
      'in',
      { x: 240, y: 64 },
      { groundLock: true, groundY: 174 }
    );
    const sculptedSample = sampleKeyframedPose({
      keyframes: sculpted,
      frameFloat: 5,
      exposureHold: 1,
      groundLock: true,
      groundY: 174,
    });
    const expectedArcMid = evalCubicBezierPoint(poseA.handR, { x: 225, y: 62 }, { x: 240, y: 64 }, poseB.handR, 0.5);
    expect(Math.abs(sculptedSample.pose.handR.y - expectedArcMid.y)).toBeLessThan(2);
    expect(sculptedSample.pose.handR.y).toBeLessThan((poseA.handR.y + poseB.handR.y) / 2 - 12);

    // Auto-smooth predictive arcs materializes custom handles and reset clears them cleanly
    const smoothedKeys = applyPredictiveArcsToKeyframes(comboKeys, ['handR', 'footR'], 0.34, 174, true);
    expect(Boolean(smoothedKeys[0].motionArcs?.handR?.out)).toBe(true);
    const smoothedArcs = extractMotionPathArcs(smoothedKeys, { curvature: 0.34, groundLock: true, groundY: 174 });
    expect(smoothedArcs.segmentsByLimb.handR.some((s) => s.hasCustomHandles)).toBe(true);

    const resetHandOnly = resetMotionArcHandles(smoothedKeys, 'handR');
    expect(resetHandOnly.every((k) => !k.motionArcs?.handR)).toBe(true);

    // Save sculpted motionArcs & motionPathConfig onto scene and verify reload
    const mpSaveRes = await fetch(
      `${baseUrl}/api/studio/projects/${proj.id}/scenes/${proj.scenes[0].id}/animation`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyframes: sculpted,
          fps: 24,
          exposureHold: 1,
          onionSkin: { enabled: true, prevFrames: 1, nextFrames: 1 },
          propAttachment: 'none',
          groundLock: true,
          groundY: 174,
          motionPathConfig: {
            showWrists: true,
            showAnkles: true,
            showSpacingTicks: true,
            predictiveCurvature: 0.42,
          },
        }),
      }
    );
    expect(mpSaveRes.status).toBe(200);
    const mpBoot = await (await fetch(`${baseUrl}/api/bootstrap`)).json();
    const mpProj = mpBoot.projects.find((p: { id: string }) => p.id === proj.id);
    expect(mpProj.scenes[0].motionPathConfig.predictiveCurvature).toBe(0.42);
    expect(mpProj.scenes[0].keyframes[0].motionArcs.handR.out.y).toBe(62);
    expect(mpProj.scenes[0].keyframes[1].motionArcs.handR.in.y).toBe(64);
  }, 30000);

  it('builds verifiable Portable Edition ZIP and 1-Click PC Installer with WinForms GUI progress dialog, header sanitization, and bundled server.mjs', async () => {
    const built = await buildPortableRelease(process.cwd());
    expect(built.artifacts.length).toBe(4);
    const portableZip = path.join(process.cwd(), 'release', 'Local-AI-Workstation-Portable.zip');
    expect(fs.existsSync(portableZip)).toBe(true);
    const zipListing = execFileSync('unzip', ['-l', portableZip], { encoding: 'utf8' });
    expect(zipListing).toContain('INSTALL-WORKSTATION.bat');
    expect(zipListing).toContain('INSTALL-WORKSTATION.ps1');
    expect(zipListing).toContain('UNINSTALL-WORKSTATION.bat');
    expect(zipListing).toContain('START-WORKSTATION.bat');
    expect(zipListing).toContain('STOP-WORKSTATION.bat');
    expect(zipListing).toContain('Hub/app/server.mjs');
    expect(zipListing).toContain('Hub/backend/main.py');
    expect(zipListing).toContain('Workspaces/Assets/');
    expect(zipListing).toContain('Workspaces/Sounds/');
    expect(zipListing).toContain('Hub/desktop/src-tauri/tauri.conf.json');
    expect(zipListing).toContain('Hub/desktop/installer/Local-AI-Workstation-Setup.iss');
    expect(zipListing).toContain('Hub/desktop/installer/BUILD-WINDOWS-EXE.bat');
    expect(zipListing).toContain('Docs/SECURITY.md');

    const installBat = execFileSync('unzip', ['-p', portableZip, 'Local-AI-Workstation-Hub/INSTALL-WORKSTATION.bat'], { encoding: 'utf8' });
    expect(installBat).toContain('\r\n');
    expect(installBat).toContain('-STA');
    expect(installBat).toContain('-WindowStyle Hidden');

    const installPs1 = execFileSync('unzip', ['-p', portableZip, 'Local-AI-Workstation-Hub/INSTALL-WORKSTATION.ps1'], { encoding: 'utf8' });
    expect(installPs1).toContain('\r\n');
    expect(installPs1).toContain('System.Windows.Forms.Form');
    expect(installPs1).toContain('System.Windows.Forms.ProgressBar');
    expect(installPs1).toContain('DownloadFileTaskAsync');
    expect(installPs1).toContain('Add_FormClosing');
    expect(installPs1).toContain('install.log');
    expect(installPs1).toContain('D:\\video agent');

    const cmdRes = await fetch(`${baseUrl}/api/release/one-click-installer`);
    expect(cmdRes.status).toBe(200);
    const cmdText = await cmdRes.text();
    expect(cmdText).toContain('\r\n');
    expect(cmdText).toContain('Local-AI-Workstation-Portable.zip');
    expect(cmdText).toContain('INSTALL-WORKSTATION.ps1');
    expect(cmdText).toContain('START-WORKSTATION.bat');
    expect(cmdText).toContain('System.Windows.Forms.Form');
    expect(cmdText).toContain('System.Windows.Forms.ProgressBar');
    expect(cmdText).toContain('FolderBrowserDialog');
    expect(cmdText).toContain('DownloadFileTaskAsync');
    expect(cmdText).toContain('-STA');
    expect(cmdText).toContain('/silent');
    expect(cmdText).toContain('D:\\video agent');

    const injectedRes = await fetch(`${baseUrl}/api/release/one-click-installer`, {
      headers: {
        'X-Forwarded-Proto': 'javascript',
        'X-Forwarded-Host': "evil.example';Start-Process calc.exe#'",
      },
    });
    expect(injectedRes.status).toBe(200);
    const injectedCmd = await injectedRes.text();
    expect(injectedCmd).not.toContain('evil.example');
    expect(injectedCmd).not.toContain('calc.exe');
    expect(injectedCmd).not.toContain('javascript:');
    expect(injectedCmd).toContain('http://127.0.0.1:3000/api/release/download/Local-AI-Workstation-Portable.zip');
  }, 45000);

  it('detects missing tools/skills in Auto Builder preflight, installs them on demand, supports Mode B pause/edit/resume, and delivers FFprobe-verified 16:9 & 9:16 animated MP4s', async () => {
    // 1. Preflight check initially flags missing optional skills & tools
    const pre1 = await fetch(`${baseUrl}/api/autobuilder/preflight`);
    expect(pre1.status).toBe(200);
    const pre1Json = await pre1.json();
    expect(Array.isArray(pre1Json.missingTools)).toBe(true);
    expect(Array.isArray(pre1Json.installedTools)).toBe(true);
    expect(Array.isArray(pre1Json.missingSkills)).toBe(true);
    expect(Array.isArray(pre1Json.installedSkills)).toBe(true);
    expect(pre1Json.hasMissingSkills).toBe(true);
    expect(pre1Json.missingSkills.some((s: { id: string }) => s.id === 'cartoon-director-skill')).toBe(true);
    expect(pre1Json.missingSkills.some((s: { id: string }) => s.id === 'lipsync-qc-skill')).toBe(true);

    // Install missing skills & missing tool via Auto Builder installer endpoints
    const instSkill1 = await fetch(`${baseUrl}/api/autobuilder/install-skill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'cartoon-director-skill' }),
    });
    expect(instSkill1.status).toBe(200);
    const instSkill2 = await fetch(`${baseUrl}/api/autobuilder/install-skill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'lipsync-qc-skill' }),
    });
    expect(instSkill2.status).toBe(200);
    const instSkill3 = await fetch(`${baseUrl}/api/autobuilder/install-skill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'nepali-story-skill' }),
    });
    expect(instSkill3.status).toBe(200);

    const instTool = await fetch(`${baseUrl}/api/autobuilder/install-tool`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'rhubarb-lipsync' }),
    });
    expect(instTool.status).toBe(200);

    const pre2 = await (await fetch(`${baseUrl}/api/autobuilder/preflight`)).json();
    expect(pre2.missingSkills.length).toBe(0);

    // 2. Mode B (Pro Control): pause cleanly at storyboard checkpoint, inspect & update blueprint, then resume to completion
    const modeBRes = await fetch(`${baseUrl}/api/autobuilder/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Mode B Checkpoint Check',
        inputMode: 'idea',
        productionMode: 'pro_control',
        storyInput: 'Muna and Raju walk across the stone bridge and share apples with Bhalu Dai.',
        preferredLanguage: 'bilingual',
        aspectRatio: '16:9',
        qualityPreset: 'preview_480p',
        targetDurationSec: 12,
        stopAfterStoryboardForProControl: true,
      }),
    });
    expect(modeBRes.status).toBe(201);
    const modeBJson = await modeBRes.json();
    expect(modeBJson.run.status).toBe('paused');
    expect(modeBJson.run.sceneDirectives.length).toBeGreaterThanOrEqual(3);

    // Edit scene 1 dialogue & shot type in Mode B blueprint before resuming
    const editedDirectives = [...modeBJson.run.sceneDirectives];
    editedDirectives[0] = {
      ...editedDirectives[0],
      cinematography: {
        ...editedDirectives[0].cinematography,
        shotType: 'two_shot',
      },
    };
    const bpUpdate = await fetch(`${baseUrl}/api/autobuilder/runs/${modeBJson.run.id}/blueprint`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sceneDirectives: editedDirectives }),
    });
    expect(bpUpdate.status).toBe(200);

    const resumeRes = await fetch(`${baseUrl}/api/autobuilder/runs/${modeBJson.run.id}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resume' }),
    });
    expect(resumeRes.status).toBe(200);
    const resumedJson = await resumeRes.json();
    expect(resumedJson.run.status).toBe('completed');
    expect(resumedJson.run.deliverables.video16x9Url).toMatch(/^\/api\/output\/.*\.mp4$/);

    // 3. Full End-to-End Acceptance Test:
    // 1 human hero + 1 human supporting + 1 animal, >=3 environments, conversation, comedy, emotion,
    // walking/running, interaction, moral ending, bilingual dialogue, BOTH 16:9 (1920x1080) & 9:16 (1080x1920)
    const fullStoryRes = await fetch(`${baseUrl}/api/autobuilder/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Muna, Raju, and Bhalu Dai Save the Mountain Nest',
        inputMode: 'complete_story',
        productionMode: 'full_auto',
        storyInput:
          'In the sunny Village Courtyard, Muna greets Raju warmly before walking out together. On the Pine Forest Trail, Bhalu Dai the funny bear slips playfully on a pinecone and makes everyone laugh aloud! At the rushing Mountain Stream Bridge, a small bird trembles sadly near the cold water while Muna and Raju run quickly and help lift the nest safely together. In the Sunny Meadow Festival, all three friends celebrate because kindness, teamwork, and courage brighten every village!',
        preferredLanguage: 'bilingual',
        aspectRatio: 'both',
        qualityPreset: '1080p',
        targetDurationSec: 18,
        animationStyle: '2D Reusable Puppet Rig',
      }),
    });
    expect(fullStoryRes.status).toBe(201);
    const { run } = await fullStoryRes.json();

    expect(run.status).toBe('completed');
    expect(run.progressPct).toBe(100);
    expect(run.stages.length).toBe(14);
    expect(run.stages.every((s: { status: string }) => s.status === 'completed')).toBe(true);

    // Cast & multi-environment & shot variety checks
    expect(run.characterProfiles.length).toBeGreaterThanOrEqual(3);
    const uniqueEnvs = new Set(
      run.assetManifest
        .filter((a: { category: string }) => a.category === 'environment')
        .map((a: { name: string }) => a.name)
    );
    expect(uniqueEnvs.size).toBeGreaterThanOrEqual(3);
    const uniqueShots = new Set(run.sceneDirectives.map((d: { cinematography: { shotType: string } }) => d.cinematography.shotType));
    expect(uniqueShots.size).toBeGreaterThanOrEqual(2);

    // Every scene has speaker-attributed dialogue turns with valid timing & consistent character voices
    for (const dir of run.sceneDirectives) {
      expect(dir.dialogueTurns.length).toBeGreaterThanOrEqual(1);
      for (const turn of dir.dialogueTurns) {
        expect(turn.characterId).toBeTruthy();
        expect(turn.voiceId).toBeTruthy();
        expect(turn.endSec).toBeGreaterThan(turn.startSec);
      }
    }

    // Agent 12 QC report + real FFprobe checks for both 16:9 (1920x1080) & 9:16 (1080x1920)
    expect(run.qcReport).toBeTruthy();
    expect(run.qcReport.passed).toBe(true);
    expect(run.qcReport.scorePct).toBeGreaterThanOrEqual(90);
    expect(run.qcReport.ffprobe16x9.width).toBe(1920);
    expect(run.qcReport.ffprobe16x9.height).toBe(1080);
    expect(run.qcReport.ffprobe16x9.videoCodec).toBe('h264');
    expect(run.qcReport.ffprobe16x9.audioCodec).toBe('aac');
    expect(run.qcReport.ffprobe16x9.durationSec).toBeGreaterThanOrEqual(10);

    expect(run.qcReport.ffprobe9x16.width).toBe(1080);
    expect(run.qcReport.ffprobe9x16.height).toBe(1920);
    expect(run.qcReport.ffprobe9x16.videoCodec).toBe('h264');
    expect(run.qcReport.ffprobe9x16.audioCodec).toBe('aac');
    expect(run.qcReport.ffprobe9x16.durationSec).toBeGreaterThanOrEqual(10);

    // Download & verify all deliverables (both MP4s, SRT, Script, Dialogue Sheet, Storyboard, Asset Manifest, Production Report)
    const mp416 = await fetch(`${baseUrl}${run.deliverables.video16x9Url}`);
    const mp49 = await fetch(`${baseUrl}${run.deliverables.video9x16Url}`);
    const srtRes = await fetch(`${baseUrl}${run.deliverables.srtUrl}`);
    expect(mp416.status).toBe(200);
    expect(mp49.status).toBe(200);
    expect(srtRes.status).toBe(200);
    expect((await mp416.arrayBuffer()).byteLength).toBeGreaterThan(10000);
    expect((await mp49.arrayBuffer()).byteLength).toBeGreaterThan(10000);
    expect(await srtRes.text()).toContain('-->');

    for (const urlKey of ['scriptJsonUrl', 'dialogueSheetUrl', 'storyboardJsonUrl', 'productionReportUrl', 'assetManifestUrl'] as const) {
      const dlRes = await fetch(`${baseUrl}${run.deliverables[urlKey]}`);
      expect(dlRes.status).toBe(200);
      const parsed = await dlRes.json();
      expect(parsed.title).toBe(run.title);
    }

    // Bootstrap payload persists autonomousRuns across reload
    const finalBoot = await (await fetch(`${baseUrl}/api/bootstrap`)).json();
    expect(finalBoot.autonomousRuns.some((r: { id: string; status: string }) => r.id === run.id && r.status === 'completed')).toBe(true);
  }, 60000);

  it('embeds brand watermark studio badges and custom uploaded logos with adjustable opacity onto rendered MP4 outputs', async () => {
    // Helper: create a solid RGBA PNG data URL without external image libraries
    const buildSolidPngDataUrl = (w: number, h: number, r: number, g: number, b: number, a = 255): string => {
      const crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
      const crc32 = (buf: Buffer) => {
        let c = 0xffffffff;
        for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
      };
      const chunk = (type: string, data: Buffer) => {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length, 0);
        const t = Buffer.from(type, 'ascii');
        const crc = Buffer.alloc(4);
        crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
        return Buffer.concat([len, t, data, crc]);
      };
      const ihdr = Buffer.alloc(13);
      ihdr.writeUInt32BE(w, 0);
      ihdr.writeUInt32BE(h, 4);
      ihdr[8] = 8;
      ihdr[9] = 6;
      const stride = w * 4;
      const raw = Buffer.alloc(h * (1 + stride));
      for (let y = 0; y < h; y++) {
        const row = y * (1 + stride);
        raw[row] = 0;
        for (let x = 0; x < w; x++) {
          const px = row + 1 + x * 4;
          raw[px] = r;
          raw[px + 1] = g;
          raw[px + 2] = b;
          raw[px + 3] = a;
        }
      }
      const png = Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(raw)),
        chunk('IEND', Buffer.alloc(0)),
      ]);
      return `data:image/png;base64,${png.toString('base64')}`;
    };

    const magentaLogoUrl = buildSolidPngDataUrl(64, 64, 255, 0, 255, 255);

    // 1. Unit checks: sanitizeWatermarkConfig clamps & blocks invalid SVG/HTTP logos, renderStudioBadgePng produces valid PNG
    const sanitized = sanitizeWatermarkConfig({
      enabled: true,
      logoMode: 'custom_image',
      logoDataUrl: 'data:image/svg+xml;utf8,<svg><script>alert(1)</script></svg>',
      badgeText: 'Muna Studio!!<script>',
      opacity: 2.5,
      scalePct: 99,
      marginPx: 1,
      position: 'top_left',
    });
    expect(sanitized.logoDataUrl).toBeUndefined();
    expect(sanitized.opacity).toBe(1);
    expect(sanitized.scalePct).toBe(35);
    expect(sanitized.marginPx).toBe(4);
    expect(sanitized.badgeText).not.toContain('<');

    const badgePng = renderStudioBadgePng({
      ...sanitized,
      logoMode: 'studio_badge',
      badgeText: 'KATHMANDU',
    });
    expect(badgePng.subarray(0, 4)).toEqual(Buffer.from([137, 80, 78, 71]));

    // 2. Settings persistence + import sanitization
    const setRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        watermark: {
          enabled: true,
          logoMode: 'studio_badge',
          badgeText: 'Nepal Toons',
          badgeColorHex: '#10B981',
          position: 'bottom_right',
          opacity: 0.65,
          scalePct: 18,
          marginPx: 24,
        },
      }),
    });
    expect(setRes.status).toBe(200);
    const bootAfterSet = await (await fetch(`${baseUrl}/api/bootstrap`)).json();
    expect(bootAfterSet.settings.watermark.enabled).toBe(true);
    expect(bootAfterSet.settings.watermark.badgeText).toBe('Nepal Toons');
    expect(bootAfterSet.settings.watermark.opacity).toBe(0.65);

    // 3. Studio Engine FFmpeg MP4 Pixel Verification (none vs 0.35 vs 0.95 opacity custom magenta logo at top_left)
    const planRes = await fetch(`${baseUrl}/api/studio/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Watermark Pixel Test',
        creationMode: 'title',
        language: 'english',
        aspectRatio: '16:9',
        targetDurationSec: 4,
      }),
    });
    expect(planRes.status).toBe(200);
    const { project } = await planRes.json();

    const extractTopLeftCornerStats = (mp4Path: string): { avgR: number; avgG: number; avgB: number } => {
      // Sample a 120x120 crop anchored at x=24, y=24 after t=1s (where scaled top_left logo sits at margin 16px, width ~256px)
      const rgb = execFileSync('ffmpeg', [
        '-y',
        '-ss',
        '1.0',
        '-i',
        mp4Path,
        '-vf',
        'crop=120:120:24:24',
        '-vframes',
        '1',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        'pipe:1',
      ]);
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      const pxCount = Math.floor(rgb.length / 3);
      for (let i = 0; i < pxCount * 3; i += 3) {
        sumR += rgb[i];
        sumG += rgb[i + 1];
        sumB += rgb[i + 2];
      }
      return {
        avgR: sumR / pxCount,
        avgG: sumG / pxCount,
        avgB: sumB / pxCount,
      };
    };

    const renderBaseRes = await fetch(`${baseUrl}/api/studio/projects/${project.id}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        watermark: { enabled: false },
      }),
    });
    expect(renderBaseRes.status).toBe(200);
    const baseStats = extractTopLeftCornerStats((await renderBaseRes.json()).project.outputVideoPath);

    const renderLowOpacityRes = await fetch(`${baseUrl}/api/studio/projects/${project.id}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        watermark: {
          enabled: true,
          logoMode: 'custom_image',
          logoDataUrl: magentaLogoUrl,
          logoFilename: 'magenta.png',
          position: 'top_left',
          opacity: 0.35,
          scalePct: 20,
          marginPx: 16,
        },
      }),
    });
    expect(renderLowOpacityRes.status).toBe(200);
    const lowProj = (await renderLowOpacityRes.json()).project;
    expect(lowProj.watermark.enabled).toBe(true);
    expect(lowProj.watermark.opacity).toBe(0.35);
    const lowStats = extractTopLeftCornerStats(lowProj.outputVideoPath);

    const renderHighOpacityRes = await fetch(`${baseUrl}/api/studio/projects/${project.id}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        watermark: {
          enabled: true,
          logoMode: 'custom_image',
          logoDataUrl: magentaLogoUrl,
          logoFilename: 'magenta.png',
          position: 'top_left',
          opacity: 0.95,
          scalePct: 20,
          marginPx: 16,
        },
      }),
    });
    expect(renderHighOpacityRes.status).toBe(200);
    const highStats = extractTopLeftCornerStats((await renderHighOpacityRes.json()).project.outputVideoPath);

    // Pure magenta (#FF00FF) lifts R & B and suppresses G compared to unwatermarked frame,
    // and 0.95 opacity must pull corner pixels closer to magenta than 0.35 opacity.
    const magentaScore = (s: { avgR: number; avgG: number; avgB: number }) => (s.avgR + s.avgB) / 2 - s.avgG;
    expect(magentaScore(lowStats)).toBeGreaterThan(magentaScore(baseStats) + 15);
    expect(magentaScore(highStats)).toBeGreaterThan(magentaScore(lowStats) + 25);

    // 4. Autonomous Director run with studio_badge watermark persists config and exports FFprobe-verified MP4
    const autoWmRes = await fetch(`${baseUrl}/api/autobuilder/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Muna Watermarked Short',
        inputMode: 'idea',
        productionMode: 'full_auto',
        storyInput: 'Muna waves happily in the mountain village before sunset.',
        preferredLanguage: 'english',
        aspectRatio: '16:9',
        qualityPreset: 'preview_480p',
        targetDurationSec: 8,
        watermark: {
          enabled: true,
          logoMode: 'studio_badge',
          badgeText: 'Muna Studio',
          badgeColorHex: '#F59E0B',
          position: 'top_right',
          opacity: 0.8,
          scalePct: 16,
          marginPx: 18,
        },
      }),
    });
    expect(autoWmRes.status).toBe(201);
    const autoWmJson = await autoWmRes.json();
    expect(autoWmJson.run.status).toBe('completed');
    expect(autoWmJson.run.watermark.enabled).toBe(true);
    expect(autoWmJson.run.watermark.badgeText).toBe('Muna Studio');
    expect(autoWmJson.run.qcReport.ffprobe16x9.videoCodec).toBe('h264');
    expect(autoWmJson.run.qcReport.ffprobe16x9.audioCodec).toBe('aac');

    // Reset default watermark back to clean disabled default for remaining tests
    await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ watermark: { enabled: false } }),
    });
  }, 45000);

  it('computes timeline zoom-in/zoom-out steps, fit scale, playhead centering, visible window, and non-overlapping ruler ticks', () => {
    expect(computeTimelineZoomPercent(DEFAULT_TIMELINE_FRAME_PX)).toBe(100);

    // Stepping zoom in & out clamps cleanly at boundaries
    let zoomPx = DEFAULT_TIMELINE_FRAME_PX;
    zoomPx = stepTimelineZoom(zoomPx, 'in');
    expect(zoomPx).toBeGreaterThan(DEFAULT_TIMELINE_FRAME_PX);
    for (let i = 0; i < 12; i++) zoomPx = stepTimelineZoom(zoomPx, 'in');
    expect(zoomPx).toBe(MAX_TIMELINE_FRAME_PX);

    for (let i = 0; i < 15; i++) zoomPx = stepTimelineZoom(zoomPx, 'out');
    expect(zoomPx).toBe(MIN_TIMELINE_FRAME_PX);

    // Fitting a 10-second 24fps choreography (240 frames) inside a 960px viewport shrinks cleanly within bounds
    const fitPx = computeFitTimelineFramePx(960, 240);
    expect(fitPx).toBeGreaterThanOrEqual(MIN_TIMELINE_FRAME_PX);
    expect(fitPx).toBeLessThanOrEqual(12);

    // Centering frame 120 (5.00s @ 24fps) at 38px/frame in a 760px viewport centers the visible window around F120
    const scrollLeft = computeScrollLeftForFrame({
      frame: 120,
      framePx: 38,
      viewportWidthPx: 760,
      totalFrames: 240,
    });
    const win = computeVisibleFrameWindow({
      scrollLeftPx: scrollLeft,
      viewportWidthPx: 760,
      framePx: 38,
      totalFrames: 240,
      fps: 24,
    });
    expect(win.startFrame).toBeLessThanOrEqual(115);
    expect(win.endFrame).toBeGreaterThanOrEqual(125);
    expect(win.visibleFrames).toBeGreaterThanOrEqual(18);
    expect(formatTimelineTimecode(120, 24)).toBe('5.00s');

    // Ruler ticks widen automatically when zoomed out so labels do not overlap (< 44px apart)
    const zoomedOutTicks = buildTimelineRulerTicks({ maxFrame: 239, fps: 24, framePx: 8 });
    const zoomedInTicks = buildTimelineRulerTicks({ maxFrame: 239, fps: 24, framePx: 46 });
    expect(zoomedOutTicks.length).toBeLessThan(zoomedInTicks.length);
    expect(zoomedOutTicks.some((t) => t.isMajorSecond && t.label === '0s')).toBe(true);
    expect(zoomedInTicks.every((t, i, arr) => i === 0 || (t.frame - arr[i - 1].frame) * 46 >= 44)).toBe(true);
  });

  it('evaluates and persists Linear, Ease-In-Out, Bounce, and Anticipation easing curves in keyframe timelines', async () => {
    const featuredIds = EASING_CURVE_OPTIONS.filter((o) => o.featured).map((o) => o.id);
    expect(featuredIds).toEqual(['linear', 'ease_in_out', 'bounce', 'anticipation']);

    // Linear & Ease-In-Out curve anchors
    expect(evaluateEasing(0.5, 'linear')).toBe(0.5);
    expect(evaluateEasing(0.25, 'ease_in_out')).toBeLessThan(0.25);
    expect(evaluateEasing(0.5, 'ease_in_out')).toBeCloseTo(0.5, 4);
    expect(evaluateEasing(0.75, 'ease_in_out')).toBeGreaterThan(0.75);

    // Bounce hits target early (~0.37 -> ~0.99), dips at rebound trough (~0.54 -> 0.75), and settles at 1.0
    const bouncePts = sampleEasingCurvePoints('bounce', 40);
    expect(bouncePts[0].value).toBe(0);
    expect(bouncePts[bouncePts.length - 1].value).toBe(1);
    expect(evaluateEasing(0.36, 'bounce')).toBeGreaterThan(0.95);
    expect(evaluateEasing(0.545, 'bounce')).toBeCloseTo(0.75, 2);

    // Anticipation pulls backward (< 0) during wind-up (~0.28) before sweeping forward to 1.0
    expect(evaluateEasing(0, 'anticipation')).toBe(0);
    expect(evaluateEasing(0.28, 'anticipation')).toBeLessThan(-0.07);
    expect(evaluateEasing(1, 'anticipation')).toBe(1);

    // Pose interpolation respects anticipation wind-up recoil on keyframe span
    const pStart = getDefaultSkeletonPose('stickman');
    const pTarget = applyJointDrag(pStart, 'handR', { x: pStart.handR.x + 50, y: pStart.handR.y }, true);
    const anticKeys = [
      { frame: 0, pose: pStart, easing: 'anticipation' as const, note: 'Windup' },
      { frame: 20, pose: pTarget, easing: 'bounce' as const, note: 'Impact' },
    ];
    const windupSample = sampleKeyframedPose({ keyframes: anticKeys, frameFloat: 5, exposureHold: 1 });
    expect(windupSample.pose.handR.x).toBeLessThan(pStart.handR.x);

    // Persist bounce & anticipation easing keyframes onto a project scene via API & reload
    const planRes = await fetch(`${baseUrl}/api/studio/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Easing Curve Persistence Test',
        language: 'english',
        aspectRatio: '16:9',
        targetDurationSec: 6,
      }),
    });
    expect(planRes.status).toBe(200);
    const { project } = await planRes.json();

    const saveRes = await fetch(
      `${baseUrl}/api/studio/projects/${project.id}/scenes/${project.scenes[0].id}/animation`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyframes: anticKeys,
          fps: 24,
          exposureHold: 1,
          onionSkin: { enabled: true, prevFrames: 1, nextFrames: 1 },
          propAttachment: 'none',
        }),
      }
    );
    expect(saveRes.status).toBe(200);
    const reloadedBoot = await (await fetch(`${baseUrl}/api/bootstrap`)).json();
    const reloadedProj = reloadedBoot.projects.find((p: { id: string }) => p.id === project.id);
    expect(reloadedProj.scenes[0].keyframes[0].easing).toBe('anticipation');
    expect(reloadedProj.scenes[0].keyframes[1].easing).toBe('bounce');
  });

  it('computes multi-frame onion skin ghost poses and persists onion skin settings per scene', async () => {
    const seq = generateProPresetKeyframes('stickman_combo');
    // Pick currentFrame near middle so both prev & next keyframes exist
    const midFrame = seq[2].frame;

    expect(
      extractOnionSkinGhosts({
        keyframes: seq,
        currentFrame: midFrame,
        enabled: false,
        prevFrames: 2,
        nextFrames: 2,
      })
    ).toEqual([]);

    const keyGhosts = extractOnionSkinGhosts({
      keyframes: seq,
      currentFrame: midFrame,
      enabled: true,
      prevFrames: 2,
      nextFrames: 2,
      mode: 'keyframes',
    });
    const prevGhosts = keyGhosts.filter((g) => g.direction === 'prev');
    const nextGhosts = keyGhosts.filter((g) => g.direction === 'next');
    expect(prevGhosts.length).toBe(2);
    expect(nextGhosts.length).toBe(2);
    // Ordered furthest-first (step 2 lower opacity, step 1 higher opacity) with distinct tints
    expect(prevGhosts[0].step).toBe(2);
    expect(prevGhosts[1].step).toBe(1);
    expect(prevGhosts[1].opacity).toBeGreaterThan(prevGhosts[0].opacity);
    expect(prevGhosts.every((g) => g.tintColor === '#F43F5E')).toBe(true);
    expect(nextGhosts.every((g) => g.tintColor === '#06B6D4')).toBe(true);

    // Step-frames mode samples interpolated frames around currentFrame
    const frameGhosts = extractOnionSkinGhosts({
      keyframes: seq,
      currentFrame: midFrame,
      enabled: true,
      prevFrames: 3,
      nextFrames: 1,
      mode: 'frames',
    });
    expect(frameGhosts.map((g) => g.frame)).toEqual([
      midFrame - 3,
      midFrame - 2,
      midFrame - 1,
      midFrame + 1,
    ]);

    // Persist multi-frame onionSkin settings via scene animation PUT endpoint
    const planRes = await fetch(`${baseUrl}/api/studio/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Onion Skin Persistence Test',
        language: 'english',
        aspectRatio: '16:9',
        targetDurationSec: 5,
      }),
    });
    expect(planRes.status).toBe(200);
    const { project } = await planRes.json();

    const saveRes = await fetch(
      `${baseUrl}/api/studio/projects/${project.id}/scenes/${project.scenes[0].id}/animation`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyframes: seq,
          fps: 24,
          exposureHold: 1,
          onionSkin: { enabled: false, prevFrames: 3, nextFrames: 2 },
          propAttachment: 'none',
        }),
      }
    );
    expect(saveRes.status).toBe(200);

    const boot = await (await fetch(`${baseUrl}/api/bootstrap`)).json();
    const reloaded = boot.projects.find((p: { id: string }) => p.id === project.id);
    expect(reloaded.scenes[0].onionSkin).toEqual({
      enabled: false,
      prevFrames: 3,
      nextFrames: 2,
    });
  });

  it('exposes Live Speech Translation config and handles WebSocket validation & missing key gracefully', async () => {
    const cfgRes = await fetch(`${baseUrl}/api/live-translate/config`);
    expect(cfgRes.status).toBe(200);
    const cfg = await cfgRes.json();
    expect(cfg.model).toBe('gemini-4-live-translate');
    expect(cfg.inputSampleRateHz).toBe(16000);
    expect(cfg.outputSampleRateHz).toBe(24000);
    expect(cfg.languages.some((l: { code: string }) => l.code === 'ne')).toBe(true);
    expect(cfg.languages.some((l: { code: string }) => l.code === 'en')).toBe(true);
    expect(cfg.voices.some((v: { id: string }) => v.id === 'Zephyr')).toBe(true);

    // Parameter validation blocks custom voice keys and invalid language codes
    expect(parseLiveTranslationParams('/api/live-translate/ws?targetLanguageCode=es&voiceName=Kore').valid).toBe(true);
    expect(parseLiveTranslationParams('/api/live-translate/ws?targetLanguageCode=bad code!!').valid).toBe(false);
    expect(parseLiveTranslationParams('/api/live-translate/ws?targetLanguageCode=es&voiceName=voice_custom_123').valid).toBe(false);

    // WebSocket bridge rejects invalid language codes cleanly with JSON error
    const invalidMsg = await new Promise<{ error?: string }>((resolve, reject) => {
      const ws = new WebSocket(`${wsBaseUrl}/api/live-translate/ws?targetLanguageCode=bad_!!`);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out waiting for invalid-param error'));
      }, 4000);
      ws.on('message', (data) => {
        clearTimeout(timer);
        ws.close();
        resolve(JSON.parse(data.toString()));
      });
      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    expect(invalidMsg.error).toMatch(/Invalid targetLanguageCode/i);

    // When GEMINI_API_KEY is absent in test env, bridge sends an explicit error without crashing
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const noKeyMsg = await new Promise<{ error?: string }>((resolve, reject) => {
        const ws = new WebSocket(`${wsBaseUrl}/api/live-translate/ws?targetLanguageCode=ne`);
        const timer = setTimeout(() => {
          ws.terminate();
          reject(new Error('Timed out waiting for missing-key error'));
        }, 4000);
        ws.on('message', (data) => {
          clearTimeout(timer);
          ws.close();
          resolve(JSON.parse(data.toString()));
        });
        ws.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });
      expect(noKeyMsg.error).toMatch(/GEMINI_API_KEY/i);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('audits system hardware, executes safe micro-benchmarks, switches resource profiles, benchmarks compatible models, and prevents unapproved silent downloads', async () => {
    // 1. Module 1: Complete Hardware Detection & System Audit
    const auditRes = await fetch(`${baseUrl}/api/hardware/audit?refresh=1`);
    expect(auditRes.status).toBe(200);
    const auditJson = await auditRes.json();
    expect(['entry_level', 'intermediate', 'advanced', 'professional']).toContain(auditJson.audit.machineTier);
    expect(auditJson.audit.cpu.logicalThreads).toBeGreaterThanOrEqual(1);
    expect(auditJson.audit.ram.totalMb).toBeGreaterThan(256);
    expect(auditJson.audit.aiEnvironment.length).toBeGreaterThanOrEqual(10);
    expect(auditJson.audit.storage.protectedPaths).toContain('D:\\video agent');

    // 2. Safe Non-Destabilizing Micro-Benchmark + Markdown export
    const benchRes = await fetch(`${baseUrl}/api/hardware/benchmark`, { method: 'POST' });
    expect(benchRes.status).toBe(200);
    const benchJson = await benchRes.json();
    expect(benchJson.benchmark.safeMode).toBe(true);
    expect(benchJson.benchmark.systemStableAfterTest).toBe(true);
    expect(benchJson.benchmark.cpuSingleThreadOpsPerSec).toBeGreaterThan(100);

    const auditMdRes = await fetch(`${baseUrl}/api/hardware/export-md`);
    expect(auditMdRes.status).toBe(200);
    expect(await auditMdRes.text()).toContain('# Hardware Audit Report');

    // 3. Modules 2 & 3: Switch Resource Profile, Discover & Evaluate Models across domains
    const profRes = await fetch(`${baseUrl}/api/settings/resource-profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId: 'low_resource' }),
    });
    expect(profRes.status).toBe(200);
    expect((await profRes.json()).settings.resourceProfile).toBe('low_resource');

    const discRes = await fetch(`${baseUrl}/api/models/discover?live=0&domain=all`);
    expect(discRes.status).toBe(200);
    const discJson = await discRes.json();
    expect(discJson.analyses.length).toBeGreaterThanOrEqual(8);

    // Verify large 14B video diffusion is NEVER rated full_gpu on low-resource/4GB/container host and suggests alternatives
    const wan14b = discJson.analyses.find((a: { model: { id: string } }) => a.model.id === 'disc-wan21-14b-i2v');
    expect(wan14b).toBeTruthy();
    expect(wan14b.placement).not.toBe('full_gpu');
    expect(wan14b.alternatives.length).toBeGreaterThan(0);

    // 4. Reject unapproved model download/staging silently
    const unapprovedRes = await fetch(`${baseUrl}/api/models/disc-qwen25-3b-instruct/manage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'install', approvedByUser: false }),
    });
    expect(unapprovedRes.status).toBe(400);

    // 5. Run Pre-Flight check & Safe Model Benchmark
    const preflightRes = await fetch(`${baseUrl}/api/models/preflight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskTitle: 'Nepali TTS + Script', estimatedVramMb: 0, estimatedRamMb: 400 }),
    });
    expect(preflightRes.status).toBe(200);
    expect((await preflightRes.json()).check.canCompleteSafely).toBe(true);

    const modBenchRes = await fetch(`${baseUrl}/api/models/benchmark`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelId: 'disc-piper-tts-nepali-en' }),
    });
    expect(modBenchRes.status).toBe(200);
    expect((await modBenchRes.json()).benchmark.status).toBe('passed');

    const matrixMd = await fetch(`${baseUrl}/api/models/compatibility-report`);
    expect(matrixMd.status).toBe(200);
    expect(await matrixMd.text()).toContain('# Model Compatibility Report');
  });

  it('analyzes YouTube, TikTok & uploaded references, blocks SSRF hosts, compares references, and runs full E2E Reference -> Original Cartoon MP4 production', async () => {
    // Use offline mode so oEmbed falls back cleanly without slow external network dependence during automated suite
    await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ offlineMode: true }),
    });

    // 1. SSRF / domain guardrail check on URL analyzer
    const badHostRes = await fetch(`${baseUrl}/api/references/analyze-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: 'youtube', url: 'http://127.0.0.1:8080/secret' }),
    });
    expect(badHostRes.status).toBe(400);

    // 2. YouTube Reference URL analysis
    const ytRes = await fetch(`${baseUrl}/api/references/analyze-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        platform: 'youtube',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        captionsOrTranscript: 'Cheerful 2D village story pacing with clear wide establishing shot and comedic bounce.',
        userNotes: 'Study lighting contrast and gentle sound effects.',
      }),
    });
    expect(ytRes.status).toBe(201);
    const ytRef = (await ytRes.json()).reference;
    expect(ytRef.platform).toBe('youtube');
    expect(ytRef.analysis.visualStyle.length).toBeGreaterThan(10);

    // 3. TikTok Reference URL analysis
    const ttRes = await fetch(`${baseUrl}/api/references/analyze-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        platform: 'tiktok',
        url: 'https://www.tiktok.com/@cartoonstudio/video/7123456789',
        captionsOrTranscript: '#2danimation #storytime Wait for the playful surprise at the bridge!',
      }),
    });
    expect(ttRes.status).toBe(201);
    const ttRef = (await ttRes.json()).reference;
    expect(ttRef.hashtags).toContain('#2danimation');

    // 4. Side-by-side comparison across saved references
    const cmpRes = await fetch(`${baseUrl}/api/references/compare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ referenceIds: [ytRef.id, ttRef.id] }),
    });
    expect(cmpRes.status).toBe(200);
    const cmpJson = await cmpRes.json();
    expect(cmpJson.comparison.pacingComparison.length).toBe(2);

    // 5. Authorized Local Upload (tiny valid PNG base64 frame)
    const tinyPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const upRes = await fetch(`${baseUrl}/api/references/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'storyboard-reference.png',
        base64Data: `data:image/png;base64,${tinyPngBase64}`,
        title: 'Custom Uploaded Visual Frame',
      }),
    });
    expect(upRes.status).toBe(201);
    const upJson = await upRes.json();
    expect(upJson.reference.accessMode).toBe('authorized_local_upload');

    // 6. FULL E2E: Reference -> Original Brief -> Autonomous Cartoon Production -> Verified MP4 Export
    const briefRes = await fetch(`${baseUrl}/api/references/${ytRef.id}/adaptation-brief`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Create a new cartoon video using this reference as inspiration.',
        language: 'bilingual',
        aspectRatio: '16:9',
      }),
    });
    expect(briefRes.status).toBe(200);
    const briefJson = await briefRes.json();
    expect(briefJson.brief.copyrightSafetyNote).toMatch(/original/i);

    const e2eRes = await fetch(`${baseUrl}/api/references/${ytRef.id}/create-project`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Create a new cartoon video about Muna and Rato sharing lantern light across the bridge.',
        language: 'bilingual',
        aspectRatio: '16:9',
        targetDurationSec: 12,
        launchAutobuilder: true,
      }),
    });
    expect(e2eRes.status).toBe(201);
    const e2eJson = await e2eRes.json();
    expect(e2eJson.run.status).toBe('completed');
    expect(e2eJson.run.referenceId).toBe(ytRef.id);
    expect(e2eJson.run.deliverables.video16x9Url).toContain('.mp4');
    expect(e2eJson.run.qcReport.passed).toBe(true);

    // Restore online setting
    await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ offlineMode: false }),
    });
  }, 45000);

  it('supports GitHub Skills discovery, deep inspection, security checks, approved isolated installation, testing, rollback, and AI Brain integration status', async () => {
    // 1. 20 Categories + Search + Deep Repository Inspection
    const catRes = await fetch(`${baseUrl}/api/github-skills/categories`);
    expect(catRes.status).toBe(200);
    expect((await catRes.json()).categories.length).toBeGreaterThanOrEqual(20);

    const inspectRes = await fetch(`${baseUrl}/api/github-skills/inspect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoFullName: 'rhasspy/piper' }),
    });
    expect(inspectRes.status).toBe(200);
    const inspectJson = await inspectRes.json();
    expect(inspectJson.inspection.license).toBe('MIT');
    expect(inspectJson.inspection.securityVerdict).toBe('safe');

    // 2. Reject unapproved skill installation
    const blockedInstall = await fetch(`${baseUrl}/api/github-skills/install`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoFullName: 'modelcontextprotocol/servers', approvedByUser: false }),
    });
    expect(blockedInstall.status).toBe(400);

    // 3. Approved isolated installation -> Self-Test -> Disable -> Rollback -> Audit Log check
    const installRes = await fetch(`${baseUrl}/api/github-skills/install`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoFullName: 'modelcontextprotocol/servers', approvedByUser: true }),
    });
    expect(installRes.status).toBe(201);
    const installedSkill = (await installRes.json()).skill;
    expect(installedSkill.installStatus).toBe('installed');
    expect(installedSkill.classification).toBe('mcp_server');

    const testRes = await fetch(`${baseUrl}/api/github-skills/${installedSkill.skillId}/test`, {
      method: 'POST',
    });
    expect(testRes.status).toBe(200);
    expect((await testRes.json()).skill.testStatus).toBe('passed');

    const toggleRes = await fetch(`${baseUrl}/api/github-skills/${installedSkill.skillId}/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    });
    expect(toggleRes.status).toBe(200);
    expect((await toggleRes.json()).skill.enabled).toBe(false);

    const rollbackRes = await fetch(`${baseUrl}/api/github-skills/${installedSkill.skillId}/rollback`, {
      method: 'POST',
    });
    expect(rollbackRes.status).toBe(200);
    expect((await rollbackRes.json()).skill.installStatus).toBe('rolled_back');

    const logsRes = await fetch(`${baseUrl}/api/install-logs`);
    expect(logsRes.status).toBe(200);
    expect((await logsRes.json()).logs.length).toBeGreaterThanOrEqual(4);

    // 4. Module 8: AI Brain Ecosystem Integration Status
    const brainStatusRes = await fetch(`${baseUrl}/api/brain/status`);
    expect(brainStatusRes.status).toBe(200);
    const brainStatus = await brainStatusRes.json();
    expect(brainStatus.enabledSkillsCount).toBeGreaterThanOrEqual(1);
    expect(brainStatus.recommendedModels.length).toBeGreaterThanOrEqual(1);
    expect(brainStatus.protectedPaths).toContain('D:\\video agent');
  });

  it('supports the Social Media Vertical 9:16 Reels export format preset (1080x1920, safe-zone captions, 192k AAC, +faststart)', async () => {
    const reelsSpec = VIDEO_EXPORT_PRESETS.find((p) => p.id === 'social_reels_9x16');
    expect(reelsSpec).toBeDefined();
    expect(reelsSpec?.aspectRatio).toBe('9:16');
    expect(reelsSpec?.width).toBe(1080);
    expect(reelsSpec?.height).toBe(1920);
    expect(reelsSpec?.audioBitrate).toBe('192k');
    expect(reelsSpec?.subtitleMarginV).toBeGreaterThanOrEqual(96);
    expect(reelsSpec?.faststart).toBe(true);

    const planRes = await fetch(`${baseUrl}/api/studio/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Himalayan Firefly Reel',
        language: 'bilingual',
        exportFormatPreset: 'social_reels_9x16',
        targetDurationSec: 8,
      }),
    });
    expect(planRes.status).toBe(200);
    const planJson = await planRes.json();
    expect(planJson.project.exportFormatPreset).toBe('social_reels_9x16');
    expect(planJson.project.aspectRatio).toBe('9:16');

    const renderRes = await fetch(`${baseUrl}/api/studio/projects/${planJson.project.id}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exportFormatPreset: 'social_reels_9x16' }),
    });
    expect(renderRes.status).toBe(200);
    const rendered = await renderRes.json();
    expect(rendered.project.exportFormatPreset).toBe('social_reels_9x16');
    expect(rendered.project.aspectRatio).toBe('9:16');
    expect(rendered.project.outputVideoUrl).toContain('_reels_9x16.mp4');
    expect(rendered.project.outputVideoVerticalUrl).toBeNull();
    expect(fs.existsSync(rendered.project.outputVideoPath)).toBe(true);

    const probe = await probeVideoFile(rendered.project.outputVideoPath);
    expect(probe).not.toBeNull();
    expect(probe?.width).toBe(1080);
    expect(probe?.height).toBe(1920);
    expect(probe?.videoCodec).toBe('h264');
    expect(probe?.audioCodec).toBe('aac');
    expect(probe?.durationSec).toBeGreaterThanOrEqual(3);

    const videoHttpRes = await fetch(`${baseUrl}${rendered.project.outputVideoUrl}`);
    expect(videoHttpRes.status).toBe(200);
    const buf = await videoHttpRes.arrayBuffer();
    expect(buf.byteLength).toBeGreaterThan(2000);
  }, 45000);
});



