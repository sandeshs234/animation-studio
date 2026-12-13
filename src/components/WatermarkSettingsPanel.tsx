import React, { useRef, useState } from 'react';
import { Check, Image as ImageIcon, Play, RotateCcw, Stamp, Trash2, Upload } from 'lucide-react';
import {
  BrandWatermarkConfig,
  DEFAULT_BRAND_WATERMARK,
  WatermarkPosition,
} from '../types/workstation';

interface WatermarkSettingsPanelProps {
  value?: BrandWatermarkConfig;
  onChange: (next: BrandWatermarkConfig) => void;
  onSave?: (next: BrandWatermarkConfig) => Promise<void> | void;
  onRenderWithWatermark?: (next: BrandWatermarkConfig) => Promise<void> | void;
  saving?: boolean;
  rendering?: boolean;
  saveLabel?: string;
  aspectRatio?: '16:9' | '9:16' | 'both';
  title?: string;
  subtitle?: string;
}

const POSITION_OPTIONS: Array<{ id: WatermarkPosition; label: string }> = [
  { id: 'top_left', label: 'Top Left' },
  { id: 'top_right', label: 'Top Right' },
  { id: 'center', label: 'Center' },
  { id: 'bottom_left', label: 'Bottom Left' },
  { id: 'bottom_right', label: 'Bottom Right' },
];

const ACCENT_SWATCHES = ['#06B6D4', '#3B82F6', '#10B981', '#F59E0B', '#F43F5E', '#E2E8F0'];

