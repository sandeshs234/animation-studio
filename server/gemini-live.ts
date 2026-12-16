import { LiveServerMessage, Modality } from '@google/genai';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { liveAi } from './live-translate.js';

const VOICE_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{1,39}$/;

function sendJsonSafe(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachGeminiLiveWebSockets(
  httpServer: HttpServer,
  options?: {
    onAudit?: (level: 'INFO' | 'WARN' | 'ERROR', message: string) => void;
  }
): { liveVoiceWss: WebSocketServer; liveTranscribeWss: WebSocketServer } {
  const liveVoiceWss = new WebSocketServer({ noServer: true });
  const liveTranscribeWss = new WebSocketServer({ noServer: true });

  const upgradeHandler = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const reqPath = (req.url || '').split('?')[0];
    if (reqPath === '/api/gemini-live/ws') {
      liveVoiceWss.handleUpgrade(req, socket, head, (ws) => {
        liveVoiceWss.emit('connection', ws, req);
      });
      return;
    }
    if (reqPath === '/api/gemini-transcribe-live/ws') {
      liveTranscribeWss.handleUpgrade(req, socket, head, (ws) => {
        liveTranscribeWss.emit('connection', ws, req);
      });
    }
  };

  httpServer.on('upgrade', upgradeHandler);

  // 1) Real-time bidirectional Voice Conversation via gemini-4-live
  liveVoiceWss.on('connection', async (clientWs, req) => {
    if (!process.env.GEMINI_API_KEY?.trim()) {
      const msg =
        'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in AI Studio Secrets or .env.';
      sendJsonSafe(clientWs, { type: 'error', error: msg });
      setTimeout(() => {
        if (clientWs.readyState === WebSocket.OPEN) clientWs.close(1008, 'Missing GEMINI_API_KEY');
      }, 25);
      return;
    }

    const url = new URL(req.url || '/api/gemini-live/ws', 'http://localhost');
    const rawVoice = (url.searchParams.get('voiceName') || 'Zephyr').trim();
    const voiceName = VOICE_NAME_REGEX.test(rawVoice) ? rawVoice : 'Zephyr';
    const systemInstruction = (
      url.searchParams.get('systemInstruction') ||
      'You are an experienced animation & AI production creative director inside the Local AI Workstation Hub. Give clear, concise, practical spoken feedback.'
    ).slice(0, 1200);

    let closed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    const pendingChunks: string[] = [];

    const closeAll = () => {
      if (closed) return;
      closed = true;
      try {
        session?.close();
      } catch {
        // ignore close error
      }
      session = null;
    };

    clientWs.on('close', closeAll);
    clientWs.on('error', closeAll);

    clientWs.on('message', (raw) => {
      if (closed) return;
      let parsed: { audio?: unknown; text?: unknown; audioStreamEnd?: unknown };
      try {
        parsed = JSON.parse(raw.toString()) as {
          audio?: unknown;
          text?: unknown;
          audioStreamEnd?: unknown;
        };
      } catch {
        sendJsonSafe(clientWs, { type: 'error', error: 'Malformed JSON payload.' });
        return;
      }

      if (parsed.audioStreamEnd === true) {
        session?.sendRealtimeInput({ audioStreamEnd: true });
        return;
      }

      if (typeof parsed.text === 'string' && parsed.text.trim()) {
        session?.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: parsed.text.trim() }] }],
          turnComplete: true,
        });
        return;
      }

      if (typeof parsed.audio === 'string' && parsed.audio.length > 0) {
        if (!session) {
          if (pendingChunks.length < 30) pendingChunks.push(parsed.audio);
          return;
        }
        session.sendRealtimeInput({
          audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      }
    });

    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: { parts: [{ text: systemInstruction }] },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        } as never,
        callbacks: {
          onopen: () => {
            sendJsonSafe(clientWs, {
              type: 'ready',
              model: 'gemini-4-live',
              voiceName,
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
            const detail = err instanceof Error ? err.message : 'Gemini Live Voice connection error.';
            options?.onAudit?.('ERROR', `Gemini Live Voice error: ${detail}`);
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

      options?.onAudit?.('INFO', `Opened gemini-4-live session (voice: ${voiceName})`);

      while (pendingChunks.length > 0 && !closed) {
        const chunk = pendingChunks.shift();
        if (chunk) {
          session.sendRealtimeInput({
            audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect to gemini-4-live.';
      options?.onAudit?.('ERROR', `Gemini Live Voice connect failure: ${msg}`);
      sendJsonSafe(clientWs, { type: 'error', error: msg });
      setTimeout(() => {
        if (clientWs.readyState === WebSocket.OPEN) clientWs.close(1011, 'Upstream connect failed');
      }, 25);
    }
  });

  // 2) Live streaming speech transcription via gemini-3.5-transcribe-live
  liveTranscribeWss.on('connection', async (clientWs) => {
    if (!process.env.GEMINI_API_KEY?.trim()) {
      sendJsonSafe(clientWs, {
        type: 'error',
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      setTimeout(() => {
        if (clientWs.readyState === WebSocket.OPEN) clientWs.close(1008, 'Missing GEMINI_API_KEY');
      }, 25);
      return;
    }

    let closed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    const pendingChunks: string[] = [];

    const closeAll = () => {
      if (closed) return;
      closed = true;
      try {
        session?.close();
      } catch {
        // ignore
      }
      session = null;
    };

    clientWs.on('close', closeAll);
    clientWs.on('error', closeAll);

    clientWs.on('message', (raw) => {
      if (closed) return;
      let parsed: { audio?: unknown; audioStreamEnd?: unknown };
      try {
        parsed = JSON.parse(raw.toString()) as { audio?: unknown; audioStreamEnd?: unknown };
      } catch {
        sendJsonSafe(clientWs, { type: 'error', error: 'Malformed WebSocket message.' });
        return;
      }
      if (parsed.audioStreamEnd === true) {
        session?.sendRealtimeInput({ audioStreamEnd: true });
        return;
      }
      if (typeof parsed.audio === 'string' && parsed.audio.length > 0) {
        if (!session) {
          if (pendingChunks.length < 30) pendingChunks.push(parsed.audio);
          return;
        }
        session.sendRealtimeInput({
          audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
        });
      }
    });

    try {
      session = await liveAi.live.connect({
        model: 'gemini-3.5-transcribe-live',
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {},
        } as never,
        callbacks: {
          onopen: () => {
            sendJsonSafe(clientWs, { type: 'ready', model: 'gemini-3.5-transcribe-live' });
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendJsonSafe(clientWs, {
                type: 'interimTranscript',
                text: content.inputTranscription.text,
              });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.text) {
                sendJsonSafe(clientWs, {
                  type: 'transcript',
                  text: part.text,
                });
              }
            }
            if (content?.turnComplete) {
              sendJsonSafe(clientWs, { type: 'turnComplete', turnComplete: true });
            }
          },
          onerror: (err: unknown) => {
            const detail =
              err instanceof Error ? err.message : 'gemini-3.5-transcribe-live connection error.';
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

      options?.onAudit?.('INFO', 'Opened gemini-3.5-transcribe-live session');

      while (pendingChunks.length > 0 && !closed) {
        const chunk = pendingChunks.shift();
        if (chunk) {
          session.sendRealtimeInput({
            audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to connect to gemini-3.5-transcribe-live.';
      sendJsonSafe(clientWs, { type: 'error', error: msg });
      setTimeout(() => {
        if (clientWs.readyState === WebSocket.OPEN) clientWs.close(1011, 'Upstream connect failed');
      }, 25);
    }
  });

  liveVoiceWss.on('close', () => httpServer.off('upgrade', upgradeHandler));
  liveTranscribeWss.on('close', () => httpServer.off('upgrade', upgradeHandler));

  return { liveVoiceWss, liveTranscribeWss };
}
