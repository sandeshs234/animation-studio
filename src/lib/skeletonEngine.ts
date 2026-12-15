import {
  AnimationEasing,
  AnimationKeyframe,
  AnimationTemplateSpec,
  AutoSquashStretchConfig,
  IKPinConfig,
  IkFootPlantCurvePoint,
  LimbEndEffector,
  MotionPathArcSegment,
  MotionPathConfig,
  MotionPathTickPoint,
  ProAnimationPresetId,
  SkeletonPoint,
  SkeletonPose,
  SquashStretchCurvePoint,
  StickmanStyleConfig,
} from '../types/workstation';

export const STAGE_WIDTH = 400;
export const STAGE_HEIGHT = 225;

export const LIMB_END_EFFECTORS: LimbEndEffector[] = ['handL', 'handR', 'footL', 'footR'];

export const DEFAULT_MOTION_PATH_CONFIG: MotionPathConfig = {
  showWrists: true,
  showAnkles: true,
  showSpacingTicks: true,
  predictiveCurvature: 0.28,
};

export const DEFAULT_STICKMAN_CONFIG: StickmanStyleConfig = {
  limbWidth: 6,
  headRadius: 17,
  jointCaps: 'round',
  faceMode: 'minimal_blank',
  auraColor: '#06B6D4',
  scarfColor: '#F43F5E',
  weaponOrProp: 'none',
};

export const DEFAULT_AUTO_SQUASH_STRETCH: AutoSquashStretchConfig = {
  enabled: true,
  intensity: 1.0,
  preserveVolume: true,
  impactSquashAmount: 0.24,
  velocityStretchSensitivity: 1.0,
  limbDeformRatio: 0.85,
};

export type SkeletonJointKey = keyof Omit<
  SkeletonPose,
  | 'squashX'
  | 'stretchY'
  | 'torsoSquashX'
  | 'torsoStretchY'
  | 'limbStretch'
  | 'limbThicknessScale'
  | 'propAngle'
  | 'scarfTip'
  | 'ikPins'
>;

export const BONE_SEGMENTS: Array<[SkeletonJointKey, SkeletonJointKey]> = [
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
];

export const JOINT_KEYS: SkeletonJointKey[] = [
  'head',
  'chest',
  'hip',
  'shoulderL',
  'elbowL',
  'handL',
  'shoulderR',
  'elbowR',
  'handR',
  'kneeL',
  'footL',
  'kneeR',
  'footR',
];

export function cloneIkPins(pins?: IKPinConfig): IKPinConfig {
  return {
    handL: pins?.handL ? { ...pins.handL } : null,
    handR: pins?.handR ? { ...pins.handR } : null,
    footL: pins?.footL ? { ...pins.footL } : null,
    footR: pins?.footR ? { ...pins.footR } : null,
    bendFlip: { ...(pins?.bendFlip || {}) },
    poleTargets: {
      handL: pins?.poleTargets?.handL ? { ...pins.poleTargets.handL } : null,
      handR: pins?.poleTargets?.handR ? { ...pins.poleTargets.handR } : null,
      footL: pins?.poleTargets?.footL ? { ...pins.poleTargets.footL } : null,
      footR: pins?.poleTargets?.footR ? { ...pins.poleTargets.footR } : null,
    },
    groundLock: pins?.groundLock,
    groundY: pins?.groundY,
  };
}

export function clonePose(pose: SkeletonPose): SkeletonPose {
  return {
    hip: { ...pose.hip },
    chest: { ...pose.chest },
    head: { ...pose.head },
    shoulderL: { ...pose.shoulderL },
    elbowL: { ...pose.elbowL },
    handL: { ...pose.handL },
    shoulderR: { ...pose.shoulderR },
    elbowR: { ...pose.elbowR },
    handR: { ...pose.handR },
    kneeL: { ...pose.kneeL },
    footL: { ...pose.footL },
    kneeR: { ...pose.kneeR },
    footR: { ...pose.footR },
    scarfTip: pose.scarfTip ? { ...pose.scarfTip } : { x: pose.chest.x - 28, y: pose.chest.y + 8 },
    squashX: pose.squashX ?? 1,
    stretchY: pose.stretchY ?? 1,
    ...(pose.torsoSquashX !== undefined ? { torsoSquashX: pose.torsoSquashX } : {}),
    ...(pose.torsoStretchY !== undefined ? { torsoStretchY: pose.torsoStretchY } : {}),
    ...(pose.limbStretch !== undefined ? { limbStretch: pose.limbStretch } : {}),
    ...(pose.limbThicknessScale !== undefined ? { limbThicknessScale: pose.limbThicknessScale } : {}),
    propAngle: pose.propAngle ?? -25,
    ikPins: cloneIkPins(pose.ikPins),
  };
}

export function shiftPose(pose: SkeletonPose, dx: number, dy: number): SkeletonPose {
  const next = clonePose(pose);
  for (const k of JOINT_KEYS) {
    next[k] = { x: Number((next[k].x + dx).toFixed(1)), y: Number((next[k].y + dy).toFixed(1)) };
  }
  if (next.scarfTip) {
    next.scarfTip = { x: Number((next.scarfTip.x + dx).toFixed(1)), y: Number((next.scarfTip.y + dy).toFixed(1)) };
  }
  return next;
}

export function getDefaultSkeletonPose(_species?: string, action?: string): SkeletonPose {
  const base: SkeletonPose = {
    head: { x: 200, y: 74 },
    chest: { x: 200, y: 100 },
    hip: { x: 200, y: 132 },
    shoulderL: { x: 190, y: 102 },
    elbowL: { x: 175, y: 118 },
    handL: { x: 168, y: 135 },
    shoulderR: { x: 210, y: 102 },
    elbowR: { x: 225, y: 118 },
    handR: { x: 232, y: 135 },
    kneeL: { x: 188, y: 152 },
    footL: { x: 182, y: 174 },
    kneeR: { x: 212, y: 152 },
    footR: { x: 218, y: 174 },
    scarfTip: { x: 168, y: 108 },
    squashX: 1,
    stretchY: 1,
    propAngle: -20,
  };

  switch (action) {
    case 'wave':
      return {
        ...base,
        elbowR: { x: 234, y: 88 },
        handR: { x: 248, y: 66 },
        head: { x: 198, y: 73 },
      };
    case 'walk':
      return {
        ...base,
        chest: { x: 204, y: 100 },
        head: { x: 208, y: 74 },
        elbowL: { x: 218, y: 116 },
        handL: { x: 232, y: 122 },
        elbowR: { x: 186, y: 118 },
        handR: { x: 174, y: 130 },
        kneeL: { x: 216, y: 150 },
        footL: { x: 224, y: 174 },
        kneeR: { x: 188, y: 152 },
        footR: { x: 174, y: 172 },
      };
    case 'run':
      return {
        ...base,
        hip: { x: 196, y: 136 },
        chest: { x: 212, y: 104 },
        head: { x: 222, y: 79 },
        elbowL: { x: 186, y: 112 },
        handL: { x: 174, y: 98 },
        elbowR: { x: 234, y: 112 },
        handR: { x: 248, y: 100 },
        kneeL: { x: 224, y: 146 },
        footL: { x: 238, y: 166 },
        kneeR: { x: 178, y: 150 },
        footR: { x: 158, y: 162 },
        scarfTip: { x: 162, y: 94 },
      };
    case 'jump':
      return {
        ...base,
        head: { x: 200, y: 52 },
        chest: { x: 200, y: 78 },
        hip: { x: 200, y: 110 },
        shoulderL: { x: 190, y: 80 },
        elbowL: { x: 172, y: 66 },
        handL: { x: 164, y: 48 },
        shoulderR: { x: 210, y: 80 },
        elbowR: { x: 228, y: 66 },
        handR: { x: 236, y: 48 },
        kneeL: { x: 184, y: 126 },
        footL: { x: 176, y: 144 },
        kneeR: { x: 218, y: 124 },
        footR: { x: 224, y: 140 },
        stretchY: 1.08,
        squashX: 0.94,
      };
    case 'sit':
      return {
        ...base,
        head: { x: 200, y: 96 },
        chest: { x: 198, y: 122 },
        hip: { x: 196, y: 150 },
        shoulderL: { x: 188, y: 124 },
        elbowL: { x: 178, y: 140 },
        handL: { x: 190, y: 148 },
        shoulderR: { x: 208, y: 124 },
        elbowR: { x: 218, y: 140 },
        handR: { x: 208, y: 148 },
        kneeL: { x: 222, y: 150 },
        footL: { x: 226, y: 174 },
        kneeR: { x: 218, y: 154 },
        footR: { x: 220, y: 174 },
      };
    case 'dance':
      return {
        ...base,
        head: { x: 206, y: 72 },
        chest: { x: 204, y: 98 },
        elbowL: { x: 170, y: 88 },
        handL: { x: 156, y: 68 },
        elbowR: { x: 236, y: 112 },
        handR: { x: 252, y: 94 },
        kneeL: { x: 184, y: 148 },
        footL: { x: 170, y: 172 },
        kneeR: { x: 220, y: 148 },
        footR: { x: 228, y: 168 },
      };
    default:
      return base;
  }
}

export function resolvePoleBendSign(
  root: SkeletonPoint,
  target: SkeletonPoint,
  pole: SkeletonPoint | null | undefined,
  fallbackBend: 1 | -1
): 1 | -1 {
  if (!pole) return fallbackBend;
  const vx = target.x - root.x;
  const vy = target.y - root.y;
  const px = pole.x - root.x;
  const py = pole.y - root.y;
  const cross = vx * py - vy * px;
  if (Math.abs(cross) < 1e-2) return fallbackBend;
  return cross >= 0 ? 1 : -1;
}

export function solveTwoBoneIK(
  root: SkeletonPoint,
  target: SkeletonPoint,
  len1: number,
  len2: number,
  bendSign: 1 | -1,
  pole?: SkeletonPoint | null
): { mid: SkeletonPoint; end: SkeletonPoint } {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy) || 0.001;
  const minD = Math.abs(len1 - len2) + 1;
  const maxD = len1 + len2 - 0.5;
  const d = Math.max(minD, Math.min(maxD, rawDist));

  const effectiveBend = pole ? resolvePoleBendSign(root, target, pole, bendSign) : bendSign;
  const baseAngle =
    rawDist < 0.5 && pole
      ? Math.atan2(pole.y - root.y, pole.x - root.x)
      : Math.atan2(dy, dx);
  const cosAngle = Math.max(-1, Math.min(1, (len1 * len1 + d * d - len2 * len2) / (2 * len1 * d)));
  const offsetAngle = rawDist < 0.5 && pole ? 0 : Math.acos(cosAngle);
  const jointAngle = baseAngle + effectiveBend * offsetAngle;

  const mid: SkeletonPoint = {
    x: Number((root.x + Math.cos(jointAngle) * len1).toFixed(1)),
    y: Number((root.y + Math.sin(jointAngle) * len1).toFixed(1)),
  };
  const scale = rawDist > 0.001 ? d / rawDist : 1;
  const end: SkeletonPoint = {
    x: Number((root.x + dx * scale).toFixed(1)),
    y: Number((root.y + dy * scale).toFixed(1)),
  };
  return { mid, end };
}

export const LIMB_CHAINS: Record<
  LimbEndEffector,
  {
    root: SkeletonJointKey;
    mid: SkeletonJointKey;
    end: SkeletonJointKey;
    defaultBend: 1 | -1;
    label: string;
    poleLabel: string;
  }
> = {
  handL: { root: 'shoulderL', mid: 'elbowL', end: 'handL', defaultBend: 1, label: 'Left Hand', poleLabel: 'L Elbow Pole' },
  handR: { root: 'shoulderR', mid: 'elbowR', end: 'handR', defaultBend: -1, label: 'Right Hand', poleLabel: 'R Elbow Pole' },
  footL: { root: 'hip', mid: 'kneeL', end: 'footL', defaultBend: -1, label: 'Left Foot', poleLabel: 'L Knee Pole' },
  footR: { root: 'hip', mid: 'kneeR', end: 'footR', defaultBend: 1, label: 'Right Foot', poleLabel: 'R Knee Pole' },
};

export function getLimbBoneLengths(pose: SkeletonPose, limb: LimbEndEffector): [number, number] {
  const spec = LIMB_CHAINS[limb];
  const r = pose[spec.root];
  const m = pose[spec.mid];
  const e = pose[spec.end];
  const l1 = Math.max(15, Math.hypot(m.x - r.x, m.y - r.y));
  const l2 = Math.max(15, Math.hypot(e.x - m.x, e.y - m.y));
  return [l1, l2];
}

export function getDefaultPolePoint(pose: SkeletonPose, limb: LimbEndEffector, offsetDist = 26): SkeletonPoint {
  const spec = LIMB_CHAINS[limb];
  const r = pose[spec.root];
  const m = pose[spec.mid];
  const e = pose[spec.end];
  const cx = (r.x + e.x) / 2;
  const cy = (r.y + e.y) / 2;
  const bx = m.x - cx;
  const by = m.y - cy;
  const bLen = Math.hypot(bx, by);
  let px: number;
  let py: number;
  if (bLen >= 3) {
    px = m.x + (bx / bLen) * offsetDist;
    py = m.y + (by / bLen) * offsetDist;
  } else {
    const vx = e.x - r.x;
    const vy = e.y - r.y;
    const vLen = Math.hypot(vx, vy) || 1;
    const bendSign = pose.ikPins?.bendFlip?.[limb] ?? spec.defaultBend;
    const nx = (-vy / vLen) * bendSign;
    const ny = (vx / vLen) * bendSign;
    px = m.x + nx * offsetDist;
    py = m.y + ny * offsetDist;
  }
  return {
    x: Number(Math.max(8, Math.min(STAGE_WIDTH - 8, px)).toFixed(1)),
    y: Number(Math.max(8, Math.min(STAGE_HEIGHT - 8, py)).toFixed(1)),
  };
}

export function solvePinnedLimbs(pose: SkeletonPose, lengthRefPose?: SkeletonPose): SkeletonPose {
  const next = clonePose(pose);
  const pins = next.ikPins;
  if (!pins) return next;
  const ref = lengthRefPose || pose;
  (['handL', 'handR', 'footL', 'footR'] as LimbEndEffector[]).forEach((limb) => {
    const pinTarget = pins[limb];
    const poleTarget = pins.poleTargets?.[limb];
    if (!pinTarget && !poleTarget) return;
    const spec = LIMB_CHAINS[limb];
    const [l1, l2] = getLimbBoneLengths(ref, limb);
    const target = pinTarget || next[spec.end];
    const fallbackBend = pins.bendFlip?.[limb] ?? spec.defaultBend;
    const bend = resolvePoleBendSign(next[spec.root], target, poleTarget, fallbackBend);
    const solved = solveTwoBoneIK(next[spec.root], target, l1, l2, bend, poleTarget);
    next[spec.mid] = solved.mid;
    next[spec.end] = solved.end;
    if (poleTarget) {
      pins.bendFlip = { ...(pins.bendFlip || {}), [limb]: bend };
    }
  });
  return next;
}

export function toggleLimbPin(pose: SkeletonPose, limb: LimbEndEffector): SkeletonPose {
  const next = clonePose(pose);
  const pins = cloneIkPins(next.ikPins);
  if (pins[limb]) {
    pins[limb] = null;
  } else {
    pins[limb] = { ...next[limb] };
  }
  next.ikPins = pins;
  return solvePinnedLimbs(next, pose);
}

export function toggleLimbPole(pose: SkeletonPose, limb: LimbEndEffector): SkeletonPose {
  const next = clonePose(pose);
  const pins = cloneIkPins(next.ikPins);
  const poles = { ...(pins.poleTargets || {}) };
  if (poles[limb]) {
    poles[limb] = null;
  } else {
    poles[limb] = getDefaultPolePoint(next, limb);
  }
  pins.poleTargets = poles;
  next.ikPins = pins;
  return solvePinnedLimbs(next, pose);
}

