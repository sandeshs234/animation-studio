import { Background, GoogleGenAI, ImageTask, Modality, ThinkingLevel } from '@google/genai';
import express, { Router, Request, Response } from 'express';

const CLIENT_OPTIONS = {
  headers: {
    'User-Agent': 'aistudio-build',
  },
};

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: CLIENT_OPTIONS,
});

const decisionsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: CLIENT_OPTIONS,
});

const imageBetaAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    apiVersion: 'v1beta',
    timeout: 300_000,
    ...CLIENT_OPTIONS,
  },
});

const genieAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: CLIENT_OPTIONS,
});

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

const ALLOWED_MUSIC_MODELS = new Set(['lyria-3-clip-preview', 'lyria-3-pro-preview']);

function assertGeminiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server.',
      code: 'MISSING_GEMINI_API_KEY',
      hint: 'Add GEMINI_API_KEY in AI Studio Settings > Secrets or .env to run Gemini models.',
    });
    return false;
  }
  return true;
}

function formatGeminiError(err: unknown): { status: number; message: string; code: string; hint?: string } {
  const anyErr = err as { status?: number; message?: string; code?: string } | undefined;
  const status = typeof anyErr?.status === 'number' && anyErr.status >= 400 ? anyErr.status : 500;
  const message =
    err instanceof Error ? err.message : typeof anyErr?.message === 'string' ? anyErr.message : 'Gemini API error.';
  if (status === 403 || /permission|billing|paid|api key/i.test(message)) {
    return {
      status: status === 403 ? 403 : 400,
      message,
      code: 'GEMINI_ACCESS_OR_BILLING_REQUIRED',
      hint: 'Paid or restricted models require a billing-enabled GEMINI_API_KEY configured in AI Studio Settings > Secrets.',
    };
  }
  if (status === 429 || /quota|rate limit|resource_exhausted/i.test(message)) {
    return {
      status: 429,
      message,
      code: 'GEMINI_QUOTA_EXCEEDED',
      hint: 'Quota or rate limit reached. Wait briefly or check your Gemini API tier.',
    };
  }
  return { status, message, code: String(anyErr?.code || 'GEMINI_ERROR') };
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function createGeminiSuiteRouter(): Router {
  const router = Router();
  router.use(express.json({ limit: '25mb' }));

  // 1) Multi-turn streaming Gemini Chatbot (gemini-4-hydrogen, 3.5-flash-lite, 4-neon, 4-carbon)
  router.post('/chat', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const rawModel = String(req.body?.model || 'gemini-4-hydrogen').trim();
    const model = ALLOWED_CHAT_MODELS.has(rawModel) ? rawModel : 'gemini-4-hydrogen';
    const message = String(req.body?.message || '').trim();
    const systemInstruction = String(
      req.body?.systemInstruction ||
        'You are the Local AI Workstation Copilot. Help users with animation pipelines, scripts, hardware sizing, and studio engineering cleanly.'
    ).trim();
    const historyRaw = Array.isArray(req.body?.history) ? req.body.history : [];

    if (!message) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }

    const history = historyRaw
      .filter(
        (m: unknown): m is { role: 'user' | 'model'; text: string } =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as { role?: string }).role === 'user' || (m as { role?: string }).role === 'model') &&
          typeof (m as { text?: unknown }).text === 'string'
      )
      .slice(-24)
      .map((m: { role: 'user' | 'model'; text: string }) => ({
        role: m.role,
        parts: [{ text: m.text }],
      }));

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    try {
      const chat = ai.chats.create({
        model,
        history,
        config: systemInstruction ? { systemInstruction } : undefined,
      });
      const stream = await chat.sendMessageStream({ message });
      let fullText = '';
      for await (const chunk of stream) {
        const delta = chunk.text || '';
        if (delta) {
          fullText += delta;
          res.write(`data: ${JSON.stringify({ type: 'delta', text: delta })}\n\n`);
        }
      }
      res.write(`data: ${JSON.stringify({ type: 'done', model, fullText })}\n\n`);
      res.end();
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.write(`data: ${JSON.stringify({ type: 'error', ...formatted })}\n\n`);
      res.end();
    }
  });

  // 2) Decisions API (gemini-decision-1) for noul, choice, score
  router.post('/decision', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const input = String(req.body?.input || '').trim();
    const mode = String(req.body?.mode || 'all');
    const instructions = String(req.body?.instructions || '').trim();
    const customChoices = Array.isArray(req.body?.choices) ? req.body.choices : null;
    const customRubric = Array.isArray(req.body?.rubric) ? req.body.rubric : null;

    if (!input) {
      res.status(400).json({ error: 'Input text to evaluate is required.' });
      return;
    }

    const questions: Record<string, unknown> = {};
    if (mode === 'noul' || mode === 'all') {
      questions.productionReady = {
        type: 'noul',
        instructions:
          instructions ||
          'Evaluate whether this scene brief, prompt, or production plan is clear, actionable, and safe for studio generation.',
        criteria: {
          true_description: 'Actionable, coherent, and free of harmful or unclear contradictions.',
          false_description: 'Missing core intent, incoherent, or policy-unsafe.',
        },
      };
    }
    if (mode === 'choice' || mode === 'all') {
      const criteria: Record<string, string> = {};
      if (customChoices && customChoices.length >= 2) {
        for (const item of customChoices) {
          if (item && typeof item.id === 'string' && item.id.trim()) {
            criteria[item.id.trim()] = String(item.description || item.id).trim();
          }
        }
      } else {
        criteria.ai_storytelling = 'Best routed to Script / Narrative Storyboard pipeline.';
        criteria.character_rigging = 'Best routed to Character Factory / 2D Rigging & Lip-Sync.';
        criteria.scene_video = 'Best routed to Scene Rendering / Video Production.';
        criteria.audio_sound = 'Best routed to Voice TTS / Foley / Music scoring.';
      }
      questions.workflowRoute = {
        type: 'choice',
        instructions:
          instructions || 'Classify which studio workflow stage should own this item.',
        criteria,
      };
    }
    if (mode === 'score' || mode === 'all') {
      const rubric =
        customRubric && customRubric.length >= 2
          ? customRubric.map((s: unknown) => String(s))
          : [
              '0 - Needs complete rework: vague or contradictory.',
              '1 - Draft only: missing key characters, setting, or timing.',
              '2 - Solid studio brief: usable with minor polish.',
              '3 - Production-ready: vivid setting, pacing, and clear direction.',
              '4 - Exemplary director brief: ready for multi-scene automation.',
            ];
      questions.qualityRubric = {
        type: 'score',
        instructions: instructions || 'Score overall production readiness on the rubric scale.',
        criteria: rubric,
      };
    }

    try {
      const response = await decisionsAi.decisions.create({
        model: 'models/gemini-decision-1',
        input,
        questions: questions as never,
      });
      res.json({
        model: 'gemini-decision-1',
        answers: response.answers ?? {},
        promptFeedback: response.prompt_feedback ?? null,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  // 3) Document & File Analysis (.pdf, .docx, .xlsx, .pptx) via gemini-4-hydrogen inlineData
  router.post('/analyze-file', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const base64Data = String(req.body?.base64Data || '').trim();
    const mimeType = String(req.body?.mimeType || 'application/pdf').trim();
    const fileName = String(req.body?.fileName || 'document').trim();
    const prompt = String(
      req.body?.prompt ||
        'Summarize key points, action items, character/scene requirements, and extract structured facts from this document.'
    ).trim();

    if (!base64Data) {
      res.status(400).json({ error: 'Base64 document data is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { data: base64Data, mimeType } },
              { text: `Document filename: ${fileName}\n\n${prompt}` },
            ],
          },
        ],
      });
      res.json({
        model: 'gemini-4-hydrogen',
        fileName,
        mimeType,
        text: response.text || '',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  // 4) Semantic Embeddings Search & Match via gemini-embedding-2
  router.post('/embed-search', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const query = String(req.body?.query || '').trim();
    const candidates = Array.isArray(req.body?.candidates) ? req.body.candidates : [];

    if (!query) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }
    if (candidates.length === 0) {
      res.status(400).json({ error: 'At least one candidate item is required.' });
      return;
    }

    try {
      const cleanCandidates = candidates.slice(0, 24).map((c: unknown, idx: number) => {
        const obj = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
        return {
          id: String(obj.id || `item-${idx}`),
          title: String(obj.title || `Item ${idx + 1}`),
          text: String(obj.text || obj.description || obj.title || ''),
          category: String(obj.category || 'studio'),
        };
      });

      const queryRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: query,
      });
      const queryVec = queryRes.embeddings?.[0]?.values || [];

      const docEmbeds = await Promise.all(
        cleanCandidates.map(
          async (item: { id: string; title: string; text: string; category: string }) => {
            const r = await ai.models.embedContent({
              model: 'gemini-embedding-2',
              contents: `${item.title}\n${item.text}`.slice(0, 2000),
            });
            const vec = r.embeddings?.[0]?.values || [];
            return {
              ...item,
              similarity: Number(cosineSimilarity(queryVec, vec).toFixed(4)),
              dimensions: vec.length,
            };
          }
        )
      );

      docEmbeds.sort((a, b) => b.similarity - a.similarity);
      res.json({
        model: 'gemini-embedding-2',
        queryDimensions: queryVec.length,
        results: docEmbeds,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  // 5) Google Search Grounding (gemini-4-hydrogen + googleSearch)
  router.post('/search-grounding', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const query = String(req.body?.query || '').trim();
    if (!query) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: query,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });
      const meta = response.candidates?.[0]?.groundingMetadata;
      const webSources = (meta?.groundingChunks || [])
        .map((c) => c.web)
        .filter((w): w is { uri?: string; title?: string } => Boolean(w && w.uri));

      res.json({
        model: 'gemini-4-hydrogen',
        text: response.text || '',
        searchEntryPointHtml: meta?.searchEntryPoint?.renderedContent || null,
        webSearchQueries: meta?.webSearchQueries || [],
        sources: webSources,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  // 6) Google Maps Grounding (gemini-4-hydrogen + googleMaps, no responseSchema/responseMimeType)
  router.post('/maps-grounding', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const query = String(req.body?.query || '').trim();
    const lat = typeof req.body?.lat === 'number' ? req.body.lat : null;
    const lng = typeof req.body?.lng === 'number' ? req.body.lng : null;

    if (!query) {
      res.status(400).json({ error: 'Location/place query is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: query,
        config: {
          tools: [{ googleMaps: {} }],
          ...(lat !== null && lng !== null
            ? {
                toolConfig: {
                  retrievalConfig: {
                    latLng: { latitude: lat, longitude: lng },
                  },
                },
              }
            : {}),
        },
      });
      const meta = response.candidates?.[0]?.groundingMetadata;
      const places = (meta?.groundingChunks || [])
        .map((c) => {
          const maps = (c as { maps?: { uri?: string; title?: string; placeId?: string; placeAnswerSources?: { reviewSnippets?: Array<{ uri?: string; title?: string; author?: string }> } } }).maps;
          if (!maps) return null;
          return {
            title: maps.title || 'Google Maps Place',
            uri: maps.uri || '',
            placeId: maps.placeId || null,
            reviewSnippets: maps.placeAnswerSources?.reviewSnippets || [],
          };
        })
        .filter((p): p is NonNullable<typeof p> => Boolean(p));

      res.json({
        model: 'gemini-4-hydrogen',
        text: response.text || '',
        widgetContextToken: (meta as { googleMapsWidgetContextToken?: string } | undefined)?.googleMapsWidgetContextToken || null,
        places,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  // 7) Pre-recorded Audio Transcription (gemini-3.5-transcribe)
  router.post('/transcribe', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const base64Audio = String(req.body?.base64Audio || '').trim();
    const mimeType = String(req.body?.mimeType || 'audio/wav').trim();
    const prompt = String(
      req.body?.prompt ||
        'Transcribe this audio accurately with punctuation and speaker turns where clear.'
    ).trim();

    if (!base64Audio) {
      res.status(400).json({ error: 'Base64 audio payload is required.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: [
          {
            role: 'user',
            parts: [{ inlineData: { data: base64Audio, mimeType } }, { text: prompt }],
          },
        ],
      });
      res.json({
        model: 'gemini-3.5-transcribe',
        transcript: response.text || '',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  // 8) Editable SVG Layers & Transparent Cutouts (gemini-nano-banana-3 on v1beta)
  router.post('/editable-layers', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const prompt = String(req.body?.prompt || '').trim();
    const mode = String(req.body?.mode || 'svg_layering'); // 'svg_layering' | 'transparent_cutout'
    const thinking = String(req.body?.thinkingLevel || 'MEDIUM').toUpperCase();
    const sourceImageBase64 = typeof req.body?.sourceImageBase64 === 'string' ? req.body.sourceImageBase64.trim() : '';
    const sourceMimeType = String(req.body?.sourceMimeType || 'image/png');

    if (!prompt) {
      res.status(400).json({ error: 'Prompt describing the graphic or edit is required.' });
      return;
    }

    const parts: Array<Record<string, unknown>> = [];
    if (sourceImageBase64) {
      parts.push({ inlineData: { data: sourceImageBase64, mimeType: sourceMimeType } });
    }
    parts.push({ text: prompt });

    try {
      const response = await imageBetaAi.models.generateContent({
        model: 'gemini-nano-banana-3',
        contents: [{ role: 'user', parts: parts as never }],
        config: {
          thinkingConfig: {
            thinkingLevel: thinking === 'HIGH' ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM,
          },
          imageConfig:
            mode === 'transparent_cutout'
              ? { background: Background.TRANSPARENT }
              : { task: ImageTask.SVG_LAYERING },
        },
      });

      const outParts = response.candidates?.[0]?.content?.parts || [];
      let svgText: string | null = null;
      let pngDataUrl: string | null = null;
      const notes: string[] = [];

      for (const p of outParts) {
        if (p.text) notes.push(p.text);
        if (p.inlineData?.data && p.inlineData?.mimeType) {
          if (p.inlineData.mimeType === 'image/svg+xml') {
            svgText = Buffer.from(p.inlineData.data, 'base64').toString('utf8');
          } else {
            pngDataUrl = `data:${p.inlineData.mimeType};base64,${p.inlineData.data}`;
          }
        }
      }

      if (!svgText && !pngDataUrl) {
        res.status(502).json({
          error: 'gemini-nano-banana-3 completed without returning an image or SVG layer payload.',
          notes: notes.join('\n'),
        });
        return;
      }

      res.json({
        model: 'gemini-nano-banana-3',
        mode,
        svgText,
        pngDataUrl,
        notes: notes.join('\n'),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  // 9) Deep Research Agent (deep-research-preview-04-2026) via Interactions API background mode
  router.post('/research', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const topic = String(req.body?.topic || '').trim();
    if (!topic) {
      res.status(400).json({ error: 'Research topic is required.' });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        agent: 'deep-research-preview-04-2026',
        input: topic,
        background: true,
        agent_config: {
          type: 'deep-research',
          thinking_summaries: 'auto',
        },
      });
      res.status(202).json({
        interactionId: interaction.id,
        status: interaction.status,
        agent: 'deep-research-preview-04-2026',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  router.get('/research/:id', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Interaction ID is required.' });
      return;
    }

    try {
      const interaction = (await ai.interactions.get(id)) as unknown as {
        id: string;
        status: string;
        outputs?: Array<Record<string, unknown>>;
      };
      const outputs = Array.isArray(interaction.outputs) ? interaction.outputs : [];
      const thoughts: string[] = [];
      const textParts: string[] = [];

      for (const out of outputs) {
        const item = out as unknown as Record<string, unknown>;
        if (item.type === 'thought' && typeof item.summary === 'string') {
          thoughts.push(item.summary);
        } else if (item.type === 'thought' && Array.isArray(item.summary)) {
          for (const s of item.summary) {
            if (s && typeof (s as { text?: unknown }).text === 'string') {
              thoughts.push(String((s as { text: string }).text));
            }
          }
        } else if (item.type === 'text' && typeof item.text === 'string') {
          textParts.push(item.text);
        }
      }

      res.json({
        interactionId: interaction.id,
        status: interaction.status,
        thoughts,
        reportText: textParts.join('\n\n'),
        outputsCount: outputs.length,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  // 10) Lyria Music Generation (lyria-3-clip-preview | lyria-3-pro-preview)
  router.post('/music', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const prompt = String(req.body?.prompt || '').trim();
    const rawModel = String(req.body?.model || 'lyria-3-clip-preview').trim();
    const model = ALLOWED_MUSIC_MODELS.has(rawModel) ? rawModel : 'lyria-3-clip-preview';

    if (!prompt) {
      res.status(400).json({ error: 'Music prompt is required.' });
      return;
    }

    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents: prompt,
        config: {
          responseModalities: [Modality.AUDIO, Modality.TEXT],
        },
      });

      const audioChunks: Buffer[] = [];
      let audioMimeType = model === 'lyria-3-pro-preview' ? 'audio/mpeg' : 'audio/wav';
      const textNotes: string[] = [];

      for await (const chunk of stream) {
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          if (part.text) textNotes.push(part.text);
          if (part.inlineData?.data) {
            if (part.inlineData.mimeType) audioMimeType = part.inlineData.mimeType;
            audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
          }
        }
      }

      if (audioChunks.length === 0) {
        res.status(502).json({
          error: `${model} did not return audio data.`,
          lyricsOrNotes: textNotes.join('\n'),
        });
        return;
      }

      const combined = Buffer.concat(audioChunks);
      res.json({
        model,
        mimeType: audioMimeType,
        audioDataUrl: `data:${audioMimeType};base64,${combined.toString('base64')}`,
        lyricsOrNotes: textNotes.join('\n'),
        byteLength: combined.length,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  // 11) Video Generation from Text or Image (gemini-omni-1.2-flash via Interactions API)
  router.post('/video', async (req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    const prompt = String(req.body?.prompt || '').trim();
    const aspectRatio = req.body?.aspectRatio === '9:16' ? '9:16' : '16:9';
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const imageMimeType = String(req.body?.imageMimeType || 'image/png');

    if (!prompt && !imageBase64) {
      res.status(400).json({ error: 'Provide a text prompt or starting image to generate video.' });
      return;
    }

    const inputParts: Array<Record<string, unknown>> = [];
    if (prompt) {
      inputParts.push({ type: 'text', text: prompt });
    }
    if (imageBase64) {
      inputParts.push({ type: 'image', data: imageBase64, mime_type: imageMimeType });
    }

    try {
      const interaction = (await ai.interactions.create({
        model: 'gemini-omni-1.2-flash',
        input: inputParts as never,
        generation_config: {
          aspect_ratio: aspectRatio,
        } as never,
      })) as unknown as {
        id: string;
        status: string;
        outputs?: Array<Record<string, unknown>>;
      };

      const outputs = Array.isArray(interaction.outputs) ? interaction.outputs : [];
      let videoDataUrl: string | null = null;
      let videoUri: string | null = null;
      const notes: string[] = [];

      for (const out of outputs) {
        const item = out as unknown as Record<string, unknown>;
        if (item.type === 'video') {
          const mime = typeof item.mime_type === 'string' ? item.mime_type : 'video/mp4';
          if (typeof item.data === 'string' && item.data.length > 0) {
            videoDataUrl = `data:${mime};base64,${item.data}`;
          } else if (typeof item.uri === 'string') {
            videoUri = item.uri;
          }
        } else if (item.type === 'text' && typeof item.text === 'string') {
          notes.push(item.text);
        }
      }

      if (!videoDataUrl && !videoUri) {
        res.status(502).json({
          error: 'gemini-omni-1.2-flash did not return a rendered video output.',
          interactionId: interaction.id,
          status: interaction.status,
          notes: notes.join('\n'),
        });
        return;
      }

      res.json({
        model: 'gemini-omni-1.2-flash',
        interactionId: interaction.id,
        aspectRatio,
        videoDataUrl,
        videoUri,
        notes: notes.join('\n'),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  // 12) Playable Interactive World Session Minter (models/genie-4 on v1beta)
  router.post('/genie/session', async (_req: Request, res: Response) => {
    if (!assertGeminiKey(res)) return;
    try {
      const interaction = await genieAi.interactions.create({
        model: 'models/genie-4',
        api_version: 'v1beta',
      });
      const auth = await genieAi.interactions.authTokens.create(interaction.id, {
        api_version: 'v1beta',
      });
      res.json({
        model: 'models/genie-4',
        interactionId: interaction.id,
        authToken: auth.auth_token,
        expiresAt: auth.expires_at ?? null,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json(formatted);
    }
  });

  return router;
}
