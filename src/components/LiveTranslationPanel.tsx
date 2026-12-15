import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Copy,
  Globe,
  Languages,
  Mic,
  MicOff,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';

interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

interface PresetVoiceOption {
  id: string;
  label: string;
}

interface LiveTranslateConfigResponse {
  model: string;
  wsPath: string;
  apiKeyConfigured: boolean;
  inputSampleRateHz: number;
  outputSampleRateHz: number;
  languages: LanguageOption[];
  voices: PresetVoiceOption[];
}

const FALLBACK_LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'ne', label: 'Nepali', nativeLabel: 'नेपाली' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어' },
  { code: 'zh', label: 'Chinese (Mandarin)', nativeLabel: '中文' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية' },
];

const FALLBACK_VOICES: PresetVoiceOption[] = [
  { id: '', label: 'Mirror Speaker Voice (Default)' },
  { id: 'Zephyr', label: 'Zephyr (Bright & Balanced)' },
  { id: 'Kore', label: 'Kore (Warm & Clear)' },
  { id: 'Puck', label: 'Puck (Animated & Expressive)' },
  { id: 'Charon', label: 'Charon (Deep & Calm)' },
  { id: 'Fenrir', label: 'Fenrir (Bold & Crisp)' },
  { id: 'Aoede', label: 'Aoede (Storyteller)' },
];

function resampleTo16kHz(samples: Float32Array, sourceRate: number): Float32Array {
  if (!sourceRate || sourceRate === 16000) return samples;
  const ratio = sourceRate / 16000;
  const outLength = Math.max(1, Math.floor(samples.length / ratio));
  const result = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcIdx = i * ratio;
    const idx0 = Math.floor(srcIdx);
    const idx1 = Math.min(samples.length - 1, idx0 + 1);
    const frac = srcIdx - idx0;
    result[i] = samples[idx0] * (1 - frac) + samples[idx1] * frac;
  }
  return result;
}

