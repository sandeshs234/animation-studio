import React, { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { GoogleGenAI } from '@google/genai';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  Gamepad2,
  Layers,
  Play,
  Sparkles,
  Square,
  Upload,
} from 'lucide-react';

interface ParsedSvgLayer {
  id: string;
  label: string;
  tag: string;
  visible: boolean;
  fillColor: string;
  textContent: string | null;
  outerHtml: string;
}

function parseEditableSvg(rawSvg: string): {
  viewBox: string;
  layers: ParsedSvgLayer[];
  sanitizedFullSvg: string;
} {
  const sanitized = DOMPurify.sanitize(rawSvg, { USE_PROFILES: { svg: true } });
  const parser = new DOMParser();
  const doc = parser.parseFromString(sanitized, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) {
    return { viewBox: '0 0 800 600', layers: [], sanitizedFullSvg: sanitized };
  }
  const viewBox = svgEl.getAttribute('viewBox') || '0 0 800 600';
  const childEls = Array.from(svgEl.children).filter(
    (el) => !['defs', 'title', 'desc', 'metadata'].includes(el.tagName.toLowerCase())
  );

  const layers: ParsedSvgLayer[] = childEls.map((el, idx) => {
    const id = el.getAttribute('id') || `layer-${idx + 1}`;
    const label = el.getAttribute('aria-label') || el.getAttribute('data-name') || id;
    const textEl = el.tagName.toLowerCase() === 'text' ? el : el.querySelector('text');
    const fillMatch = el.getAttribute('fill') || el.querySelector('[fill]')?.getAttribute('fill') || '#06b6d4';
    return {
      id,
      label,
      tag: el.tagName.toLowerCase(),
      visible: true,
      fillColor: /^#[0-9a-fA-F]{6}$/.test(fillMatch) ? fillMatch : '#06b6d4',
      textContent: textEl ? textEl.textContent || '' : null,
      outerHtml: el.outerHTML,
    };
  });

  return { viewBox, layers, sanitizedFullSvg: sanitized };
}

