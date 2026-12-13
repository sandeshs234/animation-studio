import React from 'react';
import { BONE_SEGMENTS, DEFAULT_STICKMAN_CONFIG, deformPoseTorsoAndLimbs } from '../lib/skeletonEngine';
import {
  CharacterRig,
  SkeletonPose,
  StickmanStyleConfig,
  StudioScene,
} from '../types/workstation';

interface StickmanSvgFigureProps {
  pose: SkeletonPose;
  character: CharacterRig;
  viseme?: 'REST' | 'A' | 'E' | 'I' | 'O' | 'U' | 'M';
  expression?: StudioScene['expression'];
  opacity?: number;
  tintColor?: string;
  smear?: boolean;
  impactBurst?: boolean;
  propOverride?: StickmanStyleConfig['weaponOrProp'];
}

export const StickmanSvgFigure: React.FC<StickmanSvgFigureProps> = ({
  pose,
  character,
  viseme = 'REST',
  expression = 'happy',
  opacity = 1,
  tintColor,
  smear = false,
  impactBurst = false,
  propOverride,
}) => {
  const cfg: StickmanStyleConfig = {
    ...DEFAULT_STICKMAN_CONFIG,
    ...(character.stickmanConfig || {}),
  };

  const primaryStroke = tintColor || character.palette?.primary || '#0F172A';
  const secondaryColor = tintColor || cfg.scarfColor || character.palette?.secondary || '#F43F5E';
  const auraColor = tintColor ? 'none' : cfg.auraColor || character.palette?.accent || '#06B6D4';
  const weapon = propOverride ?? cfg.weaponOrProp ?? 'none';

  const { pose: p, limbThicknessScale, headRxScale, headRyScale } = deformPoseTorsoAndLimbs(pose);
  const torsoStrokeWidth = Number((cfg.limbWidth * (1 + (headRxScale - 1) * 0.65)).toFixed(2));
  const limbStrokeWidth = Number((cfg.limbWidth * limbThicknessScale).toFixed(2));

  const renderProp = () => {
    if (tintColor || weapon === 'none') return null;
    const h = p.handR;
    const el = p.elbowR;
    const baseAngle = (Math.atan2(h.y - el.y, h.x - el.x) * 180) / Math.PI;
    const angle = baseAngle + (p.propAngle ?? 0) * 0.25;

    if (weapon === 'bo_staff') {
      return (
        <g transform={`translate(${h.x}, ${h.y}) rotate(${angle})`}>
          <line x1="-26" y1="0" x2="36" y2="0" stroke="#D97706" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="-22" y1="0" x2="32" y2="0" stroke="#FDE68A" strokeWidth="1" strokeLinecap="round" opacity="0.6" />
        </g>
      );
    }
    if (weapon === 'energy_blade') {
      return (
        <g transform={`translate(${h.x}, ${h.y}) rotate(${angle})`}>
          <line x1="-8" y1="0" x2="4" y2="0" stroke="#334155" strokeWidth="4" strokeLinecap="round" />
          <line x1="4" y1="0" x2="42" y2="0" stroke={auraColor !== 'none' ? auraColor : '#22D3EE'} strokeWidth="5.5" strokeLinecap="round" opacity="0.4" />
          <line x1="4" y1="0" x2="40" y2="0" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      );
    }
    if (weapon === 'lantern') {
      return (
        <g transform={`translate(${h.x}, ${h.y})`}>
          <line x1="0" y1="0" x2="0" y2="10" stroke="#94A3B8" strokeWidth="1.6" />
          <rect x="-5" y="10" width="10" height="13" rx="2" fill="#F59E0B" stroke="#78350F" strokeWidth="1.4" />
          <circle cx="0" cy="17" r="10" fill="#FDE047" opacity="0.24" />
        </g>
      );
    }
    if (weapon === 'paintbrush') {
      return (
        <g transform={`translate(${h.x}, ${h.y}) rotate(${angle})`}>
          <line x1="-14" y1="0" x2="26" y2="0" stroke="#B45309" strokeWidth="3" strokeLinecap="round" />
          <polygon points="26,-3 37,0 26,3" fill="#06B6D4" />
        </g>
      );
    }
    if (weapon === 'umbrella') {
      return (
        <g transform={`translate(${h.x}, ${h.y}) rotate(${angle - 65})`}>
          <line x1="0" y1="4" x2="0" y2="-32" stroke="#475569" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M-22 -24 Q0 -44 22 -24 Z" fill={secondaryColor} />
        </g>
      );
    }
    return null;
  };

  const headFill = tintColor ? 'none' : primaryStroke;
  const eyeColor = primaryStroke === '#0F172A' || primaryStroke === '#111827' ? '#FFFFFF' : '#0F172A';
  const headRx = Number((cfg.headRadius * headRxScale).toFixed(2));
  const headRy = Number((cfg.headRadius * headRyScale).toFixed(2));
  const isTorsoSegment = (a: string, b: string) =>
    (a === 'hip' && b === 'chest') ||
    (a === 'chest' && (b === 'head' || b === 'shoulderL' || b === 'shoulderR'));

  return (
    <g opacity={opacity}>
      {/* Motion Smear & Speed Streaks */}
      {smear && !tintColor && (
        <g opacity="0.55">
          <line x1={p.handR.x - 28} y1={p.handR.y - 4} x2={p.handR.x} y2={p.handR.y} stroke={auraColor !== 'none' ? auraColor : secondaryColor} strokeWidth="3" strokeLinecap="round" />
          <line x1={p.handR.x - 22} y1={p.handR.y + 6} x2={p.handR.x - 2} y2={p.handR.y + 4} stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
          <line x1={p.footR.x - 24} y1={p.footR.y + 2} x2={p.footR.x} y2={p.footR.y} stroke={auraColor !== 'none' ? auraColor : secondaryColor} strokeWidth="2.6" strokeLinecap="round" />
        </g>
      )}

      {/* Optional Aura Underlay */}
      {!tintColor && auraColor !== 'none' && (
        <g opacity="0.28">
          {BONE_SEGMENTS.map(([a, b], idx) => (
            <line
              key={`aura-${idx}`}
              x1={p[a].x}
              y1={p[a].y}
              x2={p[b].x}
              y2={p[b].y}
              stroke={auraColor}
              strokeWidth={(isTorsoSegment(a, b) ? torsoStrokeWidth : limbStrokeWidth) + 6}
              strokeLinecap="round"
            />
          ))}
          <ellipse cx={p.head.x} cy={p.head.y} rx={headRx + 3} ry={headRy + 3} fill="none" stroke={auraColor} strokeWidth="4" />
        </g>
      )}

      {/* Scarf / Headband Secondary Motion */}
      {!tintColor && cfg.scarfColor && p.scarfTip && (
        <path
          d={`M ${p.chest.x} ${p.chest.y - 4} Q ${(p.chest.x + p.scarfTip.x) / 2} ${
            p.scarfTip.y - 8
          } ${p.scarfTip.x} ${p.scarfTip.y}`}
          fill="none"
          stroke={secondaryColor}
          strokeWidth={Math.max(3, limbStrokeWidth * 0.72)}
          strokeLinecap="round"
        />
      )}

      {/* Core Vector Skeleton Segments (independent torso vs limb deformation widths) */}
      {BONE_SEGMENTS.map(([a, b], idx) => (
        <line
          key={`bone-${idx}`}
          x1={p[a].x}
          y1={p[a].y}
          x2={p[b].x}
          y2={p[b].y}
          stroke={primaryStroke}
          strokeWidth={isTorsoSegment(a, b) ? torsoStrokeWidth : limbStrokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}

      {/* Hand-Held Prop Socket */}
      {renderProp()}

      {/* Volume-Preserving Deformed Head */}
      <ellipse
        cx={p.head.x}
        cy={p.head.y}
        rx={headRx}
        ry={headRy}
        fill={headFill}
        stroke={primaryStroke}
        strokeWidth={tintColor ? 2 : 1.5}
      />

      {/* Face Mode (only when not onion-skin ghost) */}
      {!tintColor && cfg.faceMode === 'visor_ninja' && (
        <rect
          x={p.head.x - headRx * 0.65}
          y={p.head.y - 4}
          width={headRx * 1.3}
          height="6"
          rx="3"
          fill={secondaryColor}
        />
      )}

      {!tintColor && cfg.faceMode === 'expressive_eyes' && (
        <g>
          <circle cx={p.head.x - 5 * headRxScale} cy={p.head.y - 2 * headRyScale} r="2.2" fill={eyeColor} />
          <circle cx={p.head.x + 5 * headRxScale} cy={p.head.y - 2 * headRyScale} r="2.2" fill={eyeColor} />
          {viseme !== 'REST' ? (
            <ellipse
              cx={p.head.x}
              cy={p.head.y + 6 * headRyScale}
              rx={viseme === 'O' || viseme === 'U' ? 3 : 4.8}
              ry={viseme === 'M' ? 1.2 : 3.2}
              fill={eyeColor}
            />
          ) : (
            <path
              d={
                expression === 'happy' || expression === 'excited'
                  ? `M ${p.head.x - 5} ${p.head.y + 5} Q ${p.head.x} ${p.head.y + 9} ${p.head.x + 5} ${p.head.y + 5}`
                  : `M ${p.head.x - 4} ${p.head.y + 6} L ${p.head.x + 4} ${p.head.y + 6}`
              }
              fill="none"
              stroke={eyeColor}
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          )}
        </g>
      )}

      {/* Pivot Control Dots if configured */}
      {!tintColor && cfg.jointCaps === 'pivot_dots' && (
        <g>
          {[p.chest, p.hip, p.elbowL, p.elbowR, p.kneeL, p.kneeR].map((pt, i) => (
            <circle key={i} cx={pt.x} cy={pt.y} r="2.4" fill="#F97316" />
          ))}
        </g>
      )}

      {/* Impact Starburst FX */}
      {impactBurst && !tintColor && (
        <g transform={`translate(${p.handR.x}, ${p.handR.y})`}>
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line
              key={deg}
              x1={Math.cos((deg * Math.PI) / 180) * 6}
              y1={Math.sin((deg * Math.PI) / 180) * 6}
              x2={Math.cos((deg * Math.PI) / 180) * 20}
              y2={Math.sin((deg * Math.PI) / 180) * 20}
              stroke="#FDE047"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          ))}
          <circle cx="0" cy="0" r="6" fill="#FFFFFF" opacity="0.9" />
        </g>
      )}
    </g>
  );
};