function float32PcmToBase64Int16(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(i * 2, int16, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Int16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(len / 2);
  const view = new DataView(bytes.buffer);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export interface LiveTranslationPanelProps {
  onSendTranslatedText?: (translatedText: string, languageCode: string) => void;
}

export const LiveTranslationPanel: React.FC<LiveTranslationPanelProps> = ({
  onSendTranslatedText,
}) => {
  const [languages, setLanguages] = useState<LanguageOption[]>(FALLBACK_LANGUAGES);
  const [voices, setVoices] = useState<PresetVoiceOption[]>(FALLBACK_VOICES);
  const [apiKeyConfigured, setApiKeyConfigured] = useState<boolean | null>(null);
  const [targetLanguageCode, setTargetLanguageCode] = useState<string>('en');
  const [voiceName, setVoiceName] = useState<string>('');
  const [echoTargetLanguage, setEchoTargetLanguage] = useState<boolean>(false);

  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [micMuted, setMicMuted] = useState<boolean>(false);
  const [micLevelPct, setMicLevelPct] = useState<number>(0);
  const [inputTranscript, setInputTranscript] = useState<string>('');
  const [outputTranscript, setOutputTranscript] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedOutput, setCopiedOutput] = useState<boolean>(false);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const micMutedRef = useRef<boolean>(false);
  const activeSessionRef = useRef<boolean>(false);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    let mounted = true;
    apiRequest<LiveTranslateConfigResponse>('/api/live-translate/config')
      .then((cfg) => {
        if (!mounted) return;
        if (Array.isArray(cfg.languages) && cfg.languages.length > 0) {
          setLanguages(cfg.languages);
        }
        if (Array.isArray(cfg.voices) && cfg.voices.length > 0) {
          setVoices(cfg.voices);
        }
        setApiKeyConfigured(cfg.apiKeyConfigured);
      })
      .catch(() => {
        // Fallback options stay active if server config lookup is unavailable
      });
    return () => {
      mounted = false;
    };
  }, []);

  const clearQueuedPlayback = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  };

  const stopSession = (preserveError = false) => {
    activeSessionRef.current = false;
    clearQueuedPlayback();

    try {
      processorRef.current?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    processorRef.current = null;

    try {
      sourceNodeRef.current?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    sourceNodeRef.current = null;

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      void inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      void outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ audioStreamEnd: true }));
        }
        wsRef.current.close();
      } catch {
        // Ignore WebSocket close errors
      }
      wsRef.current = null;
    }

    setMicLevelPct(0);
    setStatus((prev) => (preserveError && prev === 'error' ? 'error' : 'idle'));
  };

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, []);

  const scheduleAudioChunk24k = (base64Pcm: string) => {
    const outCtx = outputAudioCtxRef.current;
    if (!outCtx) return;
    if (outCtx.state === 'suspended') {
      void outCtx.resume().catch(() => {});
    }

    const samples = base64Int16ToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const buffer = outCtx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const src = outCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(outCtx.destination);

    const startAt = Math.max(outCtx.currentTime + 0.02, nextStartTimeRef.current);
    src.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;
    activeSourcesRef.current.add(src);
    src.onended = () => {
      activeSourcesRef.current.delete(src);
    };
  };

  const startSession = async () => {
    stopSession();
    setErrorMsg(null);
    setStatus('connecting');
    activeSessionRef.current = true;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setErrorMsg('Browser microphone capture API is unavailable in this environment.');
      setStatus('error');
      activeSessionRef.current = false;
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      if (!activeSessionRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const inputCtx = new AudioCtx({ sampleRate: 16000 });
      const outputCtx = new AudioCtx({ sampleRate: 24000 });
      inputAudioCtxRef.current = inputCtx;
      outputAudioCtxRef.current = outputCtx;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        targetLanguageCode,
        echoTargetLanguage: String(echoTargetLanguage),
      });
      if (voiceName) params.set('voiceName', voiceName);

      const ws = new WebSocket(`${proto}//${window.location.host}/api/live-translate/ws?${params.toString()}`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            error?: string;
            audio?: string;
            inputTranscript?: string;
            outputTranscript?: string;
            interrupted?: boolean;
          };

          if (msg.error) {
            setErrorMsg(msg.error);
            setStatus('error');
            stopSession(true);
            return;
          }
          if (msg.type === 'ready') {
            setStatus('live');
            return;
          }
          if (msg.interrupted) {
            clearQueuedPlayback();
          }
          if (msg.inputTranscript) {
            setInputTranscript((prev) =>
              prev ? `${prev} ${msg.inputTranscript}`.trim() : msg.inputTranscript || ''
            );
          }
          if (msg.outputTranscript) {
            setOutputTranscript((prev) =>
              prev ? `${prev} ${msg.outputTranscript}`.trim() : msg.outputTranscript || ''
            );
          }
          if (msg.audio) {
            scheduleAudioChunk24k(msg.audio);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        setErrorMsg('Live translation WebSocket connection failed.');
        setStatus('error');
        stopSession(true);
      };

      ws.onclose = () => {
        if (activeSessionRef.current) {
          stopSession(true);
        }
      };

      ws.onopen = () => {
        if (!activeSessionRef.current || !inputAudioCtxRef.current || !streamRef.current) return;
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        sourceNodeRef.current = source;
        processorRef.current = processor;

        const gainZero = inputCtx.createGain();
        gainZero.gain.value = 0;

        source.connect(processor);
        processor.connect(gainZero);
        gainZero.connect(inputCtx.destination);

        processor.onaudioprocess = (ev) => {
          if (!activeSessionRef.current || ws.readyState !== WebSocket.OPEN) return;
          if (micMutedRef.current) {
            setMicLevelPct(0);
            return;
          }
          const rawChannel = ev.inputBuffer.getChannelData(0);
          let sumSq = 0;
          for (let i = 0; i < rawChannel.length; i++) {
            sumSq += rawChannel[i] * rawChannel[i];
          }
          const rms = Math.sqrt(sumSq / Math.max(1, rawChannel.length));
          setMicLevelPct(Math.min(100, Math.round(rms * 320)));

          const resampled = resampleTo16kHz(rawChannel, inputCtx.sampleRate);
          const base64Audio = float32PcmToBase64Int16(resampled);
          ws.send(JSON.stringify({ audio: base64Audio }));
        };
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to start microphone live translation.';
      setErrorMsg(message);
      setStatus('error');
      stopSession(true);
    }
  };

  const selectedLanguage =
    languages.find((l) => l.code === targetLanguageCode) || languages[0];

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#181B22] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Languages className="w-4 h-4 ws-accent-text" />
            Real-Time Live Speech-to-Speech Translator
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Speak naturally at 16kHz PCM and hear real-time translated voice output at 24kHz with dual live transcripts.
          </p>
        </div>

        <div className="text-[11px] font-mono tabular-nums text-slate-500 flex items-center gap-2">
          <span>
            {status === 'live'
              ? 'Live Session Active'
              : status === 'connecting'
                ? 'Connecting Session...'
                : apiKeyConfigured === false
                  ? 'Server API Key Missing'
                  : '16kHz In · 24kHz Out'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <label className="space-y-1">
          <span className="text-slate-500 flex items-center gap-1">
            <Globe className="w-3.5 h-3.5" /> Target Spoken Language
          </span>
          <select
            value={targetLanguageCode}
            disabled={status === 'live' || status === 'connecting'}
            onChange={(e) => setTargetLanguageCode(e.target.value)}
            aria-label="Target Spoken Language"
            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] disabled:opacity-60"
          >
            {languages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label} ({lang.nativeLabel})
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-slate-500 flex items-center gap-1">
            <Volume2 className="w-3.5 h-3.5" /> Translated Voice Delivery
          </span>
          <select
            value={voiceName}
            disabled={status === 'live' || status === 'connecting'}
            onChange={(e) => setVoiceName(e.target.value)}
            aria-label="Translated Voice Delivery"
            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] disabled:opacity-60"
          >
            {voices.map((v) => (
              <option key={v.id || 'mirror'} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-col justify-end space-y-1">
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] cursor-pointer">
            <input
              type="checkbox"
              checked={echoTargetLanguage}
              disabled={status === 'live' || status === 'connecting'}
              onChange={(e) => setEchoTargetLanguage(e.target.checked)}
              className="accent-cyan-500"
            />
            <span className="text-slate-600 dark:text-slate-300">
              Echo if already in {selectedLanguage?.label || targetLanguageCode}
            </span>
          </label>
        </div>
      </div>

      {/* Controls & Mic Meter */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {status === 'live' || status === 'connecting' ? (
            <button
              type="button"
              onClick={() => stopSession()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold bg-rose-500 text-white hover:bg-rose-600 whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5" /> Stop Live Translation
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startSession()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold ws-accent-bg text-slate-950 whitespace-nowrap"
            >
              <Mic className="w-3.5 h-3.5" /> Start Live Translation
            </button>
          )}

          {(status === 'live' || status === 'connecting') && (
            <button
              type="button"
              onClick={() => setMicMuted((m) => !m)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border whitespace-nowrap ${
                micMuted
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-300'
              }`}
            >
              {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {micMuted ? 'Mic Muted' : 'Mute Mic'}
            </button>
          )}

          {(inputTranscript || outputTranscript) && (
            <button
              type="button"
              onClick={() => {
                setInputTranscript('');
                setOutputTranscript('');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-slate-200 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear Transcripts
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 min-w-[180px]">
          <span className="text-[11px] text-slate-500 whitespace-nowrap">Mic Input</span>
          <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-cyan-400 transition-all duration-75"
              style={{ width: `${micLevelPct}%` }}
            />
          </div>
          <span className="font-mono tabular-nums text-[11px] text-slate-400 w-8 text-right">
            {micLevelPct}%
          </span>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-400"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Dual Live Transcripts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-semibold text-slate-300">Spoken Input Transcript</span>
            <span className="font-mono">Auto-detect source</span>
          </div>
          <div
            className="min-h-[84px] max-h-48 overflow-y-auto text-sm leading-relaxed text-slate-200 whitespace-pre-wrap"
            style={{ fontFamily: "'Noto Sans Devanagari', 'Inter', sans-serif" }}
          >
            {inputTranscript || (
              <span className="text-slate-500 text-xs">
                Press &quot;Start Live Translation&quot; and speak into your microphone. Your words appear here in real time.
              </span>
            )}
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-cyan-500/30 bg-cyan-500/5 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-semibold text-cyan-400">
              Translated Output ({selectedLanguage?.label || targetLanguageCode})
            </span>
            <div className="flex items-center gap-1.5">
              {outputTranscript && (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(outputTranscript);
                    setCopiedOutput(true);
                    setTimeout(() => setCopiedOutput(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/10"
                >
                  <Copy className="w-3 h-3" />
                  {copiedOutput ? 'Copied' : 'Copy'}
                </button>
              )}
              {outputTranscript && onSendTranslatedText && (
                <button
                  type="button"
                  onClick={() => onSendTranslatedText(outputTranscript, targetLanguageCode)}
                  className="px-2 py-0.5 rounded border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10"
                >
                  Use in Voice Studio
                </button>
              )}
            </div>
          </div>
          <div
            className="min-h-[84px] max-h-48 overflow-y-auto text-sm leading-relaxed text-cyan-100 whitespace-pre-wrap"
            style={{ fontFamily: "'Noto Sans Devanagari', 'Inter', sans-serif" }}
          >
            {outputTranscript || (
              <span className="text-slate-500 text-xs">
                Translated spoken voice plays through your speakers while its live transcript streams here.
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
