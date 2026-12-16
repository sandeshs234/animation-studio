import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Camera, ChevronDown, ChevronUp, RotateCcw, Sun } from 'lucide-react';

type StageLightingMood = 'golden_dusk' | 'monsoon_mist' | 'moonlit_stage';
type StageCameraPreset = 'establishing' | 'low_hero' | 'top_layout';

function createTileCanvasTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#252b36';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#333c4d';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildHimalayanPagoda(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.78 });
  const timberMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.62 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.45, metalness: 0.15 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.25, metalness: 0.8 });

  const plinth1 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.3, 3.4), stoneMat);
  plinth1.position.y = 0.15;
  const plinth2 = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.25, 2.7), stoneMat);
  plinth2.position.y = 0.425;
  g.add(plinth1, plinth2);

  for (const x of [-0.95, 0.95]) {
    for (const z of [-0.95, 0.95]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.5, 10), timberMat);
      pillar.position.set(x, 1.3, z);
      g.add(pillar);
    }
  }
  const core = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.35, 1.4), timberMat);
  core.position.y = 1.25;
  const roofLower = new THREE.Mesh(new THREE.ConeGeometry(2.2, 0.7, 4), roofMat);
  roofLower.rotation.y = Math.PI / 4;
  roofLower.position.y = 2.3;
  const upperBody = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 1.1), timberMat);
  upperBody.position.y = 2.9;
  const roofUpper = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.65, 4), roofMat);
  roofUpper.rotation.y = Math.PI / 4;
  roofUpper.position.y = 3.55;
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.12, 0.6, 12), brassMat);
  spire.position.y = 4.1;
  g.add(core, roofLower, upperBody, roofUpper, spire);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

function buildAnimatorRigCharacter(): THREE.Group {
  const g = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: '#06b6d4', roughness: 0.48 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.6 });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.55, 6, 12), coatMat);
  torso.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), skinMat);
  head.position.y = 1.92;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.14), accentMat);
  visor.position.set(0, 1.95, 0.23);
  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.45, 4, 8), coatMat);
  armL.position.set(-0.46, 1.2, 0);
  armL.rotation.z = 0.25;
  const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.45, 4, 8), coatMat);
  armR.position.set(0.46, 1.2, 0);
  armR.rotation.z = -0.25;
  const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.45, 4, 8), accentMat);
  legL.position.set(-0.16, 0.42, 0);
  const legR = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.45, 4, 8), accentMat);
  legR.position.set(0.16, 0.42, 0);
  g.add(torso, head, visor, armL, armR, legL, legR);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  return g;
}

function buildLanternPost(): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.85 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.7 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#f59e0b',
    emissiveIntensity: 1.8,
    roughness: 0.3,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.35, 8), stoneMat);
  base.position.y = 0.175;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.2, 8), woodMat);
  post.position.y = 1.3;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.08), woodMat);
  arm.position.set(0.28, 2.35, 0);
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), glowMat);
  lantern.position.set(0.55, 2.08, 0);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.14, 8), stoneMat);
  cap.position.set(0.55, 2.28, 0);
  g.add(base, post, arm, lantern, cap);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  return g;
}

function buildPineTree(): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.85 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.75 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.1, 8), trunkMat);
  trunk.position.y = 0.55;
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.3, 9), leafMat);
  c1.position.y = 1.45;
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.1, 9), leafMat);
  c2.position.y = 2.15;
  const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.85, 9), leafMat);
  c3.position.y = 2.75;
  g.add(trunk, c1, c2, c3);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

function buildCameraDolly(): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.6 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35, metalness: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.1, metalness: 0.9 });
  const platform = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 1.1), metalMat);
  platform.position.y = 0.18;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.95, 10), metalMat);
  col.position.y = 0.7;
  const camBody = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.52), bodyMat);
  camBody.position.y = 1.25;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.28, 14), glassMat);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 1.25, -0.36);
  g.add(platform, col, camBody, lens);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  return g;
}

