import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Download,
  Eye,
  FlipHorizontal2,
  Footprints,
  Grid,
  Layers,
  Lock,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCcw,
  RotateCcw,
  Save,
  SkipBack,
  Sparkles,
  Trash2,
  Unlock,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  ANIMATION_TEMPLATE_LIBRARY,
  applyAutoSquashStretchToKeyframes,
  applyJointDrag,
  applyPredictiveArcsToKeyframes,
  autoPlantWalkCycle,
  clearAllPins,
  clearAllPoles,
  clonePose,
  DEFAULT_AUTO_SQUASH_STRETCH,
  DEFAULT_MOTION_PATH_CONFIG,
  DEFAULT_STICKMAN_CONFIG,
  dragPoleVector,
  enableAllPoles,
  enforceGroundCollision,
  extractIkFootPlantCurve,
  extractMotionPathArcs,
  extractOnionSkinGhosts,
  extractSquashStretchCurve,
  EASING_CURVE_OPTIONS,
  flipLimbBend,
  generateProPresetKeyframes,
  getDefaultSkeletonPose,
  isLocomotionPreset,
  JOINT_KEYS,
  LIMB_CHAINS,
  LIMB_END_EFFECTORS,
  pinFeetToFloor,
  resetMotionArcHandles,
  sampleEasingCurvePoints,
  sampleKeyframedPose,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  toggleLimbPin,
  toggleLimbPole,
  updateKeyframeMotionArcHandle,
} from '../lib/skeletonEngine';
import {
  buildTimelineRulerTicks,
  clampTimelineFramePx,
  computeFitTimelineFramePx,
  computeScrollLeftForFrame,
  computeTimelineZoomPercent,
  computeVisibleFrameWindow,
  DEFAULT_TIMELINE_FRAME_PX,
  formatTimelineTimecode,
  MAX_TIMELINE_FRAME_PX,
  MIN_TIMELINE_FRAME_PX,
  stepTimelineZoom,
} from '../lib/timelineZoom';
import {
  AnimationEasing,
  AnimationKeyframe,
  AnimationTemplateSpec,
  AutoSquashStretchConfig,
  CharacterRig,
  LimbEndEffector,
  MotionPathConfig,
  ProAnimationPresetId,
  SkeletonPose,
  StickmanStyleConfig,
  StudioProject,
  StudioScene,
} from '../types/workstation';
import { StickmanSvgFigure } from './StickmanSvgFigure';

interface AnimatorStageCanvasProps {
  character: CharacterRig;
  activeProject?: StudioProject | null;
  activeScene?: StudioScene | null;
  onSaveCharacter: (patch: Partial<CharacterRig>) => Promise<void>;
  onSaveSceneAnimation?: (
    projectId: string,
    sceneId: string,
    payload: {
      keyframes: AnimationKeyframe[];
      fps: 12 | 24;
      exposureHold: 1 | 2 | 3;
      onionSkin: { enabled: boolean; prevFrames: number; nextFrames: number };
      propAttachment: StickmanStyleConfig['weaponOrProp'];
      groundLock?: boolean;
      groundY?: number;
      autoSquashStretch?: AutoSquashStretchConfig;
      motionPathConfig?: MotionPathConfig;
    }
  ) => Promise<void>;
}

const ARC_LIMB_META: Record<
  LimbEndEffector,
  { label: string; shortLabel: string; color: string; strokeClass: string }
> = {
  handR: { label: 'R Wrist', shortLabel: 'R Wrist', color: '#F59E0B', strokeClass: 'text-amber-400' },
  handL: { label: 'L Wrist', shortLabel: 'L Wrist', color: '#38BDF8', strokeClass: 'text-sky-400' },
  footR: { label: 'R Ankle', shortLabel: 'R Ankle', color: '#F43F5E', strokeClass: 'text-rose-400' },
  footL: { label: 'L Ankle', shortLabel: 'L Ankle', color: '#10B981', strokeClass: 'text-emerald-400' },
};

type DraggableJointKey = (typeof JOINT_KEYS)[number] | 'scarfTip';

const JOINT_LABELS: Record<DraggableJointKey, string> = {
  head: 'Head',
  chest: 'Chest',
  hip: 'Hip / Root',
  shoulderL: 'L Shoulder',
  elbowL: 'L Elbow',
  handL: 'L Hand (IK)',
  shoulderR: 'R Shoulder',
  elbowR: 'R Elbow',
  handR: 'R Hand (IK)',
  kneeL: 'L Knee',
  footL: 'L Foot (IK)',
  kneeR: 'R Knee',
  footR: 'R Foot (IK)',
  scarfTip: 'Scarf / Cape Tip',
};

