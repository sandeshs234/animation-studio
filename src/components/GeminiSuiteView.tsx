import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Compass,
  ExternalLink,
  FileText,
  Film,
  Mic,
  MicOff,
  Music,
  Scale,
  Search,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import { AssetRecord, CharacterRig, StudioProject } from '../types/workstation';

type GeminiTab =
  | 'chat'
  | 'decisions'
  | 'documents'
  | 'embeddings'
  | 'grounding'
  | 'voice-transcribe'
  | 'research'
  | 'music'
  | 'video';

interface GeminiSuiteViewProps {
  projects: StudioProject[];
  characters: CharacterRig[];
  assets: AssetRecord[];
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function float32ToPcm16Base64(input: Float32Array): string {
  const pcm = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const s = Math.max(-1, Math.min(1, input[i]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return arrayBufferToBase64(pcm.buffer);
}

function base64Pcm16ToFloat32(b64: string): Float32Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(new ArrayBuffer(int16.length * 4));
  for (let i = 0; i < int16.length; i += 1) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export function GeminiSuiteView({ projects, characters, assets }: GeminiSuiteViewProps) {
  const [tab, setTab] = useState<GeminiTab>('chat');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Chatbot state
  const [chatModel, setChatModel] = useState('gemini-4-hydrogen');
  const [chatSystem, setChatSystem] = useState(
    'You are the Local AI Workstation Hub creative director & systems architect. Give crisp, actionable engineering and animation guidance.'
  );
  const [chatInput, setChatInput] = useState('');
  const [chatHistory, setChatHistory] = useState<Array<{ role: 'user' | 'model'; text: string }>>([]);
  const [chatStreaming, setChatStreaming] = useState(false);

  // Decisions API state
  const [decisionInput, setDecisionInput] = useState(
    'Create a 60-second animated Nepali/English village story teaching kindness between a boy named Aarav and a lost mountain goat, with 4 clear scenes and subtitles.'
  );
  const [decisionResult, setDecisionResult] = useState<Record<string, unknown> | null>(null);
  const [decisionBusy, setDecisionBusy] = useState(false);

  // Document Inspector state
  const [docPrompt, setDocPrompt] = useState(
    'Summarize this document and extract any production tasks, characters, budget notes, or key technical constraints.'
  );
  const [docFile, setDocFile] = useState<{ name: string; mimeType: string; base64: string } | null>(null);
  const [docResult, setDocResult] = useState<string>('');
  const [docBusy, setDocBusy] = useState(false);

  // Embeddings Search state
  const [embedQuery, setEmbedQuery] = useState('friendly Himalayan village boy hero character');
  const [embedResults, setEmbedResults] = useState<
    Array<{ id: string; title: string; category: string; similarity: number; text: string }>
  >([]);
  const [embedBusy, setEmbedBusy] = useState(false);

  // Grounding state
  const [groundingMode, setGroundingMode] = useState<'search' | 'maps'>('search');
  const [groundingQuery, setGroundingQuery] = useState('Open-source 2D animation software releases and ffmpeg render tips');
  const [groundingLatLng, setGroundingLatLng] = useState<{ lat: number; lng: number } | null>(null);
  const [groundingText, setGroundingText] = useState('');
  const [groundingWebSources, setGroundingWebSources] = useState<Array<{ uri?: string; title?: string }>>([]);
  const [groundingMapPlaces, setGroundingMapPlaces] = useState<
    Array<{ title: string; uri: string; reviewSnippets: Array<{ uri?: string; title?: string; author?: string }> }>
  >([]);
  const [groundingBusy, setGroundingBusy] = useState(false);

  // Voice Live + Transcribe state
  const [liveVoiceName, setLiveVoiceName] = useState('Zephyr');
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveMode, setLiveMode] = useState<'voice' | 'transcribe' | null>(null);
  const [liveLogs, setLiveLogs] = useState<string[]>([]);
  const [audioUploadText, setAudioUploadText] = useState('');
  const [audioUploadBusy, setAudioUploadBusy] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const playCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const nextPlayTimeRef = useRef(0);

  // Deep Research state
  const [researchTopic, setResearchTopic] = useState(
    'Compare lightweight open-source lip-sync and 2D puppet rigging pipelines suitable for a 4GB VRAM laptop workstation'
  );
  const [researchId, setResearchId] = useState<string | null>(null);
  const [researchStatus, setResearchStatus] = useState<string | null>(null);
  const [researchThoughts, setResearchThoughts] = useState<string[]>([]);
  const [researchReport, setResearchReport] = useState<string>('');
  const [researchPolling, setResearchPolling] = useState(false);

  // Lyria Music state
  const [musicModel, setMusicModel] = useState<'lyria-3-clip-preview' | 'lyria-3-pro-preview'>('lyria-3-clip-preview');
  const [musicPrompt, setMusicPrompt] = useState(
    'Warm acoustic Himalayan flute and soft marimba underscores a cheerful sunrise animation scene, 100 BPM'
  );
  const [musicUrl, setMusicUrl] = useState<string | null>(null);
  const [musicLyrics, setMusicLyrics] = useState<string>('');
  const [musicBusy, setMusicBusy] = useState(false);

  // Omni Video state
  const [videoPrompt, setVideoPrompt] = useState(
    'Animated painted lantern floating gently above misty mountain pines at dusk, warm golden glow'
  );
  const [videoAspect, setVideoAspect] = useState<'16:9' | '9:16'>('16:9');
  const [videoStartImage, setVideoStartImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoNotes, setVideoNotes] = useState<string>('');
  const [videoBusy, setVideoBusy] = useState(false);

  const stopLiveAudio = () => {
    try {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ audioStreamEnd: true }));
      }
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    void micCtxRef.current?.close();
    micCtxRef.current = null;
    void playCtxRef.current?.close();
    playCtxRef.current = null;
    setLiveConnected(false);
    setLiveMode(null);
  };

  useEffect(() => () => stopLiveAudio(), []);

  useEffect(() => {
    if (!researchId || !researchPolling) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/gemini/research/${encodeURIComponent(researchId)}`);
        const data = (await res.json()) as {
          status?: string;
          thoughts?: string[];
          reportText?: string;
          error?: string;
        };
        if (!res.ok) {
          setErrorBanner(data.error || 'Research poll error.');
          setResearchPolling(false);
          return;
        }
        setResearchStatus(data.status || 'running');
        setResearchThoughts(data.thoughts || []);
        if (data.reportText) setResearchReport(data.reportText);
        if (data.status === 'completed' || data.status === 'failed' || data.status === 'cancelled') {
          setResearchPolling(false);
        }
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Polling error.');
        setResearchPolling(false);
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [researchId, researchPolling]);

  const handleChatSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || chatStreaming) return;
    setErrorBanner(null);
    const userMsg = chatInput.trim();
    const priorHistory = [...chatHistory];
    setChatInput('');
    setChatHistory([...priorHistory, { role: 'user', text: userMsg }, { role: 'model', text: '' }]);
    setChatStreaming(true);

    try {
      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: chatModel,
          message: userMsg,
          systemInstruction: chatSystem,
          history: priorHistory,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json()) as { error?: string; hint?: string };
        throw new Error([errData.error, errData.hint].filter(Boolean).join(' '));
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error('No response stream available.');
      const decoder = new TextDecoder();
      let buffer = '';
      let assembled = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const ev of events) {
          const line = ev.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6)) as {
            type: string;
            text?: string;
            error?: string;
            hint?: string;
          };
          if (payload.type === 'delta' && payload.text) {
            assembled += payload.text;
            setChatHistory([...priorHistory, { role: 'user', text: userMsg }, { role: 'model', text: assembled }]);
          } else if (payload.type === 'error') {
            throw new Error([payload.error, payload.hint].filter(Boolean).join(' '));
          }
        }
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Chat error.');
      setChatHistory(priorHistory);
    } finally {
      setChatStreaming(false);
    }
  };

  const handleRunDecisions = async () => {
    setDecisionBusy(true);
    setErrorBanner(null);
    try {
      const res = await fetch('/api/gemini/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: decisionInput, mode: 'all' }),
      });
      const data = (await res.json()) as { answers?: Record<string, unknown>; error?: string; hint?: string };
      if (!res.ok) throw new Error([data.error, data.hint].filter(Boolean).join(' '));
      setDecisionResult(data.answers || {});
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Decision evaluation failed.');
    } finally {
      setDecisionBusy(false);
    }
  };

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const mimeMap: Record<string, string> = {
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      txt: 'text/plain',
    };
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    setDocFile({
      name: file.name,
      mimeType: file.type || mimeMap[ext] || 'application/pdf',
      base64: arrayBufferToBase64(buf),
    });
  };

  const handleAnalyzeDoc = async () => {
    if (!docFile) return;
    setDocBusy(true);
    setErrorBanner(null);
    try {
      const res = await fetch('/api/gemini/analyze-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: docFile.name,
          mimeType: docFile.mimeType,
          base64Data: docFile.base64,
          prompt: docPrompt,
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string; hint?: string };
      if (!res.ok) throw new Error([data.error, data.hint].filter(Boolean).join(' '));
      setDocResult(data.text || '');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setDocBusy(false);
    }
  };

  const handleSemanticSearch = async () => {
    setEmbedBusy(true);
    setErrorBanner(null);
    try {
      const candidates = [
        ...projects.slice(0, 6).map((p) => ({
          id: p.id,
          title: `Project: ${p.title}`,
          category: 'project',
          text: `${p.genre} ${p.moralLesson} ${p.storyInput}`.slice(0, 400),
        })),
        ...characters.slice(0, 8).map((c) => ({
          id: c.id,
          title: `Character: ${c.name}`,
          category: 'character',
          text: `${c.species} ${c.role} ${c.personality} ${c.outfit}`.slice(0, 400),
        })),
        ...assets.slice(0, 8).map((a) => ({
          id: a.id,
          title: `Asset: ${a.title}`,
          category: a.category,
          text: `${a.description} ${a.tags.join(' ')}`.slice(0, 400),
        })),
      ];
      if (candidates.length === 0) {
        candidates.push(
          { id: 'c1', title: 'Aarav Mountain Guide Rig', category: 'character', text: 'Kind young Nepali guide boy' },
          { id: 'c2', title: 'Misty Pagoda Dusk Scene', category: 'background', text: 'Atmospheric temple courtyard' }
        );
      }
      const res = await fetch('/api/gemini/embed-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: embedQuery, candidates }),
      });
      const data = (await res.json()) as {
        results?: Array<{ id: string; title: string; category: string; similarity: number; text: string }>;
        error?: string;
        hint?: string;
      };
      if (!res.ok) throw new Error([data.error, data.hint].filter(Boolean).join(' '));
      setEmbedResults(data.results || []);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setEmbedBusy(false);
    }
  };

  const handleRunGrounding = async () => {
    setGroundingBusy(true);
    setErrorBanner(null);
    setGroundingWebSources([]);
    setGroundingMapPlaces([]);
    try {
      const endpoint = groundingMode === 'search' ? '/api/gemini/search-grounding' : '/api/gemini/maps-grounding';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: groundingQuery,
          ...(groundingLatLng ? { lat: groundingLatLng.lat, lng: groundingLatLng.lng } : {}),
        }),
      });
      const data = (await res.json()) as {
        text?: string;
        sources?: Array<{ uri?: string; title?: string }>;
        places?: Array<{
          title: string;
          uri: string;
          reviewSnippets: Array<{ uri?: string; title?: string; author?: string }>;
        }>;
        error?: string;
        hint?: string;
      };
      if (!res.ok) throw new Error([data.error, data.hint].filter(Boolean).join(' '));
      setGroundingText(data.text || '');
      setGroundingWebSources(data.sources || []);
      setGroundingMapPlaces(data.places || []);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Grounding request failed.');
    } finally {
      setGroundingBusy(false);
    }
  };

  const startLiveWs = async (mode: 'voice' | 'transcribe') => {
    stopLiveAudio();
    setErrorBanner(null);
    setLiveLogs([]);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { sampleRate: 16000, channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      micStreamRef.current = stream;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const path =
        mode === 'voice'
          ? `/api/gemini-live/ws?voiceName=${encodeURIComponent(liveVoiceName)}`
          : '/api/gemini-transcribe-live/ws';
      const ws = new WebSocket(`${proto}//${window.location.host}${path}`);
      wsRef.current = ws;

      const micCtx = new AudioContext({ sampleRate: 16000 });
      micCtxRef.current = micCtx;
      const playCtx = new AudioContext({ sampleRate: 24000 });
      playCtxRef.current = playCtx;
      nextPlayTimeRef.current = playCtx.currentTime;

      ws.onopen = () => {
        setLiveConnected(true);
        setLiveMode(mode);
        const source = micCtx.createMediaStreamSource(stream);
        const processor = micCtx.createScriptProcessor(4096, 1, 1);
        processor.onaudioprocess = (ev) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const samples = ev.inputBuffer.getChannelData(0);
          ws.send(JSON.stringify({ audio: float32ToPcm16Base64(samples) }));
        };
        source.connect(processor);
        processor.connect(micCtx.destination);
      };

      ws.onmessage = (ev) => {
        const msg = JSON.parse(String(ev.data)) as {
          type: string;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          text?: string;
          error?: string;
        };
        if (msg.type === 'error') {
          setErrorBanner(msg.error || 'Live session error.');
          stopLiveAudio();
        } else if (msg.type === 'transcript') {
          const lines: string[] = [];
          if (msg.inputTranscript) lines.push(`You: ${msg.inputTranscript}`);
          if (msg.outputTranscript) lines.push(`Gemini: ${msg.outputTranscript}`);
          if (msg.text) lines.push(`Transcript: ${msg.text}`);
          if (lines.length) setLiveLogs((prev) => [...prev, ...lines].slice(-40));
        } else if (msg.type === 'interimTranscript' && msg.text) {
          setLiveLogs((prev) => [...prev, `... ${msg.text}`].slice(-40));
        } else if (msg.type === 'audio' && msg.audio && playCtxRef.current) {
          const ctx = playCtxRef.current;
          const float32 = base64Pcm16ToFloat32(msg.audio);
          const buf = ctx.createBuffer(1, float32.length, 24000);
          buf.copyToChannel(float32, 0);
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          const startAt = Math.max(ctx.currentTime, nextPlayTimeRef.current);
          src.start(startAt);
          nextPlayTimeRef.current = startAt + buf.duration;
        }
      };

      ws.onclose = () => {
        setLiveConnected(false);
        setLiveMode(null);
      };
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Microphone or WebSocket failed.');
      stopLiveAudio();
    }
  };

  const handleAudioFileTranscribe = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioUploadBusy(true);
    setErrorBanner(null);
    try {
      const base64Audio = arrayBufferToBase64(await file.arrayBuffer());
      const res = await fetch('/api/gemini/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base64Audio, mimeType: file.type || 'audio/wav' }),
      });
      const data = (await res.json()) as { transcript?: string; error?: string; hint?: string };
      if (!res.ok) throw new Error([data.error, data.hint].filter(Boolean).join(' '));
      setAudioUploadText(data.transcript || '');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Audio transcription failed.');
    } finally {
      setAudioUploadBusy(false);
    }
  };

  const handleStartResearch = async () => {
    setErrorBanner(null);
    setResearchThoughts([]);
    setResearchReport('');
    try {
      const res = await fetch('/api/gemini/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: researchTopic }),
      });
      const data = (await res.json()) as { interactionId?: string; status?: string; error?: string; hint?: string };
      if (!res.ok) throw new Error([data.error, data.hint].filter(Boolean).join(' '));
      setResearchId(data.interactionId || null);
      setResearchStatus(data.status || 'in_progress');
      setResearchPolling(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to start Deep Research.');
    }
  };

  const handleGenerateMusic = async () => {
    setMusicBusy(true);
    setErrorBanner(null);
    setMusicUrl(null);
    try {
      const res = await fetch('/api/gemini/music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: musicModel, prompt: musicPrompt }),
      });
      const data = (await res.json()) as {
        audioDataUrl?: string;
        lyricsOrNotes?: string;
        error?: string;
        hint?: string;
      };
      if (!res.ok) throw new Error([data.error, data.hint].filter(Boolean).join(' '));
      setMusicUrl(data.audioDataUrl || null);
      setMusicLyrics(data.lyricsOrNotes || '');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Lyria music generation failed.');
    } finally {
      setMusicBusy(false);
    }
  };

  const handleVideoImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVideoStartImage({
      name: file.name,
      mimeType: file.type || 'image/png',
      base64: arrayBufferToBase64(await file.arrayBuffer()),
    });
  };

  const handleGenerateVideo = async () => {
    setVideoBusy(true);
    setErrorBanner(null);
    setVideoUrl(null);
    try {
      const res = await fetch('/api/gemini/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: videoPrompt,
          aspectRatio: videoAspect,
          imageBase64: videoStartImage?.base64,
          imageMimeType: videoStartImage?.mimeType,
        }),
      });
      const data = (await res.json()) as {
        videoDataUrl?: string;
        videoUri?: string;
        notes?: string;
        error?: string;
        hint?: string;
      };
      if (!res.ok) throw new Error([data.error, data.hint].filter(Boolean).join(' '));
      setVideoUrl(data.videoDataUrl || data.videoUri || null);
      setVideoNotes(data.notes || '');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Omni video generation failed.');
    } finally {
      setVideoBusy(false);
    }
  };

  const tabs: Array<{ id: GeminiTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'chat', label: 'Gemini Chat', icon: Bot },
    { id: 'decisions', label: 'Decisions Gate', icon: Scale },
    { id: 'documents', label: 'Docs (.pdf/.office)', icon: FileText },
    { id: 'embeddings', label: 'Smart Search', icon: Search },
    { id: 'grounding', label: 'Search & Maps Q&A', icon: Compass },
    { id: 'voice-transcribe', label: 'Live Voice & STT', icon: Mic },
    { id: 'research', label: 'Deep Research', icon: Sparkles },
    { id: 'music', label: 'Lyria Music', icon: Music },
    { id: 'video', label: 'Omni Video', icon: Film },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                active
                  ? 'ws-accent-bg text-slate-950 font-semibold'
                  : 'border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {errorBanner && (
        <div className="px-4 py-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-200 text-xs flex items-center justify-between gap-3">
          <span>{errorBanner}</span>
          <button onClick={() => setErrorBanner(null)} className="underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: CHAT */}
      {tab === 'chat' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <select
              value={chatModel}
              onChange={(e) => setChatModel(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (Balanced Default)</option>
              <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (High-Speed Lite)</option>
              <option value="gemini-4-neon">gemini-4-neon (Fast Reasoning)</option>
              <option value="gemini-4-carbon">gemini-4-carbon (Deep Multimodal Flagship)</option>
            </select>
            <input
              value={chatSystem}
              onChange={(e) => setChatSystem(e.target.value)}
              placeholder="Role / System instruction..."
              className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            />
          </div>

          <div className="h-72 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111317] p-4 space-y-3">
            {chatHistory.length === 0 && (
              <div className="text-xs text-slate-500 text-center py-12">
                Start a streaming multi-turn conversation with your studio copilot.
              </div>
            )}
            {chatHistory.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-xs whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'ws-accent-bg text-slate-950 font-medium'
                      : 'bg-white dark:bg-[#1A1E26] border border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {m.text || '...'}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleChatSend} className="flex gap-2">
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about scene pacing, FFMPEG render tuning, dialogue beats, or coding..."
              className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            />
            <button
              type="submit"
              disabled={chatStreaming}
              className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" /> {chatStreaming ? 'Streaming...' : 'Send'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: DECISIONS API */}
      {tab === 'decisions' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
          <div className="text-sm font-semibold">Calibrated Studio Triage (`gemini-decision-1`)</div>
          <textarea
            value={decisionInput}
            onChange={(e) => setDecisionInput(e.target.value)}
            rows={4}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
          />
          <button
            onClick={handleRunDecisions}
            disabled={decisionBusy}
            className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold"
          >
            {decisionBusy ? 'Evaluating...' : 'Run Calibrated Check (Noul + Choice + Score)'}
          </button>
          {decisionResult && (
            <pre className="p-4 rounded-lg bg-slate-950 text-cyan-200 text-xs overflow-x-auto font-mono">
              {JSON.stringify(decisionResult, null, 2)}
            </pre>
          )}
        </div>
      )}

      {/* TAB 3: DOCUMENT INSPECTOR */}
      {tab === 'documents' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
          <div className="text-sm font-semibold">Document & Brief Inspector (`gemini-4-hydrogen`)</div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer inline-flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-[#1C2029]">
              <Upload className="w-3.5 h-3.5" />
              {docFile ? docFile.name : 'Upload .pdf, .docx, .xlsx, .pptx'}
              <input
                type="file"
                accept=".pdf,.docx,.xlsx,.pptx,.txt"
                onChange={handleDocUpload}
                className="hidden"
              />
            </label>
            <input
              value={docPrompt}
              onChange={(e) => setDocPrompt(e.target.value)}
              className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            />
            <button
              onClick={handleAnalyzeDoc}
              disabled={!docFile || docBusy}
              className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold disabled:opacity-50"
            >
              {docBusy ? 'Analyzing...' : 'Analyze Document'}
            </button>
          </div>
          {docResult && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-xs whitespace-pre-wrap">
              {docResult}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SEMANTIC EMBEDDINGS */}
      {tab === 'embeddings' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
          <div className="text-sm font-semibold">Semantic Workstation Matcher (`gemini-embedding-2`)</div>
          <div className="flex gap-2">
            <input
              value={embedQuery}
              onChange={(e) => setEmbedQuery(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            />
            <button
              onClick={handleSemanticSearch}
              disabled={embedBusy}
              className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold"
            >
              {embedBusy ? 'Ranking...' : 'Rank Matches'}
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {embedResults.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-semibold">{r.title}</div>
                  <div className="text-slate-500 text-[11px]">{r.text}</div>
                </div>
                <span className="font-mono ws-accent-text font-semibold shrink-0">
                  {(r.similarity * 100).toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: SEARCH & MAPS GROUNDING */}
      {tab === 'grounding' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setGroundingMode('search')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                groundingMode === 'search' ? 'ws-accent-bg text-slate-950' : 'border border-slate-700'
              }`}
            >
              Google Search Grounding
            </button>
            <button
              onClick={() => setGroundingMode('maps')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                groundingMode === 'maps' ? 'ws-accent-bg text-slate-950' : 'border border-slate-700'
              }`}
            >
              Google Maps Grounding
            </button>
            {groundingMode === 'maps' && (
              <button
                onClick={() => {
                  navigator.geolocation?.getCurrentPosition((pos) =>
                    setGroundingLatLng({ lat: pos.coords.latitude, lng: pos.coords.longitude })
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs"
              >
                {groundingLatLng ? `GPS: ${groundingLatLng.lat.toFixed(3)}, ${groundingLatLng.lng.toFixed(3)}` : 'Attach Browser GPS'}
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <input
              value={groundingQuery}
              onChange={(e) => setGroundingQuery(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            />
            <button
              onClick={handleRunGrounding}
              disabled={groundingBusy}
              className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold"
            >
              {groundingBusy ? 'Querying...' : 'Run Grounded Query'}
            </button>
          </div>
          {groundingText && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-200 dark:border-slate-800 text-xs whitespace-pre-wrap">
              {groundingText}
            </div>
          )}
          {groundingWebSources.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-semibold">Verified Web Sources</div>
              <div className="flex flex-wrap gap-2">
                {groundingWebSources.map((s, i) => (
                  <a
                    key={i}
                    href={s.uri}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded border border-cyan-500/40 text-xs text-cyan-300 inline-flex items-center gap-1 hover:underline"
                  >
                    {s.title || s.uri} <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            </div>
          )}
          {groundingMapPlaces.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold">Google Maps Sources</div>
              {groundingMapPlaces.map((p, i) => (
                <div key={i} className="p-3 rounded-lg border border-slate-700 text-xs space-y-1">
                  <a href={p.uri} target="_blank" rel="noreferrer" className="font-semibold text-cyan-300 hover:underline inline-flex items-center gap-1">
                    {p.title} <ExternalLink className="w-3 h-3" />
                  </a>
                  {p.reviewSnippets.map((r, ri) => (
                    <div key={ri} className="text-[11px] text-slate-400">
                      {r.uri ? (
                        <a href={r.uri} target="_blank" rel="noreferrer" className="underline">
                          Review: {r.title || r.author || r.uri}
                        </a>
                      ) : (
                        r.title
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: LIVE VOICE & AUDIO TRANSCRIPTION */}
      {tab === 'voice-transcribe' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
            <div className="text-sm font-semibold">Live Bidirectional Voice & Mic Captions</div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={liveVoiceName}
                onChange={(e) => setLiveVoiceName(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
              >
                <option value="Zephyr">Zephyr</option>
                <option value="Kore">Kore</option>
                <option value="Puck">Puck</option>
                <option value="Charon">Charon</option>
                <option value="Aoede">Aoede</option>
              </select>
              {!liveConnected ? (
                <>
                  <button
                    onClick={() => void startLiveWs('voice')}
                    className="px-3 py-1.5 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Mic className="w-3.5 h-3.5" /> Start Live Voice (`gemini-4-live`)
                  </button>
                  <button
                    onClick={() => void startLiveWs('transcribe')}
                    className="px-3 py-1.5 rounded-lg border border-slate-600 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    Live Captions (`gemini-3.5-transcribe-live`)
                  </button>
                </>
              ) : (
                <button
                  onClick={stopLiveAudio}
                  className="px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <MicOff className="w-3.5 h-3.5" /> Stop {liveMode === 'voice' ? 'Voice Session' : 'Live Captions'}
                </button>
              )}
            </div>
            <div className="h-52 overflow-y-auto rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-800 p-3 text-xs space-y-1 font-mono">
              {liveLogs.length === 0 ? (
                <div className="text-slate-500">Ready for 16kHz microphone capture & 24kHz Gemini audio playback.</div>
              ) : (
                liveLogs.map((l, idx) => <div key={idx}>{l}</div>)
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
            <div className="text-sm font-semibold">Audio File Transcription (`gemini-3.5-transcribe`)</div>
            <label className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold cursor-pointer inline-flex items-center gap-2">
              <Upload className="w-3.5 h-3.5" />
              {audioUploadBusy ? 'Transcribing...' : 'Upload Audio (.wav, .mp3, .ogg, .m4a)'}
              <input type="file" accept="audio/*" onChange={handleAudioFileTranscribe} className="hidden" />
            </label>
            <div className="min-h-48 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-800 p-3 text-xs whitespace-pre-wrap">
              {audioUploadText || 'Upload an audio recording to transcribe dialogue or voice notes.'}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: DEEP RESEARCH */}
      {tab === 'research' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
          <div className="text-sm font-semibold">Autonomous Deep Research (`deep-research-preview-04-2026`)</div>
          <div className="flex gap-2">
            <input
              value={researchTopic}
              onChange={(e) => setResearchTopic(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            />
            <button
              onClick={handleStartResearch}
              disabled={researchPolling}
              className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold"
            >
              {researchPolling ? `Researching (${researchStatus || 'running'})...` : 'Start Deep Research'}
            </button>
          </div>
          {researchThoughts.length > 0 && (
            <div className="p-3 rounded-lg border border-cyan-500/30 bg-cyan-500/5 text-xs space-y-1">
              <div className="font-semibold text-cyan-300">Live Investigation Progress</div>
              {researchThoughts.map((t, i) => (
                <div key={i} className="text-slate-300">
                  • {t}
                </div>
              ))}
            </div>
          )}
          {researchReport && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#111317] border border-slate-800 text-xs whitespace-pre-wrap max-h-96 overflow-y-auto">
              {researchReport}
            </div>
          )}
        </div>
      )}

      {/* TAB 8: LYRIA MUSIC */}
      {tab === 'music' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
          <div className="text-sm font-semibold">Soundtrack & Music Generator (Lyria 3)</div>
          <div className="flex flex-wrap gap-2">
            <select
              value={musicModel}
              onChange={(e) => setMusicModel(e.target.value as 'lyria-3-clip-preview' | 'lyria-3-pro-preview')}
              className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            >
              <option value="lyria-3-clip-preview">lyria-3-clip-preview (Fast 30s Clip)</option>
              <option value="lyria-3-pro-preview">lyria-3-pro-preview (Full Track MP3)</option>
            </select>
            <input
              value={musicPrompt}
              onChange={(e) => setMusicPrompt(e.target.value)}
              className="flex-1 min-w-[260px] px-3 py-2 rounded-lg border border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            />
            <button
              onClick={handleGenerateMusic}
              disabled={musicBusy}
              className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold"
            >
              {musicBusy ? 'Composing...' : 'Generate Soundtrack'}
            </button>
          </div>
          {musicUrl && (
            <div className="space-y-2">
              <audio controls src={musicUrl} className="w-full" />
              {musicLyrics && <pre className="text-xs text-slate-400 whitespace-pre-wrap">{musicLyrics}</pre>}
            </div>
          )}
        </div>
      )}

      {/* TAB 9: OMNI VIDEO */}
      {tab === 'video' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15181F] p-5 space-y-4">
          <div className="text-sm font-semibold">Text & Image to Video (`gemini-omni-1.2-flash`)</div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <select
              value={videoAspect}
              onChange={(e) => setVideoAspect(e.target.value as '16:9' | '9:16')}
              className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            >
              <option value="16:9">16:9 Widescreen</option>
              <option value="9:16">9:16 Vertical Shorts / Reels</option>
            </select>
            <label className="px-3 py-2 rounded-lg border border-slate-700 text-xs cursor-pointer inline-flex items-center gap-2">
              <Upload className="w-3.5 h-3.5" />
              {videoStartImage ? `Start Frame: ${videoStartImage.name}` : 'Optional Start Image (Image-to-Video)'}
              <input type="file" accept="image/*" onChange={handleVideoImageUpload} className="hidden" />
            </label>
            {videoStartImage && (
              <button
                onClick={() => setVideoStartImage(null)}
                className="px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-400"
              >
                Clear Start Image
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <input
              value={videoPrompt}
              onChange={(e) => setVideoPrompt(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-700 bg-slate-50 dark:bg-[#111317] text-xs"
            />
            <button
              onClick={handleGenerateVideo}
              disabled={videoBusy}
              className="px-4 py-2 rounded-lg ws-accent-bg text-slate-950 text-xs font-semibold"
            >
              {videoBusy ? 'Rendering...' : 'Generate Video'}
            </button>
          </div>
          {videoUrl && <video controls src={videoUrl} className="w-full max-h-96 rounded-xl bg-black" />}
          {videoNotes && <div className="text-xs text-slate-400">{videoNotes}</div>}
        </div>
      )}
    </div>
  );
}
