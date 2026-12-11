import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { HardwareTelemetry, DriveInfo } from '../src/types/workstation.js';

export interface TelemetrySample {
  timestamp: string;
  cpuPct: number;
  ramUsedMb: number;
  vramUsedMb: number | null;
}

const telemetryHistory: TelemetrySample[] = [];
let prevCpuInfo = os.cpus();

function computeCpuUtilization(): number {
  const current = os.cpus();
  let idleDiff = 0;
  let totalDiff = 0;

  for (let i = 0; i < current.length; i++) {
    const prevTimes = prevCpuInfo[i]?.times;
    const currTimes = current[i].times;
    if (!prevTimes) continue;
    const prevTotal = prevTimes.user + prevTimes.nice + prevTimes.sys + prevTimes.idle + prevTimes.irq;
    const currTotal = currTimes.user + currTimes.nice + currTimes.sys + currTimes.idle + currTimes.irq;
    idleDiff += currTimes.idle - prevTimes.idle;
    totalDiff += currTotal - prevTotal;
  }
  prevCpuInfo = current;
  if (totalDiff <= 0) return 0;
  const pct = Math.round(((totalDiff - idleDiff) / totalDiff) * 100);
  return Math.max(0, Math.min(100, pct));
}

function readDrives(): DriveInfo[] {
  const drives: DriveInfo[] = [];
  const candidates = os.platform() === 'win32'
    ? [{ mount: 'C:\\', label: 'System (C:)' }, { mount: 'D:\\', label: 'Workstation (D:)' }]
    : [{ mount: process.cwd(), label: 'Workspace Volume' }, { mount: '/', label: 'Root Volume (/)' }];

  for (const c of candidates) {
    try {
      if (!fs.existsSync(c.mount)) continue;
      const stats = fs.statfsSync(c.mount);
      const totalBytes = Number(stats.blocks) * Number(stats.bsize);
      const freeBytes = Number(stats.bavail) * Number(stats.bsize);
      drives.push({
        mount: c.mount,
        label: c.label,
        totalBytes,
        freeBytes,
        usedBytes: Math.max(0, totalBytes - freeBytes),
      });
    } catch {
      // Skip unreadable mount
    }
  }
  return drives;
}