export const AnimatorStageCanvas: React.FC<AnimatorStageCanvasProps> = ({
  character,
  activeProject = null,
  activeScene = null,
  onSaveCharacter,
  onSaveSceneAnimation,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const timelineViewportRef = useRef<HTMLDivElement | null>(null);
  const [fps, setFps] = useState<12 | 24>(activeScene?.fps || 12);
  const [exposureHold, setExposureHold] = useState<1 | 2 | 3>(activeScene?.exposureHold || 2);
  const [onionEnabled, setOnionEnabled] = useState(activeScene?.onionSkin?.enabled ?? true);
  const [onionPrevFrames, setOnionPrevFrames] = useState<number>(
    activeScene?.onionSkin?.prevFrames ?? 2
  );
  const [onionNextFrames, setOnionNextFrames] = useState<number>(
    activeScene?.onionSkin?.nextFrames ?? 2
  );
  const [onionMode, setOnionMode] = useState<'keyframes' | 'frames'>('keyframes');
  const [showHandles, setShowHandles] = useState(true);
  const [showPoles, setShowPoles] = useState(true);
  const [showArcs, setShowArcs] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [useIk, setUseIk] = useState(true);
  const [groundLock, setGroundLock] = useState<boolean>(activeScene?.groundLock ?? true);
  const [groundY, setGroundY] = useState<number>(activeScene?.groundY ?? 174);
  const [autoSquashStretch, setAutoSquashStretch] = useState<AutoSquashStretchConfig>(
    () => activeScene?.autoSquashStretch || DEFAULT_AUTO_SQUASH_STRETCH
  );
  const [motionPathConfig, setMotionPathConfig] = useState<MotionPathConfig>(
    () => activeScene?.motionPathConfig || DEFAULT_MOTION_PATH_CONFIG
  );
  const [focusedArcLimb, setFocusedArcLimb] = useState<'all' | LimbEndEffector>('all');
  const [dragArcHandle, setDragArcHandle] = useState<{
    frame: number;
    limb: LimbEndEffector;
    side: 'out' | 'in';
  } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [timelineDurationSec, setTimelineDurationSec] = useState<number>(() =>
    Math.max(3, Math.min(30, Math.round(activeScene?.durationSec || 3)))
  );
  const [timelineFramePx, setTimelineFramePx] = useState<number>(DEFAULT_TIMELINE_FRAME_PX);
  const [timelineViewportWidth, setTimelineViewportWidth] = useState<number>(720);
  const [timelineScrollLeft, setTimelineScrollLeft] = useState<number>(0);
  const [dragJoint, setDragJoint] = useState<DraggableJointKey | null>(null);
  const [dragPole, setDragPole] = useState<LimbEndEffector | null>(null);
  const [selectedJoint, setSelectedJoint] = useState<DraggableJointKey>('handR');
  const [templateFilter, setTemplateFilter] = useState<'all' | 'walk' | 'run' | 'action'>('all');
  const [syncTemplateTiming, setSyncTemplateTiming] = useState(true);
  const [activePresetId, setActivePresetId] = useState<ProAnimationPresetId | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [stickCfg, setStickCfg] = useState<StickmanStyleConfig>(() => ({
    ...DEFAULT_STICKMAN_CONFIG,
    ...(character.stickmanConfig || {}),
    weaponOrProp: activeScene?.propAttachment || character.stickmanConfig?.weaponOrProp || 'none',
  }));

  const [keyframes, setKeyframes] = useState<AnimationKeyframe[]>(() => {
    if (activeScene?.keyframes && activeScene.keyframes.length > 0) {
      return activeScene.keyframes;
    }
    return generateProPresetKeyframes(
      character.species === 'stickman' ? 'stickman_combo' : 'dramatic_reveal_wave',
      character.defaultPose || getDefaultSkeletonPose(character.species)
    );
  });

  // Sync when user selects a different scene or character
  useEffect(() => {
    setStickCfg({
      ...DEFAULT_STICKMAN_CONFIG,
      ...(character.stickmanConfig || {}),
      weaponOrProp: activeScene?.propAttachment || character.stickmanConfig?.weaponOrProp || 'none',
    });
    if (activeScene?.keyframes && activeScene.keyframes.length > 0) {
      setKeyframes(activeScene.keyframes);
    } else {
      setKeyframes(
        generateProPresetKeyframes(
          character.species === 'stickman' ? 'stickman_combo' : 'dramatic_reveal_wave',
          character.defaultPose || getDefaultSkeletonPose(character.species)
        )
      );
    }
    if (activeScene?.fps) setFps(activeScene.fps);
    if (activeScene?.exposureHold) setExposureHold(activeScene.exposureHold);
    setOnionEnabled(activeScene?.onionSkin?.enabled ?? true);
    setOnionPrevFrames(activeScene?.onionSkin?.prevFrames ?? 2);
    setOnionNextFrames(activeScene?.onionSkin?.nextFrames ?? 2);
    setTimelineDurationSec(Math.max(3, Math.min(30, Math.round(activeScene?.durationSec || 3))));
    setGroundLock(activeScene?.groundLock ?? true);
    setGroundY(activeScene?.groundY ?? 174);
    setAutoSquashStretch(activeScene?.autoSquashStretch || DEFAULT_AUTO_SQUASH_STRETCH);
    setMotionPathConfig(activeScene?.motionPathConfig || DEFAULT_MOTION_PATH_CONFIG);
    setCurrentFrame(0);
    setPlaying(false);
  }, [character.id, activeScene?.id]);

  const maxFrame = useMemo(() => {
    const highestKey = keyframes.reduce((m, k) => Math.max(m, k.frame), 0);
    const minByDuration = Math.max(24, timelineDurationSec * fps - 1);
    return Math.max(minByDuration, highestKey + 4);
  }, [keyframes, fps, timelineDurationSec]);

  const totalFrames = maxFrame + 1;
  const totalTimelineWidthPx = totalFrames * timelineFramePx;

  useEffect(() => {
    const el = timelineViewportRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setTimelineViewportWidth(w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const visibleTimelineWindow = useMemo(
    () =>
      computeVisibleFrameWindow({
        scrollLeftPx: timelineScrollLeft,
        viewportWidthPx: timelineViewportWidth,
        framePx: timelineFramePx,
        totalFrames,
        fps,
      }),
    [timelineScrollLeft, timelineViewportWidth, timelineFramePx, totalFrames, fps]
  );

  const timelineRulerTicks = useMemo(
    () => buildTimelineRulerTicks({ maxFrame, fps, framePx: timelineFramePx }),
    [maxFrame, fps, timelineFramePx]
  );

  const centerTimelineOnFrame = (targetFrame: number, framePxOverride = timelineFramePx) => {
    const el = timelineViewportRef.current;
    if (!el) return;
    const viewW = el.clientWidth || timelineViewportWidth;
    const nextScroll = computeScrollLeftForFrame({
      frame: targetFrame,
      framePx: framePxOverride,
      viewportWidthPx: viewW,
      totalFrames,
    });
    el.scrollLeft = nextScroll;
    setTimelineScrollLeft(nextScroll);
  };

  const applyTimelineZoom = (nextPxRaw: number, anchorFrame = currentFrame) => {
    const nextPx = clampTimelineFramePx(nextPxRaw);
    setTimelineFramePx(nextPx);
    requestAnimationFrame(() => {
      centerTimelineOnFrame(anchorFrame, nextPx);
    });
  };

  useEffect(() => {
    if (!playing) return;
    const ms = Math.max(38, Math.round(1000 / fps));
    const id = setInterval(() => {
      setCurrentFrame((prev) => (prev + 1 > maxFrame ? 0 : prev + 1));
    }, ms);
    return () => clearInterval(id);
  }, [playing, fps, maxFrame]);

  const sampled = useMemo(
    () =>
      sampleKeyframedPose({
        keyframes,
        frameFloat: currentFrame,
        exposureHold,
        fallbackPose: character.defaultPose || getDefaultSkeletonPose(character.species),
        groundLock,
        groundY,
        autoSquashStretch,
      }),
    [keyframes, currentFrame, exposureHold, character.id, groundLock, groundY, autoSquashStretch]
  );

  const exactKeyframe = keyframes.find((k) => k.frame === currentFrame) || null;
  const sortedKeyframes = useMemo(() => [...keyframes].sort((a, b) => a.frame - b.frame), [keyframes]);
  const onionGhosts = useMemo(
    () =>
      extractOnionSkinGhosts({
        keyframes: sortedKeyframes,
        currentFrame,
        enabled: onionEnabled,
        prevFrames: onionPrevFrames,
        nextFrames: onionNextFrames,
        mode: onionMode,
        maxFrame,
        exposureHold,
        groundLock,
        groundY,
        autoSquashStretch,
      }),
    [
      sortedKeyframes,
      currentFrame,
      onionEnabled,
      onionPrevFrames,
      onionNextFrames,
      onionMode,
      maxFrame,
      exposureHold,
      groundLock,
      groundY,
      autoSquashStretch,
    ]
  );
  const ghostDirectionByFrame = useMemo(() => {
    const map = new Map<number, 'prev' | 'next'>();
    for (const g of onionGhosts) map.set(g.frame, g.direction);
    return map;
  }, [onionGhosts]);

  const commitPoseAtCurrentFrame = (
    nextPose: SkeletonPose,
    extraPatch?: Partial<Omit<AnimationKeyframe, 'frame' | 'pose'>>
  ) => {
    setKeyframes((prev) => {
      const idx = prev.findIndex((k) => k.frame === currentFrame);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          ...extraPatch,
          pose: clonePose(nextPose),
        };
        return next;
      }
      const created: AnimationKeyframe = {
        frame: currentFrame,
        pose: clonePose(nextPose),
        easing: extraPatch?.easing || sampled.activeKeyframe?.easing || 'ease_in_out',
        smear: extraPatch?.smear ?? false,
        impactBurst: extraPatch?.impactBurst ?? false,
        cameraShake: extraPatch?.cameraShake ?? 0,
        note: extraPatch?.note || `Key F${currentFrame}`,
      };
      return [...prev, created].sort((a, b) => a.frame - b.frame);
    });
  };

  const clientPointToStage = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 200, y: 112 };
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * STAGE_WIDTH;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * STAGE_HEIGHT;
    return { x, y };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragArcHandle) {
      const pt = clientPointToStage(e.clientX, e.clientY);
      setKeyframes((prev) =>
        updateKeyframeMotionArcHandle(prev, dragArcHandle.frame, dragArcHandle.limb, dragArcHandle.side, pt, {
          groundLock,
          groundY,
        })
      );
      return;
    }
    if (dragPole) {
      const pt = clientPointToStage(e.clientX, e.clientY);
      const rawUpdated = dragPoleVector(sampled.pose, dragPole, pt);
      const updated = groundLock ? enforceGroundCollision(rawUpdated, groundY, 0, sampled.pose) : rawUpdated;
      commitPoseAtCurrentFrame(updated);
      return;
    }
    if (!dragJoint) return;
    const pt = clientPointToStage(e.clientX, e.clientY);
    const updated = applyJointDrag(sampled.pose, dragJoint, pt, useIk, { groundLock, groundY });
    commitPoseAtCurrentFrame(updated);
  };

  const handlePointerUp = () => {
    if (dragJoint) setDragJoint(null);
    if (dragPole) setDragPole(null);
    if (dragArcHandle) setDragArcHandle(null);
  };

  const handleAutoPlantWalk = () => {
    setPlaying(false);
    setGroundLock(true);
    setKeyframes((prev) => autoPlantWalkCycle(prev, groundY));
    setNotice(`Auto-planted stance feet & locked ground collision at y=${groundY}px across ${keyframes.length} keyframes.`);
  };

  const footPlantCurve = useMemo(
    () => extractIkFootPlantCurve(keyframes, groundY),
    [keyframes, groundY]
  );

  const squashStretchCurve = useMemo(
    () => extractSquashStretchCurve(keyframes, autoSquashStretch, groundY),
    [keyframes, autoSquashStretch, groundY]
  );

  const motionPathArcs = useMemo(
    () =>
      extractMotionPathArcs(keyframes, {
        curvature: motionPathConfig.predictiveCurvature,
        groundLock,
        groundY,
        exposureHold: 1,
      }),
    [keyframes, motionPathConfig.predictiveCurvature, groundLock, groundY]
  );

  const handleAutoSmoothArcs = () => {
    setPlaying(false);
    const targets: LimbEndEffector[] =
      focusedArcLimb === 'all' ? LIMB_END_EFFECTORS : [focusedArcLimb];
    setKeyframes((prev) =>
      applyPredictiveArcsToKeyframes(
        prev,
        targets,
        motionPathConfig.predictiveCurvature,
        groundY,
        groundLock
      )
    );
    setNotice(
      focusedArcLimb === 'all'
        ? `Baked predictive Catmull-Rom Bezier arc handles onto all wrist & ankle keyframes.`
        : `Baked predictive Bezier arc handles onto ${ARC_LIMB_META[focusedArcLimb].label} keyframes.`
    );
  };

  const handleResetArcHandles = () => {
    setPlaying(false);
    setKeyframes((prev) =>
      resetMotionArcHandles(prev, focusedArcLimb === 'all' ? undefined : focusedArcLimb)
    );
    setNotice(
      focusedArcLimb === 'all'
        ? `Reset all custom wrist & ankle tangent handles back to live predictive spacing arcs.`
        : `Reset ${ARC_LIMB_META[focusedArcLimb].label} tangent handles back to predictive arcs.`
    );
  };

  const handleBakeSquashStretch = () => {
    setPlaying(false);
    setKeyframes((prev) => applyAutoSquashStretchToKeyframes(prev, autoSquashStretch, groundY));
    setNotice(
      `Baked jump velocity & impact squash-stretch curve (${autoSquashStretch.intensity.toFixed(2)}x) onto ${keyframes.length} keyframes.`
    );
  };

  const templateCurvePreviews = useMemo(() => {
    const map = new Map<
      ProAnimationPresetId,
      {
        curve: ReturnType<typeof extractIkFootPlantCurve>;
        plantedLCount: number;
        plantedRCount: number;
        flightCount: number;
      }
    >();
    ANIMATION_TEMPLATE_LIBRARY.forEach((tpl) => {
      if (!tpl.locomotionIkCurve) return;
      const keys = generateProPresetKeyframes(tpl.id, undefined, 174);
      const curve = extractIkFootPlantCurve(keys, 174);
      const plantedLCount = curve.filter((pt) => pt.footLPlanted).length;
      const plantedRCount = curve.filter((pt) => pt.footRPlanted).length;
      const flightCount = curve.filter((pt) => !pt.footLPlanted && !pt.footRPlanted && pt.footLLiftPx > 2 && pt.footRLiftPx > 2).length;
      map.set(tpl.id, { curve, plantedLCount, plantedRCount, flightCount });
    });
    return map;
  }, []);

  const filteredTemplates = useMemo(
    () =>
      ANIMATION_TEMPLATE_LIBRARY.filter((t) => templateFilter === 'all' || t.category === templateFilter),
    [templateFilter]
  );

  const handleApplyPreset = async (presetId: ProAnimationPresetId, autoPlay = false) => {
    setPlaying(false);
    const tpl = ANIMATION_TEMPLATE_LIBRARY.find((t) => t.id === presetId);
    const isLoco = isLocomotionPreset(presetId);
    if (isLoco) {
      setGroundLock(true);
    }
    if (syncTemplateTiming && tpl) {
      setFps(tpl.recommendedFps);
      setExposureHold(tpl.recommendedHold);
    }
    setActivePresetId(presetId);
    try {
      const res = await apiRequest<{ keyframes: AnimationKeyframe[] }>('/api/animation/pose-sequence', {
        method: 'POST',
        body: JSON.stringify({
          rigId: character.id,
          preset: presetId,
          groundY,
        }),
      });
      const loaded = isLoco ? autoPlantWalkCycle(res.keyframes, groundY) : res.keyframes;
      setKeyframes(loaded);
      setCurrentFrame(0);
      if (autoPlay) setPlaying(true);
      setNotice(
        `Loaded "${tpl?.label || presetId.replace(/_/g, ' ')}" template (${loaded.length} keyframes${
          isLoco ? ` · IK foot plant curve locked at y=${groundY}px` : ''
        }).`
      );
    } catch {
      const local = generateProPresetKeyframes(presetId, sampled.pose, groundY);
      const loaded = isLoco ? autoPlantWalkCycle(local, groundY) : local;
      setKeyframes(loaded);
      setCurrentFrame(0);
      if (autoPlay) setPlaying(true);
    }
  };

  const handleMirrorPose = () => {
    const p = clonePose(sampled.pose);
    const mirrorX = (pt: { x: number; y: number }) => ({
      x: Number((STAGE_WIDTH - pt.x).toFixed(1)),
      y: pt.y,
    });
    const flipSign = (s?: 1 | -1): 1 | -1 | undefined => (s === 1 ? -1 : s === -1 ? 1 : undefined);
    const mirrored: SkeletonPose = {
      head: mirrorX(p.head),
      chest: mirrorX(p.chest),
      hip: mirrorX(p.hip),
      shoulderL: mirrorX(p.shoulderR),
      elbowL: mirrorX(p.elbowR),
      handL: mirrorX(p.handR),
      shoulderR: mirrorX(p.shoulderL),
      elbowR: mirrorX(p.elbowL),
      handR: mirrorX(p.handL),
      kneeL: mirrorX(p.kneeR),
      footL: mirrorX(p.footR),
      kneeR: mirrorX(p.kneeL),
      footR: mirrorX(p.footL),
      scarfTip: p.scarfTip ? mirrorX(p.scarfTip) : undefined,
      squashX: p.squashX,
      stretchY: p.stretchY,
      propAngle: -(p.propAngle ?? 0),
      ikPins: p.ikPins
        ? {
            handL: p.ikPins.handR ? mirrorX(p.ikPins.handR) : null,
            handR: p.ikPins.handL ? mirrorX(p.ikPins.handL) : null,
            footL: p.ikPins.footR ? mirrorX(p.ikPins.footR) : null,
            footR: p.ikPins.footL ? mirrorX(p.ikPins.footL) : null,
            bendFlip: {
              handL: flipSign(p.ikPins.bendFlip?.handR) ?? LIMB_CHAINS.handL.defaultBend,
              handR: flipSign(p.ikPins.bendFlip?.handL) ?? LIMB_CHAINS.handR.defaultBend,
              footL: flipSign(p.ikPins.bendFlip?.footR) ?? LIMB_CHAINS.footL.defaultBend,
              footR: flipSign(p.ikPins.bendFlip?.footL) ?? LIMB_CHAINS.footR.defaultBend,
            },
            poleTargets: p.ikPins.poleTargets
              ? {
                  handL: p.ikPins.poleTargets.handR ? mirrorX(p.ikPins.poleTargets.handR) : null,
                  handR: p.ikPins.poleTargets.handL ? mirrorX(p.ikPins.poleTargets.handL) : null,
                  footL: p.ikPins.poleTargets.footR ? mirrorX(p.ikPins.poleTargets.footR) : null,
                  footR: p.ikPins.poleTargets.footL ? mirrorX(p.ikPins.poleTargets.footL) : null,
                }
              : undefined,
          }
        : undefined,
    };
    commitPoseAtCurrentFrame(mirrored);
    setNotice(`Mirrored pose horizontally at Frame ${currentFrame}.`);
  };

  const handleDeleteKeyframe = () => {
    if (!exactKeyframe || keyframes.length <= 1) return;
    setKeyframes((prev) => prev.filter((k) => k.frame !== currentFrame));
    setNotice(`Removed keyframe at Frame ${currentFrame}.`);
  };

  const handleSaveRigAndTimeline = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await onSaveCharacter({
        ...character,
        rigStyle: character.species === 'stickman' ? 'stickman_pro' : character.rigStyle || 'stickman_pro',
        stickmanConfig: stickCfg,
        defaultPose: sampled.pose,
      });

      if (activeProject && activeScene && onSaveSceneAnimation) {
        await onSaveSceneAnimation(activeProject.id, activeScene.id, {
          keyframes,
          fps,
          exposureHold,
          onionSkin: {
            enabled: onionEnabled,
            prevFrames: onionPrevFrames,
            nextFrames: onionNextFrames,
          },
          propAttachment: stickCfg.weaponOrProp || 'none',
          groundLock,
          groundY,
          autoSquashStretch,
          motionPathConfig,
        });
        setNotice(
          `Saved Stickman style, current rig pose, and ${keyframes.length} animation keyframes to Scene ${activeScene.index}.`
        );
      } else {
        setNotice(`Saved Stickman Pro style & default pose for ${character.name} to SQLite.`);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to save animation data');
    } finally {
      setSaving(false);
    }
  };

  const handleExportPoseSheetSvg = () => {
    const framesToExport = sortedKeyframes.slice(0, 6);
    const cols = Math.min(3, Math.max(1, framesToExport.length));
    const rows = Math.ceil(framesToExport.length / cols);
    const w = cols * 400;
    const h = rows * 225;
    const cfg = stickCfg;
    const cells = framesToExport
      .map((kf, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const segs = [
          ['hip', 'chest'],
          ['chest', 'head'],
          ['chest', 'shoulderL'],
          ['shoulderL', 'elbowL'],
          ['elbowL', 'handL'],
          ['chest', 'shoulderR'],
          ['shoulderR', 'elbowR'],
          ['elbowR', 'handR'],
          ['hip', 'kneeL'],
          ['kneeL', 'footL'],
          ['hip', 'kneeR'],
          ['kneeR', 'footR'],
        ] as const;
        const lines = segs
          .map(([a, b]) => {
            const p1 = kf.pose[a];
            const p2 = kf.pose[b];
            return `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${character.palette.primary}" stroke-width="${cfg.limbWidth}" stroke-linecap="round"/>`;
          })
          .join('');
        return `<g transform="translate(${col * 400}, ${row * 225})">
          <rect width="400" height="225" fill="#0F172A" stroke="#334155"/>
          <text x="14" y="24" fill="#94A3B8" font-size="12" font-family="monospace">F${kf.frame} · ${kf.note || kf.easing}</text>
          ${lines}
          <circle cx="${kf.pose.head.x}" cy="${kf.pose.head.y}" r="${cfg.headRadius}" fill="${character.palette.primary}"/>
        </g>`;
      })
      .join('\n');

    const svgDoc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${cells}</svg>`;
    const blob = new Blob([svgDoc], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${character.name.replace(/[^a-zA-Z0-9_-]/g, '_')}-pose-sheet.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const headArcPoints = sortedKeyframes.map((k) => `${k.pose.head.x},${k.pose.head.y}`).join(' ');

  const previewChar: CharacterRig = {
    ...character,
    stickmanConfig: stickCfg,
  };

  const shakeOffsetX = playing && sampled.cameraShake ? Math.sin(currentFrame * 6.7) * sampled.cameraShake : 0;
  const shakeOffsetY = playing && sampled.cameraShake ? Math.cos(currentFrame * 8.1) * sampled.cameraShake * 0.6 : 0;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-4 space-y-4">
      {/* Studio Stage Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Zap className="w-4 h-4 ws-accent-text" />
            2D &amp; Stickman Pro Keyframe Animator Stage
          </h3>
          <p className="text-[11px] text-slate-500">
            Drag limbs on stage with 2-Bone IK or Direct Pivot FK · Onion skinning, 1s/2s/3s timing, squash &amp; stretch, and FFmpeg MP4 baking
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setUseIk((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border whitespace-nowrap ${
              useIk ? 'ws-accent-bg text-slate-950 font-semibold border-transparent' : 'border-slate-300 dark:border-slate-700'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" /> {useIk ? '2-Bone IK: On' : 'FK Direct'}
          </button>
          <button
            type="button"
            onClick={() => setOnionEnabled((v) => !v)}
            aria-pressed={onionEnabled}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border whitespace-nowrap ${
              onionEnabled ? 'border-rose-500/50 bg-rose-500/10 text-rose-400 font-medium' : 'border-slate-300 dark:border-slate-700'
            }`}
            title="Toggle Onion Skin transparent ghost poses for preceding and succeeding frames"
          >
            <Layers className="w-3.5 h-3.5" />
            {onionEnabled ? `Onion Skin (${onionPrevFrames}/${onionNextFrames})` : 'Onion Skin: Off'}
          </button>
          <button
            type="button"
            onClick={() => setShowArcs((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border whitespace-nowrap ${
              showArcs ? 'border-cyan-500/40 text-cyan-400' : 'border-slate-300 dark:border-slate-700'
            }`}
          >
            Arcs
          </button>
          <button
            type="button"
            onClick={() => setShowHandles((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border whitespace-nowrap ${
              showHandles ? 'border-amber-500/40 text-amber-400' : 'border-slate-300 dark:border-slate-700'
            }`}
          >
            <Eye className="w-3.5 h-3.5" /> Pivots
          </button>
          <button
            type="button"
            onClick={() => setShowPoles((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border whitespace-nowrap ${
              showPoles ? 'border-amber-500/40 text-amber-300' : 'border-slate-300 dark:border-slate-700'
            }`}
            title="Toggle IK Pole Vector Handles"
          >
            <Compass className="w-3.5 h-3.5" /> Poles
          </button>
          <button
            type="button"
            onClick={() => setGroundLock((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border whitespace-nowrap ${
              groundLock ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300 font-medium' : 'border-slate-300 dark:border-slate-700'
            }`}
            title="Prevent feet from sinking below the ground collision plane"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" /> {groundLock ? 'Ground Lock' : 'Free Y'}
          </button>
          <button
            type="button"
            onClick={() => setAutoSquashStretch((cfg) => ({ ...cfg, enabled: !cfg.enabled }))}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border whitespace-nowrap ${
              autoSquashStretch.enabled
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-300 font-medium'
                : 'border-slate-300 dark:border-slate-700'
            }`}
            title="Automatic velocity & impact squash-stretch deformation curves for torso and limbs"
          >
            <Zap className="w-3.5 h-3.5" /> {autoSquashStretch.enabled ? 'Auto S&S: On' : 'Auto S&S: Off'}
          </button>
          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
            title="Rule of Thirds & Floor Guide"
          >
            <Grid className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportPoseSheetSvg}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Pose Sheet SVG
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveRigAndTimeline()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ws-accent-bg text-slate-950 font-semibold whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : activeScene ? `Save to Scene ${activeScene.index}` : 'Save Rig & Pose'}
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-400">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Interactive Canvas + Dope Sheet */}
        <div className="xl:col-span-8 space-y-3">
          <div className="relative rounded-xl overflow-hidden border border-slate-700/80 bg-[#0B1220] select-none">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}`}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="w-full aspect-video touch-none cursor-crosshair block"
            >
              {/* Clean Animator Stage Backdrop */}
              <defs>
                <linearGradient id="stageSkyGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0F172A" />
                  <stop offset="100%" stopColor="#1E293B" />
                </linearGradient>
              </defs>
              <rect width={STAGE_WIDTH} height={STAGE_HEIGHT} fill="url(#stageSkyGrad)" />

              {/* Horizon & Floor Collision Plane */}
              <rect x="0" y={groundY} width={STAGE_WIDTH} height={Math.max(10, STAGE_HEIGHT - groundY)} fill="#132238" />
              <line
                x1="0"
                y1={groundY}
                x2={STAGE_WIDTH}
                y2={groundY}
                stroke={groundLock ? '#10B981' : '#334155'}
                strokeWidth={groundLock ? '1.8' : '1.5'}
                strokeDasharray={groundLock ? undefined : '4 3'}
              />

              {/* Rule of Thirds & Action Safe Overlay */}
              {showGrid && (
                <g opacity="0.22" stroke="#94A3B8" strokeWidth="0.6" strokeDasharray="3 3">
                  <line x1={STAGE_WIDTH / 3} y1="0" x2={STAGE_WIDTH / 3} y2={STAGE_HEIGHT} />
                  <line x1={(STAGE_WIDTH * 2) / 3} y1="0" x2={(STAGE_WIDTH * 2) / 3} y2={STAGE_HEIGHT} />
                  <line x1="0" y1={STAGE_HEIGHT / 3} x2={STAGE_WIDTH} y2={STAGE_HEIGHT / 3} />
                  <line x1="0" y1={(STAGE_HEIGHT * 2) / 3} x2={STAGE_WIDTH} y2={(STAGE_HEIGHT * 2) / 3} />
                  <rect x="20" y="12" width={STAGE_WIDTH - 40} height={STAGE_HEIGHT - 24} fill="none" />
                </g>
              )}

              {/* Predictive Cubic Bezier Motion Path Arcs, Spacing Beads & Tangent Handles (Wrists & Ankles) */}
              {showArcs && sortedKeyframes.length > 1 && (
                <g>
                  <polyline
                    fill="none"
                    stroke="#22D3EE"
                    strokeWidth="0.8"
                    strokeDasharray="2 3"
                    opacity="0.28"
                    points={headArcPoints}
                    className="pointer-events-none"
                  />
                  {LIMB_END_EFFECTORS.filter((limb) => {
                    if (focusedArcLimb !== 'all') return limb === focusedArcLimb;
                    const isWrist = limb === 'handL' || limb === 'handR';
                    return isWrist ? motionPathConfig.showWrists : motionPathConfig.showAnkles;
                  }).map((limb) => {
                    const meta = ARC_LIMB_META[limb];
                    const segments = motionPathArcs.segmentsByLimb[limb];
                    const ticks = motionPathArcs.ticksByLimb[limb];
                    const isSelectedLimb =
                      focusedArcLimb === limb ||
                      (focusedArcLimb === 'all' &&
                        (selectedJoint === limb ||
                          (selectedJoint !== 'handL' &&
                            selectedJoint !== 'handR' &&
                            selectedJoint !== 'footL' &&
                            selectedJoint !== 'footR' &&
                            limb === 'handR')));

                    return (
                      <g key={`motion-arc-${limb}`}>
                        {/* Curved Bezier Segments */}
                        {segments.map((seg) => {
                          const isNearPlayhead =
                            currentFrame >= seg.fromFrame && currentFrame <= seg.toFrame;
                          const segActive = focusedArcLimb === limb || (isSelectedLimb && isNearPlayhead);
                          const pathD = `M ${seg.p0.x} ${seg.p0.y} C ${seg.c1.x} ${seg.c1.y}, ${seg.c2.x} ${seg.c2.y}, ${seg.p3.x} ${seg.p3.y}`;
                          return (
                            <g key={`seg-${limb}-${seg.fromFrame}-${seg.toFrame}`}>
                              <path
                                d={pathD}
                                fill="none"
                                stroke={meta.color}
                                strokeWidth={segActive ? 1.7 : 1.15}
                                strokeOpacity={segActive ? 0.88 : 0.42}
                                strokeDasharray={seg.hasCustomHandles ? undefined : '4 2.5'}
                                className="pointer-events-none"
                              />
                              {/* Draggable Tangent Handles (c1 Outgoing, c2 Incoming) */}
                              {segActive && !seg.isPlantedFloorSpan && (
                                <g>
                                  <line
                                    x1={seg.p0.x}
                                    y1={seg.p0.y}
                                    x2={seg.c1.x}
                                    y2={seg.c1.y}
                                    stroke={meta.color}
                                    strokeWidth="0.9"
                                    strokeOpacity="0.7"
                                    className="pointer-events-none"
                                  />
                                  <line
                                    x1={seg.p3.x}
                                    y1={seg.p3.y}
                                    x2={seg.c2.x}
                                    y2={seg.c2.y}
                                    stroke={meta.color}
                                    strokeWidth="0.9"
                                    strokeOpacity="0.7"
                                    className="pointer-events-none"
                                  />
                                  {/* Outgoing Handle at F_from */}
                                  <g
                                    onPointerDown={(ev) => {
                                      ev.stopPropagation();
                                      setPlaying(false);
                                      setSelectedJoint(limb);
                                      setDragArcHandle({ frame: seg.fromFrame, limb, side: 'out' });
                                    }}
                                    onContextMenu={(ev) => {
                                      ev.preventDefault();
                                      ev.stopPropagation();
                                      setPlaying(false);
                                      setKeyframes((prev) =>
                                        updateKeyframeMotionArcHandle(prev, seg.fromFrame, limb, 'out', null)
                                      );
                                    }}
                                    className="cursor-grab active:cursor-grabbing"
                                  >
                                    <title>{`${meta.label} F${seg.fromFrame} Outgoing Tangent Handle (drag to curve arc, right-click to reset)`}</title>
                                    <circle cx={seg.c1.x} cy={seg.c1.y} r="7.5" fill="transparent" />
                                    <circle
                                      cx={seg.c1.x}
                                      cy={seg.c1.y}
                                      r={
                                        dragArcHandle?.frame === seg.fromFrame &&
                                        dragArcHandle.limb === limb &&
                                        dragArcHandle.side === 'out'
                                          ? 4.2
                                          : 3.3
                                      }
                                      fill={meta.color}
                                      stroke="#0F172A"
                                      strokeWidth="1.1"
                                    />
                                  </g>
                                  {/* Incoming Handle at F_to */}
                                  <g
                                    onPointerDown={(ev) => {
                                      ev.stopPropagation();
                                      setPlaying(false);
                                      setSelectedJoint(limb);
                                      setDragArcHandle({ frame: seg.toFrame, limb, side: 'in' });
                                    }}
                                    onContextMenu={(ev) => {
                                      ev.preventDefault();
                                      ev.stopPropagation();
                                      setPlaying(false);
                                      setKeyframes((prev) =>
                                        updateKeyframeMotionArcHandle(prev, seg.toFrame, limb, 'in', null)
                                      );
                                    }}
                                    className="cursor-grab active:cursor-grabbing"
                                  >
                                    <title>{`${meta.label} F${seg.toFrame} Incoming Tangent Handle (drag to curve spacing, right-click to reset)`}</title>
                                    <circle cx={seg.c2.x} cy={seg.c2.y} r="7.5" fill="transparent" />
                                    <rect
                                      x={seg.c2.x - 3}
                                      y={seg.c2.y - 3}
                                      width="6"
                                      height="6"
                                      rx="1.2"
                                      fill="#0B1220"
                                      stroke={meta.color}
                                      strokeWidth="1.5"
                                    />
                                  </g>
                                </g>
                              )}
                            </g>
                          );
                        })}

                        {/* Spacing Tick Beads along Motion Path */}
                        {motionPathConfig.showSpacingTicks &&
                          ticks.map((tick) => {
                            const isCurrent = tick.frame === currentFrame;
                            return (
                              <circle
                                key={`tick-${limb}-${tick.frame}`}
                                cx={tick.x}
                                cy={tick.y}
                                r={tick.isKeyframe ? (isSelectedLimb ? 3.2 : 2.3) : isCurrent ? 2.4 : 1.4}
                                fill={tick.isKeyframe ? meta.color : '#0F172A'}
                                stroke={meta.color}
                                strokeWidth={tick.isKeyframe ? 1.1 : 0.9}
                                fillOpacity={isSelectedLimb || tick.isKeyframe ? 0.9 : 0.45}
                                strokeOpacity={isSelectedLimb ? 0.92 : 0.48}
                                className="cursor-pointer"
                                onPointerDown={(ev) => {
                                  ev.stopPropagation();
                                  setPlaying(false);
                                  setSelectedJoint(limb);
                                  setCurrentFrame(tick.frame);
                                }}
                              >
                                <title>{`${meta.label} F${tick.frame}${tick.isKeyframe ? ' (Key)' : ''} · Spacing ${tick.speedPx.toFixed(1)} px/f`}</title>
                              </circle>
                            );
                          })}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Onion Skin: Multi-Frame Preceding (Rose) & Succeeding (Cyan) Transparent Ghost Poses */}
              {onionEnabled &&
                onionGhosts.map((ghost) => (
                  <StickmanSvgFigure
                    key={`onion-${ghost.direction}-${ghost.frame}`}
                    pose={ghost.pose}
                    character={previewChar}
                    opacity={ghost.opacity}
                    tintColor={ghost.tintColor}
                  />
                ))}

              {/* Active Pose Figure */}
              <g transform={`translate(${shakeOffsetX}, ${shakeOffsetY})`}>
                <StickmanSvgFigure
                  pose={sampled.pose}
                  character={previewChar}
                  smear={sampled.smear}
                  impactBurst={sampled.impactBurst}
                />
              </g>

              {/* Ground Contact Plant Indicators */}
              {groundLock &&
                (['footL', 'footR'] as const).map((foot) => {
                  const pt = sampled.pose[foot];
                  if (Math.abs(pt.y - groundY) > 1.8) return null;
                  return (
                    <g key={`ground-contact-${foot}`} className="pointer-events-none">
                      <line
                        x1={pt.x - 10}
                        y1={groundY}
                        x2={pt.x + 10}
                        y2={groundY}
                        stroke="#34D399"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                      />
                    </g>
                  );
                })}

              {/* IK Pin Target Anchors & Reach Lines */}
              {(['handL', 'handR', 'footL', 'footR'] as LimbEndEffector[]).map((limb) => {
                const pin = sampled.pose.ikPins?.[limb];
                if (!pin) return null;
                const solvedPt = sampled.pose[limb];
                const gap = Math.hypot(pin.x - solvedPt.x, pin.y - solvedPt.y);
                return (
                  <g key={`ik-pin-${limb}`} className="pointer-events-none">
                    {gap > 1.5 && (
                      <line
                        x1={solvedPt.x}
                        y1={solvedPt.y}
                        x2={pin.x}
                        y2={pin.y}
                        stroke="#10B981"
                        strokeWidth="1"
                        strokeDasharray="2.5 2"
                        opacity="0.8"
                      />
                    )}
                    <circle
                      cx={pin.x}
                      cy={pin.y}
                      r="9.5"
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="1.3"
                      strokeDasharray="2.5 1.5"
                    />
                    <line x1={pin.x - 11.5} y1={pin.y} x2={pin.x - 7} y2={pin.y} stroke="#34D399" strokeWidth="1" />
                    <line x1={pin.x + 7} y1={pin.y} x2={pin.x + 11.5} y2={pin.y} stroke="#34D399" strokeWidth="1" />
                    <line x1={pin.x} y1={pin.y - 11.5} x2={pin.x} y2={pin.y - 7} stroke="#34D399" strokeWidth="1" />
                    <line x1={pin.x} y1={pin.y + 7} x2={pin.x} y2={pin.y + 11.5} stroke="#34D399" strokeWidth="1" />
                  </g>
                );
              })}

              {/* IK Pole Vector Handles (Elbow / Knee Bend Direction Control) */}
              {showPoles &&
                (['handL', 'handR', 'footL', 'footR'] as LimbEndEffector[]).map((limb) => {
                  const pole = sampled.pose.ikPins?.poleTargets?.[limb];
                  if (!pole) return null;
                  const midPt = sampled.pose[LIMB_CHAINS[limb].mid];
                  const isActiveDrag = dragPole === limb;
                  return (
                    <g key={`ik-pole-${limb}`}>
                      <line
                        x1={midPt.x}
                        y1={midPt.y}
                        x2={pole.x}
                        y2={pole.y}
                        stroke="#F59E0B"
                        strokeWidth="1.1"
                        strokeDasharray="3 2"
                        opacity="0.85"
                        className="pointer-events-none"
                      />
                      <g
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          setPlaying(false);
                          setSelectedJoint(LIMB_CHAINS[limb].mid);
                          setDragPole(limb);
                        }}
                        onContextMenu={(ev) => {
                          ev.preventDefault();
                          ev.stopPropagation();
                          setPlaying(false);
                          commitPoseAtCurrentFrame(toggleLimbPole(sampled.pose, limb));
                        }}
                        className="cursor-grab active:cursor-grabbing"
                      >
                        <title>{`${LIMB_CHAINS[limb].poleLabel} (drag to aim elbow/knee, right-click to remove)`}</title>
                        <circle cx={pole.x} cy={pole.y} r="9" fill="transparent" />
                        <polygon
                          points={`${pole.x},${pole.y - 6.5} ${pole.x + 6.5},${pole.y} ${pole.x},${pole.y + 6.5} ${pole.x - 6.5},${pole.y}`}
                          fill={isActiveDrag ? '#FDE047' : '#F59E0B'}
                          fillOpacity="0.92"
                          stroke="#0F172A"
                          strokeWidth="1.2"
                        />
                      </g>
                    </g>
                  );
                })}

              {/* Draggable Pivot & IK Joint Handles */}
              {showHandles && (
                <g>
                  {([...JOINT_KEYS, 'scarfTip'] as DraggableJointKey[]).map((key) => {
                    const pt = key === 'scarfTip' ? sampled.pose.scarfTip : sampled.pose[key];
                    if (!pt) return null;
                    const isEndEffector = key === 'handL' || key === 'handR' || key === 'footL' || key === 'footR' || key === 'hip';
                    const isLimbEffector = key === 'handL' || key === 'handR' || key === 'footL' || key === 'footR';
                    const isPinned = isLimbEffector ? Boolean(sampled.pose.ikPins?.[key]) : false;
                    const isSelected = selectedJoint === key;
                    return (
                      <g
                        key={key}
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          setPlaying(false);
                          setSelectedJoint(key);
                          if (ev.shiftKey && isLimbEffector) {
                            ev.preventDefault();
                            commitPoseAtCurrentFrame(toggleLimbPin(sampled.pose, key));
                            return;
                          }
                          setDragJoint(key);
                        }}
                        onContextMenu={(ev) => {
                          if (!isLimbEffector) return;
                          ev.preventDefault();
                          ev.stopPropagation();
                          setPlaying(false);
                          setSelectedJoint(key);
                          commitPoseAtCurrentFrame(toggleLimbPin(sampled.pose, key));
                        }}
                        className="cursor-grab active:cursor-grabbing"
                      >
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isEndEffector ? 6.5 : 4.2}
                          fill={isSelected ? '#FDE047' : isPinned ? '#10B981' : isEndEffector ? '#06B6D4' : '#F97316'}
                          fillOpacity={isSelected || isPinned ? 0.95 : 0.72}
                          stroke={isPinned ? '#ECFDF5' : '#0F172A'}
                          strokeWidth="1.2"
                        />
                      </g>
                    );
                  })}
                </g>
              )}
            </svg>

            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#090E1A] border-t border-slate-800 text-[11px] font-mono tabular-nums text-slate-300">
              <span>
                Frame {currentFrame} / {maxFrame} · {fps} fps · On {exposureHold}s
              </span>
              <span>
                Selected Joint: <strong className="text-amber-300">{JOINT_LABELS[selectedJoint]}</strong>
                {sampled.activeKeyframe?.note
                  ? ` · ${sampled.activeKeyframe.note}`
                  : ' · Drag amber diamonds to aim elbow/knee poles'}
              </span>
            </div>
          </div>

          {/* Flipbook Transport & Timing Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => { setPlaying(false); setCurrentFrame(0); }} className="p-1.5 rounded border border-slate-300 dark:border-slate-700" title="First Frame">
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => { setPlaying(false); setCurrentFrame((f) => Math.max(0, f - 1)); }} className="p-1.5 rounded border border-slate-300 dark:border-slate-700" title="Prev Frame">
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold ws-accent-bg text-slate-950 whitespace-nowrap"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause' : 'Play Loop'}
              </button>
              <button type="button" onClick={() => { setPlaying(false); setCurrentFrame((f) => Math.min(maxFrame, f + 1)); }} className="p-1.5 rounded border border-slate-300 dark:border-slate-700" title="Next Frame">
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={handleMirrorPose} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 whitespace-nowrap" title="Mirror Pose Left/Right">
                <FlipHorizontal2 className="w-3.5 h-3.5" /> Mirror
              </button>
              <button
                type="button"
                onClick={() => commitPoseAtCurrentFrame(getDefaultSkeletonPose(character.species))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 whitespace-nowrap"
                title="Reset Current Frame to Rest Pose"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Pose
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <span className="text-slate-500">Rate:</span>
                {([12, 24] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setFps(r)}
                    className={`px-2 py-1 rounded border font-mono ${fps === r ? 'ws-accent-bg text-slate-950 font-semibold border-transparent' : 'border-slate-700'}`}
                  >
                    {r}fps
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <span className="text-slate-500">Hold:</span>
                {([1, 2, 3] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setExposureHold(h)}
                    className={`px-2 py-1 rounded border font-mono ${exposureHold === h ? 'ws-accent-bg text-slate-950 font-semibold border-transparent' : 'border-slate-700'}`}
                  >
                    On {h}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Zoomable Dope Sheet Timeline */}
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">Dope Sheet Timeline</span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {keyframes.length} keys · {formatTimelineTimecode(totalFrames, fps)} ({totalFrames}f) · View F
                  {visibleTimelineWindow.startFrame}–F{visibleTimelineWindow.endFrame} (
                  {visibleTimelineWindow.startSec.toFixed(1)}s–{visibleTimelineWindow.endSec.toFixed(1)}s)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => commitPoseAtCurrentFrame(sampled.pose)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-cyan-500/40 text-cyan-400 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3" /> {exactKeyframe ? 'Update Keyframe' : 'Add Keyframe'} (F{currentFrame})
                </button>
                <button
                  type="button"
                  disabled={!exactKeyframe || keyframes.length <= 1}
                  onClick={handleDeleteKeyframe}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/40 text-rose-400 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3 h-3" /> Delete Key
                </button>
              </div>
            </div>

            {/* Multi-Second Choreography Span & Zoom Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800 text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 whitespace-nowrap">Span:</span>
                <button
                  type="button"
                  onClick={() => setTimelineDurationSec((s) => Math.max(2, s - 1))}
                  disabled={timelineDurationSec <= 2}
                  className="p-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 hover:border-cyan-500/50"
                  title="Shorten Timeline Span (-1s)"
                  aria-label="Shorten Timeline Span"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="font-mono tabular-nums px-1.5 text-slate-300">{timelineDurationSec}s</span>
                <button
                  type="button"
                  onClick={() => setTimelineDurationSec((s) => Math.min(30, s + 1))}
                  disabled={timelineDurationSec >= 30}
                  className="p-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 hover:border-cyan-500/50"
                  title="Extend Timeline Span (+1s for multi-second choreography)"
                  aria-label="Extend Timeline Span"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500 whitespace-nowrap">Zoom:</span>
                <button
                  type="button"
                  onClick={() => applyTimelineZoom(stepTimelineZoom(timelineFramePx, 'out'))}
                  disabled={timelineFramePx <= MIN_TIMELINE_FRAME_PX}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 hover:border-cyan-500/50 whitespace-nowrap shrink-0"
                  title="Zoom Out Timeline (see more seconds)"
                  aria-label="Timeline Zoom Out"
                >
                  <ZoomOut className="w-3 h-3" /> Out
                </button>
                <input
                  type="range"
                  min={MIN_TIMELINE_FRAME_PX}
                  max={MAX_TIMELINE_FRAME_PX}
                  step={1}
                  value={timelineFramePx}
                  onChange={(e) => applyTimelineZoom(Number(e.target.value))}
                  aria-label="Timeline Zoom Scale"
                  className="w-24 accent-cyan-500"
                />
                <span className="font-mono tabular-nums text-slate-300 w-10 text-right">
                  {computeTimelineZoomPercent(timelineFramePx)}%
                </span>
                <button
                  type="button"
                  onClick={() => applyTimelineZoom(stepTimelineZoom(timelineFramePx, 'in'))}
                  disabled={timelineFramePx >= MAX_TIMELINE_FRAME_PX}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 hover:border-cyan-500/50 whitespace-nowrap shrink-0"
                  title="Zoom In Timeline (precise frame adjustment)"
                  aria-label="Timeline Zoom In"
                >
                  <ZoomIn className="w-3 h-3" /> In
                </button>
                <button
                  type="button"
                  onClick={() => applyTimelineZoom(DEFAULT_TIMELINE_FRAME_PX)}
                  className={`px-2 py-1 rounded border font-mono tabular-nums whitespace-nowrap shrink-0 ${
                    timelineFramePx === DEFAULT_TIMELINE_FRAME_PX
                      ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                  title="Reset Timeline Zoom to 100% (24px/frame)"
                >
                  100%
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyTimelineZoom(computeFitTimelineFramePx(timelineViewportWidth, totalFrames), 0)
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
                  title="Fit Entire Timeline Into View"
                >
                  <Maximize2 className="w-3 h-3" /> Fit
                </button>
                <button
                  type="button"
                  onClick={() => centerTimelineOnFrame(currentFrame)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-amber-300 whitespace-nowrap shrink-0"
                  title="Center Timeline on Current Playhead Frame"
                >
                  <Crosshair className="w-3 h-3" /> Focus F{currentFrame}
                </button>
              </div>
            </div>

            {/* Onion Skin Overlay Toggle & Ghost Frame Depth Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={onionEnabled}
                  aria-label="Onion Skin Overlay Toggle"
                  onClick={() => setOnionEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-medium whitespace-nowrap ${
                    onionEnabled
                      ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                      : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  {onionEnabled ? 'Onion Skin Overlay: On' : 'Onion Skin Overlay: Off'}
                </button>
                <div className="inline-flex items-center rounded border border-slate-300 dark:border-slate-700 overflow-hidden">
                  {(['keyframes', 'frames'] as const).map((modeOpt) => (
                    <button
                      key={modeOpt}
                      type="button"
                      disabled={!onionEnabled}
                      onClick={() => setOnionMode(modeOpt)}
                      className={`px-2 py-1 capitalize whitespace-nowrap disabled:opacity-40 ${
                        onionMode === modeOpt
                          ? 'bg-slate-800 text-cyan-300 font-semibold'
                          : 'text-slate-500 hover:text-slate-200'
                      }`}
                    >
                      {modeOpt === 'keyframes' ? 'Key Poses' : 'Step Frames'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1">
                  <span className="text-rose-400 font-medium whitespace-nowrap">Prev Ghost:</span>
                  {[0, 1, 2, 3].map((cnt) => (
                    <button
                      key={`prev-ghost-${cnt}`}
                      type="button"
                      disabled={!onionEnabled}
                      onClick={() => setOnionPrevFrames(cnt)}
                      aria-pressed={onionPrevFrames === cnt}
                      className={`px-1.5 py-0.5 rounded border font-mono tabular-nums disabled:opacity-40 ${
                        onionPrevFrames === cnt && onionEnabled
                          ? 'border-rose-500/60 bg-rose-500/20 text-rose-300 font-semibold'
                          : 'border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-200'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-cyan-400 font-medium whitespace-nowrap">Next Ghost:</span>
                  {[0, 1, 2, 3].map((cnt) => (
                    <button
                      key={`next-ghost-${cnt}`}
                      type="button"
                      disabled={!onionEnabled}
                      onClick={() => setOnionNextFrames(cnt)}
                      aria-pressed={onionNextFrames === cnt}
                      className={`px-1.5 py-0.5 rounded border font-mono tabular-nums disabled:opacity-40 ${
                        onionNextFrames === cnt && onionEnabled
                          ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-300 font-semibold'
                          : 'border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-200'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Scrollable Timecode Ruler + Zoomed Frame Track */}
            <div
              ref={timelineViewportRef}
              onScroll={(e) => setTimelineScrollLeft(e.currentTarget.scrollLeft)}
              onWheel={(e) => {
                if (e.ctrlKey || e.metaKey || e.altKey) {
                  e.preventDefault();
                  const dir = e.deltaY < 0 ? 'in' : 'out';
                  applyTimelineZoom(stepTimelineZoom(timelineFramePx, dir));
                }
              }}
              className="overflow-x-auto pb-1.5 rounded border border-slate-200 dark:border-slate-800 bg-[#0B1220]"
            >
              <div style={{ width: `${totalTimelineWidthPx}px`, minWidth: '100%' }}>
                {/* Row 1: Dynamic Timecode & Second Boundary Ruler */}
                <div
                  className="relative h-6 border-b border-slate-800 bg-[#090E1A] cursor-pointer select-none"
                  onClick={(ev) => {
                    const rect = ev.currentTarget.getBoundingClientRect();
                    const x = ev.clientX - rect.left;
                    const clickedFrame = Math.max(0, Math.min(maxFrame, Math.floor(x / timelineFramePx)));
                    setPlaying(false);
                    setCurrentFrame(clickedFrame);
                  }}
                  title="Click ruler to scrub playhead · Hold Ctrl/Alt + Wheel to zoom"
                >
                  {timelineRulerTicks.map((tick) => (
                    <div
                      key={`ruler-${tick.frame}`}
                      style={{ left: `${tick.frame * timelineFramePx}px` }}
                      className="absolute top-0 bottom-0 flex items-center pointer-events-none"
                    >
                      <div
                        className={`w-px ${
                          tick.isMajorSecond ? 'h-full bg-cyan-500/50' : 'h-2.5 self-end bg-slate-700'
                        }`}
                      />
                      <span
                        className={`ml-1 text-[9px] font-mono tabular-nums whitespace-nowrap ${
                          tick.isMajorSecond ? 'text-cyan-300 font-semibold' : 'text-slate-500'
                        }`}
                      >
                        {tick.label}
                      </span>
                    </div>
                  ))}
                  {/* Playhead Top Marker */}
                  <div
                    style={{ left: `${currentFrame * timelineFramePx + timelineFramePx / 2}px` }}
                    className="absolute top-0 bottom-0 w-0.5 -translate-x-1/2 bg-amber-400 pointer-events-none"
                  />
                </div>

                {/* Row 2: Zoomable Frame Cells */}
                <div className="flex">
                  {Array.from({ length: totalFrames }).map((_, f) => {
                    const kf = keyframes.find((k) => k.frame === f);
                    const isCurr = currentFrame === f;
                    const ghostDir = ghostDirectionByFrame.get(f) || null;
                    const isSecondStart = f % fps === 0;
                    const showCompactLabel =
                      timelineFramePx >= 20 || isCurr || Boolean(kf) || isSecondStart;
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setCurrentFrame(f);
                        }}
                        style={{ width: `${timelineFramePx}px`, flex: `0 0 ${timelineFramePx}px` }}
                        title={
                          kf
                            ? `Frame ${f} (${formatTimelineTimecode(f, fps)}): ${kf.note || kf.easing}`
                            : ghostDir
                              ? `Frame ${f} (${formatTimelineTimecode(f, fps)}) · Onion ${ghostDir === 'prev' ? 'Preceding' : 'Succeeding'} Ghost`
                              : `Frame ${f} (${formatTimelineTimecode(f, fps)})`
                        }
                        className={`relative h-10 flex flex-col items-center justify-center text-[9px] font-mono tabular-nums border-r transition-colors ${
                          isSecondStart ? 'border-l border-l-cyan-500/35' : ''
                        } ${
                          isCurr
                            ? 'border-amber-400 bg-amber-500/20 text-amber-300 font-bold'
                            : kf
                              ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                              : ghostDir === 'prev'
                                ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                                : ghostDir === 'next'
                                  ? 'border-cyan-500/25 bg-cyan-500/10 text-cyan-300'
                                  : 'border-slate-800/80 bg-[#141821] text-slate-500 hover:bg-[#1B2130]'
                        }`}
                      >
                        {kf && (kf.impactBurst || kf.smear) && (
                          <span
                            className={`absolute top-0.5 inset-x-1 h-0.5 rounded-full ${
                              kf.impactBurst ? 'bg-rose-400' : 'bg-sky-400'
                            }`}
                          />
                        )}
                        <span className="leading-none">
                          {showCompactLabel ? f : ''}
                        </span>
                        <span className="leading-none mt-0.5">
                          {kf ? '◆' : timelineFramePx >= 14 ? '·' : ''}
                        </span>
                        {ghostDir && !isCurr && (
                          <span
                            className={`absolute bottom-0.5 inset-x-1 h-0.5 rounded-full ${
                              ghostDir === 'prev' ? 'bg-rose-400/80' : 'bg-cyan-400/80'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Multi-Second Choreography Overview Minimap (active when zoomed wider than viewport) */}
            {totalTimelineWidthPx > timelineViewportWidth + 4 && (
              <div
                className="relative h-5 rounded bg-[#090E1A] border border-slate-800 cursor-pointer overflow-hidden"
                title="Timeline Overview Map — click to pan zoomed window"
                onClick={(ev) => {
                  const el = timelineViewportRef.current;
                  if (!el) return;
                  const rect = ev.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
                  const targetFrame = Math.round(ratio * maxFrame);
                  centerTimelineOnFrame(targetFrame);
                }}
              >
                {sortedKeyframes.map((kf) => (
                  <div
                    key={`minimap-kf-${kf.frame}`}
                    style={{ left: `${(kf.frame / Math.max(1, maxFrame)) * 100}%` }}
                    className="absolute top-1 bottom-1 w-0.5 bg-cyan-400/75 pointer-events-none"
                  />
                ))}
                <div
                  style={{ left: `${(currentFrame / Math.max(1, maxFrame)) * 100}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-400 pointer-events-none"
                />
                <div
                  style={{
                    left: `${(timelineScrollLeft / Math.max(1, totalTimelineWidthPx)) * 100}%`,
                    width: `${Math.min(100, (timelineViewportWidth / Math.max(1, totalTimelineWidthPx)) * 100)}%`,
                  }}
                  className="absolute top-0 bottom-0 bg-cyan-500/15 border border-cyan-400/60 rounded-sm pointer-events-none"
                />
              </div>
            )}

            {/* Active Keyframe Properties (Squash/Stretch, Shake, Smear, Impact Flash + Easing Curve Selector) */}
            <div className="space-y-3 pt-2.5 border-t border-slate-200 dark:border-slate-800 text-[11px]">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-500 flex justify-between">
                    <span>Squash / Stretch</span>
                    <span className="font-mono tabular-nums">{(sampled.pose.stretchY ?? 1).toFixed(2)}x</span>
                  </span>
                  <input
                    type="range"
                    min={0.78}
                    max={1.26}
                    step={0.02}
                    value={sampled.pose.stretchY ?? 1}
                    onChange={(e) => {
                      const st = Number(e.target.value);
                      const sq = Number((2 - st).toFixed(2));
                      commitPoseAtCurrentFrame({ ...sampled.pose, stretchY: st, squashX: sq });
                    }}
                    className="w-full accent-cyan-500"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-500 flex justify-between">
                    <span>Camera Shake</span>
                    <span className="font-mono tabular-nums">{exactKeyframe?.cameraShake || 0}px</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={1}
                    value={exactKeyframe?.cameraShake || 0}
                    onChange={(e) => commitPoseAtCurrentFrame(sampled.pose, { cameraShake: Number(e.target.value) })}
                    className="w-full accent-cyan-500"
                  />
                </label>

                <div className="flex items-end gap-1.5 col-span-2">
                  <button
                    type="button"
                    onClick={() => commitPoseAtCurrentFrame(sampled.pose, { smear: !exactKeyframe?.smear })}
                    className={`flex-1 py-1.5 px-2 rounded border whitespace-nowrap ${
                      exactKeyframe?.smear ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300 font-semibold' : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Smear Trail
                  </button>
                  <button
                    type="button"
                    onClick={() => commitPoseAtCurrentFrame(sampled.pose, { impactBurst: !exactKeyframe?.impactBurst })}
                    className={`flex-1 py-1.5 px-2 rounded border whitespace-nowrap ${
                      exactKeyframe?.impactBurst ? 'border-amber-400 bg-amber-500/20 text-amber-300 font-semibold' : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Impact Flash
                  </button>
                </div>
              </div>

              {/* Visual Easing Curve Selector (Linear, Ease-In-Out, Bounce, Anticipation + Secondary) */}
              {(() => {
                const activeEasing: AnimationEasing =
                  (exactKeyframe || sampled.activeKeyframe)?.easing || 'ease_in_out';
                const activeOption =
                  EASING_CURVE_OPTIONS.find((o) => o.id === activeEasing) || EASING_CURVE_OPTIONS[1];
                const featuredOptions = EASING_CURVE_OPTIONS.filter((o) => o.featured);
                const secondaryOptions = EASING_CURVE_OPTIONS.filter((o) => !o.featured);

                const selectEasing = (nextEasing: AnimationEasing) => {
                  setPlaying(false);
                  commitPoseAtCurrentFrame(sampled.pose, { easing: nextEasing });
                };

                const toPreviewPolyline = (id: AnimationEasing) => {
                  const pts = sampleEasingCurvePoints(id, 24);
                  // Map t in [0..1] -> x in [4..60], value in [-0.2..1.15] -> y in [28..4]
                  return pts
                    .map((p) => {
                      const px = 4 + p.t * 56;
                      const py = 24 - p.value * 16;
                      return `${px.toFixed(1)},${Math.max(2, Math.min(30, py)).toFixed(1)}`;
                    })
                    .join(' ');
                };

                return (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-xs">Easing Curve Selector</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          Key F{currentFrame} · <span className="text-cyan-400">{activeOption.label}</span> · {activeOption.description}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setKeyframes((prev) => prev.map((k) => ({ ...k, easing: activeEasing })));
                          setNotice(`Applied ${activeOption.label} easing across all ${keyframes.length} keyframes.`);
                        }}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300 whitespace-nowrap shrink-0"
                        title="Apply selected easing curve to all keyframes in this scene"
                      >
                        Apply to All Keys
                      </button>
                    </div>

                    <div
                      role="radiogroup"
                      aria-label="Primary Easing Curves"
                      className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                    >
                      {featuredOptions.map((opt) => {
                        const selected = activeEasing === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => selectEasing(opt.id)}
                            className={`flex items-center gap-2 p-2 rounded-lg border text-left transition-colors ${
                              selected
                                ? 'border-cyan-500 bg-cyan-500/15 text-slate-900 dark:text-cyan-200'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1220] text-slate-600 dark:text-slate-300 hover:border-cyan-500/40'
                            }`}
                            title={opt.description}
                          >
                            <svg
                              viewBox="0 0 64 32"
                              className="w-14 h-7 shrink-0 rounded bg-[#090E1A] border border-slate-800"
                              aria-hidden="true"
                            >
                              <line x1="4" y1="24" x2="60" y2="24" stroke="#1E293B" strokeWidth="1" />
                              <line x1="4" y1="8" x2="60" y2="8" stroke="#1E293B" strokeWidth="1" strokeDasharray="2 2" />
                              <polyline
                                fill="none"
                                stroke={selected ? '#22D3EE' : '#94A3B8'}
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                points={toPreviewPolyline(opt.id)}
                              />
                            </svg>
                            <div className="min-w-0">
                              <div className="font-semibold text-[11px] whitespace-nowrap truncate">
                                {opt.label}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">{opt.description}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-slate-500 mr-1">More curves:</span>
                        {secondaryOptions.map((opt) => {
                          const selected = activeEasing === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => selectEasing(opt.id)}
                              className={`px-2 py-1 rounded border text-[10px] font-medium whitespace-nowrap transition-colors ${
                                selected
                                  ? 'border-cyan-500 bg-cyan-500/15 text-cyan-300 font-semibold'
                                  : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:border-slate-600 hover:text-slate-200'
                              }`}
                              title={opt.description}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      <select
                        aria-label="Easing Curve"
                        value={activeEasing}
                        onChange={(e) => selectEasing(e.target.value as AnimationEasing)}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-transparent text-[11px]"
                      >
                        {EASING_CURVE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Live IK Foot Plant & Lift Curve Visualizer */}
          {footPlantCurve.length > 1 && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-semibold">
                  <Footprints className="w-3.5 h-3.5 text-emerald-400" />
                  <span>IK Foot Plant &amp; Elevation Curve</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                  <span className="text-cyan-400">L Foot ({footPlantCurve.filter((p) => p.footLPlanted).length}f planted)</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-rose-400">R Foot ({footPlantCurve.filter((p) => p.footRPlanted).length}f planted)</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400">Floor y={groundY}px</span>
                </div>
              </div>

              <div className="rounded border border-slate-200 dark:border-slate-800 bg-[#0B1220] p-1.5">
                {(() => {
                  const chartW = 480;
                  const chartH = 74;
                  const padX = 10;
                  const floorSvgY = 60;
                  const maxLift = Math.max(
                    26,
                    ...footPlantCurve.map((p) => Math.max(p.footLLiftPx, p.footRLiftPx))
                  );
                  const lastF = Math.max(1, footPlantCurve[footPlantCurve.length - 1]?.frame || 1);
                  const toX = (frame: number) => padX + (frame / lastF) * (chartW - padX * 2);
                  const toY = (liftPx: number) =>
                    floorSvgY - Math.min(46, (Math.max(0, liftPx) / maxLift) * 44);
                  const pointsL = footPlantCurve.map((p) => `${toX(p.frame).toFixed(1)},${toY(p.footLLiftPx).toFixed(1)}`).join(' ');
                  const pointsR = footPlantCurve.map((p) => `${toX(p.frame).toFixed(1)},${toY(p.footRLiftPx).toFixed(1)}`).join(' ');
                  const cursorX = toX(Math.min(lastF, currentFrame));
                  return (
                    <svg
                      viewBox={`0 0 ${chartW} ${chartH}`}
                      className="w-full h-[74px] block cursor-pointer"
                      onClick={(ev) => {
                        const rect = ev.currentTarget.getBoundingClientRect();
                        const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left - (padX / chartW) * rect.width) / Math.max(1, rect.width * ((chartW - padX * 2) / chartW))));
                        setPlaying(false);
                        setCurrentFrame(Math.round(ratio * lastF));
                      }}
                    >
                      <line x1={padX} y1={floorSvgY} x2={chartW - padX} y2={floorSvgY} stroke="#1E293B" strokeWidth="1.5" />
                      {/* Emerald floor lock highlights for planted intervals */}
                      {footPlantCurve.map((pt, idx) => {
                        if (idx === 0) return null;
                        const prev = footPlantCurve[idx - 1];
                        const x1 = toX(prev.frame);
                        const x2 = toX(pt.frame);
                        return (
                          <g key={`plant-bar-${pt.frame}`}>
                            {prev.footLPlanted && pt.footLPlanted && (
                              <line x1={x1} y1={floorSvgY + 4} x2={x2} y2={floorSvgY + 4} stroke="#06B6D4" strokeWidth="2.5" strokeLinecap="round" />
                            )}
                            {prev.footRPlanted && pt.footRPlanted && (
                              <line x1={x1} y1={floorSvgY + 8} x2={x2} y2={floorSvgY + 8} stroke="#F43F5E" strokeWidth="2.5" strokeLinecap="round" />
                            )}
                          </g>
                        );
                      })}
                      <polyline fill="none" stroke="#06B6D4" strokeWidth="1.8" points={pointsL} />
                      <polyline fill="none" stroke="#F43F5E" strokeWidth="1.8" strokeDasharray="3 1.5" points={pointsR} />
                      <line x1={cursorX} y1={6} x2={cursorX} y2={chartH - 2} stroke="#F59E0B" strokeWidth="1.5" />
                      <circle cx={cursorX} cy={8} r="3" fill="#F59E0B" />
                    </svg>
                  );
                })()}
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span>Solid bottom bars show IK floor lock spans · Curves show foot lift arc above Floor Y (click graph to scrub)</span>
                <span className="font-mono tabular-nums">
                  Current: F{currentFrame} ({footPlantCurve[Math.min(footPlantCurve.length - 1, currentFrame)]?.footLPlanted ? 'L Planted' : 'L Air'} ·{' '}
                  {footPlantCurve[Math.min(footPlantCurve.length - 1, currentFrame)]?.footRPlanted ? 'R Planted' : 'R Air'})
                </span>
              </div>
            </div>
          )}

          {/* Automatic Squash & Stretch Deformation Curve Visualizer (Jump Velocity & Impact) */}
          {squashStretchCurve.length > 1 && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-2">
              {(() => {
                const currPt =
                  squashStretchCurve[Math.min(squashStretchCurve.length - 1, currentFrame)] ||
                  squashStretchCurve[0];
                const impactCount = squashStretchCurve.filter((p) => p.isImpact).length;
                const jumpCount = squashStretchCurve.filter((p) => p.isJumpPeakOrTakeoff).length;
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 font-semibold">
                        <Zap className="w-3.5 h-3.5 text-amber-400" />
                        <span>Squash &amp; Stretch Deformation Curve (Jump &amp; Impact)</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                        <span className="text-amber-400">
                          Torso {currPt.torsoSquashX.toFixed(2)}x / {currPt.torsoStretchY.toFixed(2)}y
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-sky-400">Limb {currPt.limbStretch.toFixed(2)}x</span>
                        <span aria-hidden="true">·</span>
                        <span>Vel {currPt.velocityPx.toFixed(1)}px/f</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            currPt.isImpact
                              ? 'text-rose-400 font-semibold'
                              : currPt.isJumpPeakOrTakeoff
                                ? 'text-sky-300 font-semibold'
                                : 'text-slate-400'
                          }
                        >
                          {currPt.isImpact
                            ? 'IMPACT SQUASH'
                            : currPt.isJumpPeakOrTakeoff
                              ? 'AIR STRETCH'
                              : `${impactCount}f impact · ${jumpCount}f air`}
                        </span>
                      </div>
                    </div>

                    <div className="rounded border border-slate-200 dark:border-slate-800 bg-[#0B1220] p-1.5">
                      {(() => {
                        const chartW = 480;
                        const chartH = 74;
                        const padX = 10;
                        const centerY = 37;
                        const lastF = Math.max(1, squashStretchCurve[squashStretchCurve.length - 1]?.frame || 1);
                        const toX = (frame: number) => padX + (frame / lastF) * (chartW - padX * 2);
                        const toY = (val: number) =>
                          Math.max(8, Math.min(chartH - 8, centerY - (val - 1) * 86));
                        const torsoPoints = squashStretchCurve
                          .map((p) => `${toX(p.frame).toFixed(1)},${toY(p.torsoStretchY).toFixed(1)}`)
                          .join(' ');
                        const limbPoints = squashStretchCurve
                          .map((p) => `${toX(p.frame).toFixed(1)},${toY(p.limbStretch).toFixed(1)}`)
                          .join(' ');
                        const cursorX = toX(Math.min(lastF, currentFrame));
                        return (
                          <svg
                            viewBox={`0 0 ${chartW} ${chartH}`}
                            className="w-full h-[74px] block cursor-pointer"
                            onClick={(ev) => {
                              const rect = ev.currentTarget.getBoundingClientRect();
                              const ratio = Math.max(
                                0,
                                Math.min(
                                  1,
                                  (ev.clientX - rect.left - (padX / chartW) * rect.width) /
                                    Math.max(1, rect.width * ((chartW - padX * 2) / chartW))
                                )
                              );
                              setPlaying(false);
                              setCurrentFrame(Math.round(ratio * lastF));
                            }}
                          >
                            {/* 1.00x Neutral Baseline */}
                            <line
                              x1={padX}
                              y1={centerY}
                              x2={chartW - padX}
                              y2={centerY}
                              stroke="#1E293B"
                              strokeWidth="1.3"
                              strokeDasharray="3 3"
                            />
                            {/* Impact Compression Markers */}
                            {squashStretchCurve.map((pt) =>
                              pt.isImpact ? (
                                <circle
                                  key={`ss-impact-${pt.frame}`}
                                  cx={toX(pt.frame)}
                                  cy={toY(pt.torsoStretchY)}
                                  r="2.8"
                                  fill="#F43F5E"
                                />
                              ) : null
                            )}
                            {/* Amber Torso Stretch/Squash Curve */}
                            <polyline fill="none" stroke="#F59E0B" strokeWidth="1.9" points={torsoPoints} />
                            {/* Sky Blue Limb Velocity Stretch Curve */}
                            <polyline
                              fill="none"
                              stroke="#38BDF8"
                              strokeWidth="1.5"
                              strokeDasharray="3 1.5"
                              points={limbPoints}
                            />
                            {/* Playhead Scrubber */}
                            <line x1={cursorX} y1={6} x2={cursorX} y2={chartH - 4} stroke="#F59E0B" strokeWidth="1.5" />
                            <circle cx={cursorX} cy={8} r="3" fill="#F59E0B" />
                          </svg>
                        );
                      })()}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-2">
                          <span className="text-slate-500 whitespace-nowrap">Auto Intensity</span>
                          <input
                            type="range"
                            min={0.5}
                            max={2.0}
                            step={0.05}
                            value={autoSquashStretch.intensity}
                            onChange={(e) =>
                              setAutoSquashStretch((cfg) => ({
                                ...cfg,
                                enabled: true,
                                intensity: Number(e.target.value),
                              }))
                            }
                            className="w-24 accent-amber-500"
                          />
                          <span className="font-mono tabular-nums text-slate-400 w-9">
                            {autoSquashStretch.intensity.toFixed(2)}x
                          </span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-slate-400 cursor-pointer whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={autoSquashStretch.preserveVolume}
                            onChange={(e) =>
                              setAutoSquashStretch((cfg) => ({
                                ...cfg,
                                preserveVolume: e.target.checked,
                              }))
                            }
                            className="accent-amber-500"
                          />
                          <span>Preserve Volume</span>
                        </label>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleBakeSquashStretch}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-amber-500/40 bg-amber-500/10 text-amber-300 font-medium whitespace-nowrap hover:bg-amber-500/20"
                          title="Bake computed squash & stretch deformation values directly into keyframes"
                        >
                          <Sparkles className="w-3 h-3" /> Bake Curve to Keyframes
                        </button>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          )}

          {/* Predictive Motion Path Arcs & Wrist/Ankle Spacing Curve Inspector */}
          {sortedKeyframes.length > 1 && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-2.5">
              {(() => {
                const inspectedLimb: LimbEndEffector =
                  focusedArcLimb !== 'all'
                    ? focusedArcLimb
                    : selectedJoint === 'handL' ||
                        selectedJoint === 'handR' ||
                        selectedJoint === 'footL' ||
                        selectedJoint === 'footR'
                      ? selectedJoint
                      : 'handR';
                const limbMeta = ARC_LIMB_META[inspectedLimb];
                const limbTicks = motionPathArcs.ticksByLimb[inspectedLimb] || [];
                const limbSegments = motionPathArcs.segmentsByLimb[inspectedLimb] || [];
                const customCount = limbSegments.filter((s) => s.hasCustomHandles).length;
                const peakSpeed = Math.max(0.1, ...limbTicks.map((t) => t.speedPx));
                const currTick = limbTicks[Math.min(limbTicks.length - 1, currentFrame)] || limbTicks[0];
                const lastF = Math.max(1, limbTicks[limbTicks.length - 1]?.frame || 1);

                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 font-semibold">
                        <Compass className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Predictive Motion Path Arcs &amp; Spacing (Wrists &amp; Ankles)</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400">
                        <span className={limbMeta.strokeClass}>{limbMeta.label}</span>
                        <span aria-hidden="true">·</span>
                        <span>{currTick ? `${currTick.speedPx.toFixed(1)} px/f` : '0.0 px/f'}</span>
                        <span aria-hidden="true">·</span>
                        <span>Peak {peakSpeed.toFixed(1)} px/f</span>
                        <span aria-hidden="true">·</span>
                        <span className={customCount > 0 ? 'text-amber-300' : 'text-slate-400'}>
                          {customCount > 0 ? `${customCount}/${limbSegments.length} sculpted` : 'Predictive C1'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#0B1220] border border-slate-200 dark:border-slate-800">
                        {(
                          [
                            { id: 'all', label: 'All Limbs' },
                            { id: 'handR', label: 'R Wrist' },
                            { id: 'handL', label: 'L Wrist' },
                            { id: 'footR', label: 'R Ankle' },
                            { id: 'footL', label: 'L Ankle' },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              setFocusedArcLimb(tab.id);
                              setShowArcs(true);
                              if (tab.id !== 'all') setSelectedJoint(tab.id);
                            }}
                            className={`px-2 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                              focusedArcLimb === tab.id
                                ? 'ws-accent-bg text-slate-950 font-semibold'
                                : 'text-slate-500 hover:text-slate-200'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-slate-400 cursor-pointer whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={motionPathConfig.showWrists}
                            onChange={(e) =>
                              setMotionPathConfig((cfg) => ({ ...cfg, showWrists: e.target.checked }))
                            }
                            className="accent-amber-500"
                          />
                          <span>Wrists</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-slate-400 cursor-pointer whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={motionPathConfig.showAnkles}
                            onChange={(e) =>
                              setMotionPathConfig((cfg) => ({ ...cfg, showAnkles: e.target.checked }))
                            }
                            className="accent-rose-500"
                          />
                          <span>Ankles</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-slate-400 cursor-pointer whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={motionPathConfig.showSpacingTicks}
                            onChange={(e) =>
                              setMotionPathConfig((cfg) => ({ ...cfg, showSpacingTicks: e.target.checked }))
                            }
                            className="accent-cyan-500"
                          />
                          <span>Spacing Beads</span>
                        </label>
                      </div>
                    </div>

                    {/* Spacing Velocity Profile Graph */}
                    {limbTicks.length > 1 && (
                      <div className="rounded border border-slate-200 dark:border-slate-800 bg-[#0B1220] p-1.5">
                        {(() => {
                          const chartW = 480;
                          const chartH = 68;
                          const padX = 10;
                          const baseLineY = 56;
                          const toX = (frame: number) => padX + (frame / lastF) * (chartW - padX * 2);
                          const toY = (speed: number) =>
                            baseLineY - Math.min(44, (Math.max(0, speed) / Math.max(4, peakSpeed)) * 42);
                          const velPoints = limbTicks
                            .map((t) => `${toX(t.frame).toFixed(1)},${toY(t.speedPx).toFixed(1)}`)
                            .join(' ');
                          const cursorX = toX(Math.min(lastF, currentFrame));
                          return (
                            <svg
                              viewBox={`0 0 ${chartW} ${chartH}`}
                              className="w-full h-[68px] block cursor-pointer"
                              onClick={(ev) => {
                                const rect = ev.currentTarget.getBoundingClientRect();
                                const ratio = Math.max(
                                  0,
                                  Math.min(
                                    1,
                                    (ev.clientX - rect.left - (padX / chartW) * rect.width) /
                                      Math.max(1, rect.width * ((chartW - padX * 2) / chartW))
                                  )
                                );
                                setPlaying(false);
                                setCurrentFrame(Math.round(ratio * lastF));
                              }}
                            >
                              <line x1={padX} y1={baseLineY} x2={chartW - padX} y2={baseLineY} stroke="#1E293B" strokeWidth="1.2" />
                              {limbTicks.map((t) =>
                                t.isKeyframe ? (
                                  <line
                                    key={`vel-kf-${t.frame}`}
                                    x1={toX(t.frame)}
                                    y1={10}
                                    x2={toX(t.frame)}
                                    y2={baseLineY}
                                    stroke="#334155"
                                    strokeWidth="1"
                                    strokeDasharray="2 2"
                                  />
                                ) : null
                              )}
                              <polyline
                                fill="none"
                                stroke={limbMeta.color}
                                strokeWidth="1.9"
                                points={velPoints}
                              />
                              {limbTicks.map((t) =>
                                t.isKeyframe ? (
                                  <circle
                                    key={`vel-dot-${t.frame}`}
                                    cx={toX(t.frame)}
                                    cy={toY(t.speedPx)}
                                    r="2.6"
                                    fill={limbMeta.color}
                                    stroke="#0B1220"
                                    strokeWidth="1"
                                  />
                                ) : null
                              )}
                              <line x1={cursorX} y1={6} x2={cursorX} y2={chartH - 4} stroke="#F59E0B" strokeWidth="1.4" />
                              <circle cx={cursorX} cy={8} r="2.8" fill="#F59E0B" />
                            </svg>
                          );
                        })()}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <label className="flex items-center gap-2">
                        <span className="text-slate-500 whitespace-nowrap">Arc Curvature</span>
                        <input
                          type="range"
                          min={0.08}
                          max={0.60}
                          step={0.02}
                          value={motionPathConfig.predictiveCurvature}
                          onChange={(e) =>
                            setMotionPathConfig((cfg) => ({
                              ...cfg,
                              predictiveCurvature: Number(e.target.value),
                            }))
                          }
                          className="w-24 accent-cyan-500"
                        />
                        <span className="font-mono tabular-nums text-slate-400 w-9">
                          {motionPathConfig.predictiveCurvature.toFixed(2)}
                        </span>
                      </label>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleAutoSmoothArcs}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 font-medium whitespace-nowrap hover:bg-cyan-500/20"
                          title="Materialize smooth predictive Catmull-Rom Bezier handles onto wrist and ankle keyframes"
                        >
                          <Sparkles className="w-3 h-3" /> Smooth Arc Handles
                        </button>
                        <button
                          type="button"
                          onClick={handleResetArcHandles}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-slate-200 whitespace-nowrap"
                          title="Clear sculpted Bezier tangent handles back to automatic predictive arcs"
                        >
                          <RotateCcw className="w-3 h-3" /> Reset Arcs
                        </button>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* Right Sidebar: IK Limb Pinning & Pole Vectors + Stickman Styling + Pro Action Cycles */}
        <div className="xl:col-span-4 space-y-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-sm flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-400" /> IK Pinning &amp; Pole Vectors
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {(['handL', 'handR', 'footL', 'footR'] as LimbEndEffector[]).filter((l) => Boolean(sampled.pose.ikPins?.[l])).length}/4 pins ·{' '}
                {(['handL', 'handR', 'footL', 'footR'] as LimbEndEffector[]).filter((l) => Boolean(sampled.pose.ikPins?.poleTargets?.[l])).length}/4 poles
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  commitPoseAtCurrentFrame(pinFeetToFloor(sampled.pose, groundY));
                  setNotice(`Locked both feet to stage floor (y=${groundY}) at Frame ${currentFrame}.`);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 font-medium whitespace-nowrap"
              >
                <Lock className="w-3 h-3" /> Lock Feet to Floor
              </button>
              <button
                type="button"
                onClick={handleAutoPlantWalk}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 font-medium whitespace-nowrap"
                title="Automatically plant stance feet & lock ground collision across the entire walk timeline"
              >
                <Footprints className="w-3 h-3" /> Auto-Plant Walk
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setShowPoles(true);
                  commitPoseAtCurrentFrame(enableAllPoles(sampled.pose));
                  setNotice(`Enabled elbow & knee pole vector handles at Frame ${currentFrame}.`);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 font-medium whitespace-nowrap"
              >
                <Compass className="w-3 h-3" /> Show All Poles
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    commitPoseAtCurrentFrame(clearAllPins(sampled.pose));
                    setNotice(`Cleared all IK pins at Frame ${currentFrame}.`);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-slate-200 whitespace-nowrap"
                >
                  <Unlock className="w-3 h-3" /> Unpin
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    commitPoseAtCurrentFrame(clearAllPoles(sampled.pose));
                    setNotice(`Cleared all IK pole targets at Frame ${currentFrame}.`);
                  }}
                  className="flex-1 inline-flex items-center justify-center px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-slate-200 whitespace-nowrap"
                >
                  Clear Poles
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/40 dark:bg-[#161920]">
              <button
                type="button"
                onClick={() => setGroundLock((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded border whitespace-nowrap ${
                  groundLock
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 font-medium'
                    : 'border-slate-300 dark:border-slate-700 text-slate-400'
                }`}
              >
                <ArrowDownToLine className="w-3 h-3" /> {groundLock ? 'Ground Lock On' : 'Ground Free'}
              </button>
              <label className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-[11px] text-slate-500 whitespace-nowrap">Floor Y</span>
                <input
                  type="range"
                  min={140}
                  max={205}
                  step={1}
                  value={groundY}
                  onChange={(e) => setGroundY(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
                <span className="text-[11px] font-mono tabular-nums text-slate-400 w-9 text-right">{groundY}px</span>
              </label>
            </div>

            <div className="space-y-1.5">
              {(['handL', 'handR', 'footL', 'footR'] as LimbEndEffector[]).map((limb) => {
                const pin = sampled.pose.ikPins?.[limb] || null;
                const pole = sampled.pose.ikPins?.poleTargets?.[limb] || null;
                const bend = sampled.pose.ikPins?.bendFlip?.[limb] ?? LIMB_CHAINS[limb].defaultBend;
                return (
                  <div
                    key={limb}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
                      pin || pole
                        ? 'border-emerald-500/35 bg-emerald-500/5'
                        : 'border-slate-200 dark:border-slate-800 bg-white/40 dark:bg-[#161920]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{LIMB_CHAINS[limb].label}</div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 truncate">
                        {pin ? `Pin (${pin.x.toFixed(0)}, ${pin.y.toFixed(0)})` : 'Free'}
                        {pole ? ` · Pole (${pole.x.toFixed(0)}, ${pole.y.toFixed(0)})` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          commitPoseAtCurrentFrame(toggleLimbPin(sampled.pose, limb));
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded border whitespace-nowrap ${
                          pin
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 font-medium'
                            : 'border-slate-300 dark:border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                        title={pin ? `Unpin ${LIMB_CHAINS[limb].label}` : `Pin ${LIMB_CHAINS[limb].label} at current position`}
                      >
                        {pin ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                        {pin ? 'Pinned' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setShowPoles(true);
                          commitPoseAtCurrentFrame(toggleLimbPole(sampled.pose, limb));
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded border whitespace-nowrap ${
                          pole
                            ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 font-medium'
                            : 'border-slate-300 dark:border-slate-700 text-slate-400 hover:text-amber-300'
                        }`}
                        title={pole ? `Remove ${LIMB_CHAINS[limb].poleLabel}` : `Add draggable ${LIMB_CHAINS[limb].poleLabel} handle`}
                      >
                        <Compass className="w-3 h-3" /> Pole
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          commitPoseAtCurrentFrame(flipLimbBend(sampled.pose, limb));
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-cyan-300 font-mono tabular-nums whitespace-nowrap"
                        title="Flip elbow/knee pole bend direction"
                      >
                        <RefreshCcw className="w-3 h-3" /> {bend > 0 ? '+' : '-'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="text-[10px] text-slate-500 leading-relaxed">
              Drag amber diamond pole handles on stage to aim knees and elbows precisely across the limb axis, even while feet or hands stay pinned.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="font-semibold text-sm">Stickman &amp; Rig Customizer</div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex justify-between text-slate-500 mb-1">
                  <span>Limb Weight</span>
                  <span className="font-mono tabular-nums">{stickCfg.limbWidth}px</span>
                </div>
                <input
                  type="range"
                  min={3}
                  max={11}
                  value={stickCfg.limbWidth}
                  onChange={(e) => setStickCfg((c) => ({ ...c, limbWidth: Number(e.target.value) }))}
                  className="w-full accent-cyan-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-slate-500 mb-1">
                  <span>Head Size</span>
                  <span className="font-mono tabular-nums">{stickCfg.headRadius}px</span>
                </div>
                <input
                  type="range"
                  min={12}
                  max={24}
                  value={stickCfg.headRadius}
                  onChange={(e) => setStickCfg((c) => ({ ...c, headRadius: Number(e.target.value) }))}
                  className="w-full accent-cyan-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-slate-500 block">Head / Face Style</span>
                <select
                  value={stickCfg.faceMode}
                  onChange={(e) => setStickCfg((c) => ({ ...c, faceMode: e.target.value as StickmanStyleConfig['faceMode'] }))}
                  className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
                >
                  <option value="minimal_blank">Minimal Blank (Alan Becker)</option>
                  <option value="expressive_eyes">Expressive Eyes &amp; Mouth</option>
                  <option value="visor_ninja">Ninja Headband Visor</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-500 block">Joint Style</span>
                <select
                  value={stickCfg.jointCaps}
                  onChange={(e) => setStickCfg((c) => ({ ...c, jointCaps: e.target.value as StickmanStyleConfig['jointCaps'] }))}
                  className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
                >
                  <option value="round">Smooth Vector Caps</option>
                  <option value="pivot_dots">Pivot Control Dots</option>
                  <option value="clean_ik">Clean Ink Silhouette</option>
                </select>
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="text-slate-500 block">Hand-Held Prop Socket (Right Hand)</span>
              <select
                value={stickCfg.weaponOrProp || 'none'}
                onChange={(e) => setStickCfg((c) => ({ ...c, weaponOrProp: e.target.value as StickmanStyleConfig['weaponOrProp'] }))}
                className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-transparent"
              >
                <option value="none">None (Empty Hands)</option>
                <option value="bo_staff">Bo Staff</option>
                <option value="energy_blade">Energy Blade (Glowing)</option>
                <option value="lantern">Mountain Lantern</option>
                <option value="paintbrush">Animator Paintbrush</option>
                <option value="umbrella">Village Umbrella</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700">
                <span>Aura Glow</span>
                <input
                  type="color"
                  value={stickCfg.auraColor || '#06B6D4'}
                  onChange={(e) => setStickCfg((c) => ({ ...c, auraColor: e.target.value }))}
                  className="w-6 h-5 rounded cursor-pointer bg-transparent"
                />
              </label>
              <label className="flex items-center justify-between px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700">
                <span>Scarf Color</span>
                <input
                  type="color"
                  value={stickCfg.scarfColor || '#F43F5E'}
                  onChange={(e) => setStickCfg((c) => ({ ...c, scarfColor: e.target.value }))}
                  className="w-6 h-5 rounded cursor-pointer bg-transparent"
                />
              </label>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-sm flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 ws-accent-text" /> Walk, Run &amp; Action Template Library
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {filteredTemplates.length} templates
              </span>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#0B1220] border border-slate-200 dark:border-slate-800 text-[11px]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'walk', label: 'Walk Cycles' },
                  { id: 'run', label: 'Run Cycles' },
                  { id: 'action', label: 'Action' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTemplateFilter(tab.id)}
                  className={`flex-1 py-1 px-2 rounded-md font-medium whitespace-nowrap transition-colors ${
                    templateFilter === tab.id
                      ? 'ws-accent-bg text-slate-950 font-semibold'
                      : 'text-slate-500 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/40 dark:bg-[#161920] text-[11px] cursor-pointer">
              <span className="text-slate-400">Sync recommended FPS &amp; Hold on load</span>
              <input
                type="checkbox"
                checked={syncTemplateTiming}
                onChange={(e) => setSyncTemplateTiming(e.target.checked)}
                className="accent-cyan-500"
              />
            </label>

            <div className="space-y-2 max-h-[430px] overflow-y-auto pr-1">
              {filteredTemplates.map((preset: AnimationTemplateSpec) => {
                const preview = templateCurvePreviews.get(preset.id);
                const isActive = activePresetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`rounded-lg border p-2.5 space-y-2 transition-colors ${
                      isActive
                        ? 'border-cyan-500/60 bg-cyan-500/5'
                        : 'border-slate-300 dark:border-slate-700/80 bg-white/40 dark:bg-[#161920] hover:border-cyan-500/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleApplyPreset(preset.id, false)}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="font-semibold text-xs truncate">{preset.label}</div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">
                          {preset.cadenceLabel} · {preset.recommendedFps}fps · On {preset.recommendedHold}s
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">{preset.subtitle}</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleApplyPreset(preset.id, true)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-cyan-500/40 bg-cyan-500/10 text-cyan-300 text-[10px] font-medium whitespace-nowrap shrink-0 hover:bg-cyan-500/20"
                        title={`Load and play ${preset.label}`}
                      >
                        <Play className="w-2.5 h-2.5" /> Play
                      </button>
                    </div>

                    {preview && preview.curve.length > 1 && (
                      <button
                        type="button"
                        onClick={() => void handleApplyPreset(preset.id, false)}
                        className="w-full block text-left rounded bg-[#0B1220] border border-slate-800 px-1.5 py-1"
                        title="Pre-configured IK Foot Plant Curve (Cyan = L Foot, Rose = R Foot, Bottom bars = Ground Locked)"
                      >
                        {(() => {
                          const w = 180;
                          const h = 30;
                          const pad = 4;
                          const baseY = 23;
                          const maxLift = Math.max(24, ...preview.curve.map((c) => Math.max(c.footLLiftPx, c.footRLiftPx)));
                          const lastF = Math.max(1, preview.curve[preview.curve.length - 1]?.frame || 1);
                          const tx = (f: number) => pad + (f / lastF) * (w - pad * 2);
                          const ty = (lift: number) => baseY - Math.min(18, (Math.max(0, lift) / maxLift) * 17);
                          const ptsL = preview.curve.map((c) => `${tx(c.frame).toFixed(1)},${ty(c.footLLiftPx).toFixed(1)}`).join(' ');
                          const ptsR = preview.curve.map((c) => `${tx(c.frame).toFixed(1)},${ty(c.footRLiftPx).toFixed(1)}`).join(' ');
                          return (
                            <>
                              <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[28px] block">
                                <line x1={pad} y1={baseY} x2={w - pad} y2={baseY} stroke="#1E293B" strokeWidth="1" />
                                {preview.curve.map((pt, idx) => {
                                  if (idx === 0) return null;
                                  const prev = preview.curve[idx - 1];
                                  return (
                                    <g key={`mini-${preset.id}-${pt.frame}`}>
                                      {prev.footLPlanted && pt.footLPlanted && (
                                        <line x1={tx(prev.frame)} y1={baseY + 2.5} x2={tx(pt.frame)} y2={baseY + 2.5} stroke="#10B981" strokeWidth="1.6" />
                                      )}
                                      {prev.footRPlanted && pt.footRPlanted && (
                                        <line x1={tx(prev.frame)} y1={baseY + 5} x2={tx(pt.frame)} y2={baseY + 5} stroke="#34D399" strokeWidth="1.6" />
                                      )}
                                    </g>
                                  );
                                })}
                                <polyline fill="none" stroke="#06B6D4" strokeWidth="1.3" points={ptsL} />
                                <polyline fill="none" stroke="#F43F5E" strokeWidth="1.3" strokeDasharray="2.5 1.2" points={ptsR} />
                              </svg>
                              <div className="flex items-center justify-between text-[9px] font-mono tabular-nums text-slate-400 mt-0.5">
                                <span className="text-emerald-400">
                                  IK Plant: L {preview.plantedLCount}f · R {preview.plantedRCount}f
                                </span>
                                <span>
                                  {preview.flightCount > 0 ? `${preview.flightCount}f flight` : preset.doubleSupport ? 'Double support' : 'Zero penetration'}
                                </span>
                              </div>
                            </>
                          );
                        })()}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
