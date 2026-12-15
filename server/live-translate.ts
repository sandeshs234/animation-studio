import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';

// Dedicated module-scope v1beta Live API client (never per-connection, never client-side)
export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface LiveTranslationLanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export const LIVE_TRANSLATION_LANGUAGES: LiveTranslationLanguageOption[] = [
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
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português' },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'th', label: 'Thai', nativeLabel: 'ไทย' },
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt' },
];

export const LIVE_TRANSLATION_PRESET_VOICES: Array<{ id: string; label: string }> = [
  { id: '', label: 'Mirror Speaker Voice (Default)' },
  { id: 'Zephyr', label: 'Zephyr (Bright & Balanced)' },
  { id: 'Kore', label: 'Kore (Warm & Clear)' },
  { id: 'Puck', label: 'Puck (Animated & Expressive)' },
  { id: 'Charon', label: 'Charon (Deep & Calm)' },
  { id: 'Fenrir', label: 'Fenrir (Bold & Crisp)' },
  { id: 'Aoede', label: 'Aoede (Storyteller)' },
];

const LANGUAGE_CODE_REGEX = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/;
const VOICE_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{1,39}$/;

export function parseLiveTranslationParams(rawUrl: string): {
  valid: boolean;
  targetLanguageCode: string;
  echoTargetLanguage: boolean;
  voiceName: string;
  error?: string;
} {
  try {
    const url = new URL(rawUrl, 'http://localhost');
    const targetLanguageCode = (url.searchParams.get('targetLanguageCode') || 'en').trim();
    const echoRaw = (url.searchParams.get('echoTargetLanguage') || 'false').trim().toLowerCase();
    const echoTargetLanguage = echoRaw === 'true' || echoRaw === '1';
    const voiceName = (url.searchParams.get('voiceName') || '').trim();

    if (!LANGUAGE_CODE_REGEX.test(targetLanguageCode)) {
      return {
        valid: false,
        targetLanguageCode: 'en',
        echoTargetLanguage: false,
        voiceName: '',
        error: `Invalid targetLanguageCode "${targetLanguageCode}". Expected BCP-47 language code such as "en", "ne", "es", or "ja".`,
      };
    }

    if (
      voiceName &&
      (!VOICE_NAME_REGEX.test(voiceName) ||
        voiceName.toLowerCase().startsWith('voice_') ||
        voiceName.toLowerCase().startsWith('voicekey_'))
    ) {
      return {
        valid: false,
        targetLanguageCode,
        echoTargetLanguage,
        voiceName: '',
        error: 'Only preset prebuiltVoiceConfig voice names are supported by gemini-4-live-translate.',
      };
    }

    return {
      valid: true,
      targetLanguageCode,
      echoTargetLanguage,
      voiceName,
    };
  } catch {
    return {
      valid: false,
      targetLanguageCode: 'en',
      echoTargetLanguage: false,
      voiceName: '',
      error: 'Malformed Live Translation WebSocket URL.',
    };
  }
}

export function getLiveTranslationServerConfig() {
  return {
    model: 'gemini-4-live-translate',
    wsPath: '/api/live-translate/ws',
    apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    inputSampleRateHz: 16000,
    outputSampleRateHz: 24000,
    languages: LIVE_TRANSLATION_LANGUAGES,
    voices: LIVE_TRANSLATION_PRESET_VOICES,
  };
}