export function enableAllPoles(pose: SkeletonPose): SkeletonPose {
  const next = clonePose(pose);
  const pins = cloneIkPins(next.ikPins);
  const poles = { ...(pins.poleTargets || {}) };
  (['handL', 'handR', 'footL', 'footR'] as LimbEndEffector[]).forEach((limb) => {
    if (!poles[limb]) {
      poles[limb] = getDefaultPolePoint(next, limb);
    }
  });
  pins.poleTargets = poles;
  next.ikPins = pins;
  return solvePinnedLimbs(next, pose);
}

export function clearAllPoles(pose: SkeletonPose): SkeletonPose {
  const next = clonePose(pose);
  const pins = cloneIkPins(next.ikPins);
  pins.poleTargets = {
    handL: null,
    handR: null,
    footL: null,
    footR: null,
  };
  next.ikPins = pins;
  return next;
}

export function dragPoleVector(
  pose: SkeletonPose,
  limb: LimbEndEffector,
  target: SkeletonPoint
): SkeletonPose {
  const next = clonePose(pose);
  const pins = cloneIkPins(next.ikPins);
  const spec = LIMB_CHAINS[limb];
  const clamped: SkeletonPoint = {
    x: Number(Math.max(8, Math.min(STAGE_WIDTH - 8, target.x)).toFixed(1)),
    y: Number(Math.max(8, Math.min(STAGE_HEIGHT - 8, target.y)).toFixed(1)),
  };
  pins.poleTargets = { ...(pins.poleTargets || {}), [limb]: clamped };
  const endTarget = pins[limb] || next[spec.end];
  const fallbackBend = pins.bendFlip?.[limb] ?? spec.defaultBend;
  const bend = resolvePoleBendSign(next[spec.root], endTarget, clamped, fallbackBend);
  pins.bendFlip = { ...(pins.bendFlip || {}), [limb]: bend };
  next.ikPins = pins;

  const [l1, l2] = getLimbBoneLengths(pose, limb);
  const solved = solveTwoBoneIK(next[spec.root], endTarget, l1, l2, bend, clamped);
  next[spec.mid] = solved.mid;
  next[spec.end] = solved.end;
  return next;
}

export function flipLimbBend(pose: SkeletonPose, limb: LimbEndEffector): SkeletonPose {
  const next = clonePose(pose);
  const pins = cloneIkPins(next.ikPins);
  const spec = LIMB_CHAINS[limb];
  const currentBend = pins.bendFlip?.[limb] ?? spec.defaultBend;
  const flipped: 1 | -1 = currentBend === 1 ? -1 : 1;
  pins.bendFlip = { ...(pins.bendFlip || {}), [limb]: flipped };

  const target = pins[limb] || next[spec.end];
  const existingPole = pins.poleTargets?.[limb];
  if (existingPole) {
    const root = next[spec.root];
    const dx = target.x - root.x;
    const dy = target.y - root.y;
    const dLen = Math.hypot(dx, dy);
    if (dLen > 0.5) {
      const ux = dx / dLen;
      const uy = dy / dLen;
      const proj = (existingPole.x - root.x) * ux + (existingPole.y - root.y) * uy;
      const cx = root.x + proj * ux;
      const cy = root.y + proj * uy;
      pins.poleTargets = {
        ...(pins.poleTargets || {}),
        [limb]: {
          x: Number(Math.max(8, Math.min(STAGE_WIDTH - 8, 2 * cx - existingPole.x)).toFixed(1)),
          y: Number(Math.max(8, Math.min(STAGE_HEIGHT - 8, 2 * cy - existingPole.y)).toFixed(1)),
        },
      };
    }
  }

  next.ikPins = pins;
  const [l1, l2] = getLimbBoneLengths(pose, limb);
  const solved = solveTwoBoneIK(next[spec.root], target, l1, l2, flipped, pins.poleTargets?.[limb]);
  next[spec.mid] = solved.mid;
  next[spec.end] = solved.end;
  return next;
}

export function pinFeetToFloor(pose: SkeletonPose, floorY = 174): SkeletonPose {
  const next = clonePose(pose);
  const pins = cloneIkPins(next.ikPins);
  pins.footL = { x: next.footL.x, y: floorY };
  pins.footR = { x: next.footR.x, y: floorY };
  next.ikPins = pins;
  return solvePinnedLimbs(next, pose);
}

export function clearAllPins(pose: SkeletonPose): SkeletonPose {
  const next = clonePose(pose);
  const pins = cloneIkPins(next.ikPins);
  pins.handL = null;
  pins.handR = null;
  pins.footL = null;
  pins.footR = null;
  next.ikPins = pins;
  return next;
}

export function enforceGroundCollision(
  pose: SkeletonPose,
  floorY = 174,
  plantSnapThresholdPx = 0,
  lengthRefPose?: SkeletonPose
): SkeletonPose {
  const next = clonePose(pose);
  const ref = lengthRefPose || pose;
  const pins = cloneIkPins(next.ikPins);

  // Prevent hip/torso from sinking below the ground plane
  const minHipClearance = 14;
  if (next.hip.y > floorY - minHipClearance) {
    const liftY = floorY - minHipClearance - next.hip.y;
    next.hip = { x: next.hip.x, y: Number((next.hip.y + liftY).toFixed(1)) };
    next.chest = { x: next.chest.x, y: Number((next.chest.y + liftY).toFixed(1)) };
    next.head = { x: next.head.x, y: Number((next.head.y + liftY).toFixed(1)) };
    next.shoulderL = { x: next.shoulderL.x, y: Number((next.shoulderL.y + liftY).toFixed(1)) };
    next.shoulderR = { x: next.shoulderR.x, y: Number((next.shoulderR.y + liftY).toFixed(1)) };
    if (!pins.handL) {
      next.elbowL = { x: next.elbowL.x, y: Number((next.elbowL.y + liftY).toFixed(1)) };
      next.handL = { x: next.handL.x, y: Number((next.handL.y + liftY).toFixed(1)) };
    }
    if (!pins.handR) {
      next.elbowR = { x: next.elbowR.x, y: Number((next.elbowR.y + liftY).toFixed(1)) };
      next.handR = { x: next.handR.x, y: Number((next.handR.y + liftY).toFixed(1)) };
    }
    if (next.scarfTip) {
      next.scarfTip = { x: next.scarfTip.x, y: Number((next.scarfTip.y + liftY).toFixed(1)) };
    }
  }

  (['footL', 'footR'] as const).forEach((foot) => {
    const spec = LIMB_CHAINS[foot];
    const activePin = pins[foot];
    const currentPt = activePin ? { ...activePin } : { ...next[foot] };
    const penetratesFloor = currentPt.y > floorY;
    const withinPlantSnap = plantSnapThresholdPx > 0 && Math.abs(currentPt.y - floorY) <= plantSnapThresholdPx;

    if (penetratesFloor || withinPlantSnap || Boolean(activePin)) {
      const targetY = penetratesFloor || withinPlantSnap ? floorY : currentPt.y;
      const clampedTarget: SkeletonPoint = {
        x: Number(currentPt.x.toFixed(1)),
        y: Number(targetY.toFixed(1)),
      };
      const [l1, l2] = getLimbBoneLengths(ref, foot);
      const pole = pins.poleTargets?.[foot];
      const fallbackBend = pins.bendFlip?.[foot] ?? spec.defaultBend;
      const bend = resolvePoleBendSign(next.hip, clampedTarget, pole, fallbackBend);
      const solved = solveTwoBoneIK(next.hip, clampedTarget, l1, l2, bend, pole);
      next[spec.mid] = solved.mid;
      next[spec.end] = solved.end;
      if (activePin) {
        pins[foot] = { ...solved.end };
      }
      if (pole) {
        pins.bendFlip = { ...(pins.bendFlip || {}), [foot]: bend };
      }
    }
  });

  next.ikPins = pins;
  return next;
}

export function autoPlantWalkCycle(
  keyframes: AnimationKeyframe[],
  floorY = 174
): AnimationKeyframe[] {
  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
  if (sorted.length === 0) return [];
  const refPose = sorted[0].pose;
  const contactThreshold = 4.0;

  return sorted.map((kf) => {
    const next = clonePose(kf.pose);
    const pins = cloneIkPins(next.ikPins);
    pins.groundLock = true;
    pins.groundY = floorY;

    // Infer facing direction (+1 right if leaning forward or arms/knees point right, else -1)
    const leanDx = next.head.x - next.hip.x;
    const facingRight = leanDx >= -1;
    const kneeBend: 1 | -1 = facingRight ? -1 : 1;

    (['footL', 'footR'] as const).forEach((foot) => {
      const spec = LIMB_CHAINS[foot];
      const rawPt = next[foot];
      const clampedY = Math.min(floorY, rawPt.y);
      const isStance = rawPt.y >= floorY - contactThreshold;
      const targetPt: SkeletonPoint = {
        x: Number(rawPt.x.toFixed(1)),
        y: Number((isStance ? floorY : clampedY).toFixed(1)),
      };

      // Set clean knee pole ahead of torso if not already user-customized
      const existingPole = pins.poleTargets?.[foot];
      const kneePole: SkeletonPoint =
        existingPole || {
          x: Number((next.hip.x + (facingRight ? 32 : -32)).toFixed(1)),
          y: Number((Math.min(floorY - 8, (next.hip.y + floorY) * 0.52)).toFixed(1)),
        };
      pins.poleTargets = { ...(pins.poleTargets || {}), [foot]: kneePole };
      const bend = pins.bendFlip?.[foot] ?? kneeBend;
      pins.bendFlip = { ...(pins.bendFlip || {}), [foot]: bend };

      const [l1, l2] = getLimbBoneLengths(refPose, foot);
      const solved = solveTwoBoneIK(next.hip, targetPt, l1, l2, bend, kneePole);
      next[spec.mid] = solved.mid;
      next[spec.end] = solved.end;

      // Plant stance foot in ikPins; leave swing foot unpinned so it travels freely in the air
      pins[foot] = isStance ? { ...solved.end } : null;
    });

    next.ikPins = pins;
    return {
      ...kf,
      pose: enforceGroundCollision(next, floorY, 2.0, refPose),
    };
  });
}

export function applyJointDrag(
  pose: SkeletonPose,
  joint: SkeletonJointKey | 'scarfTip',
  target: SkeletonPoint,
  useIk: boolean,
  options?: { groundLock?: boolean; groundY?: number }
): SkeletonPose {
  const next = clonePose(pose);
  const groundLock = options?.groundLock ?? Boolean(pose.ikPins?.groundLock);
  const floorY = options?.groundY ?? pose.ikPins?.groundY ?? 174;
  const maxFootY = groundLock && (joint === 'footL' || joint === 'footR') ? floorY : STAGE_HEIGHT - 12;

  const clamped: SkeletonPoint = {
    x: Number(Math.max(12, Math.min(STAGE_WIDTH - 12, target.x)).toFixed(1)),
    y: Number(Math.max(12, Math.min(maxFootY, target.y)).toFixed(1)),
  };

  const finalize = (solved: SkeletonPose): SkeletonPose =>
    groundLock ? enforceGroundCollision(solved, floorY, 1.5, pose) : solved;

  if (joint === 'scarfTip') {
    next.scarfTip = clamped;
    return next;
  }

  if (useIk && joint === 'hip') {
    const dx = clamped.x - next.hip.x;
    const dy = clamped.y - next.hip.y;
    const pins = cloneIkPins(next.ikPins);
    const hasPinnedFoot = Boolean(pins.footL || pins.footR);
    next.hip = clamped;
    next.chest = { x: next.chest.x + dx, y: next.chest.y + dy };
    next.head = { x: next.head.x + dx, y: next.head.y + dy };
    next.shoulderL = { x: next.shoulderL.x + dx, y: next.shoulderL.y + dy };
    next.shoulderR = { x: next.shoulderR.x + dx, y: next.shoulderR.y + dy };
    if (next.scarfTip) next.scarfTip = { x: next.scarfTip.x + dx, y: next.scarfTip.y + dy };

    // Translate unpinned arms and unpinned arm poles cleanly with body
    if (!pins.handL) {
      next.elbowL = { x: next.elbowL.x + dx, y: next.elbowL.y + dy };
      next.handL = { x: next.handL.x + dx, y: next.handL.y + dy };
      if (pins.poleTargets?.handL) {
        pins.poleTargets.handL = { x: pins.poleTargets.handL.x + dx, y: pins.poleTargets.handL.y + dy };
      }
    }
    if (!pins.handR) {
      next.elbowR = { x: next.elbowR.x + dx, y: next.elbowR.y + dy };
      next.handR = { x: next.handR.x + dx, y: next.handR.y + dy };
      if (pins.poleTargets?.handR) {
        pins.poleTargets.handR = { x: pins.poleTargets.handR.x + dx, y: pins.poleTargets.handR.y + dy };
      }
    }

    // If user didn't lock feet yet, keep floor-level plant behavior if no pins exist,
    // or translate unpinned feet + poles cleanly with hip when another foot is pinned.
    if (!pins.footL) {
      if (!hasPinnedFoot) {
        const [l1, l2] = getLimbBoneLengths(pose, 'footL');
        const poleL = pins.poleTargets?.footL;
        const bendL = resolvePoleBendSign(next.hip, next.footL, poleL, pins.bendFlip?.footL ?? -1);
        const ikL = solveTwoBoneIK(next.hip, next.footL, l1, l2, bendL, poleL);
        next.kneeL = ikL.mid;
        next.footL = ikL.end;
      } else {
        next.kneeL = { x: next.kneeL.x + dx, y: next.kneeL.y + dy };
        next.footL = { x: next.footL.x + dx, y: next.footL.y + dy };
        if (pins.poleTargets?.footL) {
          pins.poleTargets.footL = { x: pins.poleTargets.footL.x + dx, y: pins.poleTargets.footL.y + dy };
        }
      }
    }
    if (!pins.footR) {
      if (!hasPinnedFoot) {
        const [r1, r2] = getLimbBoneLengths(pose, 'footR');
        const poleR = pins.poleTargets?.footR;
        const bendR = resolvePoleBendSign(next.hip, next.footR, poleR, pins.bendFlip?.footR ?? 1);
        const ikR = solveTwoBoneIK(next.hip, next.footR, r1, r2, bendR, poleR);
        next.kneeR = ikR.mid;
        next.footR = ikR.end;
      } else {
        next.kneeR = { x: next.kneeR.x + dx, y: next.kneeR.y + dy };
        next.footR = { x: next.footR.x + dx, y: next.footR.y + dy };
        if (pins.poleTargets?.footR) {
          pins.poleTargets.footR = { x: pins.poleTargets.footR.x + dx, y: pins.poleTargets.footR.y + dy };
        }
      }
    }
    next.ikPins = pins;

    return finalize(solvePinnedLimbs(next, pose));
  }

  if (useIk && joint === 'chest') {
    const dx = clamped.x - next.chest.x;
    const dy = clamped.y - next.chest.y;
    const pins = cloneIkPins(next.ikPins);
    next.chest = clamped;
    next.head = { x: next.head.x + dx, y: next.head.y + dy };
    next.shoulderL = { x: next.shoulderL.x + dx, y: next.shoulderL.y + dy };
    next.shoulderR = { x: next.shoulderR.x + dx, y: next.shoulderR.y + dy };
    if (next.scarfTip) next.scarfTip = { x: next.scarfTip.x + dx, y: next.scarfTip.y + dy };
    if (!pins.handL) {
      next.elbowL = { x: next.elbowL.x + dx, y: next.elbowL.y + dy };
      next.handL = { x: next.handL.x + dx, y: next.handL.y + dy };
      if (pins.poleTargets?.handL) {
        pins.poleTargets.handL = { x: pins.poleTargets.handL.x + dx, y: pins.poleTargets.handL.y + dy };
      }
    }
    if (!pins.handR) {
      next.elbowR = { x: next.elbowR.x + dx, y: next.elbowR.y + dy };
      next.handR = { x: next.handR.x + dx, y: next.handR.y + dy };
      if (pins.poleTargets?.handR) {
        pins.poleTargets.handR = { x: pins.poleTargets.handR.x + dx, y: pins.poleTargets.handR.y + dy };
      }
    }
    next.ikPins = pins;
    return finalize(solvePinnedLimbs(next, pose));
  }

  if (useIk && (joint === 'shoulderL' || joint === 'shoulderR')) {
    const isLeft = joint === 'shoulderL';
    const handKey: LimbEndEffector = isLeft ? 'handL' : 'handR';
    const elbowKey = isLeft ? 'elbowL' : 'elbowR';
    const dx = clamped.x - next[joint].x;
    const dy = clamped.y - next[joint].y;
    next[joint] = clamped;
    if (!next.ikPins?.[handKey]) {
      next[elbowKey] = { x: next[elbowKey].x + dx, y: next[elbowKey].y + dy };
      next[handKey] = { x: next[handKey].x + dx, y: next[handKey].y + dy };
      if (next.ikPins?.poleTargets?.[handKey]) {
        const pins = cloneIkPins(next.ikPins);
        const curPole = pins.poleTargets?.[handKey];
        if (curPole) {
          pins.poleTargets = { ...(pins.poleTargets || {}), [handKey]: { x: curPole.x + dx, y: curPole.y + dy } };
        }
        next.ikPins = pins;
      }
    }
    return finalize(solvePinnedLimbs(next, pose));
  }

  if (useIk && (joint === 'handL' || joint === 'handR' || joint === 'footL' || joint === 'footR')) {
    const spec = LIMB_CHAINS[joint];
    const [l1, l2] = getLimbBoneLengths(pose, joint);
    const pole = next.ikPins?.poleTargets?.[joint];
    const fallbackBend = next.ikPins?.bendFlip?.[joint] ?? spec.defaultBend;
    const bend = resolvePoleBendSign(next[spec.root], clamped, pole, fallbackBend);
    const res = solveTwoBoneIK(next[spec.root], clamped, l1, l2, bend, pole);
    next[spec.mid] = res.mid;
    next[spec.end] = res.end;
    const pins = cloneIkPins(next.ikPins);
    if (pins[joint]) {
      pins[joint] = { ...res.end };
    }
    if (pole) {
      pins.bendFlip = { ...(pins.bendFlip || {}), [joint]: bend };
    }
    next.ikPins = pins;
    return finalize(next);
  }

  next[joint] = clamped;
  return finalize(solvePinnedLimbs(next, pose));
}

