import React, { useMemo, useState } from 'react';
import { Check, Cpu, HardDrive, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { AppCatalogItem, HardwareTelemetry } from '../types/workstation';
import { formatBytes, formatMb } from '../lib/api';

interface FirstRunWizardProps {
  telemetry: HardwareTelemetry;
  apps: AppCatalogItem[];
  onComplete: (approvedIds: string[]) => Promise<void>;
  onSkip: () => Promise<void>;
}

export const FirstRunWizard: React.FC<FirstRunWizardProps> = ({
  telemetry,
  apps,
  onComplete,
  onSkip,
}) => {
  const [preset, setPreset] = useState<'minimal' | 'recommended' | 'custom'>('recommended');
  const [submitting, setSubmitting] = useState(false);

  const defaultSelected = useMemo(() => {
    return apps
      .filter((a) => a.status !== 'installed')
      .filter((a) =>
        preset === 'minimal'
          ? a.recommendedTier === 'minimal'
          : preset === 'recommended'
            ? a.recommendedTier === 'minimal' || a.recommendedTier === 'recommended'
            : false
      )
      .map((a) => a.id);
  }, [apps, preset]);

  const [selectedIds, setSelectedIds] = useState<string[]>(defaultSelected);

  const handlePresetChange = (next: 'minimal' | 'recommended' | 'custom') => {
    setPreset(next);
    if (next !== 'custom') {
      const nextIds = apps
        .filter((a) => a.status !== 'installed')
        .filter((a) =>
          next === 'minimal'
            ? a.recommendedTier === 'minimal'
            : a.recommendedTier === 'minimal' || a.recommendedTier === 'recommended'
        )
        .map((a) => a.id);
      setSelectedIds(nextIds);
    }
  };

  const toggleId = (id: string) => {
    setPreset('custom');
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const totalDownloadMb = apps
    .filter((a) => selectedIds.includes(a.id))
    .reduce((acc, a) => acc + a.downloadSizeMb, 0);
  const totalDiskMb = apps
    .filter((a) => selectedIds.includes(a.id))
    .reduce((acc, a) => acc + a.diskSizeMb, 0);

  const handleApprove = async () => {
    setSubmitting(true);
    try {
      await onComplete(selectedIds);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = async () => {
    setSubmitting(true);
    try {
      await onSkip();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              First-Run Hardware &amp; Software Audit
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Read-only inspection complete. Nothing is downloaded or installed without your explicit approval.
            </p>
          </div>
          <button
            onClick={handleSkip}
            disabled={submitting}
            className="p-2 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 transition-colors"
            title="Skip and open workstation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* Principles & Hardware Summary */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317]">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <Cpu className="w-3.5 h-3.5 ws-accent-text" />
                <span>Detected Host Hardware</span>
              </div>
              <div className="mt-2 text-sm font-medium truncate">{telemetry.cpuModel}</div>
              <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {telemetry.cpuCores} cores · {formatMb(telemetry.ramTotalMb)} RAM
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                GPU: {telemetry.gpuTelemetryAvailable ? telemetry.gpuModel : 'Unavailable on host'}
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317]">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <HardDrive className="w-3.5 h-3.5 ws-accent-text" />
                <span>Storage &amp; Target Profile</span>
              </div>
              <div className="mt-2 text-sm font-medium">
                {telemetry.drives[0] ? formatBytes(telemetry.drives[0].freeBytes) : 'Unknown'} free
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Target profile: {telemetry.targetProfile.gpu} ({formatMb(telemetry.targetProfile.vramMb)} VRAM)
              </div>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317]">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-500">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>System Isolation Guard</span>
              </div>
              <div className="mt-2 text-sm font-medium">D:\video agent Protected</div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Zero changes to global Python, PATH, or existing projects. Local-first &amp; offline ready.
              </div>
            </div>
          </div>

          {/* Preset Selection */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <h3 className="text-sm font-semibold">Personalized Installation Plan</h3>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#111317] border border-slate-200 dark:border-slate-800">
                {(['minimal', 'recommended', 'custom'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => handlePresetChange(mode)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap transition-colors ${
                      preset === mode
                        ? 'ws-accent-bg text-slate-950 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
              {apps
                .filter((a) => a.kind === 'application')
                .slice(0, 8)
                .map((app) => {
                  const installed = app.status === 'installed';
                  const checked = installed || selectedIds.includes(app.id);
                  return (
                    <label
                      key={app.id}
                      className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-[#1F242D]/60 cursor-pointer"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          disabled={installed}
                          checked={checked}
                          onChange={() => toggleId(app.id)}
                          className="mt-1 rounded border-slate-600 accent-cyan-500"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-medium">
                            <span>{app.name}</span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">
                              · {app.license} · {app.recommendedTier}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {app.shortDescription}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono text-xs tabular-nums">
                        {installed ? (
                          <span className="text-emerald-500 font-medium inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Ready
                          </span>
                        ) : (
                          <div>
                            <div>{formatMb(app.downloadSizeMb)} DL</div>
                            <div className="text-[11px] text-slate-500">{formatMb(app.diskSizeMb)} disk</div>
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <div>
              Large optional AI engines (like ComfyUI ~5.2 GB) and GGUF/Diffusion models are not pre-selected unless approved. You can install or remove components anytime from the Application &amp; Model Managers.
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317]">
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Selected: {selectedIds.length} components · {formatMb(totalDownloadMb)} download · {formatMb(totalDiskMb)} disk required
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={handleSkip}
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Open Workstation Without Installing
            </button>
            <button
              onClick={handleApprove}
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg ws-accent-bg text-slate-950 whitespace-nowrap"
            >
              {submitting ? 'Applying Plan...' : `Approve & Register (${selectedIds.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
