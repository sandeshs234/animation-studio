export const TIMELINE_ZOOM_STEPS_PX = [8, 10, 12, 16, 20, 24, 30, 38, 46, 56] as const;
export const MIN_TIMELINE_FRAME_PX = 8;
export const DEFAULT_TIMELINE_FRAME_PX = 24;
export const MAX_TIMELINE_FRAME_PX = 56;

export interface TimelineVisibleWindow {
  startFrame: number;
  endFrame: number;
  startSec: number;
  endSec: number;
  visibleFrames: number;
}

export interface TimelineRulerTick {
  frame: number;
  label: string;
  isMajorSecond: boolean;
}

export function clampTimelineFramePx(px: number): number {
  if (!Number.isFinite(px)) return DEFAULT_TIMELINE_FRAME_PX;
  return Math.round(Math.max(MIN_TIMELINE_FRAME_PX, Math.min(MAX_TIMELINE_FRAME_PX, px)));
}

export function computeTimelineZoomPercent(framePx: number): number {
  return Math.round((clampTimelineFramePx(framePx) / DEFAULT_TIMELINE_FRAME_PX) * 100);
}

export function stepTimelineZoom(currentPx: number, direction: 'in' | 'out'): number {
  const clamped = clampTimelineFramePx(currentPx);
  if (direction === 'in') {
    const next = TIMELINE_ZOOM_STEPS_PX.find((step) => step > clamped);
    return next ?? MAX_TIMELINE_FRAME_PX;
  }
  const prev = [...TIMELINE_ZOOM_STEPS_PX].reverse().find((step) => step < clamped);
  return prev ?? MIN_TIMELINE_FRAME_PX;
}

export function computeFitTimelineFramePx(viewportWidthPx: number, totalFrames: number): number {
  const usableWidth = Math.max(120, Math.floor(viewportWidthPx) - 8);
  const count = Math.max(1, Math.floor(totalFrames));
  return clampTimelineFramePx(Math.floor(usableWidth / count));
}

export function computeScrollLeftForFrame(params: {
  frame: number;
  framePx: number;
  viewportWidthPx: number;
  totalFrames: number;
}): number {
  const framePx = clampTimelineFramePx(params.framePx);
  const totalWidth = Math.max(1, params.totalFrames) * framePx;
  const maxScroll = Math.max(0, totalWidth - Math.max(1, params.viewportWidthPx));
  if (maxScroll === 0) return 0;
  const targetCenter = (Math.max(0, params.frame) + 0.5) * framePx;
  const desiredLeft = targetCenter - params.viewportWidthPx / 2;
  return Math.round(Math.max(0, Math.min(maxScroll, desiredLeft)));
}

export function computeVisibleFrameWindow(params: {
  scrollLeftPx: number;
  viewportWidthPx: number;
  framePx: number;
  totalFrames: number;
  fps: number;
}): TimelineVisibleWindow {
  const framePx = clampTimelineFramePx(params.framePx);
  const totalFrames = Math.max(1, params.totalFrames);
  const fps = Math.max(1, params.fps);
  const viewportWidth = Math.max(framePx, params.viewportWidthPx);
  const scrollLeft = Math.max(0, params.scrollLeftPx);

  const startFrame = Math.max(0, Math.min(totalFrames - 1, Math.floor(scrollLeft / framePx)));
  const endFrame = Math.max(
    startFrame,
    Math.min(totalFrames - 1, Math.ceil((scrollLeft + viewportWidth) / framePx) - 1)
  );
  return {
    startFrame,
    endFrame,
    startSec: Number((startFrame / fps).toFixed(2)),
    endSec: Number(((endFrame + 1) / fps).toFixed(2)),
    visibleFrames: endFrame - startFrame + 1,
  };
}

export function formatTimelineTimecode(frame: number, fps: number): string {
  const safeFps = Math.max(1, fps);
  const sec = Math.max(0, frame) / safeFps;
  return `${sec.toFixed(2)}s`;
}

export function buildTimelineRulerTicks(params: {
  maxFrame: number;
  fps: number;
  framePx: number;
}): TimelineRulerTick[] {
  const maxFrame = Math.max(1, Math.round(params.maxFrame));
  const fps = Math.max(1, Math.round(params.fps));
  const framePx = clampTimelineFramePx(params.framePx);

  const minLabelSpacingPx = 44;
  const minFramesBetween = Math.max(1, Math.ceil(minLabelSpacingPx / framePx));
  const candidateSteps = Array.from(
    new Set([
      1,
      2,
      3,
      4,
      6,
      Math.max(1, Math.round(fps / 2)),
      fps,
      fps * 2,
      fps * 3,
      fps * 5,
      fps * 10,
    ])
  ).sort((a, b) => a - b);

  const step = candidateSteps.find((c) => c >= minFramesBetween) ?? fps * 10;

  const ticks: TimelineRulerTick[] = [];
  for (let frame = 0; frame <= maxFrame; frame += step) {
    const isMajorSecond = frame % fps === 0;
    const label = isMajorSecond
      ? `${(frame / fps).toFixed(frame % fps === 0 ? 0 : 1)}s`
      : `F${frame}`;
    ticks.push({ frame, label, isMajorSecond });
  }
  return ticks;
}
