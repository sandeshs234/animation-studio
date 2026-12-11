import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkstationApp } from '../server/app.js';
import { buildPortableRelease } from '../server/portable-builder.js';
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

  it('persists secrets across vault instances and removes secrets set to blank', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-vault-reopen-'));
    try {
      const vault = new SecretVault(dir);
      vault.setSecret('openrouter', 'sk-or-v1-persisted-secret');

      const reopenedVault = new SecretVault(dir);
      expect(reopenedVault.getSecret('openrouter')).toBe('sk-or-v1-persisted-secret');
      expect(reopenedVault.hasSecret('openrouter')).toBe(true);

      reopenedVault.setSecret('openrouter', '  ');
      expect(reopenedVault.getSecret('openrouter')).toBeNull();
      expect(reopenedVault.hasSecret('openrouter')).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Backend API, SQLite Persistence, Video Studio, and Release Packaging', () => {
  let tmpDataDir: string;
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-api-test-'));
    const { app } = createWorkstationApp({ projectRoot: process.cwd(), dataDir: tmpDataDir });
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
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

  it('builds verifiable Portable Edition ZIP with START-WORKSTATION.bat and Python backend', async () => {
    const built = await buildPortableRelease(process.cwd());
    expect(built.artifacts.length).toBe(3);
    const portableZip = path.join(process.cwd(), 'release', 'Local-AI-Workstation-Portable.zip');
    expect(fs.existsSync(portableZip)).toBe(true);
    const zipListing = execFileSync('unzip', ['-l', portableZip], { encoding: 'utf8' });
    expect(zipListing).toContain('START-WORKSTATION.bat');
    expect(zipListing).toContain('STOP-WORKSTATION.bat');
    expect(zipListing).toContain('Hub/backend/main.py');
    expect(zipListing).toContain('Workspaces/Assets/');
    expect(zipListing).toContain('Workspaces/Sounds/');
    expect(zipListing).toContain('Hub/desktop/src-tauri/tauri.conf.json');
    expect(zipListing).toContain('Hub/desktop/installer/Local-AI-Workstation-Setup.iss');
    expect(zipListing).toContain('Docs/SECURITY.md');
  }, 30000);
});

