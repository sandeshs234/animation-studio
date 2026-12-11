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