function queryNvidiaSmi(): {
  available: boolean;
  model: string;
  utilPct: number | null;
  tempC: number | null;
  vramTotalMb: number | null;
  vramUsedMb: number | null;
  vramFreeMb: number | null;
  note: string;
} {
  try {
    const out = execFileSync(
      'nvidia-smi',
      [
        '--query-gpu=name,utilization.gpu,temperature.gpu,memory.total,memory.used,memory.free',
        '--format=csv,noheader,nounits',
      ],
      { encoding: 'utf8', timeout: 1500, stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();

    if (!out) {
      return {
        available: false,
        model: 'Unavailable',
        utilPct: null,
        tempC: null,
        vramTotalMb: null,
        vramUsedMb: null,
        vramFreeMb: null,
        note: 'nvidia-smi returned empty output.',
      };
    }
    const line = out.split('\n')[0];
    const [name, util, temp, total, used, free] = line.split(',').map((s) => s.trim());
    const parseNum = (v: string) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    return {
      available: true,
      model: name || 'NVIDIA GPU',
      utilPct: parseNum(util),
      tempC: parseNum(temp),
      vramTotalMb: parseNum(total),
      vramUsedMb: parseNum(used),
      vramFreeMb: parseNum(free),
      note: 'Live telemetry from nvidia-smi.',
    };
  } catch {
    return {
      available: false,
      model: 'Unavailable (No NVIDIA GPU / nvidia-smi in current runtime)',
      utilPct: null,
      tempC: null,
      vramTotalMb: null,
      vramUsedMb: null,
      vramFreeMb: null,
      note: 'GPU sensors are unavailable on this host container. Compatibility checks use the configured RTX 3050 4GB target profile.',
    };
  }
}

export function detectBinary(cmd: string): string | null {
  try {
    const tool = os.platform() === 'win32' ? 'where' : 'which';
    const out = execFileSync(tool, [cmd], { encoding: 'utf8', timeout: 1200, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out.split(/\r?\n/)[0] || null;
  } catch {
    return null;
  }
}

export function getHardwareTelemetry(runningAppCount: number, activeJobCount: number): HardwareTelemetry {
  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model?.trim() || 'Unknown CPU';
  const cpuCores = cpus.length || 1;
  const cpuUtilizationPct = computeCpuUtilization();

  const ramTotalMb = Math.round(os.totalmem() / (1024 * 1024));
  const ramAvailableMb = Math.round(os.freemem() / (1024 * 1024));
  const ramUsedMb = Math.max(0, ramTotalMb - ramAvailableMb);

  const gpu = queryNvidiaSmi();

  const interfaces = os.networkInterfaces();
  const networkOnline = Object.values(interfaces)
    .flat()
    .some((iface) => iface && !iface.internal);

  const timestamp = new Date().toISOString();
  telemetryHistory.push({
    timestamp,
    cpuPct: cpuUtilizationPct,
    ramUsedMb,
    vramUsedMb: gpu.vramUsedMb,
  });
  if (telemetryHistory.length > 60) {
    telemetryHistory.shift();
  }

  return {
    timestamp,
    osPlatform: os.platform(),
    osRelease: os.release(),
    hostname: os.hostname(),
    architecture: os.arch(),
    cpuModel,
    cpuCores,
    cpuUtilizationPct,
    gpuModel: gpu.model,
    gpuUtilizationPct: gpu.utilPct,
    gpuTempC: gpu.tempC,
    vramTotalMb: gpu.vramTotalMb,
    vramUsedMb: gpu.vramUsedMb,
    vramFreeMb: gpu.vramFreeMb,
    gpuTelemetryAvailable: gpu.available,
    gpuTelemetryNote: gpu.note,
    ramTotalMb,
    ramUsedMb,
    ramAvailableMb,
    drives: readDrives(),
    networkOnline,
    runningAppCount,
    activeJobCount,
    targetProfile: {
      name: 'ASUS TUF Gaming A15 Target Profile',
      gpu: 'NVIDIA GeForce RTX 3050 Laptop GPU',
      vramMb: 4096,
      ramMb: 16384,
      protectedPath: 'D:\\video agent',
    },
  };
}

export function getTelemetryHistory(): TelemetrySample[] {
  return [...telemetryHistory];
}

export function evaluateResourceEstimate(params: {
  estimatedVramMb: number;
  estimatedRamMb: number;
  diskRequiredMb: number;
  telemetry: HardwareTelemetry;
  vramLimitMb: number;
  ramLimitMb: number;
}) {
  const effectiveVramLimit = params.telemetry.vramTotalMb ?? params.vramLimitMb;
  const effectiveRamAvail = params.telemetry.ramAvailableMb;
  const primaryDriveFreeMb = Math.round((params.telemetry.drives[0]?.freeBytes ?? 0) / (1024 * 1024));

  const warnings: string[] = [];
  let verdict: 'safe' | 'caution' | 'blocked_recommended' = 'safe';

  if (params.estimatedVramMb > effectiveVramLimit) {
    verdict = 'blocked_recommended';
    warnings.push(
      `Estimated VRAM (${params.estimatedVramMb} MB) exceeds safe GPU budget (${effectiveVramLimit} MB). Recommend CPU fallback or smaller quantized model.`
    );
  } else if (params.estimatedVramMb > effectiveVramLimit * 0.8) {
    verdict = 'caution';
    warnings.push(
      `High VRAM pressure (${params.estimatedVramMb} MB / ${effectiveVramLimit} MB). Close other GPU apps and serialize jobs.`
    );
  }

  if (params.estimatedRamMb > params.ramLimitMb) {
    verdict = verdict === 'blocked_recommended' ? 'blocked_recommended' : 'caution';
    warnings.push(
      `Estimated RAM (${params.estimatedRamMb} MB) exceeds configured workstation cap (${params.ramLimitMb} MB).`
    );
  } else if (params.estimatedRamMb > effectiveRamAvail && effectiveRamAvail > 0) {
    verdict = 'caution';
    warnings.push(
      `Estimated RAM (${params.estimatedRamMb} MB) is near currently free host RAM (${effectiveRamAvail} MB).`
    );
  }

  if (params.diskRequiredMb > 0 && primaryDriveFreeMb > 0 && params.diskRequiredMb > primaryDriveFreeMb) {
    verdict = 'blocked_recommended';
    warnings.push(
      `Insufficient free disk space (${primaryDriveFreeMb} MB free, ${params.diskRequiredMb} MB needed).`
    );
  }

  return {
    verdict,
    effectiveVramLimitMb: effectiveVramLimit,
    effectiveRamAvailMb: effectiveRamAvail,
    primaryDriveFreeMb,
    warnings,
  };
}