function sendJsonSafe(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachLiveTranslationWebSocket(
  httpServer: HttpServer,
  options?: {
    onAudit?: (level: 'INFO' | 'WARN' | 'ERROR', message: string) => void;
    wsPath?: string;
  }
): WebSocketServer {
  const wsPath = options?.wsPath || '/api/live-translate/ws';
  const wss = new WebSocketServer({ noServer: true });

  const upgradeHandler = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const reqPath = (req.url || '').split('?')[0];
    if (reqPath !== wsPath) return;

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      wss.emit('connection', clientWs, req);
    });
  };

  httpServer.on('upgrade', upgradeHandler);

  wss.on('connection', async (clientWs, req) => {
    const params = parseLiveTranslationParams(req.url || wsPath);
    if (!params.valid) {
      sendJsonSafe(clientWs, { type: 'error', error: params.error || 'Invalid session configuration.' });
      setTimeout(() => {
        if (clientWs.readyState === WebSocket.OPEN) clientWs.close(1008, 'Invalid configuration');
      }, 25);
      return;
    }

    if (!process.env.GEMINI_API_KEY?.trim()) {
      const msg =
        'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in AI Studio Secrets or .env to use Live Speech-to-Speech Translation.';
      options?.onAudit?.('WARN', msg);
      sendJsonSafe(clientWs, { type: 'error', error: msg });
      setTimeout(() => {
        if (clientWs.readyState === WebSocket.OPEN) clientWs.close(1008, 'Missing GEMINI_API_KEY');
      }, 25);
      return;
    }

    let closed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    const pendingAudioChunks: Array<{ data: string }> = [];

    const closeAll = () => {
      if (closed) return;
      closed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
      session = null;
    };

    clientWs.on('close', closeAll);
    clientWs.on('error', () => closeAll());

    clientWs.on('message', (raw) => {
      if (closed) return;
      let parsed: { audio?: unknown; audioStreamEnd?: unknown };
      try {
        parsed = JSON.parse(raw.toString()) as { audio?: unknown; audioStreamEnd?: unknown };
      } catch {
        sendJsonSafe(clientWs, {
          type: 'error',
          error: 'Malformed WebSocket message; expected JSON.',
        });
        return;
      }

      if (parsed.audioStreamEnd === true) {
        if (session) {
          session.sendRealtimeInput({ audioStreamEnd: true });
        }
        return;
      }

      if (typeof parsed.audio !== 'string' || parsed.audio.length === 0) {
        sendJsonSafe(clientWs, {
          type: 'error',
          error: 'Expected non-empty base64 PCM audio chunk.',
        });
        return;
      }

      if (!session) {
        if (pendingAudioChunks.length < 30) {
          pendingAudioChunks.push({ data: parsed.audio });
        }
        return;
      }

      session.sendRealtimeInput({
        audio: {
          data: parsed.audio,
          mimeType: 'audio/pcm;rate=16000',
        },
      });
    });

    try {
      const liveConfig = {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        translationConfig: {
          targetLanguageCode: params.targetLanguageCode,
          echoTargetLanguage: params.echoTargetLanguage,
        },
        ...(params.voiceName
          ? {
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: params.voiceName },
                },
              },
            }
          : {}),
      };

      session = await liveAi.live.connect({
        model: 'gemini-4-live-translate',
        config: liveConfig as never,
        callbacks: {
          onopen: () => {
            sendJsonSafe(clientWs, {
              type: 'ready',
              model: 'gemini-4-live-translate',
              targetLanguageCode: params.targetLanguageCode,
              echoTargetLanguage: params.echoTargetLanguage,
              voiceName: params.voiceName || 'mirror',
            });
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendJsonSafe(clientWs, {
                type: 'transcript',
                inputTranscript: content.inputTranscription.text,
              });
            }
            if (content?.outputTranscription?.text) {
              sendJsonSafe(clientWs, {
                type: 'transcript',
                outputTranscript: content.outputTranscription.text,
              });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendJsonSafe(clientWs, {
                  type: 'audio',
                  audio: part.inlineData.data,
                  mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                });
              }
            }
            if (content?.interrupted) {
              sendJsonSafe(clientWs, { type: 'interrupted', interrupted: true });
            }
            if (content?.turnComplete) {
              sendJsonSafe(clientWs, { type: 'turnComplete', turnComplete: true });
            }
          },
          onerror: (err: unknown) => {
            const detail =
              err instanceof Error
                ? err.message
                : typeof err === 'object' && err && 'message' in err
                  ? String((err as { message: unknown }).message)
                  : 'Gemini Live translation connection error.';
            options?.onAudit?.('ERROR', `Gemini Live Translate error: ${detail}`);
            sendJsonSafe(clientWs, { type: 'error', error: detail });
          },
          onclose: () => {
            if (!closed) {
              sendJsonSafe(clientWs, { type: 'closed' });
              clientWs.close();
            }
          },
        },
      });

      options?.onAudit?.(
        'INFO',
        `Opened gemini-4-live-translate session -> ${params.targetLanguageCode}`
      );

      while (pendingAudioChunks.length > 0 && !closed) {
        const chunk = pendingAudioChunks.shift();
        if (chunk) {
          session.sendRealtimeInput({
            audio: { data: chunk.data, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to connect to gemini-4-live-translate.';
      options?.onAudit?.('ERROR', `Live translation connect failure: ${message}`);
      sendJsonSafe(clientWs, { type: 'error', error: message });
      setTimeout(() => {
        if (clientWs.readyState === WebSocket.OPEN) clientWs.close(1011, 'Upstream connect failed');
      }, 25);
    }
  });

  wss.on('close', () => {
    httpServer.off('upgrade', upgradeHandler);
  });

  return wss;
}