export interface EasingCurveOption {
  id: AnimationEasing;
  label: string;
  description: string;
  featured: boolean;
}

export const EASING_CURVE_OPTIONS: EasingCurveOption[] = [
  { id: 'linear', label: 'Linear', description: 'Constant mechanical spacing', featured: true },
  { id: 'ease_in_out', label: 'Ease-In-Out', description: 'Smooth acceleration & settle', featured: true },
  { id: 'bounce', label: 'Bounce', description: 'Elastic floor impact rebound', featured: true },
  { id: 'anticipation', label: 'Anticipation', description: 'Wind-up recoil before motion', featured: true },
  { id: 'ease_in', label: 'Ease In', description: 'Slow start, fast exit', featured: false },
  { id: 'ease_out', label: 'Ease Out', description: 'Fast start, soft landing', featured: false },
  { id: 'snappy_overshoot', label: 'Overshoot', description: 'Snap slightly past target', featured: false },
  { id: 'hold', label: 'Hold', description: 'Step hold until next key', featured: false },
];

export function evaluateEasing(t: number, easing: AnimationEasing): number {
  const x = Math.max(0, Math.min(1, t));
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  switch (easing) {
    case 'hold':
      return 0;
    case 'ease_in':
      return x * x * x;
    case 'ease_out':
      return 1 - Math.pow(1 - x, 3);
    case 'ease_in_out':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      let v = x;
      if (v < 1 / d1) {
        return n1 * v * v;
      }
      if (v < 2 / d1) {
        v -= 1.5 / d1;
        return n1 * v * v + 0.75;
      }
      if (v < 2.5 / d1) {
        v -= 2.25 / d1;
        return n1 * v * v + 0.9375;
      }
      v -= 2.625 / d1;
      return n1 * v * v + 0.984375;
    }
    case 'anticipation': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return c3 * x * x * x - c1 * x * x;
    }
    case 'snappy_overshoot': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
    }
    default:
      return x;
  }
}

export function sampleEasingCurvePoints(
  easing: AnimationEasing,
  steps = 28
): Array<{ t: number; value: number }> {
  const count = Math.max(8, Math.round(steps));
  const pts: Array<{ t: number; value: number }> = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    pts.push({ t, value: evaluateEasing(t, easing) });
  }
  return pts;
}

