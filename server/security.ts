import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PROTECTED_PATTERNS = [
  /d:[\\/]video\s*agent/i,
  /^\/(etc|usr|bin|sbin|var|sys|proc|boot)(\/|$)/i,
  /^c:[\\/](windows|program files|program files \(x86\)|users[\\/][^\\/]+[\\/]appdata)/i,
];

export function isProtectedSystemPath(targetPath: string): boolean {
  const normalized = targetPath.trim();
  return PROTECTED_PATTERNS.some((re) => re.test(normalized));
}

export function resolveSafePath(baseDir: string, relativeOrTarget: string): string {
  const resolvedBase = path.resolve(baseDir);
  if (!relativeOrTarget || relativeOrTarget.includes('\0')) {
    throw new Error('Invalid empty or null-byte path');
  }
  if (isProtectedSystemPath(relativeOrTarget)) {
    throw new Error(`Access blocked: "${relativeOrTarget}" is a protected path`);
  }
  const resolvedTarget = path.resolve(resolvedBase, relativeOrTarget);
  const baseWithSep = resolvedBase.endsWith(path.sep) ? resolvedBase : resolvedBase + path.sep;
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(baseWithSep)) {
    throw new Error(`Path traversal blocked: "${relativeOrTarget}" escapes "${resolvedBase}"`);
  }
  return resolvedTarget;
}

export function assertSafeArchiveEntry(entryName: string): string {
  if (!entryName || entryName.includes('\0')) {
    throw new Error('Archive entry contains invalid characters');
  }
  const normalized = entryName.replace(/\\/g, '/');
  if (path.posix.isAbsolute(normalized) || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error(`Unsafe absolute path in archive entry: ${entryName}`);
  }
  const parts = normalized.split('/');
  if (parts.some((p) => p === '..')) {
    throw new Error(`Path traversal detected in archive entry: ${entryName}`);
  }
  return normalized;
}

export function validateExternalUrl(rawUrl: string, allowLocalOllama = false): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
  }

  const host = parsed.hostname.toLowerCase();
  const isLoopback =
    host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';

  if (isLoopback) {
    if (!allowLocalOllama) {
      throw new Error('Loopback addresses are blocked for external downloads');
    }
    return parsed;
  }

  // Block link-local metadata and RFC1918 private subnets
  if (
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host === '0.0.0.0'
  ) {
    throw new Error(`Blocked private or link-local address: ${host}`);
  }

  return parsed;
}

export function maskSecret(secret: string | null | undefined): string | null {
  if (!secret) return null;
  const trimmed = secret.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

// Local server-only key material kept outside SQLite exports and outside client bundles
export class SecretVault {
  private key: Buffer;
  private vaultFile: string;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.vaultFile = path.join(dataDir, '.workstation-vault.json');
    const keyFile = path.join(dataDir, '.vault-key');
    if (fs.existsSync(keyFile)) {
      this.key = Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'hex');
    } else {
      this.key = crypto.randomBytes(32);
      fs.writeFileSync(keyFile, this.key.toString('hex'), { mode: 0o600 });
    }
  }

  private readAll(): Record<string, string> {
    if (!fs.existsSync(this.vaultFile)) return {};
    try {
      return JSON.parse(fs.readFileSync(this.vaultFile, 'utf8'));
    } catch {
      return {};
    }
  }

  private writeAll(records: Record<string, string>): void {
    fs.writeFileSync(this.vaultFile, JSON.stringify(records, null, 2), { mode: 0o600 });
  }

  setSecret(id: string, plaintext: string): void {
    const records = this.readAll();
    if (!plaintext.trim()) {
      delete records[id];
      this.writeAll(records);
      return;
    }
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext.trim(), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    records[id] = `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
    this.writeAll(records);
  }

  getSecret(id: string): string | null {
    const records = this.readAll();
    const payload = records[id];
    if (!payload) return null;
    const [ivHex, tagHex, dataHex] = payload.split(':');
    if (!ivHex || !tagHex || !dataHex) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  hasSecret(id: string): boolean {
    const records = this.readAll();
    return Boolean(records[id]);
  }
}

export function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

export function sha256Buffer(buf: Buffer | string): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}
