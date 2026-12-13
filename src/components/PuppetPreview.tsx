import React, { useEffect, useState } from 'react';
import { getDefaultSkeletonPose, sampleKeyframedPose } from '../lib/skeletonEngine';
import { AnimationKeyframe, CharacterRig, StudioScene } from '../types/workstation';
import { StickmanSvgFigure } from './StickmanSvgFigure';

interface PuppetPreviewProps {
  character: CharacterRig;
  action?: StudioScene['action'];
  expression?: StudioScene['expression'];
  viseme?: 'REST' | 'A' | 'E' | 'I' | 'O' | 'U' | 'M';
  camera?: StudioScene['camera'];
  backgroundName?: string;
  dialogue?: string;
  playing?: boolean;
  aspectRatio?: '16:9' | '9:16' | 'both';
  keyframes?: AnimationKeyframe[];
  fps?: 12 | 24;
  exposureHold?: 1 | 2 | 3;
  propAttachment?: StudioScene['propAttachment'];
}

export const PuppetPreview: React.FC<PuppetPreviewProps> = ({
  character,
  action = 'talk',
  expression = 'happy',
  viseme = 'A',
  camera = 'wide',
  backgroundName = 'Himalayan Courtyard',
  dialogue,
  playing = false,
  aspectRatio = '16:9',
  keyframes,
  fps = 12,
  exposureHold = 2,
  propAttachment,
}) => {
  const [playFrame, setPlayFrame] = useState(0);
  const maxKeyFrame = keyframes?.length
    ? Math.max(24, ...keyframes.map((k) => k.frame))
    : 24;

  useEffect(() => {
    if (!playing || !keyframes?.length) return;
    const ms = Math.max(40, Math.round(1000 / (fps || 12)));
    const id = setInterval(() => {
      setPlayFrame((prev) => (prev + 1) % (maxKeyFrame + 1));
    }, ms);
    return () => clearInterval(id);
  }, [playing, keyframes?.length, fps, maxKeyFrame]);

  const isStickman = character.species === 'stickman' || character.rigStyle === 'stickman_pro';
  const sampled = keyframes?.length
    ? sampleKeyframedPose({
        keyframes,
        frameFloat: playFrame,
        exposureHold,
        fallbackPose: character.defaultPose || getDefaultSkeletonPose(character.species, action),
      })
    : null;

  const scale = camera === 'close_up' ? 1.38 : camera === 'medium' ? 1.15 : camera === 'zoom_in' ? 1.25 : 1;
  const shakeX = sampled?.cameraShake ? Math.sin(playFrame * 7.3) * sampled.cameraShake : 0;
  const shakeY = sampled?.cameraShake ? Math.cos(playFrame * 9.1) * sampled.cameraShake * 0.6 : 0;

  const translateX = (camera === 'pan_left' ? -24 : action === 'walk' || action === 'run' ? (playing ? 14 : 0) : 0) + shakeX;
  const translateY = (action === 'jump' && playing ? -18 : action === 'sit' ? 14 : 0) + shakeY;
  const waveAngle = action === 'wave' ? -36 : action === 'dance' ? -22 : 12;

  const mouthShape = () => {
    switch (viseme) {
      case 'A':
        return <ellipse cx="100" cy="86" rx="8" ry="6" fill="#450A0A" stroke="#7F1D1D" strokeWidth="1.5" />;
      case 'O':
      case 'U':
        return <circle cx="100" cy="86" r="5.5" fill="#450A0A" stroke="#7F1D1D" strokeWidth="1.5" />;
      case 'E':
      case 'I':
        return <rect x="91" y="83" width="18" height="5" rx="2.5" fill="#FFFFFF" stroke="#7F1D1D" strokeWidth="1.5" />;
      case 'M':
        return <line x1="92" y1="86" x2="108" y2="86" stroke="#7F1D1D" strokeWidth="2.5" strokeLinecap="round" />;
      default:
        return (
          <path
            d={expression === 'happy' || expression === 'excited' ? 'M92 84 Q100 91 108 84' : 'M93 86 Q100 86 107 86'}
            fill="none"
            stroke="#7F1D1D"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        );
    }
  };

  const browOffset = expression === 'surprised' ? -3 : expression === 'curious' ? -2 : 0;
  const isVertical = aspectRatio === '9:16';

  const activePose = sampled
    ? sampled.pose
    : character.defaultPose || getDefaultSkeletonPose(character.species, action);

  return (
    <div
      className={`relative overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-900 select-none ${
        isVertical ? 'max-w-[260px] mx-auto aspect-[9/16]' : 'w-full aspect-video'
      }`}
    >
      <svg viewBox="0 0 400 225" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
        <defs>
          <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0F2942" />
            <stop offset="65%" stopColor="#1E4D6B" />
            <stop offset="100%" stopColor="#3B7A8C" />
          </linearGradient>
        </defs>
        <rect width="400" height="225" fill="url(#skyGrad)" />
        <polygon points="0,165 70,85 150,165" fill="#1E3A5F" />
        <polygon points="110,165 210,65 310,165" fill="#284B70" />
        <polygon points="240,165 335,90 400,165" fill="#1B3554" />
        <polygon points="210,65 184,91 200,88 212,96 226,88 236,91" fill="#E2E8F0" opacity="0.9" />
        <rect x="0" y="160" width="400" height="65" fill="#1E4631" />
        <rect x="0" y="160" width="400" height="4" fill="#2D6A4F" />

        {isStickman ? (
          <g
            transform={`translate(${shakeX}, ${shakeY}) scale(${scale})`}
            style={{ transformOrigin: '200px 140px' }}
          >
            <StickmanSvgFigure
              pose={activePose}
              character={character}
              viseme={viseme}
              expression={expression}
              smear={sampled?.smear}
              impactBurst={sampled?.impactBurst}
              propOverride={propAttachment}
            />
          </g>
        ) : (
          <g
            transform={`translate(${100 + translateX}, ${20 + translateY}) scale(${scale})`}
            style={{ transformOrigin: '100px 115px', transition: 'transform 180ms ease-out' }}
          >
            {character.species === 'bird' ? (
              <g>
                <ellipse cx="100" cy="115" rx="24" ry="20" fill={character.palette.primary} />
                <path d="M88 95 L98 76 L108 94 Z" fill={character.palette.accent} />
                <circle cx="100" cy="84" r="18" fill={character.palette.skinOrFur} />
                <polygon points="114,83 128,87 114,91" fill={character.palette.accent} />
                <circle cx="104" cy="79" r="3" fill="#0F172A" />
                <circle cx="105" cy="78" r="1" fill="#FFFFFF" />
                <ellipse
                  cx="82"
                  cy="112"
                  rx="14"
                  ry="8"
                  fill={character.palette.secondary}
                  transform={`rotate(${waveAngle} 88 112)`}
                />
                <line x1="93" y1="134" x2="90" y2="148" stroke={character.palette.accent} strokeWidth="3" />
                <line x1="107" y1="134" x2="110" y2="148" stroke={character.palette.accent} strokeWidth="3" />
              </g>
            ) : (
              <g>
                {character.species === 'animal' && (
                  <>
                    <circle cx="77" cy="60" r="8" fill={character.palette.skinOrFur} />
                    <circle cx="123" cy="60" r="8" fill={character.palette.skinOrFur} />
                  </>
                )}
                <rect x="86" y="136" width="10" height="26" rx="4" fill="#1E293B" />
                <rect x="104" y="136" width="10" height="26" rx="4" fill="#1E293B" />
                <rect x="78" y="96" width="44" height="44" rx="12" fill={character.palette.primary} />
                <rect x="82" y="122" width="36" height="8" rx="2" fill={character.palette.secondary} />
                <rect
                  x="62"
                  y="98"
                  width="14"
                  height="32"
                  rx="6"
                  fill={character.palette.primary}
                  transform={`rotate(${waveAngle} 72 102)`}
                />
                <rect x="124" y="98" width="14" height="32" rx="6" fill={character.palette.primary} />
                <circle cx="100" cy="74" r="24" fill={character.palette.skinOrFur} />
                {character.species === 'human' && (
                  <path d="M76 68 Q100 44 124 68 Q115 54 100 54 Q85 54 76 68 Z" fill="#1E1B18" />
                )}
                <line x1="86" y1={63 + browOffset} x2="94" y2={63 + browOffset} stroke="#1E1B18" strokeWidth="2" strokeLinecap="round" />
                <line x1="106" y1={63 + browOffset} x2="114" y2={63 + browOffset} stroke="#1E1B18" strokeWidth="2" strokeLinecap="round" />
                <circle cx="90" cy="71" r="3.2" fill="#0F172A" />
                <circle cx="110" cy="71" r="3.2" fill="#0F172A" />
                <circle cx="91" cy="70" r="1.1" fill="#FFFFFF" />
                <circle cx="111" cy="70" r="1.1" fill="#FFFFFF" />
                {mouthShape()}
              </g>
            )}
          </g>
        )}
      </svg>

      <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between text-[11px] font-mono text-slate-200/90 pointer-events-none">
        <span className="bg-slate-950/70 px-2 py-0.5 rounded">{backgroundName}</span>
        <span className="bg-slate-950/70 px-2 py-0.5 rounded tabular-nums">
          {camera} · {action} · {keyframes?.length ? `${keyframes.length} keys` : `viseme:${viseme}`}
        </span>
      </div>

      {dialogue && (
        <div className="absolute bottom-2.5 left-3 right-3 bg-slate-950/80 border border-slate-700/70 rounded px-3 py-2 text-center text-xs text-slate-100">
          {dialogue}
        </div>
      )}
    </div>
  );
};