export function lerpPoint(a: SkeletonPoint, b: SkeletonPoint, t: number): SkeletonPoint {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

export function lerpPose(
  a: SkeletonPose,
  b: SkeletonPose,
  t: number,
  options?: { groundLock?: boolean; groundY?: number }
): SkeletonPose {
  const out = clonePose(a);
  for (const k of JOINT_KEYS) {
    out[k] = lerpPoint(a[k], b[k], t);
  }
  out.scarfTip = lerpPoint(
    a.scarfTip || { x: a.chest.x - 24, y: a.chest.y + 8 },
    b.scarfTip || { x: b.chest.x - 24, y: b.chest.y + 8 },
    t
  );
  out.squashX = (a.squashX ?? 1) + ((b.squashX ?? 1) - (a.squashX ?? 1)) * t;
  out.stretchY = (a.stretchY ?? 1) + ((b.stretchY ?? 1) - (a.stretchY ?? 1)) * t;
  if (a.torsoSquashX !== undefined || b.torsoSquashX !== undefined) {
    const tA = a.torsoSquashX ?? a.squashX ?? 1;
    const tB = b.torsoSquashX ?? b.squashX ?? 1;
    out.torsoSquashX = Number((tA + (tB - tA) * t).toFixed(3));
  }
  if (a.torsoStretchY !== undefined || b.torsoStretchY !== undefined) {
    const tA = a.torsoStretchY ?? a.stretchY ?? 1;
    const tB = b.torsoStretchY ?? b.stretchY ?? 1;
    out.torsoStretchY = Number((tA + (tB - tA) * t).toFixed(3));
  }
  if (a.limbStretch !== undefined || b.limbStretch !== undefined) {
    const lA = a.limbStretch ?? 1;
    const lB = b.limbStretch ?? 1;
    out.limbStretch = Number((lA + (lB - lA) * t).toFixed(3));
  }
  if (a.limbThicknessScale !== undefined || b.limbThicknessScale !== undefined) {
    const wA = a.limbThicknessScale ?? 1;
    const wB = b.limbThicknessScale ?? 1;
    out.limbThicknessScale = Number((wA + (wB - wA) * t).toFixed(3));
  }
  out.propAngle = (a.propAngle ?? -20) + ((b.propAngle ?? -20) - (a.propAngle ?? -20)) * t;

  const pinsA = a.ikPins;
  const pinsB = b.ikPins;
  const groundLock = options?.groundLock ?? Boolean(pinsA?.groundLock || pinsB?.groundLock);
  const groundY = options?.groundY ?? pinsA?.groundY ?? pinsB?.groundY ?? 174;
  const refPose = t < 0.5 ? a : b;

  if (pinsA || pinsB || groundLock) {
    const mergedPins = cloneIkPins(refPose.ikPins);
    (['handL', 'handR', 'footL', 'footR'] as LimbEndEffector[]).forEach((limb) => {
      const pa = pinsA?.[limb];
      const pb = pinsB?.[limb];
      // Only lock/plant limb across the span when both endpoints anchor it (prevents sticking on lift-off)
      if (pa && pb) {
        mergedPins[limb] = lerpPoint(pa, pb, t);
      } else {
        mergedPins[limb] = null;
      }
      const paPole = pinsA?.poleTargets?.[limb];
      const pbPole = pinsB?.poleTargets?.[limb];
      if (paPole && pbPole) {
        mergedPins.poleTargets = { ...(mergedPins.poleTargets || {}), [limb]: lerpPoint(paPole, pbPole, t) };
      }
    });
    mergedPins.groundLock = groundLock;
    mergedPins.groundY = groundY;
    out.ikPins = mergedPins;

    const solved = solvePinnedLimbs(out, refPose);
    return groundLock ? enforceGroundCollision(solved, groundY, 0, refPose) : solved;
  }

  return out;
}

const clampVal = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function evalCubicBezierPoint(
  p0: SkeletonPoint,
  c1: SkeletonPoint,
  c2: SkeletonPoint,
  p3: SkeletonPoint,
  t: number
): SkeletonPoint {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const b0 = uu * u;
  const b1 = 3 * uu * t;
  const b2 = 3 * u * tt;
  const b3 = tt * t;
  return {
    x: Number((b0 * p0.x + b1 * c1.x + b2 * c2.x + b3 * p3.x).toFixed(2)),
    y: Number((b0 * p0.y + b1 * c1.y + b2 * c2.y + b3 * p3.y).toFixed(2)),
  };
}

export function resolveMotionArcSegmentControls(
  sorted: AnimationKeyframe[],
  segIndex: number,
  limb: LimbEndEffector,
  curvature = DEFAULT_MOTION_PATH_CONFIG.predictiveCurvature,
  floorY = 174,
  groundLock = true
): MotionPathArcSegment {
  const prev = sorted[segIndex];
  const next = sorted[segIndex + 1];
  const p0 = { ...prev.pose[limb] };
  const p3 = { ...next.pose[limb] };
  const dx = p3.x - p0.x;
  const dy = p3.y - p0.y;
  const chord = Math.hypot(dx, dy);
  const isFoot = limb === 'footL' || limb === 'footR';
  const bothPinned = Boolean(prev.pose.ikPins?.[limb] && next.pose.ikPins?.[limb]);
  const bothOnFloor = isFoot && Math.abs(p0.y - floorY) <= 1.8 && Math.abs(p3.y - floorY) <= 1.8;
  const customOut = prev.motionArcs?.[limb]?.out || null;
  const customIn = next.motionArcs?.[limb]?.in || null;
  const hasCustomHandles = Boolean(customOut || customIn);
  const isPlantedFloorSpan = !hasCustomHandles && (bothPinned || bothOnFloor || chord <= 2.5);

  const tension = clampVal(curvature, 0.05, 0.75);
  const handleGain = (tension / 0.28) * 0.34;

  let c1Default: SkeletonPoint;
  let c2Default: SkeletonPoint;

  if (isPlantedFloorSpan || prev.easing === 'hold') {
    c1Default = lerpPoint(p0, p3, 0.33);
    c2Default = lerpPoint(p0, p3, 0.67);
  } else {
    const pBefore = segIndex > 0 ? sorted[segIndex - 1].pose[limb] : null;
    const pAfter = segIndex + 2 < sorted.length ? sorted[segIndex + 2].pose[limb] : null;

    let vx0 = pBefore ? (p3.x - pBefore.x) * 0.5 : dx * 0.85;
    let vy0 = pBefore ? (p3.y - pBefore.y) * 0.5 : dy * 0.85;
    let vx3 = pAfter ? (pAfter.x - p0.x) * 0.5 : dx * 0.85;
    let vy3 = pAfter ? (pAfter.y - p0.y) * 0.5 : dy * 0.85;

    // Give collinear / 2-key arcs an anatomical upward lift bias instead of flat straight chords
    const collinearCheck0 = chord > 4 ? Math.abs(vx0 * dy - vy0 * dx) / chord : 0;
    const collinearCheck3 = chord > 4 ? Math.abs(vx3 * dy - vy3 * dx) / chord : 0;
    if (collinearCheck0 < 2.2) {
      vy0 -= Math.min(26, chord * 0.42);
    }
    if (collinearCheck3 < 2.2) {
      vy3 += Math.min(26, chord * 0.42);
    }

    const clampHandle = (rx: number, ry: number): { hx: number; hy: number } => {
      let hx = rx * handleGain;
      let hy = ry * handleGain;
      const maxLen = Math.max(6, chord * 0.68);
      const len = Math.hypot(hx, hy);
      if (len > maxLen && len > 0.001) {
        const s = maxLen / len;
        hx *= s;
        hy *= s;
      }
      return { hx, hy };
    };

    const h1 = clampHandle(vx0, vy0);
    const h2 = clampHandle(vx3, vy3);
    const maxY = groundLock && isFoot ? floorY : STAGE_HEIGHT + 30;
    c1Default = {
      x: Number(clampVal(p0.x + h1.hx, -30, STAGE_WIDTH + 30).toFixed(1)),
      y: Number(clampVal(p0.y + h1.hy, -30, maxY).toFixed(1)),
    };
    c2Default = {
      x: Number(clampVal(p3.x - h2.hx, -30, STAGE_WIDTH + 30).toFixed(1)),
      y: Number(clampVal(p3.y - h2.hy, -30, maxY).toFixed(1)),
    };
  }

  const clampY = groundLock && isFoot ? floorY : STAGE_HEIGHT + 40;
  const c1 = customOut
    ? {
        x: Number(clampVal(customOut.x, -40, STAGE_WIDTH + 40).toFixed(1)),
        y: Number(clampVal(customOut.y, -40, clampY).toFixed(1)),
      }
    : c1Default;
  const c2 = customIn
    ? {
        x: Number(clampVal(customIn.x, -40, STAGE_WIDTH + 40).toFixed(1)),
        y: Number(clampVal(customIn.y, -40, clampY).toFixed(1)),
      }
    : c2Default;

  return {
    limb,
    fromFrame: prev.frame,
    toFrame: next.frame,
    p0,
    c1,
    c2,
    p3,
    hasCustomHandles,
    isPlantedFloorSpan,
  };
}

function sampleBaseKeyframedPose(
  sorted: AnimationKeyframe[],
  frameFloat: number,
  fallbackPose?: SkeletonPose,
  groundLock?: boolean,
  groundY?: number
): {
  pose: SkeletonPose;
  smear: boolean;
  impactBurst: boolean;
  cameraShake: number;
  activeKeyframe: AnimationKeyframe | null;
} {
  const applyGroundIfEnabled = (pose: SkeletonPose): SkeletonPose => {
    const useGround = groundLock ?? Boolean(pose.ikPins?.groundLock);
    const floorY = groundY ?? pose.ikPins?.groundY ?? 174;
    return useGround ? enforceGroundCollision(pose, floorY, 0, pose) : pose;
  };

  if (sorted.length === 0) {
    return {
      pose: applyGroundIfEnabled(clonePose(fallbackPose || getDefaultSkeletonPose('stickman'))),
      smear: false,
      impactBurst: false,
      cameraShake: 0,
      activeKeyframe: null,
    };
  }

  const f = Math.max(0, frameFloat);
  if (sorted.length === 1 || f <= sorted[0].frame) {
    const k = sorted[0];
    return {
      pose: applyGroundIfEnabled(clonePose(k.pose)),
      smear: Boolean(k.smear),
      impactBurst: Boolean(k.impactBurst),
      cameraShake: k.cameraShake || 0,
      activeKeyframe: k,
    };
  }

  const last = sorted[sorted.length - 1];
  if (f >= last.frame) {
    return {
      pose: applyGroundIfEnabled(clonePose(last.pose)),
      smear: Boolean(last.smear),
      impactBurst: Boolean(last.impactBurst),
      cameraShake: last.cameraShake || 0,
      activeKeyframe: last,
    };
  }

  let segIdx = 0;
  let prev = sorted[0];
  let next = last;
  for (let i = 0; i < sorted.length - 1; i++) {
    if (f >= sorted[i].frame && f <= sorted[i + 1].frame) {
      segIdx = i;
      prev = sorted[i];
      next = sorted[i + 1];
      break;
    }
  }

  const span = Math.max(1, next.frame - prev.frame);
  const rawT = (f - prev.frame) / span;
  const easedT = evaluateEasing(rawT, prev.easing);

  const lerped = lerpPose(prev.pose, next.pose, easedT, {
    groundLock,
    groundY,
  });

  // Trace wrist & ankle keyframes along curved cubic Bezier motion arcs (custom or predictive) with 2-Bone IK
  const effectiveGroundLock = groundLock ?? Boolean(lerped.ikPins?.groundLock);
  const effectiveFloorY = groundY ?? lerped.ikPins?.groundY ?? 174;
  if (prev.easing !== 'hold' && easedT > 0.001 && easedT < 0.999) {
    const refPose = rawT < 0.5 ? prev.pose : next.pose;
    for (const limb of LIMB_END_EFFECTORS) {
      const seg = resolveMotionArcSegmentControls(
        sorted,
        segIdx,
        limb,
        DEFAULT_MOTION_PATH_CONFIG.predictiveCurvature,
        effectiveFloorY,
        effectiveGroundLock
      );
      if (seg.isPlantedFloorSpan && !seg.hasCustomHandles) continue;

      const rawArcPt = evalCubicBezierPoint(seg.p0, seg.c1, seg.c2, seg.p3, easedT);
      const isFoot = limb === 'footL' || limb === 'footR';
      const targetPt: SkeletonPoint =
        effectiveGroundLock && isFoot ? { x: rawArcPt.x, y: Math.min(effectiveFloorY, rawArcPt.y) } : rawArcPt;
      if (Math.hypot(targetPt.x - lerped[limb].x, targetPt.y - lerped[limb].y) <= 0.1) continue;

      const spec = LIMB_CHAINS[limb];
      const [a1, a2] = getLimbBoneLengths(prev.pose, limb);
      const [b1, b2] = getLimbBoneLengths(next.pose, limb);
      const l1 = a1 + (b1 - a1) * easedT;
      const l2 = a2 + (b2 - a2) * easedT;
      const pole = lerped.ikPins?.poleTargets?.[limb] ?? refPose.ikPins?.poleTargets?.[limb] ?? null;
      const fallbackBend =
        lerped.ikPins?.bendFlip?.[limb] ?? refPose.ikPins?.bendFlip?.[limb] ?? spec.defaultBend;
      const bend = resolvePoleBendSign(lerped[spec.root], targetPt, pole, fallbackBend);
      const solved = solveTwoBoneIK(lerped[spec.root], targetPt, l1, l2, bend, pole);
      lerped[spec.mid] = solved.mid;
      lerped[spec.end] = solved.end;
      if (lerped.ikPins?.[limb]) {
        lerped.ikPins[limb] = { ...solved.end };
      }
    }
  }

  return {
    pose: applyGroundIfEnabled(lerped),
    smear: Boolean((prev.smear && rawT < 0.75) || (next.smear && rawT > 0.75)),
    impactBurst: Boolean((prev.impactBurst && rawT < 0.35) || (next.impactBurst && rawT > 0.85)),
    cameraShake: Math.max(rawT < 0.4 ? prev.cameraShake || 0 : 0, rawT > 0.8 ? next.cameraShake || 0 : 0),
    activeKeyframe: rawT < 0.5 ? prev : next,
  };
}

function computeImpactAndVelocityAtFrame(
  sorted: AnimationKeyframe[],
  frameFloat: number,
  config: AutoSquashStretchConfig,
  groundLock?: boolean,
  groundY = 174
): SquashStretchCurvePoint {
  const lastF = sorted.length > 0 ? sorted[sorted.length - 1].frame : 0;
  const fPrev = Math.max(0, frameFloat - 1);
  const fNext = Math.min(lastF, frameFloat + 1);
  const dt = Math.max(0.5, fNext - fPrev);

  const sPrev = sampleBaseKeyframedPose(sorted, fPrev, undefined, groundLock, groundY);
  const sCurr = sampleBaseKeyframedPose(sorted, frameFloat, undefined, groundLock, groundY);
  const sNext = sampleBaseKeyframedPose(sorted, fNext, undefined, groundLock, groundY);

  const pPrev = sPrev.pose;
  const pCurr = sCurr.pose;
  const pNext = sNext.pose;

  const hipVx = (pNext.hip.x - pPrev.hip.x) / dt;
  const hipVy = (pNext.hip.y - pPrev.hip.y) / dt;
  const hipSpeed = Math.hypot(hipVx, hipVy);

  const maxLimbSpeed =
    Math.max(
      Math.hypot(pNext.handL.x - pPrev.handL.x, pNext.handL.y - pPrev.handL.y),
      Math.hypot(pNext.handR.x - pPrev.handR.x, pNext.handR.y - pPrev.handR.y),
      Math.hypot(pNext.footL.x - pPrev.footL.x, pNext.footL.y - pPrev.footL.y),
      Math.hypot(pNext.footR.x - pPrev.footR.x, pNext.footR.y - pPrev.footR.y)
    ) / dt;

  const footLift = Math.max(0, groundY - Math.max(pCurr.footL.y, pCurr.footR.y));
  const isAirborne = footLift > 2.5;

  // Detect impact keyframes: explicit impactBurst/cameraShake/note OR airborne -> floor landing transition OR sharp crouch bounce
  let impactWave = 0;
  let nearestImpact = false;
  for (let idx = 0; idx < sorted.length; idx++) {
    const kf = sorted[idx];
    const df = frameFloat - kf.frame;
    if (df < -1.2 || df > 6) continue;

    const kNote = (kf.note || '').toLowerCase();
    const explicitImpact =
      Boolean(kf.impactBurst) ||
      (kf.cameraShake || 0) >= 2 ||
      /land|impact|stomp|hit|squash|crash|slam|recoil/.test(kNote);

    let kinematicLanding = false;
    if (idx > 0) {
      const prevK = sorted[idx - 1];
      const prevAir = Math.max(0, groundY - Math.max(prevK.pose.footL.y, prevK.pose.footR.y)) > 2.5;
      const currGround = Math.max(0, groundY - Math.max(kf.pose.footL.y, kf.pose.footR.y)) <= 2.5;
      const hipDropDelta = kf.pose.hip.y - prevK.pose.hip.y;
      if (prevAir && currGround && hipDropDelta > 4) {
        kinematicLanding = true;
      }
      if (!prevAir && currGround && idx + 1 < sorted.length) {
        const nextK = sorted[idx + 1];
        const vyBefore = (kf.pose.hip.y - prevK.pose.hip.y) / Math.max(1, kf.frame - prevK.frame);
        const vyAfter = (nextK.pose.hip.y - kf.pose.hip.y) / Math.max(1, nextK.frame - kf.frame);
        if (vyBefore > 1.8 && vyAfter < -1.2) {
          kinematicLanding = true;
        }
      }
    }

    if (explicitImpact || kinematicLanding) {
      if (Math.abs(df) <= 0.75) nearestImpact = true;
      let wave = 0;
      if (df < 0) {
        // Pre-impact lead-in compression
        wave = -config.impactSquashAmount * (1 + df * 0.65);
      } else {
        // Damped spring impact compression -> elastic rebound overshoot -> settle
        wave = -config.impactSquashAmount * Math.exp(-df * 0.62) * Math.cos(df * 1.15);
      }
      if (Math.abs(wave) > Math.abs(impactWave)) {
        impactWave = wave;
      }
    }
  }

  const speedTrigger = hipSpeed > 2.2 || (isAirborne && Math.abs(hipVy) > 1.5);
  const torsoVelStretch = speedTrigger
    ? clampVal(
        (Math.max(0, Math.abs(hipVy) - 1.2) * 0.048 + Math.max(0, hipSpeed - 2.0) * 0.025) *
          config.velocityStretchSensitivity,
        0,
        0.26
      )
    : 0;
  const limbVelStretch =
    maxLimbSpeed > 5.5 || sCurr.smear
      ? clampVal(
          (Math.max(0, maxLimbSpeed - 5.2) * 0.022 + (sCurr.smear ? 0.1 : 0)) * config.velocityStretchSensitivity,
          0,
          0.26
        )
      : 0;

  const autoDev = (impactWave + torsoVelStretch) * config.intensity;
  const baseStretch = pCurr.stretchY ?? 1;
  const baseDev = baseStretch - 1;
  const combinedDev = baseDev + autoDev * (1 - Math.min(0.6, Math.abs(baseDev) * 1.4));
  const torsoStretchY = Number(clampVal(1 + combinedDev, 0.7, 1.32).toFixed(3));
  const torsoSquashX = Number(
    clampVal(
      config.preserveVolume ? 1 / Math.sqrt(torsoStretchY) : 2 - torsoStretchY,
      0.78,
      1.32
    ).toFixed(3)
  );

  const limbImpactComp = impactWave < -0.04 ? Math.abs(impactWave) * 0.55 * config.intensity : 0;
  const limbDelta = ((torsoStretchY - 1) * 0.5 + (limbVelStretch * config.intensity - limbImpactComp)) * config.limbDeformRatio;
  const limbStretch = Number(clampVal(1 + limbDelta, 0.8, 1.28).toFixed(3));
  const limbThicknessScale = Number(
    clampVal(config.preserveVolume ? 1 / Math.sqrt(limbStretch) : 1, 0.82, 1.22).toFixed(3)
  );

  const isJumpPeakOrTakeoff = Boolean((isAirborne && (torsoVelStretch > 0.04 || limbVelStretch > 0.05)) || sCurr.smear);

  return {
    frame: Math.round(frameFloat),
    torsoSquashX,
    torsoStretchY,
    limbStretch,
    limbThicknessScale,
    velocityPx: Number(Math.max(hipSpeed, maxLimbSpeed).toFixed(1)),
    isImpact: nearestImpact || impactWave < -0.1,
    isJumpPeakOrTakeoff,
  };
}

export function extractSquashStretchCurve(
  keyframes: AnimationKeyframe[],
  config: Partial<AutoSquashStretchConfig> = {},
  floorY = 174
): SquashStretchCurvePoint[] {
  const sorted = [...(keyframes || [])].sort((a, b) => a.frame - b.frame);
  if (sorted.length === 0) return [];
  const cfg: AutoSquashStretchConfig = { ...DEFAULT_AUTO_SQUASH_STRETCH, ...config };
  const lastFrame = Math.max(12, sorted[sorted.length - 1].frame);
  const points: SquashStretchCurvePoint[] = [];
  for (let f = 0; f <= lastFrame; f++) {
    if (!cfg.enabled) {
      const base = sampleBaseKeyframedPose(sorted, f, undefined, true, floorY).pose;
      const st = Number((base.torsoStretchY ?? base.stretchY ?? 1).toFixed(3));
      const sq = Number((base.torsoSquashX ?? base.squashX ?? 1).toFixed(3));
      const ls = Number((base.limbStretch ?? 1).toFixed(3));
      const lt = Number((base.limbThicknessScale ?? 1).toFixed(3));
      points.push({
        frame: f,
        torsoSquashX: sq,
        torsoStretchY: st,
        limbStretch: ls,
        limbThicknessScale: lt,
        velocityPx: 0,
        isImpact: st <= 0.9,
        isJumpPeakOrTakeoff: st >= 1.08,
      });
    } else {
      points.push(computeImpactAndVelocityAtFrame(sorted, f, cfg, undefined, floorY));
    }
  }
  return points;
}

export function applyAutoSquashStretchToKeyframes(
  keyframes: AnimationKeyframe[],
  config: Partial<AutoSquashStretchConfig> = {},
  floorY = 174
): AnimationKeyframe[] {
  const sorted = [...(keyframes || [])].sort((a, b) => a.frame - b.frame);
  const cfg: AutoSquashStretchConfig = { ...DEFAULT_AUTO_SQUASH_STRETCH, enabled: true, ...config };
  return sorted.map((kf) => {
    const pt = computeImpactAndVelocityAtFrame(sorted, kf.frame, cfg, kf.pose.ikPins?.groundLock, floorY);
    const nextPose = clonePose(kf.pose);
    nextPose.squashX = pt.torsoSquashX;
    nextPose.stretchY = pt.torsoStretchY;
    nextPose.torsoSquashX = pt.torsoSquashX;
    nextPose.torsoStretchY = pt.torsoStretchY;
    nextPose.limbStretch = pt.limbStretch;
    nextPose.limbThicknessScale = pt.limbThicknessScale;
    return {
      ...kf,
      pose: nextPose,
    };
  });
}

export function deformPoseTorsoAndLimbs(pose: SkeletonPose): {
  pose: SkeletonPose;
  limbThicknessScale: number;
  headRxScale: number;
  headRyScale: number;
} {
  const torsoSqX = clampVal(pose.torsoSquashX ?? pose.squashX ?? 1, 0.72, 1.38);
  const torsoStY = clampVal(pose.torsoStretchY ?? pose.stretchY ?? 1, 0.68, 1.38);
  const limbSt = clampVal(pose.limbStretch ?? 1 + (torsoStY - 1) * 0.45, 0.78, 1.32);
  const limbThicknessScale = clampVal(pose.limbThicknessScale ?? 1 / Math.sqrt(limbSt), 0.8, 1.24);
  const headRxScale = clampVal(1 + (torsoSqX - 1) * 0.65, 0.84, 1.22);
  const headRyScale = clampVal(1 + (torsoStY - 1) * 0.65, 0.82, 1.22);

  if (
    Math.abs(torsoSqX - 1) < 0.005 &&
    Math.abs(torsoStY - 1) < 0.005 &&
    Math.abs(limbSt - 1) < 0.005
  ) {
    return { pose: clonePose(pose), limbThicknessScale: 1, headRxScale: 1, headRyScale: 1 };
  }

  const next = clonePose(pose);
  const floorPivotY = Math.max(pose.footL.y, pose.footR.y);

  // Subtle hip drop/lift anchored at lowest foot so legs bend/absorb compression cleanly without sinking feet
  const hipAnchorOffsetY = (pose.hip.y - floorPivotY) * ((torsoStY - 1) * 0.32);
  const newHip: SkeletonPoint = {
    x: pose.hip.x,
    y: Number(Math.min(floorPivotY - 12, pose.hip.y + hipAnchorOffsetY).toFixed(1)),
  };
  next.hip = newHip;

  // Deform torso joints (chest, head, shoulders, scarf) around hip pivot
  const deformTorsoPt = (pt: SkeletonPoint): SkeletonPoint => ({
    x: Number((newHip.x + (pt.x - pose.hip.x) * torsoSqX).toFixed(1)),
    y: Number((newHip.y + (pt.y - pose.hip.y) * torsoStY).toFixed(1)),
  });

  next.chest = deformTorsoPt(pose.chest);
  next.head = deformTorsoPt(pose.head);
  next.shoulderL = deformTorsoPt(pose.shoulderL);
  next.shoulderR = deformTorsoPt(pose.shoulderR);
  if (pose.scarfTip) {
    next.scarfTip = deformTorsoPt(pose.scarfTip);
  }

  // Deform arms cleanly from deformed shoulders along limb stretch factor
  const deformArm = (origRoot: SkeletonPoint, newRoot: SkeletonPoint, mid: SkeletonPoint, end: SkeletonPoint) => ({
    mid: {
      x: Number((newRoot.x + (mid.x - origRoot.x) * limbSt).toFixed(1)),
      y: Number((newRoot.y + (mid.y - origRoot.y) * limbSt).toFixed(1)),
    },
    end: {
      x: Number((newRoot.x + (end.x - origRoot.x) * limbSt).toFixed(1)),
      y: Number((newRoot.y + (end.y - origRoot.y) * limbSt).toFixed(1)),
    },
  });

  const armL = deformArm(pose.shoulderL, next.shoulderL, pose.elbowL, pose.handL);
  next.elbowL = armL.mid;
  next.handL = armL.end;
  const armR = deformArm(pose.shoulderR, next.shoulderR, pose.elbowR, pose.handR);
  next.elbowR = armR.mid;
  next.handR = armR.end;

  // Deform legs: if foot is on ground floor or pinned, keep foot planted at pose.foot and flare knee outward on squash;
  // if airborne, stretch knee & foot cleanly from newHip along limbSt!
  const deformLeg = (
    footKey: 'footL' | 'footR',
    kneeKey: 'kneeL' | 'kneeR',
    fallbackOutDir: 1 | -1
  ) => {
    const origFoot = pose[footKey];
    const origKnee = pose[kneeKey];
    const isFloorAnchored = Boolean(pose.ikPins?.[footKey]) || Math.abs(origFoot.y - floorPivotY) <= 2.2;
    if (isFloorAnchored) {
      next[footKey] = { ...origFoot };
      const kneeBowX = torsoStY < 1 ? (1 - torsoStY) * 14 * (origKnee.x >= newHip.x ? 1 : origKnee.x < newHip.x ? -1 : fallbackOutDir) : 0;
      next[kneeKey] = {
        x: Number((origKnee.x + kneeBowX).toFixed(1)),
        y: Number((origKnee.y + hipAnchorOffsetY * 0.55).toFixed(1)),
      };
    } else {
      const dxK = origKnee.x - pose.hip.x;
      const dyK = origKnee.y - pose.hip.y;
      const dxF = origFoot.x - pose.hip.x;
      const dyF = origFoot.y - pose.hip.y;
      next[kneeKey] = {
        x: Number((newHip.x + dxK * (1 + (limbSt - 1) * 0.4)).toFixed(1)),
        y: Number((newHip.y + dyK * limbSt).toFixed(1)),
      };
      next[footKey] = {
        x: Number((newHip.x + dxF * (1 + (limbSt - 1) * 0.4)).toFixed(1)),
        y: Number(Math.min(floorPivotY, newHip.y + dyF * limbSt).toFixed(1)),
      };
    }
  };

  deformLeg('footL', 'kneeL', -1);
  deformLeg('footR', 'kneeR', 1);

  return {
    pose: next,
    limbThicknessScale: Number(limbThicknessScale.toFixed(3)),
    headRxScale: Number(headRxScale.toFixed(3)),
    headRyScale: Number(headRyScale.toFixed(3)),
  };
}

export function sampleKeyframedPose(params: {
  keyframes: AnimationKeyframe[];
  frameFloat: number;
  exposureHold?: 1 | 2 | 3;
  fallbackPose?: SkeletonPose;
  groundLock?: boolean;
  groundY?: number;
  autoSquashStretch?: Partial<AutoSquashStretchConfig>;
}): {
  pose: SkeletonPose;
  smear: boolean;
  impactBurst: boolean;
  cameraShake: number;
  activeKeyframe: AnimationKeyframe | null;
} {
  const sorted = [...(params.keyframes || [])].sort((a, b) => a.frame - b.frame);
  const hold = Math.max(1, params.exposureHold || 1);
  const f = Math.floor(Math.max(0, params.frameFloat) / hold) * hold;
  const base = sampleBaseKeyframedPose(sorted, f, params.fallbackPose, params.groundLock, params.groundY);

  if (sorted.length >= 2 && params.autoSquashStretch?.enabled) {
    const ssCfg: AutoSquashStretchConfig = { ...DEFAULT_AUTO_SQUASH_STRETCH, ...params.autoSquashStretch };
    const floorY = params.groundY ?? base.pose.ikPins?.groundY ?? 174;
    const curvePt = computeImpactAndVelocityAtFrame(sorted, f, ssCfg, params.groundLock, floorY);
    base.pose.squashX = curvePt.torsoSquashX;
    base.pose.stretchY = curvePt.torsoStretchY;
    base.pose.torsoSquashX = curvePt.torsoSquashX;
    base.pose.torsoStretchY = curvePt.torsoStretchY;
    base.pose.limbStretch = curvePt.limbStretch;
    base.pose.limbThicknessScale = curvePt.limbThicknessScale;
  }

  return base;
}

export function isLocomotionPreset(preset: ProAnimationPresetId): boolean {
  return preset.startsWith('walk_') || preset.startsWith('run_');
}

export function extractIkFootPlantCurve(
  keyframes: AnimationKeyframe[],
  floorY = 174
): IkFootPlantCurvePoint[] {
  const sorted = [...(keyframes || [])].sort((a, b) => a.frame - b.frame);
  if (sorted.length === 0) return [];
  const lastFrame = Math.max(12, sorted[sorted.length - 1].frame);
  const points: IkFootPlantCurvePoint[] = [];
  for (let f = 0; f <= lastFrame; f++) {
    const { pose } = sampleKeyframedPose({
      keyframes: sorted,
      frameFloat: f,
      exposureHold: 1,
      groundLock: true,
      groundY: floorY,
    });
    const footLY = Number(pose.footL.y.toFixed(1));
    const footRY = Number(pose.footR.y.toFixed(1));
    const footLLiftPx = Number(Math.max(0, floorY - footLY).toFixed(1));
    const footRLiftPx = Number(Math.max(0, floorY - footRY).toFixed(1));
    points.push({
      frame: f,
      footLY,
      footRY,
      footLPlanted: footLLiftPx <= 1.2 && Boolean(pose.ikPins?.footL),
      footRPlanted: footRLiftPx <= 1.2 && Boolean(pose.ikPins?.footR),
      footLLiftPx,
      footRLiftPx,
    });
  }
  return points;
}

export function extractMotionPathArcs(
  keyframes: AnimationKeyframe[],
  options: {
    curvature?: number;
    groundLock?: boolean;
    groundY?: number;
    exposureHold?: 1 | 2 | 3;
  } = {}
): {
  segmentsByLimb: Record<LimbEndEffector, MotionPathArcSegment[]>;
  ticksByLimb: Record<LimbEndEffector, MotionPathTickPoint[]>;
} {
  const sorted = [...(keyframes || [])].sort((a, b) => a.frame - b.frame);
  const curvature = options.curvature ?? DEFAULT_MOTION_PATH_CONFIG.predictiveCurvature;
  const groundLock = options.groundLock ?? true;
  const groundY = options.groundY ?? 174;
  const exposureHold = options.exposureHold ?? 1;

  const segmentsByLimb: Record<LimbEndEffector, MotionPathArcSegment[]> = {
    handL: [],
    handR: [],
    footL: [],
    footR: [],
  };
  const ticksByLimb: Record<LimbEndEffector, MotionPathTickPoint[]> = {
    handL: [],
    handR: [],
    footL: [],
    footR: [],
  };

  if (sorted.length === 0) {
    return { segmentsByLimb, ticksByLimb };
  }

  for (const limb of LIMB_END_EFFECTORS) {
    for (let i = 0; i < sorted.length - 1; i++) {
      segmentsByLimb[limb].push(
        resolveMotionArcSegmentControls(sorted, i, limb, curvature, groundY, groundLock)
      );
    }
  }

  const keyframeFrames = new Set(sorted.map((k) => k.frame));
  const lastFrame = Math.max(0, sorted[sorted.length - 1].frame);
  const prevByLimb: Record<LimbEndEffector, SkeletonPoint | null> = {
    handL: null,
    handR: null,
    footL: null,
    footR: null,
  };

  for (let f = 0; f <= lastFrame; f++) {
    const { pose } = sampleKeyframedPose({
      keyframes: sorted,
      frameFloat: f,
      exposureHold,
      groundLock,
      groundY,
    });
    for (const limb of LIMB_END_EFFECTORS) {
      const pt = pose[limb];
      const prevPt = prevByLimb[limb];
      const speedPx = prevPt ? Number(Math.hypot(pt.x - prevPt.x, pt.y - prevPt.y).toFixed(2)) : 0;
      ticksByLimb[limb].push({
        frame: f,
        x: Number(pt.x.toFixed(1)),
        y: Number(pt.y.toFixed(1)),
        speedPx,
        isKeyframe: keyframeFrames.has(f),
      });
      prevByLimb[limb] = pt;
    }
  }

  return { segmentsByLimb, ticksByLimb };
}

export function updateKeyframeMotionArcHandle(
  keyframes: AnimationKeyframe[],
  frame: number,
  limb: LimbEndEffector,
  side: 'out' | 'in',
  point: SkeletonPoint | null,
  options: { groundLock?: boolean; groundY?: number } = {}
): AnimationKeyframe[] {
  const isFoot = limb === 'footL' || limb === 'footR';
  const maxY = options.groundLock && isFoot ? options.groundY ?? 174 : STAGE_HEIGHT + 40;
  const clamped = point
    ? {
        x: Number(clampVal(point.x, -40, STAGE_WIDTH + 40).toFixed(1)),
        y: Number(clampVal(point.y, -40, maxY).toFixed(1)),
      }
    : null;

  return keyframes.map((kf) => {
    if (kf.frame !== frame) return kf;
    const prevArcs = { ...(kf.motionArcs || {}) };
    const pair = { ...(prevArcs[limb] || {}) };
    pair[side] = clamped;
    if (!pair.out && !pair.in) {
      delete prevArcs[limb];
    } else {
      prevArcs[limb] = pair;
    }
    const nextKf: AnimationKeyframe = { ...kf };
    if (Object.keys(prevArcs).length === 0) {
      delete nextKf.motionArcs;
    } else {
      nextKf.motionArcs = prevArcs;
    }
    return nextKf;
  });
}

export function applyPredictiveArcsToKeyframes(
  keyframes: AnimationKeyframe[],
  limbs: LimbEndEffector[] = LIMB_END_EFFECTORS,
  curvature = DEFAULT_MOTION_PATH_CONFIG.predictiveCurvature,
  groundY = 174,
  groundLock = true
): AnimationKeyframe[] {
  const sorted = [...(keyframes || [])].sort((a, b) => a.frame - b.frame);
  if (sorted.length < 2) return sorted;

  const cloned = sorted.map((k) => ({
    ...k,
    pose: clonePose(k.pose),
    motionArcs: k.motionArcs ? { ...k.motionArcs } : {},
  }));

  for (const limb of limbs) {
    for (let i = 0; i < cloned.length - 1; i++) {
      // Compute clean predictive curve ignoring stale custom handles so "Auto-Smooth" genuinely refreshes spacing arcs
      const stripped = cloned.map((k) => ({ ...k, motionArcs: undefined }));
      const seg = resolveMotionArcSegmentControls(stripped, i, limb, curvature, groundY, groundLock);
      if (seg.isPlantedFloorSpan) continue;
      cloned[i].motionArcs![limb] = {
        ...(cloned[i].motionArcs?.[limb] || {}),
        out: { ...seg.c1 },
      };
      cloned[i + 1].motionArcs![limb] = {
        ...(cloned[i + 1].motionArcs?.[limb] || {}),
        in: { ...seg.c2 },
      };
    }
  }

  return cloned;
}

export function resetMotionArcHandles(
  keyframes: AnimationKeyframe[],
  limb?: LimbEndEffector
): AnimationKeyframe[] {
  return keyframes.map((kf) => {
    if (!kf.motionArcs) return kf;
    if (!limb) {
      const next = { ...kf };
      delete next.motionArcs;
      return next;
    }
    const nextArcs = { ...kf.motionArcs };
    delete nextArcs[limb];
    const next = { ...kf };
    if (Object.keys(nextArcs).length === 0) {
      delete next.motionArcs;
    } else {
      next.motionArcs = nextArcs;
    }
    return next;
  });
}

export const ANIMATION_TEMPLATE_LIBRARY: AnimationTemplateSpec[] = [
  {
    id: 'walk_cycle_richard_williams',
    category: 'walk',
    label: 'Pro 4-Phase Walk Cycle',
    subtitle: 'Balanced Contact -> Down Squash -> Passing -> High-Point 2-step stride loop',
    cadenceLabel: '32f Loop · Alternated Plant',
    recommendedFps: 24,
    recommendedHold: 1,
    loopFrames: 32,
    flightPhase: false,
    doubleSupport: false,
    locomotionIkCurve: true,
  },
  {
    id: 'walk_confident_swagger',
    category: 'walk',
    label: 'Confident Hero Swagger',
    subtitle: 'Chest attitude, wide arm counter-swing & crisp forward-knee IK heel lock',
    cadenceLabel: '32f Loop · Wide Stride',
    recommendedFps: 24,
    recommendedHold: 1,
    loopFrames: 32,
    flightPhase: false,
    doubleSupport: false,
    locomotionIkCurve: true,
  },
  {
    id: 'walk_heavy_march',
    category: 'walk',
    label: 'Heavy Weight Stomp Walk',
    subtitle: 'Deep down compression with overlapping double-support IK foot plants',
    cadenceLabel: '40f Loop · Double Support',
    recommendedFps: 24,
    recommendedHold: 2,
    loopFrames: 40,
    flightPhase: false,
    doubleSupport: true,
    locomotionIkCurve: true,
  },
  {
    id: 'walk_stealth_sneak',
    category: 'walk',
    label: 'Stealth Tip-Toe Sneak',
    subtitle: 'Crouched hip stealth glide with exaggerated high-knee passing arc',
    cadenceLabel: '36f Loop · High Knee Lift',
    recommendedFps: 24,
    recommendedHold: 1,
    loopFrames: 36,
    flightPhase: false,
    doubleSupport: false,
    locomotionIkCurve: true,
  },
  {
    id: 'run_athletic_stride',
    category: 'run',
    label: 'Pro 2-Step Run Cycle',
    subtitle: 'Strike -> Absorb -> Push-Off Drive -> Airborne Flight curve with IK unlock',
    cadenceLabel: '24f Loop · True Flight Phase',
    recommendedFps: 24,
    recommendedHold: 1,
    loopFrames: 24,
    flightPhase: true,
    doubleSupport: false,
    locomotionIkCurve: true,
  },
  {
    id: 'run_anime_sprint',
    category: 'run',
    label: 'Anime Full-Speed Dash',
    subtitle: 'Low horizontal lean, trailing swept arms & rapid smear push-off sprints',
    cadenceLabel: '16f Dash · Smear Drive',
    recommendedFps: 24,
    recommendedHold: 1,
    loopFrames: 16,
    flightPhase: true,
    doubleSupport: false,
    locomotionIkCurve: true,
  },
  {
    id: 'run_happy_jog',
    category: 'run',
    label: 'Light Bouncy Jog',
    subtitle: 'Buoyant upright trot with springy hip bounce & crisp airborne release',
    cadenceLabel: '24f Loop · Springy Trot',
    recommendedFps: 24,
    recommendedHold: 1,
    loopFrames: 24,
    flightPhase: true,
    doubleSupport: false,
    locomotionIkCurve: true,
  },
  {
    id: 'stickman_combo',
    category: 'action',
    label: 'Martial Strike & Backflip',
    subtitle: 'Alan Becker style anticipation, smear jab, spin kick & impact shake',
    cadenceLabel: '28f Action · Impact Shake',
    recommendedFps: 24,
    recommendedHold: 1,
    loopFrames: 28,
    flightPhase: true,
    doubleSupport: true,
    locomotionIkCurve: false,
  },
  {
    id: 'parkour_vault',
    category: 'action',
    label: 'Parkour Vault & Flip',
    subtitle: 'Sprint lean -> One-hand vault -> Mid-air tuck -> Squash landing',
    cadenceLabel: '26f Action · Smear Vault',
    recommendedFps: 24,
    recommendedHold: 1,
    loopFrames: 26,
    flightPhase: true,
    doubleSupport: false,
    locomotionIkCurve: false,
  },
  {
    id: 'jump_squash_stretch',
    category: 'action',
    label: '12-Principles Jump',
    subtitle: 'Deep crouch anticipation -> Full air stretch -> Impact recovery',
    cadenceLabel: '24f Action · Squash/Stretch',
    recommendedFps: 24,
    recommendedHold: 1,
    loopFrames: 24,
    flightPhase: true,
    doubleSupport: true,
    locomotionIkCurve: false,
  },
  {
    id: 'animator_idle_breathe',
    category: 'action',
    label: 'Alive Breathing & Scarf',
    subtitle: 'Subtle weight-shift + overlap follow-through on 2s',
    cadenceLabel: '20f Idle · On 2s Breathe',
    recommendedFps: 12,
    recommendedHold: 2,
    loopFrames: 20,
    flightPhase: false,
    doubleSupport: true,
    locomotionIkCurve: false,
  },
  {
    id: 'dramatic_reveal_wave',
    category: 'action',
    label: 'Snappy Reveal & Wave',
    subtitle: 'Weight shift + overshoot hand wave with secondary scarf trail',
    cadenceLabel: '22f Gesture · Overshoot',
    recommendedFps: 12,
    recommendedHold: 2,
    loopFrames: 22,
    flightPhase: false,
    doubleSupport: true,
    locomotionIkCurve: false,
  },
];

export const PRO_ANIMATION_PRESET_LABELS: Array<{
  id: ProAnimationPresetId;
  label: string;
  subtitle: string;
}> = ANIMATION_TEMPLATE_LIBRARY.map((t) => ({
  id: t.id,
  label: t.label,
  subtitle: t.subtitle,
}));

export function generateProPresetKeyframes(
  preset: ProAnimationPresetId,
  basePose?: SkeletonPose,
  floorYOverride?: number
): AnimationKeyframe[] {
  const ref = clonePose(basePose || getDefaultSkeletonPose('stickman'));
  const cx = ref.hip.x;
  const fy =
    typeof floorYOverride === 'number' && Number.isFinite(floorYOverride)
      ? floorYOverride
      : Math.max(ref.footL.y, ref.footR.y);
  const toStage = (p: SkeletonPose) => shiftPose(p, cx - 200, fy - 174);

  if (preset === 'stickman_combo') {
    const k0 = toStage(getDefaultSkeletonPose('stickman'));
    const k1: SkeletonPose = toStage({
      head: { x: 184, y: 92 },
      chest: { x: 180, y: 118 },
      hip: { x: 174, y: 146 },
      shoulderL: { x: 170, y: 120 },
      elbowL: { x: 156, y: 132 },
      handL: { x: 148, y: 124 },
      shoulderR: { x: 190, y: 120 },
      elbowR: { x: 176, y: 136 },
      handR: { x: 162, y: 136 },
      kneeL: { x: 158, y: 158 },
      footL: { x: 152, y: 174 },
      kneeR: { x: 196, y: 156 },
      footR: { x: 198, y: 174 },
      scarfTip: { x: 142, y: 112 },
      squashX: 1.12,
      stretchY: 0.88,
      propAngle: -45,
    });
    const k2: SkeletonPose = toStage({
      head: { x: 222, y: 78 },
      chest: { x: 214, y: 102 },
      hip: { x: 204, y: 134 },
      shoulderL: { x: 204, y: 102 },
      elbowL: { x: 182, y: 112 },
      handL: { x: 168, y: 106 },
      shoulderR: { x: 224, y: 102 },
      elbowR: { x: 252, y: 98 },
      handR: { x: 278, y: 94 },
      kneeL: { x: 184, y: 154 },
      footL: { x: 164, y: 174 },
      kneeR: { x: 228, y: 150 },
      footR: { x: 236, y: 174 },
      scarfTip: { x: 166, y: 96 },
      squashX: 0.94,
      stretchY: 1.07,
      propAngle: 5,
    });
    const k3: SkeletonPose = toStage({
      head: { x: 194, y: 60 },
      chest: { x: 204, y: 84 },
      hip: { x: 214, y: 114 },
      shoulderL: { x: 194, y: 86 },
      elbowL: { x: 176, y: 74 },
      handL: { x: 164, y: 62 },
      shoulderR: { x: 214, y: 86 },
      elbowR: { x: 230, y: 98 },
      handR: { x: 244, y: 90 },
      kneeL: { x: 202, y: 138 },
      footL: { x: 192, y: 164 },
      kneeR: { x: 244, y: 100 },
      footR: { x: 282, y: 84 },
      scarfTip: { x: 154, y: 78 },
      squashX: 0.9,
      stretchY: 1.12,
      propAngle: 35,
    });
    const k4 = toStage({
      ...getDefaultSkeletonPose('stickman'),
      head: { x: 202, y: 82 },
      chest: { x: 200, y: 108 },
      hip: { x: 198, y: 138 },
      kneeL: { x: 184, y: 156 },
      kneeR: { x: 214, y: 156 },
      squashX: 1.08,
      stretchY: 0.92,
      scarfTip: { x: 162, y: 106 },
    });
    return [
      { frame: 0, pose: k0, easing: 'ease_in', note: 'Fight Stance' },
      { frame: 5, pose: k1, easing: 'snappy_overshoot', smear: true, note: 'Anticipation Coil' },
      { frame: 9, pose: k2, easing: 'ease_out', smear: true, impactBurst: true, cameraShake: 4, note: 'Smear Lunge Strike!' },
      { frame: 15, pose: k3, easing: 'snappy_overshoot', smear: true, impactBurst: true, cameraShake: 7, note: 'High Spin Kick!' },
      { frame: 22, pose: k4, easing: 'ease_out', note: 'Landing Squash' },
      { frame: 28, pose: k0, easing: 'ease_in_out', note: 'Recover Guard' },
    ];
  }

  if (preset === 'walk_cycle_richard_williams') {
    const contactA = toStage({
      head: { x: 204, y: 76 },
      chest: { x: 201, y: 102 },
      hip: { x: 199, y: 134 },
      shoulderL: { x: 191, y: 104 },
      elbowL: { x: 178, y: 118 },
      handL: { x: 168, y: 129 },
      shoulderR: { x: 211, y: 104 },
      elbowR: { x: 224, y: 116 },
      handR: { x: 234, y: 124 },
      kneeL: { x: 218, y: 149 },
      footL: { x: 214, y: 174 },
      kneeR: { x: 203, y: 157 },
      footR: { x: 184, y: 174 },
      scarfTip: { x: 166, y: 106 },
      squashX: 1,
      stretchY: 1,
    });
    const downA = toStage({
      ...contactA,
      head: { x: 204, y: 81 },
      chest: { x: 201, y: 107 },
      hip: { x: 199, y: 139 },
      kneeL: { x: 212, y: 156 },
      footL: { x: 208, y: 174 },
      kneeR: { x: 186, y: 157 },
      footR: { x: 174, y: 168 },
      squashX: 1.06,
      stretchY: 0.94,
      scarfTip: { x: 164, y: 111 },
    });
    const passingA = toStage({
      head: { x: 203, y: 74 },
      chest: { x: 200, y: 100 },
      hip: { x: 200, y: 132 },
      shoulderL: { x: 192, y: 102 },
      elbowL: { x: 194, y: 120 },
      handL: { x: 198, y: 136 },
      shoulderR: { x: 208, y: 102 },
      elbowR: { x: 206, y: 120 },
      handR: { x: 202, y: 136 },
      kneeL: { x: 204, y: 152 },
      footL: { x: 200, y: 174 },
      kneeR: { x: 216, y: 147 },
      footR: { x: 198, y: 160 },
      scarfTip: { x: 170, y: 104 },
      squashX: 0.98,
      stretchY: 1.02,
    });
    const highA = toStage({
      head: { x: 205, y: 71 },
      chest: { x: 202, y: 97 },
      hip: { x: 200, y: 129 },
      shoulderL: { x: 192, y: 99 },
      elbowL: { x: 212, y: 112 },
      handL: { x: 224, y: 120 },
      shoulderR: { x: 212, y: 99 },
      elbowR: { x: 184, y: 114 },
      handR: { x: 174, y: 126 },
      kneeL: { x: 196, y: 150 },
      footL: { x: 186, y: 174 },
      kneeR: { x: 218, y: 146 },
      footR: { x: 214, y: 165 },
      scarfTip: { x: 168, y: 99 },
      squashX: 0.96,
      stretchY: 1.05,
    });
    const contactB = toStage({
      ...contactA,
      elbowL: { x: 214, y: 116 },
      handL: { x: 228, y: 124 },
      elbowR: { x: 188, y: 118 },
      handR: { x: 174, y: 130 },
      kneeL: { x: 203, y: 157 },
      footL: { x: 184, y: 174 },
      kneeR: { x: 218, y: 149 },
      footR: { x: 214, y: 174 },
    });
    const downB = toStage({
      ...downA,
      elbowL: contactB.elbowL,
      handL: contactB.handL,
      elbowR: contactB.elbowR,
      handR: contactB.handR,
      kneeL: { x: 186, y: 157 },
      footL: { x: 174, y: 168 },
      kneeR: { x: 212, y: 156 },
      footR: { x: 208, y: 174 },
    });
    const passingB = toStage({
      ...passingA,
      kneeL: { x: 216, y: 147 },
      footL: { x: 198, y: 160 },
      kneeR: { x: 204, y: 152 },
      footR: { x: 200, y: 174 },
    });
    const highB = toStage({
      ...highA,
      elbowL: { x: 184, y: 114 },
      handL: { x: 174, y: 126 },
      elbowR: { x: 212, y: 112 },
      handR: { x: 224, y: 120 },
      kneeL: { x: 218, y: 146 },
      footL: { x: 214, y: 165 },
      kneeR: { x: 196, y: 150 },
      footR: { x: 186, y: 174 },
    });

    return autoPlantWalkCycle(
      [
        { frame: 0, pose: contactA, easing: 'ease_in', note: 'Contact L Plant' },
        { frame: 4, pose: downA, easing: 'ease_out', note: 'Down L Weight' },
        { frame: 8, pose: passingA, easing: 'linear', note: 'Passing R Swing' },
        { frame: 12, pose: highA, easing: 'ease_in_out', note: 'High L Push-Off' },
        { frame: 16, pose: contactB, easing: 'ease_in', note: 'Contact R Plant' },
        { frame: 20, pose: downB, easing: 'ease_out', note: 'Down R Weight' },
        { frame: 24, pose: passingB, easing: 'linear', note: 'Passing L Swing' },
        { frame: 28, pose: highB, easing: 'ease_in_out', note: 'High R Push-Off' },
        { frame: 32, pose: contactA, easing: 'linear', note: 'Contact Loop' },
      ],
      fy
    );
  }

  if (preset === 'walk_confident_swagger') {
    const contactA = toStage({
      head: { x: 203, y: 74 },
      chest: { x: 202, y: 100 },
      hip: { x: 200, y: 134 },
      shoulderL: { x: 190, y: 102 },
      elbowL: { x: 173, y: 118 },
      handL: { x: 160, y: 126 },
      shoulderR: { x: 212, y: 102 },
      elbowR: { x: 230, y: 116 },
      handR: { x: 244, y: 122 },
      kneeL: { x: 221, y: 149 },
      footL: { x: 217, y: 174 },
      kneeR: { x: 204, y: 158 },
      footR: { x: 183, y: 174 },
      scarfTip: { x: 162, y: 102 },
      squashX: 0.99,
      stretchY: 1.01,
    });
    const downA = toStage({
      ...contactA,
      head: { x: 204, y: 79 },
      chest: { x: 203, y: 105 },
      hip: { x: 200, y: 139 },
      elbowL: { x: 178, y: 122 },
      handL: { x: 166, y: 132 },
      elbowR: { x: 226, y: 120 },
      handR: { x: 238, y: 130 },
      kneeL: { x: 216, y: 155 },
      footL: { x: 210, y: 174 },
      kneeR: { x: 186, y: 156 },
      footR: { x: 172, y: 165 },
      squashX: 1.07,
      stretchY: 0.93,
      scarfTip: { x: 160, y: 108 },
    });
    const passingA = toStage({
      ...contactA,
      head: { x: 202, y: 71 },
      chest: { x: 201, y: 97 },
      hip: { x: 201, y: 131 },
      elbowL: { x: 196, y: 118 },
      handL: { x: 204, y: 134 },
      elbowR: { x: 208, y: 118 },
      handR: { x: 198, y: 134 },
      kneeL: { x: 206, y: 152 },
      footL: { x: 201, y: 174 },
      kneeR: { x: 220, y: 145 },
      footR: { x: 202, y: 156 },
      squashX: 0.96,
      stretchY: 1.04,
      scarfTip: { x: 168, y: 100 },
    });
    const highA = toStage({
      ...contactA,
      head: { x: 204, y: 69 },
      chest: { x: 203, y: 95 },
      hip: { x: 201, y: 129 },
      elbowL: { x: 220, y: 112 },
      handL: { x: 236, y: 118 },
      elbowR: { x: 180, y: 114 },
      handR: { x: 166, y: 126 },
      kneeL: { x: 197, y: 150 },
      footL: { x: 185, y: 174 },
      kneeR: { x: 222, y: 144 },
      footR: { x: 216, y: 162 },
      squashX: 0.95,
      stretchY: 1.05,
      scarfTip: { x: 164, y: 96 },
    });
    const contactB = toStage({
      ...contactA,
      elbowL: { x: 230, y: 116 },
      handL: { x: 244, y: 122 },
      elbowR: { x: 173, y: 118 },
      handR: { x: 160, y: 126 },
      kneeL: { x: 204, y: 158 },
      footL: { x: 183, y: 174 },
      kneeR: { x: 221, y: 149 },
      footR: { x: 217, y: 174 },
    });
    const downB = toStage({
      ...downA,
      elbowL: contactB.elbowL,
      handL: contactB.handL,
      elbowR: contactB.elbowR,
      handR: contactB.handR,
      kneeL: { x: 186, y: 156 },
      footL: { x: 172, y: 165 },
      kneeR: { x: 216, y: 155 },
      footR: { x: 210, y: 174 },
    });
    const passingB = toStage({
      ...passingA,
      kneeL: { x: 220, y: 145 },
      footL: { x: 202, y: 156 },
      kneeR: { x: 206, y: 152 },
      footR: { x: 201, y: 174 },
    });
    const highB = toStage({
      ...highA,
      elbowL: { x: 180, y: 114 },
      handL: { x: 166, y: 126 },
      elbowR: { x: 220, y: 112 },
      handR: { x: 236, y: 118 },
      kneeL: { x: 222, y: 144 },
      footL: { x: 216, y: 162 },
      kneeR: { x: 197, y: 150 },
      footR: { x: 185, y: 174 },
    });

    return autoPlantWalkCycle(
      [
        { frame: 0, pose: contactA, easing: 'snappy_overshoot', note: 'Swagger L Strike' },
        { frame: 4, pose: downA, easing: 'ease_out', note: 'Down Bounce' },
        { frame: 8, pose: passingA, easing: 'linear', note: 'Passing Chest Up' },
        { frame: 12, pose: highA, easing: 'ease_in_out', note: 'Swagger Push-Off' },
        { frame: 16, pose: contactB, easing: 'snappy_overshoot', note: 'Swagger R Strike' },
        { frame: 20, pose: downB, easing: 'ease_out', note: 'Down Bounce R' },
        { frame: 24, pose: passingB, easing: 'linear', note: 'Passing L Lift' },
        { frame: 28, pose: highB, easing: 'ease_in_out', note: 'Swagger Push R' },
        { frame: 32, pose: contactA, easing: 'linear', note: 'Swagger Loop' },
      ],
      fy
    );
  }

  if (preset === 'walk_heavy_march') {
    const contactA = toStage({
      head: { x: 206, y: 80 },
      chest: { x: 202, y: 105 },
      hip: { x: 199, y: 135 },
      shoulderL: { x: 192, y: 107 },
      elbowL: { x: 180, y: 124 },
      handL: { x: 174, y: 138 },
      shoulderR: { x: 212, y: 107 },
      elbowR: { x: 222, y: 122 },
      handR: { x: 228, y: 135 },
      kneeL: { x: 220, y: 150 },
      footL: { x: 215, y: 174 },
      kneeR: { x: 203, y: 158 },
      footR: { x: 184, y: 174 },
      scarfTip: { x: 168, y: 110 },
      squashX: 1.02,
      stretchY: 0.98,
    });
    const downA = toStage({
      ...contactA,
      head: { x: 206, y: 88 },
      chest: { x: 202, y: 113 },
      hip: { x: 199, y: 143 },
      kneeL: { x: 216, y: 158 },
      footL: { x: 209, y: 174 },
      kneeR: { x: 196, y: 160 },
      footR: { x: 183, y: 174 },
      squashX: 1.11,
      stretchY: 0.89,
      scarfTip: { x: 166, y: 116 },
    });
    const passingA = toStage({
      ...contactA,
      head: { x: 204, y: 81 },
      chest: { x: 201, y: 106 },
      hip: { x: 200, y: 136 },
      elbowL: { x: 192, y: 124 },
      handL: { x: 194, y: 140 },
      elbowR: { x: 208, y: 124 },
      handR: { x: 206, y: 140 },
      kneeL: { x: 206, y: 154 },
      footL: { x: 200, y: 174 },
      kneeR: { x: 214, y: 150 },
      footR: { x: 196, y: 163 },
      squashX: 1.01,
      stretchY: 0.99,
    });
    const highA = toStage({
      ...contactA,
      head: { x: 206, y: 78 },
      chest: { x: 202, y: 103 },
      hip: { x: 200, y: 133 },
      elbowL: { x: 214, y: 120 },
      handL: { x: 222, y: 133 },
      elbowR: { x: 184, y: 122 },
      handR: { x: 176, y: 136 },
      kneeL: { x: 198, y: 153 },
      footL: { x: 186, y: 174 },
      kneeR: { x: 218, y: 150 },
      footR: { x: 212, y: 166 },
      squashX: 0.98,
      stretchY: 1.02,
    });
    const contactB = toStage({
      ...contactA,
      elbowL: { x: 222, y: 122 },
      handL: { x: 228, y: 135 },
      elbowR: { x: 180, y: 124 },
      handR: { x: 174, y: 138 },
      kneeL: { x: 203, y: 158 },
      footL: { x: 184, y: 174 },
      kneeR: { x: 220, y: 150 },
      footR: { x: 215, y: 174 },
    });
    const downB = toStage({
      ...downA,
      elbowL: contactB.elbowL,
      handL: contactB.handL,
      elbowR: contactB.elbowR,
      handR: contactB.handR,
      kneeL: { x: 196, y: 160 },
      footL: { x: 183, y: 174 },
      kneeR: { x: 216, y: 158 },
      footR: { x: 209, y: 174 },
    });
    const passingB = toStage({
      ...passingA,
      kneeL: { x: 214, y: 150 },
      footL: { x: 196, y: 163 },
      kneeR: { x: 206, y: 154 },
      footR: { x: 200, y: 174 },
    });
    const highB = toStage({
      ...highA,
      elbowL: { x: 184, y: 122 },
      handL: { x: 176, y: 136 },
      elbowR: { x: 214, y: 120 },
      handR: { x: 222, y: 133 },
      kneeL: { x: 218, y: 150 },
      footL: { x: 212, y: 166 },
      kneeR: { x: 198, y: 153 },
      footR: { x: 186, y: 174 },
    });

    return autoPlantWalkCycle(
      [
        { frame: 0, pose: contactA, easing: 'ease_in', note: 'Heavy L Plant' },
        { frame: 5, pose: downA, easing: 'ease_out', note: 'Double-Support Squash' },
        { frame: 10, pose: passingA, easing: 'ease_in', note: 'Slow R Drag' },
        { frame: 15, pose: highA, easing: 'ease_in_out', note: 'Heavy L Drive' },
        { frame: 20, pose: contactB, easing: 'ease_in', note: 'Heavy R Plant' },
        { frame: 25, pose: downB, easing: 'ease_out', note: 'Double-Support R Squash' },
        { frame: 30, pose: passingB, easing: 'ease_in', note: 'Slow L Drag' },
        { frame: 35, pose: highB, easing: 'ease_in_out', note: 'Heavy R Drive' },
        { frame: 40, pose: contactA, easing: 'linear', note: 'March Loop' },
      ],
      fy
    );
  }

  if (preset === 'walk_stealth_sneak') {
    const contactA = toStage({
      head: { x: 210, y: 88 },
      chest: { x: 204, y: 112 },
      hip: { x: 198, y: 141 },
      shoulderL: { x: 194, y: 114 },
      elbowL: { x: 176, y: 124 },
      handL: { x: 164, y: 118 },
      shoulderR: { x: 214, y: 114 },
      elbowR: { x: 230, y: 122 },
      handR: { x: 240, y: 114 },
      kneeL: { x: 220, y: 152 },
      footL: { x: 216, y: 174 },
      kneeR: { x: 201, y: 161 },
      footR: { x: 182, y: 174 },
      scarfTip: { x: 168, y: 116 },
      squashX: 1.04,
      stretchY: 0.96,
    });
    const downA = toStage({
      ...contactA,
      head: { x: 210, y: 93 },
      chest: { x: 204, y: 117 },
      hip: { x: 198, y: 146 },
      kneeL: { x: 216, y: 156 },
      footL: { x: 210, y: 174 },
      kneeR: { x: 186, y: 155 },
      footR: { x: 176, y: 162 },
      squashX: 1.08,
      stretchY: 0.92,
    });
    const passingA = toStage({
      ...contactA,
      head: { x: 208, y: 90 },
      chest: { x: 203, y: 114 },
      hip: { x: 199, y: 143 },
      elbowL: { x: 182, y: 126 },
      handL: { x: 174, y: 122 },
      elbowR: { x: 224, y: 124 },
      handR: { x: 234, y: 118 },
      kneeL: { x: 210, y: 156 },
      footL: { x: 200, y: 174 },
      kneeR: { x: 222, y: 138 },
      footR: { x: 202, y: 152 },
    });
    const highA = toStage({
      ...contactA,
      head: { x: 209, y: 87 },
      chest: { x: 204, y: 111 },
      hip: { x: 199, y: 140 },
      kneeL: { x: 200, y: 155 },
      footL: { x: 186, y: 174 },
      kneeR: { x: 224, y: 142 },
      footR: { x: 216, y: 160 },
    });
    const contactB = toStage({
      ...contactA,
      elbowL: { x: 230, y: 122 },
      handL: { x: 240, y: 114 },
      elbowR: { x: 176, y: 124 },
      handR: { x: 164, y: 118 },
      kneeL: { x: 201, y: 161 },
      footL: { x: 182, y: 174 },
      kneeR: { x: 220, y: 152 },
      footR: { x: 216, y: 174 },
    });
    const downB = toStage({
      ...downA,
      elbowL: contactB.elbowL,
      handL: contactB.handL,
      elbowR: contactB.elbowR,
      handR: contactB.handR,
      kneeL: { x: 186, y: 155 },
      footL: { x: 176, y: 162 },
      kneeR: { x: 216, y: 156 },
      footR: { x: 210, y: 174 },
    });
    const passingB = toStage({
      ...passingA,
      kneeL: { x: 222, y: 138 },
      footL: { x: 202, y: 152 },
      kneeR: { x: 210, y: 156 },
      footR: { x: 200, y: 174 },
    });
    const highB = toStage({
      ...highA,
      kneeL: { x: 224, y: 142 },
      footL: { x: 216, y: 160 },
      kneeR: { x: 200, y: 155 },
      footR: { x: 186, y: 174 },
    });

    return autoPlantWalkCycle(
      [
        { frame: 0, pose: contactA, easing: 'ease_in_out', note: 'Sneak L Toe-Tap' },
        { frame: 4, pose: downA, easing: 'ease_out', note: 'Crouch Sink' },
        { frame: 9, pose: passingA, easing: 'ease_in_out', note: 'High R Knee Lift' },
        { frame: 14, pose: highA, easing: 'ease_in', note: 'Quiet R Reach' },
        { frame: 18, pose: contactB, easing: 'ease_in_out', note: 'Sneak R Toe-Tap' },
        { frame: 22, pose: downB, easing: 'ease_out', note: 'Crouch Sink R' },
        { frame: 27, pose: passingB, easing: 'ease_in_out', note: 'High L Knee Lift' },
        { frame: 32, pose: highB, easing: 'ease_in', note: 'Quiet L Reach' },
        { frame: 36, pose: contactA, easing: 'linear', note: 'Sneak Loop' },
      ],
      fy
    );
  }

  if (preset === 'run_athletic_stride') {
    const strikeA = toStage({
      head: { x: 216, y: 78 },
      chest: { x: 208, y: 104 },
      hip: { x: 198, y: 134 },
      shoulderL: { x: 200, y: 105 },
      elbowL: { x: 180, y: 118 },
      handL: { x: 168, y: 106 },
      shoulderR: { x: 218, y: 105 },
      elbowR: { x: 234, y: 114 },
      handR: { x: 246, y: 98 },
      kneeL: { x: 221, y: 147 },
      footL: { x: 216, y: 174 },
      kneeR: { x: 184, y: 154 },
      footR: { x: 158, y: 156 },
      scarfTip: { x: 160, y: 96 },
      squashX: 0.96,
      stretchY: 1.04,
    });
    const absorbA = toStage({
      ...strikeA,
      head: { x: 216, y: 83 },
      chest: { x: 208, y: 109 },
      hip: { x: 198, y: 139 },
      elbowL: { x: 190, y: 120 },
      handL: { x: 184, y: 110 },
      elbowR: { x: 224, y: 120 },
      handR: { x: 234, y: 108 },
      kneeL: { x: 218, y: 154 },
      footL: { x: 202, y: 174 },
      kneeR: { x: 214, y: 148 },
      footR: { x: 192, y: 156 },
      squashX: 1.09,
      stretchY: 0.91,
      scarfTip: { x: 158, y: 102 },
    });
    const driveA = toStage({
      ...strikeA,
      head: { x: 218, y: 76 },
      chest: { x: 210, y: 102 },
      hip: { x: 200, y: 131 },
      elbowL: { x: 232, y: 112 },
      handL: { x: 246, y: 96 },
      elbowR: { x: 184, y: 116 },
      handR: { x: 172, y: 106 },
      kneeL: { x: 200, y: 152 },
      footL: { x: 180, y: 174 },
      kneeR: { x: 230, y: 136 },
      footR: { x: 220, y: 152 },
      squashX: 0.92,
      stretchY: 1.08,
      scarfTip: { x: 158, y: 94 },
    });
    const flightA = toStage({
      ...strikeA,
      head: { x: 218, y: 69 },
      chest: { x: 210, y: 95 },
      hip: { x: 200, y: 124 },
      shoulderL: { x: 202, y: 96 },
      elbowL: { x: 234, y: 106 },
      handL: { x: 248, y: 90 },
      shoulderR: { x: 218, y: 96 },
      elbowR: { x: 182, y: 108 },
      handR: { x: 168, y: 98 },
      kneeL: { x: 190, y: 144 },
      footL: { x: 172, y: 154 },
      kneeR: { x: 232, y: 134 },
      footR: { x: 226, y: 152 },
      squashX: 0.9,
      stretchY: 1.1,
      scarfTip: { x: 154, y: 88 },
    });
    const strikeB = toStage({
      ...strikeA,
      elbowL: { x: 234, y: 114 },
      handL: { x: 246, y: 98 },
      elbowR: { x: 180, y: 118 },
      handR: { x: 168, y: 106 },
      kneeL: { x: 184, y: 154 },
      footL: { x: 158, y: 156 },
      kneeR: { x: 221, y: 147 },
      footR: { x: 216, y: 174 },
    });
    const absorbB = toStage({
      ...absorbA,
      elbowL: { x: 224, y: 120 },
      handL: { x: 234, y: 108 },
      elbowR: { x: 190, y: 120 },
      handR: { x: 184, y: 110 },
      kneeL: { x: 214, y: 148 },
      footL: { x: 192, y: 156 },
      kneeR: { x: 218, y: 154 },
      footR: { x: 202, y: 174 },
    });
    const driveB = toStage({
      ...driveA,
      elbowL: { x: 184, y: 116 },
      handL: { x: 172, y: 106 },
      elbowR: { x: 232, y: 112 },
      handR: { x: 246, y: 96 },
      kneeL: { x: 230, y: 136 },
      footL: { x: 220, y: 152 },
      kneeR: { x: 200, y: 152 },
      footR: { x: 180, y: 174 },
    });
    const flightB = toStage({
      ...flightA,
      elbowL: { x: 182, y: 108 },
      handL: { x: 168, y: 98 },
      elbowR: { x: 234, y: 106 },
      handR: { x: 248, y: 90 },
      kneeL: { x: 232, y: 134 },
      footL: { x: 226, y: 152 },
      kneeR: { x: 190, y: 144 },
      footR: { x: 172, y: 154 },
    });

    return autoPlantWalkCycle(
      [
        { frame: 0, pose: strikeA, easing: 'ease_in', note: 'L Heel Strike' },
        { frame: 3, pose: absorbA, easing: 'ease_out', note: 'L Down Absorb' },
        { frame: 6, pose: driveA, easing: 'snappy_overshoot', smear: true, note: 'L Push-Off Drive' },
        { frame: 9, pose: flightA, easing: 'ease_in_out', note: 'Airborne Flight A' },
        { frame: 12, pose: strikeB, easing: 'ease_in', note: 'R Heel Strike' },
        { frame: 15, pose: absorbB, easing: 'ease_out', note: 'R Down Absorb' },
        { frame: 18, pose: driveB, easing: 'snappy_overshoot', smear: true, note: 'R Push-Off Drive' },
        { frame: 21, pose: flightB, easing: 'ease_in_out', note: 'Airborne Flight B' },
        { frame: 24, pose: strikeA, easing: 'linear', note: 'Run Cycle Loop' },
      ],
      fy
    );
  }

  if (preset === 'run_anime_sprint') {
    const strikeA = toStage({
      head: { x: 222, y: 88 },
      chest: { x: 210, y: 112 },
      hip: { x: 192, y: 138 },
      shoulderL: { x: 202, y: 113 },
      elbowL: { x: 178, y: 120 },
      handL: { x: 152, y: 126 },
      shoulderR: { x: 218, y: 113 },
      elbowR: { x: 192, y: 124 },
      handR: { x: 164, y: 132 },
      kneeL: { x: 217, y: 150 },
      footL: { x: 212, y: 174 },
      kneeR: { x: 174, y: 154 },
      footR: { x: 150, y: 152 },
      scarfTip: { x: 146, y: 102 },
      squashX: 0.94,
      stretchY: 1.06,
    });
    const driveA = toStage({
      ...strikeA,
      head: { x: 224, y: 85 },
      chest: { x: 212, y: 109 },
      hip: { x: 194, y: 135 },
      kneeL: { x: 204, y: 155 },
      footL: { x: 182, y: 174 },
      kneeR: { x: 226, y: 136 },
      footR: { x: 216, y: 152 },
      squashX: 0.91,
      stretchY: 1.09,
    });
    const flightA = toStage({
      ...strikeA,
      head: { x: 226, y: 78 },
      chest: { x: 214, y: 102 },
      hip: { x: 196, y: 126 },
      shoulderL: { x: 206, y: 103 },
      shoulderR: { x: 222, y: 103 },
      elbowL: { x: 180, y: 110 },
      handL: { x: 152, y: 114 },
      elbowR: { x: 194, y: 114 },
      handR: { x: 166, y: 120 },
      kneeL: { x: 182, y: 144 },
      footL: { x: 164, y: 150 },
      kneeR: { x: 230, y: 130 },
      footR: { x: 224, y: 148 },
      scarfTip: { x: 142, y: 92 },
    });
    const strikeB = toStage({
      ...strikeA,
      elbowL: { x: 192, y: 124 },
      handL: { x: 164, y: 132 },
      elbowR: { x: 178, y: 120 },
      handR: { x: 152, y: 126 },
      kneeL: { x: 174, y: 154 },
      footL: { x: 150, y: 152 },
      kneeR: { x: 217, y: 150 },
      footR: { x: 212, y: 174 },
    });
    const driveB = toStage({
      ...driveA,
      kneeL: { x: 226, y: 136 },
      footL: { x: 216, y: 152 },
      kneeR: { x: 204, y: 155 },
      footR: { x: 182, y: 174 },
    });
    const flightB = toStage({
      ...flightA,
      kneeL: { x: 230, y: 130 },
      footL: { x: 224, y: 148 },
      kneeR: { x: 182, y: 144 },
      footR: { x: 164, y: 150 },
    });

    return autoPlantWalkCycle(
      [
        { frame: 0, pose: strikeA, easing: 'ease_in', smear: true, note: 'Sprint L Hit' },
        { frame: 2, pose: driveA, easing: 'snappy_overshoot', smear: true, note: 'Explosive Push L' },
        { frame: 5, pose: flightA, easing: 'ease_out', note: 'Dash Air A' },
        { frame: 8, pose: strikeB, easing: 'ease_in', smear: true, note: 'Sprint R Hit' },
        { frame: 10, pose: driveB, easing: 'snappy_overshoot', smear: true, note: 'Explosive Push R' },
        { frame: 13, pose: flightB, easing: 'ease_out', note: 'Dash Air B' },
        { frame: 16, pose: strikeA, easing: 'linear', note: 'Sprint Loop' },
      ],
      fy
    );
  }

  if (preset === 'run_happy_jog') {
    const contactA = toStage({
      head: { x: 206, y: 74 },
      chest: { x: 203, y: 100 },
      hip: { x: 200, y: 134 },
      shoulderL: { x: 193, y: 102 },
      elbowL: { x: 180, y: 116 },
      handL: { x: 174, y: 102 },
      shoulderR: { x: 213, y: 102 },
      elbowR: { x: 228, y: 114 },
      handR: { x: 238, y: 100 },
      kneeL: { x: 220, y: 149 },
      footL: { x: 212, y: 174 },
      kneeR: { x: 184, y: 153 },
      footR: { x: 162, y: 158 },
      scarfTip: { x: 164, y: 98 },
      squashX: 0.98,
      stretchY: 1.02,
    });
    const absorbA = toStage({
      ...contactA,
      head: { x: 206, y: 80 },
      chest: { x: 203, y: 106 },
      hip: { x: 200, y: 139 },
      kneeL: { x: 214, y: 154 },
      footL: { x: 200, y: 174 },
      kneeR: { x: 208, y: 150 },
      footR: { x: 194, y: 156 },
      squashX: 1.08,
      stretchY: 0.92,
    });
    const driveA = toStage({
      ...contactA,
      head: { x: 206, y: 72 },
      chest: { x: 203, y: 98 },
      hip: { x: 200, y: 132 },
      elbowL: { x: 226, y: 114 },
      handL: { x: 236, y: 100 },
      elbowR: { x: 182, y: 116 },
      handR: { x: 174, y: 102 },
      kneeL: { x: 198, y: 153 },
      footL: { x: 186, y: 174 },
      kneeR: { x: 226, y: 142 },
      footR: { x: 218, y: 154 },
      squashX: 0.95,
      stretchY: 1.05,
    });
    const flightA = toStage({
      ...contactA,
      head: { x: 206, y: 64 },
      chest: { x: 203, y: 90 },
      hip: { x: 200, y: 124 },
      shoulderL: { x: 193, y: 92 },
      shoulderR: { x: 213, y: 92 },
      elbowL: { x: 228, y: 104 },
      handL: { x: 238, y: 90 },
      elbowR: { x: 180, y: 106 },
      handR: { x: 172, y: 94 },
      kneeL: { x: 192, y: 144 },
      footL: { x: 178, y: 156 },
      kneeR: { x: 228, y: 138 },
      footR: { x: 220, y: 154 },
      squashX: 0.93,
      stretchY: 1.07,
      scarfTip: { x: 160, y: 88 },
    });
    const contactB = toStage({
      ...contactA,
      elbowL: { x: 228, y: 114 },
      handL: { x: 238, y: 100 },
      elbowR: { x: 180, y: 116 },
      handR: { x: 174, y: 102 },
      kneeL: { x: 184, y: 153 },
      footL: { x: 162, y: 158 },
      kneeR: { x: 220, y: 149 },
      footR: { x: 212, y: 174 },
    });
    const absorbB = toStage({
      ...absorbA,
      kneeL: { x: 208, y: 150 },
      footL: { x: 194, y: 156 },
      kneeR: { x: 214, y: 154 },
      footR: { x: 200, y: 174 },
    });
    const driveB = toStage({
      ...driveA,
      elbowL: { x: 182, y: 116 },
      handL: { x: 174, y: 102 },
      elbowR: { x: 226, y: 114 },
      handR: { x: 236, y: 100 },
      kneeL: { x: 226, y: 142 },
      footL: { x: 218, y: 154 },
      kneeR: { x: 198, y: 153 },
      footR: { x: 186, y: 174 },
    });
    const flightB = toStage({
      ...flightA,
      elbowL: { x: 180, y: 106 },
      handL: { x: 172, y: 94 },
      elbowR: { x: 228, y: 104 },
      handR: { x: 238, y: 90 },
      kneeL: { x: 228, y: 138 },
      footL: { x: 220, y: 154 },
      kneeR: { x: 192, y: 144 },
      footR: { x: 178, y: 156 },
    });

    return autoPlantWalkCycle(
      [
        { frame: 0, pose: contactA, easing: 'ease_in', note: 'Jog L Landing' },
        { frame: 3, pose: absorbA, easing: 'ease_out', note: 'Jog L Bounce' },
        { frame: 6, pose: driveA, easing: 'ease_in_out', note: 'Jog L Push-Off' },
        { frame: 9, pose: flightA, easing: 'ease_in_out', note: 'Bouncy Air A' },
        { frame: 12, pose: contactB, easing: 'ease_in', note: 'Jog R Landing' },
        { frame: 15, pose: absorbB, easing: 'ease_out', note: 'Jog R Bounce' },
        { frame: 18, pose: driveB, easing: 'ease_in_out', note: 'Jog R Push-Off' },
        { frame: 21, pose: flightB, easing: 'ease_in_out', note: 'Bouncy Air B' },
        { frame: 24, pose: contactA, easing: 'linear', note: 'Jog Loop' },
      ],
      fy
    );
  }

  if (preset === 'parkour_vault') {
    const sprint = toStage(getDefaultSkeletonPose('stickman', 'run'));
    const vault: SkeletonPose = toStage({
      head: { x: 208, y: 68 },
      chest: { x: 198, y: 90 },
      hip: { x: 190, y: 116 },
      shoulderL: { x: 192, y: 90 },
      elbowL: { x: 184, y: 118 },
      handL: { x: 180, y: 146 },
      shoulderR: { x: 206, y: 92 },
      elbowR: { x: 222, y: 78 },
      handR: { x: 236, y: 66 },
      kneeL: { x: 166, y: 108 },
      footL: { x: 148, y: 120 },
      kneeR: { x: 214, y: 104 },
      footR: { x: 194, y: 92 },
      scarfTip: { x: 158, y: 80 },
      squashX: 0.94,
      stretchY: 1.08,
    });
    const tuck: SkeletonPose = toStage({
      head: { x: 212, y: 56 },
      chest: { x: 202, y: 74 },
      hip: { x: 192, y: 92 },
      shoulderL: { x: 196, y: 74 },
      elbowL: { x: 180, y: 84 },
      handL: { x: 186, y: 98 },
      shoulderR: { x: 210, y: 76 },
      elbowR: { x: 226, y: 88 },
      handR: { x: 214, y: 100 },
      kneeL: { x: 218, y: 86 },
      footL: { x: 206, y: 104 },
      kneeR: { x: 224, y: 92 },
      footR: { x: 208, y: 108 },
      scarfTip: { x: 156, y: 60 },
      squashX: 1.05,
      stretchY: 0.95,
    });
    const land = toStage({
      ...getDefaultSkeletonPose('stickman'),
      head: { x: 206, y: 90 },
      chest: { x: 202, y: 116 },
      hip: { x: 196, y: 144 },
      kneeL: { x: 184, y: 160 },
      kneeR: { x: 216, y: 158 },
      squashX: 1.14,
      stretchY: 0.86,
      scarfTip: { x: 166, y: 112 },
    });
    return [
      { frame: 0, pose: sprint, easing: 'ease_in', smear: true, note: 'Sprint Lean' },
      { frame: 6, pose: vault, easing: 'ease_out', smear: true, note: 'Hand Plant Vault' },
      { frame: 13, pose: tuck, easing: 'linear', smear: true, note: 'Apex Air Tuck' },
      { frame: 20, pose: land, easing: 'snappy_overshoot', impactBurst: true, cameraShake: 4, note: 'Hero Roll Land' },
      { frame: 26, pose: toStage(getDefaultSkeletonPose('stickman')), easing: 'ease_in_out', note: 'Stand Ready' },
    ];
  }

  if (preset === 'jump_squash_stretch') {
    const stand = toStage(getDefaultSkeletonPose('stickman'));
    const crouch = toStage({
      ...stand,
      head: { x: 200, y: 96 },
      chest: { x: 200, y: 120 },
      hip: { x: 198, y: 148 },
      elbowL: { x: 170, y: 136 },
      handL: { x: 162, y: 150 },
      elbowR: { x: 230, y: 136 },
      handR: { x: 238, y: 150 },
      kneeL: { x: 176, y: 156 },
      kneeR: { x: 224, y: 156 },
      squashX: 1.18,
      stretchY: 0.82,
    });
    const airStretch = toStage(getDefaultSkeletonPose('stickman', 'jump'));
    return [
      { frame: 0, pose: stand, easing: 'ease_in', note: 'Rest Pose' },
      { frame: 5, pose: crouch, easing: 'snappy_overshoot', note: 'Deep Anticipation' },
      { frame: 11, pose: airStretch, easing: 'ease_out', smear: true, note: 'Skyward Stretch' },
      { frame: 18, pose: crouch, easing: 'ease_in', impactBurst: true, cameraShake: 3, note: 'Impact Squash' },
      { frame: 24, pose: stand, easing: 'ease_out', note: 'Clean Settle' },
    ];
  }

  if (preset === 'dramatic_reveal_wave') {
    const start = toStage(getDefaultSkeletonPose('stickman'));
    const prep = toStage({
      ...start,
      head: { x: 194, y: 76 },
      chest: { x: 195, y: 102 },
      elbowR: { x: 222, y: 106 },
      handR: { x: 226, y: 84 },
      squashX: 1.04,
      stretchY: 0.96,
    });
    const waveHigh = toStage(getDefaultSkeletonPose('stickman', 'wave'));
    const waveTilt = toStage({
      ...waveHigh,
      handR: { x: 262, y: 68 },
      head: { x: 204, y: 72 },
      scarfTip: { x: 162, y: 100 },
    });
    return [
      { frame: 0, pose: start, easing: 'ease_out', note: 'Initial Stance' },
      { frame: 4, pose: prep, easing: 'snappy_overshoot', note: 'Lift Anticipation' },
      { frame: 10, pose: waveHigh, easing: 'ease_in_out', note: 'Wave Peak A' },
      { frame: 15, pose: waveTilt, easing: 'ease_in_out', note: 'Wave Peak B' },
      { frame: 22, pose: waveHigh, easing: 'ease_in_out', note: 'Wave Hold' },
    ];
  }

  // animator_idle_breathe
  const idleA = toStage(getDefaultSkeletonPose('stickman'));
  const idleB = toStage({
    ...idleA,
    head: { x: 200, y: 71 },
    chest: { x: 200, y: 97 },
    elbowL: { x: 173, y: 116 },
    elbowR: { x: 227, y: 116 },
    scarfTip: { x: 162, y: 102 },
    squashX: 0.98,
    stretchY: 1.02,
  });
  return [
    { frame: 0, pose: idleA, easing: 'ease_in_out', note: 'Exhale Rest' },
    { frame: 10, pose: idleB, easing: 'ease_in_out', note: 'Inhale Overlap' },
    { frame: 20, pose: idleA, easing: 'ease_in_out', note: 'Settle Loop' },
  ];
}

export interface OnionSkinGhostFrame {
  frame: number;
  direction: 'prev' | 'next';
  step: number;
  pose: SkeletonPose;
  opacity: number;
  tintColor: string;
  isKeyframe: boolean;
}

export interface ExtractOnionSkinOptions {
  keyframes: AnimationKeyframe[];
  currentFrame: number;
  enabled: boolean;
  prevFrames?: number;
  nextFrames?: number;
  mode?: 'keyframes' | 'frames';
  maxFrame?: number;
  exposureHold?: 1 | 2 | 3;
  groundLock?: boolean;
  groundY?: number;
  autoSquashStretch?: AutoSquashStretchConfig;
}

const ONION_STEP_OPACITIES = [0.38, 0.24, 0.14] as const;

export function extractOnionSkinGhosts(options: ExtractOnionSkinOptions): OnionSkinGhostFrame[] {
  if (!options.enabled) return [];

  const prevCount = Math.max(0, Math.min(3, Math.round(options.prevFrames ?? 1)));
  const nextCount = Math.max(0, Math.min(3, Math.round(options.nextFrames ?? 1)));
  if (prevCount === 0 && nextCount === 0) return [];

  const sorted = [...options.keyframes].sort((a, b) => a.frame - b.frame);
  if (sorted.length === 0) return [];

  const mode = options.mode ?? 'keyframes';
  const cur = Math.round(options.currentFrame);
  const highestKey = sorted[sorted.length - 1]?.frame ?? 0;
  const maxFrameBound = Math.max(highestKey, options.maxFrame ?? highestKey, cur + nextCount);
  const ghosts: OnionSkinGhostFrame[] = [];

  if (mode === 'frames') {
    const keyframeSet = new Set(sorted.map((k) => k.frame));
    for (let step = prevCount; step >= 1; step--) {
      const targetFrame = cur - step;
      if (targetFrame < 0) continue;
      const sampled = sampleKeyframedPose({
        keyframes: sorted,
        frameFloat: targetFrame,
        exposureHold: options.exposureHold ?? 1,
        groundLock: options.groundLock,
        groundY: options.groundY,
        autoSquashStretch: options.autoSquashStretch,
      });
      ghosts.push({
        frame: targetFrame,
        direction: 'prev',
        step,
        pose: sampled.pose,
        opacity: ONION_STEP_OPACITIES[step - 1] ?? 0.14,
        tintColor: '#F43F5E',
        isKeyframe: keyframeSet.has(targetFrame),
      });
    }
    for (let step = nextCount; step >= 1; step--) {
      const targetFrame = cur + step;
      if (targetFrame > maxFrameBound) continue;
      const sampled = sampleKeyframedPose({
        keyframes: sorted,
        frameFloat: targetFrame,
        exposureHold: options.exposureHold ?? 1,
        groundLock: options.groundLock,
        groundY: options.groundY,
        autoSquashStretch: options.autoSquashStretch,
      });
      ghosts.push({
        frame: targetFrame,
        direction: 'next',
        step,
        pose: sampled.pose,
        opacity: ONION_STEP_OPACITIES[step - 1] ?? 0.14,
        tintColor: '#06B6D4',
        isKeyframe: keyframeSet.has(targetFrame),
      });
    }
    return ghosts;
  }

  // Keyframe mode: nearest preceding and succeeding keyframes
  const prevKeys = sorted.filter((k) => k.frame < cur).reverse().slice(0, prevCount);
  const nextKeys = sorted.filter((k) => k.frame > cur).slice(0, nextCount);

  for (let i = prevKeys.length - 1; i >= 0; i--) {
    const step = i + 1;
    ghosts.push({
      frame: prevKeys[i].frame,
      direction: 'prev',
      step,
      pose: prevKeys[i].pose,
      opacity: ONION_STEP_OPACITIES[step - 1] ?? 0.14,
      tintColor: '#F43F5E',
      isKeyframe: true,
    });
  }
  for (let i = nextKeys.length - 1; i >= 0; i--) {
    const step = i + 1;
    ghosts.push({
      frame: nextKeys[i].frame,
      direction: 'next',
      step,
      pose: nextKeys[i].pose,
      opacity: ONION_STEP_OPACITIES[step - 1] ?? 0.14,
      tintColor: '#06B6D4',
      isKeyframe: true,
    });
  }

  return ghosts;
}

