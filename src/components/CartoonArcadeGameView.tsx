import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'VICTORY' | 'GAME_OVER';

const STORAGE_BEST_KEY = 'ai_workstation_ink_runner_best_v1';
const TARGET_STARS = 12;

interface StarObj {
  x: number;
  y: number;
  r: number;
  bob: number;
}

interface HazardObj {
  x: number;
  y: number;
  vx: number;
  w: number;
  h: number;
}

interface ParticleObj {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

function playSynthSfx(ctx: AudioContext | null, muted: boolean, kind: 'jump' | 'star' | 'hit' | 'win') {
  if (!ctx || muted) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'jump') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.12);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.14);
    } else if (kind === 'star') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.3, now);
      osc.frequency.setValueAtTime(880, now + 0.06);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (kind === 'hit') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.18);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.2);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.1);
      osc.frequency.setValueAtTime(783.99, now + 0.2);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.start(now);
      osc.stop(now + 0.42);
    }
  } catch {
    // Ignore audio context edge cases
  }
}

export function CartoonArcadeGameView() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mutedRef = useRef(false);

  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [score, setScore] = useState(0);
  const [starsCollected, setStarsCollected] = useState(0);
  const [lives, setLives] = useState(3);
  const [muted, setMuted] = useState(false);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(STORAGE_BEST_KEY) || 0);
    } catch {
      return 0;
    }
  });

  const phaseRef = useRef<GamePhase>('TITLE_MENU');
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const engineRef = useRef({
    px: 130,
    py: 330,
    vx: 0,
    vy: 0,
    squashX: 1,
    stretchY: 1,
    grounded: true,
    coyoteTimer: 0,
    jumpBuffer: 0,
    airJumpsLeft: 1,
    invulnTimer: 0,
    hitstopTimer: 0,
    shakeTimer: 0,
    scrollX: 0,
    score: 0,
    stars: 0,
    lives: 3,
    starSpawnTimer: 0.4,
    hazardSpawnTimer: 1.5,
    starItems: [] as StarObj[],
    hazards: [] as HazardObj[],
    particles: [] as ParticleObj[],
    keys: new Set<string>(),
  });

  const resetAndStart = () => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext();
    }
    const st = engineRef.current;
    st.px = 130;
    st.py = 330;
    st.vx = 0;
    st.vy = 0;
    st.squashX = 1;
    st.stretchY = 1;
    st.grounded = true;
    st.coyoteTimer = 0;
    st.jumpBuffer = 0;
    st.airJumpsLeft = 1;
    st.invulnTimer = 0;
    st.hitstopTimer = 0;
    st.shakeTimer = 0;
    st.score = 0;
    st.stars = 0;
    st.lives = 3;
    st.starSpawnTimer = 0.25;
    st.hazardSpawnTimer = 1.6;
    st.starItems = [{ x: 480, y: 265, r: 14, bob: 0 }];
    st.hazards = [];
    st.particles = [];
    setScore(0);
    setStarsCollected(0);
    setLives(3);
    setPhase('PLAYING');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', ' '].includes(e.key)) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') e.preventDefault();
      }
      if (e.key === 'p' || e.key === 'Escape') {
        if (phaseRef.current === 'PLAYING') setPhase('PAUSED');
        else if (phaseRef.current === 'PAUSED') setPhase('PLAYING');
        return;
      }
      if (e.key === 'm' || e.key === 'M') {
        setMuted((m) => !m);
        return;
      }
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        if (phaseRef.current === 'PLAYING') {
          engineRef.current.jumpBuffer = 0.13;
        }
      }
      engineRef.current.keys.add(e.key.toLowerCase());
    };
    const onKeyUp = (e: KeyboardEvent) => {
      engineRef.current.keys.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 880;
    const H = 440;
    const GROUND_Y = 368;
    let rafId = 0;
    let lastTime = performance.now();

    const spawnBurst = (x: number, y: number, color: string, count: number) => {
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const speed = 70 + Math.random() * 140;
        engineRef.current.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          life: 0.45,
          maxLife: 0.45,
          color,
          size: 3 + Math.random() * 3,
        });
      }
    };

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);
      const st = engineRef.current;

      if (phaseRef.current === 'PLAYING') {
        if (st.hitstopTimer > 0) {
          st.hitstopTimer -= dt;
        } else {
          st.scrollX = (st.scrollX + 120 * dt) % W;
          st.invulnTimer = Math.max(0, st.invulnTimer - dt);
          st.shakeTimer = Math.max(0, st.shakeTimer - dt);
          st.jumpBuffer = Math.max(0, st.jumpBuffer - dt);
          st.coyoteTimer = st.grounded ? 0.11 : Math.max(0, st.coyoteTimer - dt);

          const left = st.keys.has('arrowleft') || st.keys.has('a');
          const right = st.keys.has('arrowright') || st.keys.has('d');
          const targetVx = (right ? 1 : 0) * 280 - (left ? 1 : 0) * 250;
          st.vx += (targetVx - st.vx) * Math.min(1, dt * 14);

          if (st.jumpBuffer > 0 && (st.coyoteTimer > 0 || st.airJumpsLeft > 0)) {
            if (st.coyoteTimer <= 0) st.airJumpsLeft -= 1;
            st.vy = -590;
            st.grounded = false;
            st.coyoteTimer = 0;
            st.jumpBuffer = 0;
            st.squashX = 0.78;
            st.stretchY = 1.28;
            playSynthSfx(audioCtxRef.current, mutedRef.current, 'jump');
            spawnBurst(st.px, GROUND_Y, '#38bdf8', 7);
          }

          st.vy += 1520 * dt;
          st.px = Math.max(36, Math.min(W - 36, st.px + st.vx * dt));
          st.py += st.vy * dt;

          if (st.py >= GROUND_Y - 22) {
            if (!st.grounded && st.vy > 180) {
              st.squashX = 1.24;
              st.stretchY = 0.78;
            }
            st.py = GROUND_Y - 22;
            st.vy = 0;
            st.grounded = true;
            st.airJumpsLeft = 1;
          } else {
            st.grounded = false;
          }

          st.squashX += (1 - st.squashX) * Math.min(1, dt * 12);
          st.stretchY += (1 - st.stretchY) * Math.min(1, dt * 12);

          // Spawn stars
          st.starSpawnTimer -= dt;
          if (st.starSpawnTimer <= 0) {
            st.starSpawnTimer = 1.35 + Math.random() * 0.6;
            st.starItems.push({
              x: W + 24,
              y: 195 + Math.random() * 145,
              r: 13,
              bob: Math.random() * Math.PI * 2,
            });
          }

          // Spawn hazards
          st.hazardSpawnTimer -= dt;
          if (st.hazardSpawnTimer <= 0) {
            st.hazardSpawnTimer = Math.max(0.85, 1.8 - st.stars * 0.05) + Math.random() * 0.6;
            const highHop = Math.random() > 0.72;
            st.hazards.push({
              x: W + 30,
              y: highHop ? GROUND_Y - 92 : GROUND_Y - 30,
              vx: -(240 + st.stars * 12 + Math.random() * 75),
              w: 32,
              h: 30,
            });
          }

          // Move & collide stars
          st.starItems = st.starItems.filter((star) => {
            star.x -= 215 * dt;
            star.bob += dt * 4;
            const dist = Math.hypot(star.x - st.px, star.y + Math.sin(star.bob) * 6 - st.py);
            if (dist < 32) {
              st.score += 100;
              st.stars += 1;
              setScore(st.score);
              setStarsCollected(st.stars);
              spawnBurst(star.x, star.y, '#facc15', 12);
              playSynthSfx(audioCtxRef.current, mutedRef.current, 'star');
              if (st.stars >= TARGET_STARS) {
                const nextBest = Math.max(bestScore, st.score);
                setBestScore(nextBest);
                try {
                  localStorage.setItem(STORAGE_BEST_KEY, String(nextBest));
                } catch {
                  // ignore storage errors
                }
                playSynthSfx(audioCtxRef.current, mutedRef.current, 'win');
                setPhase('VICTORY');
              }
              return false;
            }
            return star.x > -30;
          });

          // Move & collide hazards
          st.hazards = st.hazards.filter((hz) => {
            hz.x += hz.vx * dt;
            const hit =
              st.invulnTimer <= 0 &&
              Math.abs(hz.x - st.px) < hz.w * 0.5 + 15 &&
              Math.abs(hz.y + hz.h * 0.5 - st.py) < hz.h * 0.5 + 18;
            if (hit) {
              st.lives -= 1;
              st.invulnTimer = 1.25;
              st.hitstopTimer = 0.045;
              st.shakeTimer = 0.22;
              setLives(st.lives);
              spawnBurst(st.px, st.py, '#fb7185', 14);
              playSynthSfx(audioCtxRef.current, mutedRef.current, 'hit');
              if (st.lives <= 0) {
                const nextBest = Math.max(bestScore, st.score);
                setBestScore(nextBest);
                try {
                  localStorage.setItem(STORAGE_BEST_KEY, String(nextBest));
                } catch {
                  // ignore
                }
                setPhase('GAME_OVER');
              }
              return false;
            }
            return hz.x > -50;
          });

          // Particles
          st.particles = st.particles.filter((p) => {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy += 320 * dt;
            p.life -= dt;
            return p.life > 0;
          });
        }
      }

      // Render world
      ctx.save();
      if (st.shakeTimer > 0 && phaseRef.current === 'PLAYING') {
        ctx.translate((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
      }

      const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
      skyGrad.addColorStop(0, '#0f172a');
      skyGrad.addColorStop(0.65, '#1e293b');
      skyGrad.addColorStop(1, '#312e81');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, H);

      // Parallax Himalayan silhouettes
      ctx.fillStyle = '#162033';
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y);
      for (let x = 0; x <= W + 80; x += 120) {
        const peak = 180 + ((x * 37) % 90);
        ctx.lineTo(x - (st.scrollX * 0.2) % 120, peak);
        ctx.lineTo(x + 60 - (st.scrollX * 0.2) % 120, GROUND_Y);
      }
      ctx.closePath();
      ctx.fill();

      // Ground
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
      ctx.fillStyle = '#06b6d4';
      ctx.fillRect(0, GROUND_Y, W, 3);

      // Stars
      for (const star of st.starItems) {
        const sy = star.y + Math.sin(star.bob) * 6;
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(star.x, sy, star.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(star.x - 3, sy - 3, star.r * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }

      // Hazards
      for (const hz of st.hazards) {
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.roundRect(hz.x - hz.w / 2, hz.y, hz.w, hz.h, 8);
        ctx.fill();
        ctx.fillStyle = '#ffe4e6';
        ctx.fillRect(hz.x - 8, hz.y + 8, 5, 5);
        ctx.fillRect(hz.x + 3, hz.y + 8, 5, 5);
      }

      // Player character
      const blinkHide = st.invulnTimer > 0 && Math.floor(st.invulnTimer * 16) % 2 === 0;
      if (!blinkHide) {
        ctx.save();
        ctx.translate(st.px, st.py + 22);
        ctx.scale(st.squashX, st.stretchY);
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.roundRect(-15, -42, 30, 38, 10);
        ctx.fill();
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(0, -48, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(3, -51, 5, 4);
        ctx.restore();
      }

      // Particles
      for (const p of st.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [bestScore]);

  return (
    <div className="flex flex-col items-center justify-center py-2">
      <div className="relative w-full max-w-[880px] aspect-[2/1] rounded-xl overflow-hidden border border-slate-800 shadow-2xl bg-[#0f172a]">
        <canvas ref={canvasRef} width={880} height={440} className="w-full h-full block" />

        {/* Corners-only gameplay HUD during active run */}
        {phase === 'PLAYING' && (
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
            <div className="px-3 py-1.5 rounded-lg bg-slate-950/85 border border-slate-800 text-xs font-mono text-cyan-300 pointer-events-auto">
              STARS {starsCollected}/{TARGET_STARS} · SCORE {score}
            </div>
            <div className="flex items-center gap-2 pointer-events-auto">
              <span className="px-3 py-1.5 rounded-lg bg-slate-950/85 border border-slate-800 text-xs font-mono text-rose-300">
                HEARTS {lives}
              </span>
              <button
                onClick={() => setMuted((m) => !m)}
                className="p-2 rounded-lg bg-slate-950/85 border border-slate-800 text-slate-200 hover:bg-slate-900"
                title="Toggle Sound (M)"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                onClick={() => setPhase('PAUSED')}
                className="p-2 rounded-lg bg-slate-950/85 border border-slate-800 text-slate-200 hover:bg-slate-900"
                title="Pause (P)"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* TITLE MENU OVERLAY */}
        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center p-6 text-center space-y-4 transition-opacity duration-150">
            <svg width="72" height="72" viewBox="0 0 72 72" fill="none" aria-hidden="true">
              <circle cx="36" cy="36" r="32" fill="#0e7490" />
              <path d="M12 50L29 22L40 38L49 26L60 50H12Z" fill="#22d3ee" />
              <circle cx="50" cy="20" r="6" fill="#facc15" />
            </svg>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white">Himalayan Ink Runner</h2>
              <p className="text-xs text-slate-300 mt-1">
                Collect {TARGET_STARS} golden stars across the ridge. Move with A/D or Arrows, Jump / Double-Jump with Space.
              </p>
              {bestScore > 0 && (
                <div className="text-xs font-mono text-amber-300 mt-1">Best Score: {bestScore}</div>
              )}
            </div>
            <button
              onClick={resetAndStart}
              className="px-6 py-2.5 rounded-lg ws-accent-bg text-slate-950 text-sm font-bold inline-flex items-center gap-2 transition-transform duration-150 active:scale-95"
            >
              <Play className="w-4 h-4" /> Play Now
            </button>
          </div>
        )}

        {/* PAUSED OVERLAY */}
        {phase === 'PAUSED' && (
          <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center p-6 text-center space-y-4 transition-opacity duration-150">
            <h3 className="text-xl font-bold text-white">Paused</h3>
            <div className="flex gap-3">
              <button
                onClick={() => setPhase('PLAYING')}
                className="px-5 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" /> Resume
              </button>
              <button
                onClick={resetAndStart}
                className="px-5 py-2 rounded-lg border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restart
              </button>
            </div>
          </div>
        )}

        {/* VICTORY / GAME OVER OVERLAY */}
        {(phase === 'VICTORY' || phase === 'GAME_OVER') && (
          <div className="absolute inset-0 bg-slate-950/85 flex flex-col items-center justify-center p-6 text-center space-y-4 transition-opacity duration-150">
            <h3 className={`text-2xl font-bold ${phase === 'VICTORY' ? 'text-amber-300' : 'text-rose-400'}`}>
              {phase === 'VICTORY' ? 'Summit Cleared!' : 'Out of Hearts'}
            </h3>
            <div className="text-sm font-mono text-slate-200">
              Score: {score} · Stars: {starsCollected}/{TARGET_STARS} · Best: {bestScore}
            </div>
            <button
              onClick={resetAndStart}
              className="px-6 py-2.5 rounded-lg ws-accent-bg text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" /> Play Again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