function rasterizeImageFileToPngDataUrl(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new window.Image();
      img.onload = () => {
        const maxW = 480;
        const maxH = 320;
        const scale = Math.min(1, maxW / Math.max(1, img.width), maxH / Math.max(1, img.height));
        const w = Math.max(16, Math.round(img.width * scale));
        const h = Math.max(16, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context is unavailable in this browser.'));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ dataUrl: canvas.toDataURL('image/png'), width: w, height: h });
      };
      img.onerror = () => reject(new Error('Unsupported or corrupted image file. Use PNG, SVG, JPG, or WebP.'));
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const WatermarkSettingsPanel: React.FC<WatermarkSettingsPanelProps> = ({
  value,
  onChange,
  onSave,
  onRenderWithWatermark,
  saving = false,
  rendering = false,
  saveLabel = 'Save Watermark Settings',
  aspectRatio = '16:9',
  title = 'Export Brand Watermark & Logo Overlay',
  subtitle = 'Embed a custom logo image or studio badge with alpha opacity controls on rendered MP4 exports.',
}) => {
  const cfg: BrandWatermarkConfig = { ...DEFAULT_BRAND_WATERMARK, ...(value || {}) };
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);

  const patch = (next: Partial<BrandWatermarkConfig>) => {
    setSavedOk(false);
    onChange({ ...cfg, ...next });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadErr(null);
    if (file.size > 4 * 1024 * 1024) {
      setUploadErr('Logo file must be 4 MB or smaller.');
      return;
    }
    try {
      const rasterized = await rasterizeImageFileToPngDataUrl(file);
      patch({
        enabled: true,
        logoMode: 'custom_image',
        logoDataUrl: rasterized.dataUrl,
        logoFilename: file.name,
      });
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : 'Failed to process logo image.');
    }
  };

  const handleSave = async () => {
    if (!onSave) return;
    await onSave(cfg);
    setSavedOk(true);
    setTimeout(() => setSavedOk(false), 2000);
  };

  const opacityPct = Math.round(cfg.opacity * 100);
  const previewVertical = aspectRatio === '9:16';

  const getOverlayPositionStyle = (): React.CSSProperties => {
    const padPctX = Math.max(2, Math.min(10, Math.round((cfg.marginPx / 640) * 100)));
    const padPctY = Math.max(3, Math.min(14, Math.round((cfg.marginPx / 360) * 100)));
    const base: React.CSSProperties = {
      opacity: cfg.opacity,
      width: `${cfg.scalePct}%`,
      maxWidth: '52%',
    };
    switch (cfg.position) {
      case 'top_left':
        return { ...base, top: `${padPctY}%`, left: `${padPctX}%` };
      case 'bottom_left':
        return { ...base, bottom: `${padPctY + 12}%`, left: `${padPctX}%` };
      case 'bottom_right':
        return { ...base, bottom: `${padPctY + 12}%`, right: `${padPctX}%` };
      case 'center':
        return { ...base, top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };
      case 'top_right':
      default:
        return { ...base, top: `${padPctY}%`, right: `${padPctX}%` };
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-start gap-2.5">
          <Stamp className="w-4 h-4 ws-accent-text mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold">{title}</h3>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          </div>
        </div>
        <label className="inline-flex items-center gap-2 font-medium cursor-pointer select-none whitespace-nowrap">
          <input
            type="checkbox"
            checked={cfg.enabled}
            onChange={(e) => patch({ enabled: e.target.checked })}
            className="w-4 h-4 accent-cyan-500 rounded"
          />
          <span>{cfg.enabled ? 'Watermark Enabled' : 'Enable Watermark on MP4'}</span>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Controls */}
        <div className="lg:col-span-7 space-y-4">
          {/* Logo Source Switch */}
          <div>
            <span className="block text-slate-500 mb-1.5">Logo Source</span>
            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 gap-1">
              <button
                type="button"
                onClick={() => patch({ logoMode: 'studio_badge', enabled: true })}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                  cfg.logoMode === 'studio_badge'
                    ? 'ws-accent-bg text-slate-950 font-semibold'
                    : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                Studio Brand Badge
              </button>
              <button
                type="button"
                onClick={() => patch({ logoMode: 'custom_image', enabled: true })}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                  cfg.logoMode === 'custom_image'
                    ? 'ws-accent-bg text-slate-950 font-semibold'
                    : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                Custom Logo Image
              </button>
            </div>
          </div>

          {cfg.logoMode === 'custom_image' ? (
            <div className="space-y-2">
              <label className="block text-slate-500">Custom Logo File (PNG, SVG, JPG, or WebP)</label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-cyan-500 font-medium whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {cfg.logoDataUrl ? 'Replace Logo Image' : 'Upload Logo Image'}
                </button>
                {cfg.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => patch({ logoDataUrl: undefined, logoFilename: undefined })}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:text-rose-400 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
                <span className="text-[11px] text-slate-500 truncate max-w-[220px]">
                  {cfg.logoFilename || (cfg.logoDataUrl ? 'Embedded custom PNG' : 'No logo uploaded yet')}
                </span>
              </div>
              {uploadErr && <div className="text-rose-400 text-[11px]">{uploadErr}</div>}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Badge Brand Name</label>
                <input
                  type="text"
                  maxLength={28}
                  value={cfg.badgeText}
                  onChange={(e) => patch({ badgeText: e.target.value })}
                  placeholder="e.g. Himalayan Kids Studio"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317]"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Badge Border Accent</label>
                <div className="flex items-center gap-1.5 py-1">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => patch({ badgeColorHex: hex })}
                      aria-label={`Select accent color ${hex}`}
                      className={`w-6 h-6 rounded-md border transition-transform ${
                        cfg.badgeColorHex.toUpperCase() === hex
                          ? 'border-white scale-110 ring-2 ring-cyan-400/50'
                          : 'border-slate-600'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="text"
                    maxLength={7}
                    value={cfg.badgeColorHex}
                    onChange={(e) => patch({ badgeColorHex: e.target.value })}
                    className="w-20 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] font-mono tabular-nums text-[11px]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Position Placement */}
          <div>
            <span className="block text-slate-500 mb-1.5">Frame Corner / Anchor</span>
            <div className="flex flex-wrap gap-1.5">
              {POSITION_OPTIONS.map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => patch({ position: pos.id })}
                  className={`px-3 py-1.5 rounded-lg border font-medium whitespace-nowrap transition-colors ${
                    cfg.position === pos.id
                      ? 'ws-accent-border ws-accent-soft font-semibold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:border-slate-600'
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>
          </div>

          {/* Opacity Slider + Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="wm-opacity-slider" className="text-slate-500 font-medium">
                Watermark Opacity
              </label>
              <div className="flex items-center gap-2">
                {[25, 50, 75, 100].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => patch({ opacity: preset / 100 })}
                    className={`px-2 py-0.5 rounded border font-mono tabular-nums text-[11px] whitespace-nowrap ${
                      opacityPct === preset
                        ? 'ws-accent-border ws-accent-soft font-semibold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
                <span className="font-mono tabular-nums font-semibold w-10 text-right">{opacityPct}%</span>
              </div>
            </div>
            <input
              id="wm-opacity-slider"
              type="range"
              min={10}
              max={100}
              step={1}
              value={opacityPct}
              onChange={(e) => patch({ opacity: Number(e.target.value) / 100 })}
              className="w-full accent-cyan-500 cursor-pointer"
            />
          </div>

          {/* Size & Safe Margin Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="wm-scale-slider" className="text-slate-500">
                  Badge Scale (% Width)
                </label>
                <span className="font-mono tabular-nums font-semibold">{cfg.scalePct}%</span>
              </div>
              <input
                id="wm-scale-slider"
                type="range"
                min={8}
                max={32}
                step={1}
                value={cfg.scalePct}
                onChange={(e) => patch({ scalePct: Number(e.target.value) })}
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="wm-margin-slider" className="text-slate-500">
                  Safe Edge Margin
                </label>
                <span className="font-mono tabular-nums font-semibold">{cfg.marginPx} px</span>
              </div>
              <input
                id="wm-margin-slider"
                type="range"
                min={8}
                max={64}
                step={2}
                value={cfg.marginPx}
                onChange={(e) => patch({ marginPx: Number(e.target.value) })}
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_BRAND_WATERMARK })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-slate-200 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Default
            </button>
            <div className="flex flex-wrap items-center gap-2">
              {onSave && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-cyan-500 font-medium whitespace-nowrap"
                >
                  {savedOk ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : null}
                  {saving ? 'Saving...' : savedOk ? 'Saved' : saveLabel}
                </button>
              )}
              {onRenderWithWatermark && (
                <button
                  type="button"
                  disabled={rendering}
                  onClick={() => void onRenderWithWatermark(cfg)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg font-semibold ws-accent-bg text-slate-950 whitespace-nowrap"
                >
                  {rendering ? 'Rendering MP4...' : 'Render Export with Watermark'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Live Frame Placement Preview */}
        <div className="lg:col-span-5 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Live Frame Overlay Preview</span>
            <span className="font-mono tabular-nums">
              {previewVertical ? '9:16 Vertical' : '16:9 Landscape'} · {opacityPct}% opacity
            </span>
          </div>
          <div className="flex justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-[#0B0D11] p-3">
            <div
              className={`relative overflow-hidden rounded border border-slate-800 bg-gradient-to-b from-slate-800 via-sky-950/60 to-emerald-950/80 ${
                previewVertical ? 'w-44 aspect-[9/16]' : 'w-full aspect-video'
              }`}
            >
              {/* Subtle horizon & safe-title guide */}
              <div className="absolute inset-3 border border-dashed border-white/10 pointer-events-none rounded-sm" />
              <div className="absolute inset-x-0 bottom-0 h-[32%] bg-emerald-950/60 border-t border-emerald-500/20 pointer-events-none" />
              {/* Subtitle safe bar indicator */}
              <div className="absolute inset-x-[8%] bottom-[5%] h-[11%] rounded bg-slate-950/85 border-t border-cyan-500/40 flex items-center justify-center text-[9px] text-slate-400 pointer-events-none">
                Subtitles Safe Zone
              </div>

              {/* Rendered Watermark Overlay */}
              {cfg.enabled ? (
                <div
                  className="absolute pointer-events-none transition-opacity duration-150"
                  style={getOverlayPositionStyle()}
                >
                  {cfg.logoMode === 'custom_image' && cfg.logoDataUrl ? (
                    <img
                      src={cfg.logoDataUrl}
                      alt={cfg.logoFilename || 'Brand Watermark Preview'}
                      className="w-full h-auto object-contain block"
                    />
                  ) : (
                    <div
                      className="w-full px-2 py-1 rounded flex items-center gap-1.5 bg-[#0E131C]/90 text-slate-50 shadow-sm"
                      style={{ border: `1.5px solid ${cfg.badgeColorHex}` }}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-sm flex items-center justify-center shrink-0"
                        style={{ backgroundColor: cfg.badgeColorHex }}
                      >
                        <Play className="w-2 h-2 text-slate-950 fill-slate-950" />
                      </span>
                      <span className="font-semibold tracking-wide truncate text-[10px] uppercase">
                        {cfg.badgeText || 'AI Studio Hub'}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-[11px] text-slate-500 pointer-events-none">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-950/75">
                    <ImageIcon className="w-3.5 h-3.5" /> Watermark disabled (clean export)
                  </span>
                </div>
              )}
            </div>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Composited directly into H.264 video frames via FFmpeg alpha channel blending before MP4 container muxing.
          </p>
        </div>
      </div>
    </div>
  );
};
