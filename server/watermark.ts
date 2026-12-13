import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  BrandWatermarkConfig,
  DEFAULT_BRAND_WATERMARK,
  WatermarkPosition,
} from '../src/types/workstation.js';

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB cap for custom uploaded logo data URLs

// 5x7 crisp pixel bitmap font for built-in studio logo badges (pure Node, zero external deps)
const GLYPHS_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '/': ['00001', '00010', '00100', '00100', '01000', '10000', '00000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    const rowOff = y * (1 + stride);
    raw[rowOff] = 0; // filter None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowOff + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function parseHexColor(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  const clean = String(hex || '').replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return fallback;
}

export function sanitizeLogoDataUrl(rawUrl: string | undefined): { dataUrl?: string; buffer?: Buffer; ext?: 'png' | 'jpg' } {
  const val = String(rawUrl || '').trim();
  if (!val) return {};
  const match = val.match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return {};
  const ext = match[1].toLowerCase() === 'png' ? 'png' : 'jpg';
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length === 0 || buf.length > MAX_LOGO_BYTES) return {};
  // Verify magic bytes match PNG or JPEG header
  if (ext === 'png') {
    if (buf.length < 8 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
      return {};
    }
  } else if (buf.length < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
    return {};
  }
  return {
    dataUrl: `data:image/${ext === 'png' ? 'png' : 'jpeg'};base64,${buf.toString('base64')}`,
    buffer: buf,
    ext,
  };
}

export function sanitizeWatermarkConfig(
  incoming?: Partial<BrandWatermarkConfig> | null,
  fallback: BrandWatermarkConfig = DEFAULT_BRAND_WATERMARK
): BrandWatermarkConfig {
  const base = fallback || DEFAULT_BRAND_WATERMARK;
  const positions: WatermarkPosition[] = ['top_left', 'top_right', 'bottom_left', 'bottom_right', 'center'];
  const pos = positions.includes(incoming?.position as WatermarkPosition)
    ? (incoming!.position as WatermarkPosition)
    : base.position;
  const opacityRaw = Number(incoming?.opacity ?? base.opacity);
  const scaleRaw = Number(incoming?.scalePct ?? base.scalePct);
  const marginRaw = Number(incoming?.marginPx ?? base.marginPx);
  const rawBadge = String(incoming?.badgeText ?? base.badgeText ?? 'AI Studio Hub')
    .replace(/[^\w\s.\-&/:]/g, '')
    .trim()
    .slice(0, 28);
  const rawSub = String(incoming?.badgeSubtext ?? base.badgeSubtext ?? '')
    .replace(/[^\w\s.\-&/:]/g, '')
    .trim()
    .slice(0, 32);
  const rawColor = String(incoming?.badgeColorHex ?? base.badgeColorHex ?? '#06B6D4').trim();
  const badgeColorHex = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toUpperCase() : '#06B6D4';

  const logoMode: BrandWatermarkConfig['logoMode'] =
    incoming?.logoMode === 'custom_image' || incoming?.logoMode === 'studio_badge'
      ? incoming.logoMode
      : base.logoMode;

  const candidateDataUrl = incoming && 'logoDataUrl' in incoming ? incoming.logoDataUrl : base.logoDataUrl;
  const parsedLogo = sanitizeLogoDataUrl(candidateDataUrl);

  return {
    enabled: Boolean(incoming?.enabled ?? base.enabled),
    logoMode: logoMode === 'custom_image' && parsedLogo.dataUrl ? 'custom_image' : logoMode === 'custom_image' ? 'custom_image' : 'studio_badge',
    logoDataUrl: parsedLogo.dataUrl,
    logoFilename: incoming?.logoFilename ? path.basename(String(incoming.logoFilename)).slice(0, 80) : base.logoFilename,
    badgeText: rawBadge || 'AI Studio Hub',
    badgeSubtext: rawSub || undefined,
    badgeColorHex,
    position: pos,
    opacity: Number(Math.max(0.05, Math.min(1, Number.isFinite(opacityRaw) ? opacityRaw : 0.72)).toFixed(2)),
    scalePct: Math.round(Math.max(8, Math.min(35, Number.isFinite(scaleRaw) ? scaleRaw : 16))),
    marginPx: Math.round(Math.max(4, Math.min(72, Number.isFinite(marginRaw) ? marginRaw : 20))),
  };
}