function rebuildSvgFromLayers(viewBox: string, layers: ParsedSvgLayer[]): string {
  const parser = new DOMParser();
  const inner = layers
    .filter((l) => l.visible)
    .map((layer) => {
      const doc = parser.parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${layer.outerHtml}</svg>`, 'image/svg+xml');
      const el = doc.querySelector('svg')?.firstElementChild;
      if (!el) return layer.outerHtml;
      if (layer.textContent !== null) {
        const textEl = el.tagName.toLowerCase() === 'text' ? el : el.querySelector('text');
        if (textEl) textEl.textContent = layer.textContent;
      }
      if (el.hasAttribute('fill')) {
        el.setAttribute('fill', layer.fillColor);
      } else {
        const shape = el.querySelector('[fill]');
        if (shape) shape.setAttribute('fill', layer.fillColor);
      }
      return el.outerHTML;
    })
    .join('\n  ');

  const combined = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="100%" height="100%">\n  ${inner}\n</svg>`;
  return DOMPurify.sanitize(combined, { USE_PROFILES: { svg: true } });
}

export function EditableLayersAndWorldsView() {
  const [subTab, setSubTab] = useState<'svg' | 'worlds'>('svg');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // SVG Layers State (gemini-nano-banana-3)
  const [svgPrompt, setSvgPrompt] = useState(
    'Layered cartoon emblem of a serene Himalayan mountain village with warm pagoda roof, floating lantern, and clean studio title badge'
  );
  const [svgMode, setSvgMode] = useState<'svg_layering' | 'transparent_cutout'>('svg_layering');
  const [thinkingLevel, setThinkingLevel] = useState<'MEDIUM' | 'HIGH'>('MEDIUM');
  const [sourceImage, setSourceImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [svgViewBox, setSvgViewBox] = useState('0 0 800 600');
  const [layers, setLayers] = useState<ParsedSvgLayer[]>([]);
  const [pngCutoutUrl, setPngCutoutUrl] = useState<string | null>(null);
  const [svgBusy, setSvgBusy] = useState(false);

  // Genie-4 Playable Interactive Worlds State
  const [worldPrompt, setWorldPrompt] = useState(
    'Lush stylized Himalayan valley courtyard at golden hour with stone bridge, wooden watermill, and glowing paper lanterns, third-person adventure camera'
  );
  const [steerPrompt, setSteerPrompt] = useState('');
  const [worldActive, setWorldActive] = useState(false);
  const [worldStatus, setWorldStatus] = useState('Idle');
  const [worldEvents, setWorldEvents] = useState<string[]>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sessionRef = useRef<Awaited<ReturnType<InstanceType<typeof GoogleGenAI>['interactions']['connect']>> | null>(
    null
  );
  const lastSteerAtRef = useRef(0);

  const composedSvg = useMemo(() => {
    if (layers.length === 0) return '';
    return rebuildSvgFromLayers(svgViewBox, layers);
  }, [svgViewBox, layers]);

  const stopWorldSession = async () => {
    const activeSession = sessionRef.current;
    sessionRef.current = null;
    if (activeSession) {
      try {
        await activeSession.complete();
      } catch {
        try {
          activeSession.detach();
        } catch {
          // ignore cleanup failure
        }
      }
    }
    setWorldActive(false);
    setWorldStatus('Stopped');
  };

  useEffect(() => {
    return () => {
      void stopWorldSession();
    };
  }, []);

  useEffect(() => {
    if (!worldActive) return;
    const keyMap: Record<string, string> = {
      w: 'key_w',
      ArrowUp: 'key_w',
      s: 'key_s',
      ArrowDown: 'key_s',
      a: 'key_a',
      ArrowLeft: 'key_a',
      d: 'key_d',
      ArrowRight: 'key_d',
      ' ': 'key_space',
    };
    const pressed = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const mapped = keyMap[e.key] || keyMap[e.key.toLowerCase()];
      if (!mapped || pressed.has(mapped)) return;
      e.preventDefault();
      pressed.add(mapped);
      void sessionRef.current?.send({ event_type: 'key_press', key: mapped });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const mapped = keyMap[e.key] || keyMap[e.key.toLowerCase()];
      if (!mapped || !pressed.has(mapped)) return;
      pressed.delete(mapped);
      void sessionRef.current?.send({ event_type: 'key_release', key: mapped });
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [worldActive]);

  const handleSourceImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    setSourceImage({ name: file.name, mimeType: file.type || 'image/png', base64: btoa(binary) });
  };

  const handleGenerateLayers = async () => {
    setSvgBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/gemini/editable-layers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: svgPrompt,
          mode: svgMode,
          thinkingLevel,
          sourceImageBase64: sourceImage?.base64,
          sourceMimeType: sourceImage?.mimeType,
        }),
      });
      const data = (await res.json()) as {
        svgText?: string | null;
        pngDataUrl?: string | null;
        error?: string;
        hint?: string;
      };
      if (!res.ok) throw new Error([data.error, data.hint].filter(Boolean).join(' '));
      if (data.svgText) {
        const parsed = parseEditableSvg(data.svgText);
        setSvgViewBox(parsed.viewBox);
        setLayers(parsed.layers);
        setPngCutoutUrl(data.pngDataUrl || null);
      } else if (data.pngDataUrl) {
        setLayers([]);
        setPngCutoutUrl(data.pngDataUrl);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Editable layers generation failed.');
    } finally {
      setSvgBusy(false);
    }
  };

  const moveLayer = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= layers.length) return;
    const copy = [...layers];
    const [picked] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, picked);
    setLayers(copy);
  };

  const handleExportSvg = () => {
    if (!composedSvg) return;
    const blob = new Blob([composedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `workstation-layered-svg-${Date.now()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLaunchWorld = async () => {
    await stopWorldSession();
    setErrorMsg(null);
    setWorldEvents([]);
    setWorldStatus('Minting ephemeral Genie-4 session...');
    try {
      const res = await fetch('/api/gemini/genie/session', { method: 'POST' });
      const data = (await res.json()) as {
        interactionId?: string;
        authToken?: string;
        error?: string;
        hint?: string;
      };
      if (!res.ok || !data.interactionId || !data.authToken) {
        throw new Error([data.error, data.hint].filter(Boolean).join(' ') || 'Failed to mint Genie-4 token.');
      }

      setWorldStatus('Connecting WebRTC transport...');
      const browserGenieClient = new GoogleGenAI({
        apiKey: data.authToken,
        apiVersion: 'v1beta',
      });
      const session = await browserGenieClient.interactions.connect(data.interactionId, {
        transport: 'webrtc',
      });
      sessionRef.current = session;
      if (videoRef.current && 'transport' in session) {
        session.transport.setVideoElement(videoRef.current);
      }

      setWorldActive(true);
      setWorldStatus('Streaming Interactive World (WASD / Arrow keys to move)');

      await session.send({
        event_type: 'world_setup',
        world_prompt: { text: worldPrompt },
      });

      void (async () => {
        try {
          for await (const ev of session.receive()) {
            const label =
              typeof (ev as { event_type?: unknown }).event_type === 'string'
                ? String((ev as { event_type: string }).event_type)
                : 'server_event';
            setWorldEvents((prev) => [...prev.slice(-14), label]);
          }
        } catch (streamErr) {
          setWorldEvents((prev) => [
            ...prev.slice(-14),
            streamErr instanceof Error ? streamErr.message : 'Stream ended',
          ]);
        }
      })();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Genie-4 WebRTC launch failed.');
      setWorldActive(false);
      setWorldStatus('Failed');
    }
  };

  const handleSteerWorld = async () => {
    if (!sessionRef.current || !steerPrompt.trim()) return;
    const now = Date.now();
    if (now - lastSteerAtRef.current < 1500) return;
    lastSteerAtRef.current = now;
    await sessionRef.current.send({
      event_type: 'world_setup',
      world_prompt: { text: steerPrompt.trim() },
    });
    setWorldEvents((prev) => [...prev.slice(-14), `steered: ${steerPrompt.trim()}`]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          onClick={() => setSubTab('svg')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
            subTab === 'svg' ? 'ws-accent-bg text-slate-950' : 'border border-slate-700 text-slate-400'
          }`}
        >
          <Layers className="w-3.5 h-3.5" /> Editable SVG Layers (`gemini-nano-banana-3`)
        </button>
        <button
          onClick={() => setSubTab('worlds')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
            subTab === 'worlds' ? 'ws-accent-bg text-slate-950' : 'border border-slate-700 text-slate-400'
          }`}
        >
          <Gamepad2 className="w-3.5 h-3.5" /> Playable Interactive Worlds (`models/genie-4`)
        </button>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-200 text-xs flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {subTab === 'svg' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <select
                value={svgMode}
                onChange={(e) => setSvgMode(e.target.value as 'svg_layering' | 'transparent_cutout')}
                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
              >
                <option value="svg_layering">Editable SVG Layers</option>
                <option value="transparent_cutout">Transparent PNG Cutout</option>
              </select>
              <select
                value={thinkingLevel}
                onChange={(e) => setThinkingLevel(e.target.value as 'MEDIUM' | 'HIGH')}
                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
              >
                <option value="MEDIUM">Thinking: MEDIUM</option>
                <option value="HIGH">Thinking: HIGH</option>
              </select>
              <label className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                {sourceImage ? sourceImage.name : 'Optional Photo Edit'}
                <input type="file" accept="image/*" onChange={handleSourceImageUpload} className="hidden" />
              </label>
            </div>

            <div className="flex gap-2">
              <input
                value={svgPrompt}
                onChange={(e) => setSvgPrompt(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
              />
              <button
                onClick={handleGenerateLayers}
                disabled={svgBusy}
                className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" /> {svgBusy ? 'Layering...' : 'Generate'}
              </button>
            </div>

            <div className="min-h-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-[repeating-conic-gradient(#1f2430_0%_25%,#171b24_0%_50%)] bg-[length:20px_20px] flex items-center justify-center p-4 overflow-hidden">
              {composedSvg ? (
                <div
                  className="w-full max-w-xl h-80 flex items-center justify-center"
                  dangerouslySetInnerHTML={{ __html: composedSvg }}
                />
              ) : pngCutoutUrl ? (
                <img src={pngCutoutUrl} alt="Transparent Cutout" className="max-h-80 object-contain" />
              ) : (
                <div className="text-xs text-slate-400">
                  Generate a layered vector graphic to inspect, toggle, reorder, recolor, and edit individual layers.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">Layer Inspector ({layers.length})</div>
              <button
                onClick={handleExportSvg}
                disabled={!composedSvg}
                className="px-2.5 py-1 rounded-md ws-accent-bg text-slate-950 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" /> Export .svg
              </button>
            </div>

            <div className="space-y-2 max-h-96 overflow-y-auto">
              {layers.map((layer, idx) => (
                <div
                  key={`${layer.id}-${idx}`}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">
                      {layer.label} <span className="text-[10px] font-mono text-slate-400">&lt;{layer.tag}&gt;</span>
                    </span>
                    <div className="flex items-center gap-1">
                      <button onClick={() => moveLayer(idx, -1)} className="p-1 rounded hover:bg-slate-800" title="Move Up">
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button onClick={() => moveLayer(idx, 1)} className="p-1 rounded hover:bg-slate-800" title="Move Down">
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() =>
                          setLayers((prev) => prev.map((l, i) => (i === idx ? { ...l, visible: !l.visible } : l)))
                        }
                        className="p-1 rounded hover:bg-slate-800"
                        title="Toggle Visibility"
                      >
                        {layer.visible ? <Eye className="w-3.5 h-3.5 text-cyan-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-500" />}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      Fill
                      <input
                        type="color"
                        value={layer.fillColor}
                        onChange={(e) =>
                          setLayers((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, fillColor: e.target.value } : l))
                          )
                        }
                        className="w-6 h-5 rounded cursor-pointer"
                      />
                    </label>
                    {layer.textContent !== null && (
                      <input
                        value={layer.textContent}
                        onChange={(e) =>
                          setLayers((prev) =>
                            prev.map((l, i) => (i === idx ? { ...l, textContent: e.target.value } : l))
                          )
                        }
                        placeholder="Layer text..."
                        className="flex-1 px-2 py-1 rounded border border-slate-700 bg-slate-900 text-xs"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'worlds' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold">Genie 4 Real-Time Interactive World (`models/genie-4`)</div>
              <div className="text-xs text-slate-400">Status: {worldStatus}</div>
            </div>
            <div className="flex gap-2">
              {!worldActive ? (
                <button
                  onClick={() => void handleLaunchWorld()}
                  className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" /> Launch Interactive World
                </button>
              ) : (
                <button
                  onClick={() => void stopWorldSession()}
                  className="px-4 py-2 rounded-lg bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5" /> End World Session
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              value={worldPrompt}
              onChange={(e) => setWorldPrompt(e.target.value)}
              placeholder="Initial playable world prompt..."
              className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            />
            <div className="flex gap-2">
              <input
                value={steerPrompt}
                onChange={(e) => setSteerPrompt(e.target.value)}
                placeholder="Live world steer (e.g., sudden golden snowfall and lantern festival)..."
                className="flex-1 px-3 py-2 rounded-lg border border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
              />
              <button
                onClick={() => void handleSteerWorld()}
                disabled={!worldActive}
                className="px-3 py-2 rounded-lg border border-cyan-500/40 text-xs font-semibold text-cyan-300 disabled:opacity-40"
              >
                Steer
              </button>
            </div>
          </div>

          <div className="relative rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center border border-slate-800">
            <video ref={videoRef} autoPlay playsInline className="w-full h-full object-contain" />
            {!worldActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 text-slate-400 text-xs space-y-2 pointer-events-none">
                <Gamepad2 className="w-8 h-8 opacity-60" />
                <div>WebRTC stream will appear here. Once active, steer using WASD / Arrow keys.</div>
              </div>
            )}
          </div>

          {worldEvents.length > 0 && (
            <div className="text-[11px] font-mono text-slate-400 truncate">
              Events: {worldEvents.join(' · ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