export function ThreeStageView() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [mood, setMood] = useState<StageLightingMood>('golden_dusk');
  const [showPagoda, setShowPagoda] = useState(true);
  const [showTrees, setShowTrees] = useState(true);
  const [showDolly, setShowDolly] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<StageCameraPreset>('establishing');
  const [isSoftwareGl, setIsSoftwareGl] = useState(false);

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const sceneObjsRef = useRef<{
    scene: THREE.Scene;
    keyLight: THREE.DirectionalLight;
    hemi: THREE.HemisphereLight;
    pagoda: THREE.Group;
    trees: THREE.Group;
    dolly: THREE.Group;
    character: THREE.Group;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const bgHex = '#111622';
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 14, 34);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 520);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const gl = renderer.getContext();
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererString = debugExt ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '') : '';
    const softwareLikely = /swiftshader|llvmpipe|software/i.test(rendererString);
    setIsSoftwareGl(softwareLikely);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 800) / Math.max(container.clientHeight || 520, 1),
      0.1,
      100
    );
    camera.position.set(7.5, 4.6, 8.8);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 1.3, 0);
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controlsRef.current = controls;

    const keyLight = new THREE.DirectionalLight('#fff3dc', 2.4);
    keyLight.position.set(7, 10, 6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 8;
    keyLight.shadow.camera.bottom = -8;
    scene.add(keyLight);

    const hemi = new THREE.HemisphereLight('#7dd3fc', '#1e293b', 0.85);
    scene.add(hemi);

    const tileTex = createTileCanvasTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      map: tileTex,
      roughness: 0.82,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const pagoda = buildHimalayanPagoda();
    pagoda.position.set(-1.5, 0, -1.8);
    scene.add(pagoda);

    const character = buildAnimatorRigCharacter();
    character.position.set(1.2, 0, 1.1);
    scene.add(character);

    const lantern = buildLanternPost();
    lantern.position.set(2.3, 0, -0.4);
    scene.add(lantern);

    const trees = new THREE.Group();
    const p1 = buildPineTree();
    p1.position.set(-4.8, 0, -2.5);
    const p2 = buildPineTree();
    p2.position.set(-3.8, 0, 2.2);
    p2.scale.setScalar(0.82);
    const p3 = buildPineTree();
    p3.position.set(4.5, 0, -2.9);
    trees.add(p1, p2, p3);
    scene.add(trees);

    const dolly = buildCameraDolly();
    dolly.position.set(-1.2, 0, 3.6);
    dolly.rotation.y = 0.25;
    scene.add(dolly);

    sceneObjsRef.current = { scene, keyLight, hemi, pagoda, trees, dolly, character };

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = Math.max(container.clientHeight || 520, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    let firstFrameChecked = false;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      character.position.y = Math.sin(elapsed * 2.1) * 0.04;
      character.rotation.y = Math.sin(elapsed * 0.6) * 0.18;
      controls.update();
      renderer.render(scene, camera);

      if (!firstFrameChecked) {
        firstFrameChecked = true;
        if (renderer.info.render.frame > 0 && softwareLikely) {
          keyLight.shadow.mapSize.set(512, 512);
        }
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      roomEnv.dispose();
      envTex.dispose();
      pmrem.dispose();
      tileTex.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m.dispose());
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneObjsRef.current = null;
    };
  }, []);

  useEffect(() => {
    const objs = sceneObjsRef.current;
    if (!objs) return;
    objs.pagoda.visible = showPagoda;
    objs.trees.visible = showTrees;
    objs.dolly.visible = showDolly;

    if (mood === 'golden_dusk') {
      objs.scene.background = new THREE.Color('#141722');
      objs.scene.fog = new THREE.Fog('#141722', 14, 34);
      objs.keyLight.color.set('#fff3dc');
      objs.keyLight.intensity = 2.4;
      objs.hemi.color.set('#7dd3fc');
      objs.hemi.intensity = 0.85;
    } else if (mood === 'monsoon_mist') {
      objs.scene.background = new THREE.Color('#1a2632');
      objs.scene.fog = new THREE.Fog('#1a2632', 7, 22);
      objs.keyLight.color.set('#e2e8f0');
      objs.keyLight.intensity = 1.6;
      objs.hemi.color.set('#94a3b8');
      objs.hemi.intensity = 1.1;
    } else {
      objs.scene.background = new THREE.Color('#090d16');
      objs.scene.fog = new THREE.Fog('#090d16', 11, 28);
      objs.keyLight.color.set('#bae6fd');
      objs.keyLight.intensity = 1.4;
      objs.hemi.color.set('#38bdf8');
      objs.hemi.intensity = 0.55;
    }
  }, [mood, showPagoda, showTrees, showDolly]);

  const applyCameraPreset = (preset: StageCameraPreset) => {
    setCameraPreset(preset);
    if (!cameraRef.current || !controlsRef.current) return;
    if (preset === 'establishing') {
      cameraRef.current.position.set(7.5, 4.6, 8.8);
      controlsRef.current.target.set(0, 1.3, 0);
    } else if (preset === 'low_hero') {
      cameraRef.current.position.set(3.2, 1.2, 4.4);
      controlsRef.current.target.set(0.4, 1.5, 0.2);
    } else {
      cameraRef.current.position.set(0.1, 11.5, 5.2);
      controlsRef.current.target.set(0, 0.4, 0);
    }
    controlsRef.current.update();
  };

  return (
    <div className="relative h-[calc(100vh-140px)] min-h-[520px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#111622]">
      <div ref={containerRef} className="w-full h-full" />

      {/* Bottom collapsible stage dock (solid surface, zero backdrop-filter over WebGL) */}
      <div className="absolute bottom-3 left-3 right-3 flex justify-center pointer-events-none">
        <div className="pointer-events-auto rounded-xl border border-slate-700 bg-[#15181F] text-slate-100 shadow-2xl max-w-3xl w-full">
          <div className="px-4 py-2 flex items-center justify-between border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Sun className="w-3.5 h-3.5 ws-accent-text" /> 3D Production Stage Pre-Viz
              {isSoftwareGl && <span className="text-[10px] text-slate-400">(CPU WebGL)</span>}
            </div>
            <button
              onClick={() => setDockOpen((o) => !o)}
              className="p-1 rounded hover:bg-slate-800 text-slate-300"
              title="Toggle Stage Dock"
            >
              {dockOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
          {dockOpen && (
            <div className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                {(['golden_dusk', 'monsoon_mist', 'moonlit_stage'] as StageLightingMood[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => setMood(m)}
                    className={`px-2.5 py-1 rounded-md font-medium ${
                      mood === m ? 'ws-accent-bg text-slate-950 font-semibold' : 'bg-[#1C2029] text-slate-300'
                    }`}
                  >
                    {m === 'golden_dusk' ? 'Golden Dusk' : m === 'monsoon_mist' ? 'Monsoon Mist' : 'Moonlit'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowPagoda((s) => !s)}
                  className={`px-2.5 py-1 rounded-md ${showPagoda ? 'bg-cyan-500/20 text-cyan-300' : 'bg-[#1C2029] text-slate-500'}`}
                >
                  Pagoda
                </button>
                <button
                  onClick={() => setShowTrees((s) => !s)}
                  className={`px-2.5 py-1 rounded-md ${showTrees ? 'bg-cyan-500/20 text-cyan-300' : 'bg-[#1C2029] text-slate-500'}`}
                >
                  Pine Grove
                </button>
                <button
                  onClick={() => setShowDolly((s) => !s)}
                  className={`px-2.5 py-1 rounded-md ${showDolly ? 'bg-cyan-500/20 text-cyan-300' : 'bg-[#1C2029] text-slate-500'}`}
                >
                  Cam Dolly
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-slate-400" />
                {(['establishing', 'low_hero', 'top_layout'] as StageCameraPreset[]).map((p) => (
                  <button
                    key={p}
                    onClick={() => applyCameraPreset(p)}
                    className={`px-2 py-1 rounded-md ${
                      cameraPreset === p ? 'ws-accent-bg text-slate-950 font-semibold' : 'bg-[#1C2029] text-slate-300'
                    }`}
                  >
                    {p === 'establishing' ? 'Wide' : p === 'low_hero' ? 'Hero' : 'Top'}
                  </button>
                ))}
                <button
                  onClick={() => applyCameraPreset('establishing')}
                  className="p-1 rounded-md bg-[#1C2029] text-slate-300 hover:bg-slate-700"
                  title="Reset Orbit"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