export function renderStudioBadgePng(config: BrandWatermarkConfig): Buffer {
  const label = (config.badgeText || 'AI STUDIO HUB').toUpperCase().slice(0, 20);
  const [ar, ag, ab] = parseHexColor(config.badgeColorHex, [6, 182, 212]);

  const charAdvance = 12; // 5px * 2 + 2px gap
  const iconBoxSize = 26;
  const leftPad = 14;
  const rightPad = 16;
  const textWidth = Math.max(48, label.length * charAdvance - 2);
  const width = Math.max(140, Math.min(380, leftPad + iconBoxSize + 12 + textWidth + rightPad));
  const height = 50;
  const rgba = new Uint8Array(width * height * 4);

  const setPx = (x: number, y: number, r: number, g: number, b: number, a: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    rgba[i] = r;
    rgba[i + 1] = g;
    rgba[i + 2] = b;
    rgba[i + 3] = a;
  };

  // Rounded dark studio card with subtle accent border
  const radius = 10;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x < radius ? radius - x : x >= width - radius ? x - (width - radius - 1) : 0;
      const dy = y < radius ? radius - y : y >= height - radius ? y - (height - radius - 1) : 0;
      const dist = Math.hypot(dx, dy);
      if (dx > 0 && dy > 0 && dist > radius) continue;
      const isBorder =
        x <= 1 ||
        y <= 1 ||
        x >= width - 2 ||
        y >= height - 2 ||
        (dx > 0 && dy > 0 && dist >= radius - 1.5);
      if (isBorder) {
        setPx(x, y, ar, ag, ab, 235);
      } else {
        setPx(x, y, 14, 19, 28, 224);
      }
    }
  }

  // Left geometric studio mark + white play triangle
  const ix0 = leftPad;
  const iy0 = Math.floor((height - iconBoxSize) / 2);
  for (let y = iy0; y < iy0 + iconBoxSize; y++) {
    for (let x = ix0; x < ix0 + iconBoxSize; x++) {
      setPx(x, y, ar, ag, ab, 255);
    }
  }
  const triCx = ix0 + 8;
  const triCy = iy0 + Math.floor(iconBoxSize / 2);
  for (let dx = 0; dx < 11; dx++) {
    const halfH = Math.max(0, Math.round((10 - dx) * 0.55));
    for (let dy = -halfH; dy <= halfH; dy++) {
      setPx(triCx + dx, triCy + dy, 12, 17, 26, 255);
    }
  }

  // Crisp 2x bitmap font label
  const textX0 = ix0 + iconBoxSize + 12;
  const textY0 = Math.floor((height - 14) / 2);
  for (let ci = 0; ci < label.length; ci++) {
    const ch = label[ci];
    const glyph = GLYPHS_5X7[ch] || GLYPHS_5X7[' '];
    const gx0 = textX0 + ci * charAdvance;
    if (gx0 + 10 >= width - 6) break;
    for (let row = 0; row < 7; row++) {
      const line = glyph[row];
      for (let col = 0; col < 5; col++) {
        if (line[col] === '1') {
          const px = gx0 + col * 2;
          const py = textY0 + row * 2;
          setPx(px, py, 248, 250, 252, 255);
          setPx(px + 1, py, 248, 250, 252, 255);
          setPx(px, py + 1, 248, 250, 252, 255);
          setPx(px + 1, py + 1, 248, 250, 252, 255);
        }
      }
    }
  }

  return encodeRgbaPng(width, height, rgba);
}

export function materializeWatermarkImage(
  rawWatermark: Partial<BrandWatermarkConfig> | undefined,
  tempDir: string,
  tag = 'wm'
): { imagePath: string; config: BrandWatermarkConfig } | null {
  const config = sanitizeWatermarkConfig(rawWatermark);
  if (!config.enabled) return null;

  fs.mkdirSync(tempDir, { recursive: true });
  if (config.logoMode === 'custom_image' && config.logoDataUrl) {
    const parsed = sanitizeLogoDataUrl(config.logoDataUrl);
    if (parsed.buffer && parsed.ext) {
      const imagePath = path.join(tempDir, `${tag}_logo.${parsed.ext}`);
      fs.writeFileSync(imagePath, parsed.buffer);
      return { imagePath, config };
    }
  }

  const badgePath = path.join(tempDir, `${tag}_badge.png`);
  fs.writeFileSync(badgePath, renderStudioBadgePng(config));
  return { imagePath: badgePath, config };
}

export function buildWatermarkOverlayExpr(
  position: WatermarkPosition,
  marginPx: number
): string {
  const m = Math.max(4, Math.min(72, Math.round(marginPx)));
  switch (position) {
    case 'top_left':
      return `x=${m}:y=${m}`;
    case 'bottom_left':
      return `x=${m}:y=H-h-${m}`;
    case 'bottom_right':
      return `x=W-w-${m}:y=H-h-${m}`;
    case 'center':
      return 'x=(W-w)/2:y=(H-h)/2';
    case 'top_right':
    default:
      return `x=W-w-${m}:y=${m}`;
  }
}

export function buildWatermarkFilterStep(params: {
  baseLabel: string;
  wmInputIndex: number;
  outLabel: string;
  outWidth: number;
  config: BrandWatermarkConfig;
}): string {
  const wmWidth = Math.max(48, Math.round((params.outWidth * params.config.scalePct) / 100));
  const posExpr = buildWatermarkOverlayExpr(params.config.position, params.config.marginPx);
  const alpha = Math.max(0.05, Math.min(1, params.config.opacity)).toFixed(2);
  return `[${params.wmInputIndex}:v]scale=${wmWidth}:-1,format=rgba,colorchannelmixer=aa=${alpha}[wm];[${params.baseLabel}][wm]overlay=${posExpr}:eof_action=repeat[${params.outLabel}]`;
}
