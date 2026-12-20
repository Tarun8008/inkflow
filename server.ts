import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const LANGUAGE_MAP: Record<string, { label: string; bcp47: string; ttsStyle: string }> = {
  english: {
    label: 'English',
    bcp47: 'en-US',
    ttsStyle: 'Clear, calm, articulate teacher explaining an answer step by step in English. Pronounce all numbers, equations, units, and mathematical symbols clearly.',
  },
  telugu: {
    label: 'Telugu (తెలుగు)',
    bcp47: 'te-IN',
    ttsStyle: 'Clear, warm, natural teacher explaining step by step in Telugu (తెలుగు). Pronounce numbers, formulas, units, and science terms clearly.',
  },
  hindi: {
    label: 'Hindi (हिन्दी)',
    bcp47: 'hi-IN',
    ttsStyle: 'Clear, warm, articulate teacher explaining step by step in Hindi (हिन्दी). Pronounce numbers, formulas, units, and science terms clearly.',
  },
  tamil: {
    label: 'Tamil (தமிழ்)',
    bcp47: 'ta-IN',
    ttsStyle: 'Clear, warm, articulate teacher explaining step by step in Tamil (தமிழ்). Pronounce numbers, formulas, units, and science terms clearly.',
  },
  kannada: {
    label: 'Kannada (ಕನ್ನಡ)',
    bcp47: 'kn-IN',
    ttsStyle: 'Clear, warm, articulate teacher explaining step by step in Kannada (ಕನ್ನಡ). Pronounce numbers, formulas, units, and science terms clearly.',
  },
};

function resolveLanguage(raw?: string) {
  const key = (raw || 'english').toLowerCase().trim();
  if (key === 'karnataka') return { key: 'kannada', ...LANGUAGE_MAP.kannada };
  if (LANGUAGE_MAP[key]) return { key, ...LANGUAGE_MAP[key] };
  return { key: 'english', ...LANGUAGE_MAP.english };
}

// Standard Gemini client for text reasoning/explanation
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Gemini 3.8 TTS audio generation
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

function extractApiError(err: unknown): { status: number; message: string } {
  const anyErr = err as { status?: number; message?: string; code?: number };
  const rawMessage = anyErr?.message || 'Unexpected error communicating with Gemini API.';
  const status =
    typeof anyErr?.status === 'number' && anyErr.status >= 400 && anyErr.status < 600
      ? anyErr.status
      : typeof anyErr?.code === 'number' && anyErr.code >= 400 && anyErr.code < 600
      ? anyErr.code
      : 500;

  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    !process.env.GEMINI_API_KEY
  ) {
    return {
      status: 403,
      message:
        'Please check or select a valid GEMINI_API_KEY in the Settings > Secrets panel.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      status: 429,
      message:
        'API quota reached. Please try again shortly or upgrade your key in Settings > Secrets.',
    };
  }
  return { status, message: rawMessage };
}

function safeParseModelJson(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const tryParse = (str: string): Record<string, unknown> | null => {
    try {
      return JSON.parse(str) as Record<string, unknown>;
    } catch {
      return null;
    }
  };

  const direct = tryParse(unfenced);
  if (direct) return direct;

  const start = unfenced.indexOf('{');
  const end = unfenced.lastIndexOf('}');
  if (start !== -1 && end > start) {
    const slice = unfenced.slice(start, end + 1);
    const extracted = tryParse(slice);
    if (extracted) return extracted;

    // Sanitize unescaped control chars & trailing commas that models occasionally emit
    const cleaned = slice
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    const recovered = tryParse(cleaned);
    if (recovered) return recovered;
  }

  throw new Error('The AI response could not be read as valid JSON. Please try again.');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  /**
   * Health check endpoint for verifying Express API routing.
   */
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  /**
   * Generates an exact 1-page handwritten A4 answer, spoken explanation script,
   * and animated visual diagram spec. Strictly max 180s (3 min).
   */
  app.post('/api/ai/explain', async (req, res) => {
    try {
      const { mode, question, pageText, maxDurationSec, language } = req.body as {
        mode?: 'question' | 'page' | 'upload';
        question?: string;
        pageText?: string;
        maxDurationSec?: number;
        language?: string;
      };

      const safeLang = resolveLanguage(language);
      const safeMode = mode === 'question' ? 'question' : mode === 'upload' ? 'upload' : 'page';
      const clampedDuration = Math.max(20, Math.min(180, Number(maxDurationSec) || 60));
      const maxWords = Math.max(55, Math.min(390, Math.floor(clampedDuration * 2.1)));

      const sourceContent =
        safeMode === 'question' ? (question || '').trim() : (pageText || '').trim();

      if (!sourceContent) {
        res.status(400).json({
          error:
            safeMode === 'question'
              ? 'Please enter a question to solve and explain.'
              : safeMode === 'upload'
                ? 'Please upload a file with readable text first.'
                : 'The selected A4 page is empty. Add text or switch to Type a Question.',
        });
        return;
      }

      const systemInstruction = `You are a clear, precise educator creating a 1-page A4 handwritten explainer video WITH animated visual diagrams (strictly maximum 3 minutes / ${clampedDuration} seconds).
Language requirement:
- Write the SPOKEN NARRATION ("fullNarration" and each step's "spoken") and step titles ("steps[].label") naturally in **${safeLang.label}**.
- Keep the A4 "handwrittenText" neat and readable in English with lab record headings (AIM:, APPARATUS:, THEORY:, PROCEDURE:, OBSERVATIONS:, RESULT:) separated by actual newlines (\\n) so the handwritten English fonts render cleanly without missing glyphs. Keep all numbers, equations, units, and symbols exact (e.g. +, -, ×, ÷, =, ±, √, π, Δ, °, %, →, Ω, µF).
- Keep diagram node labels/sublabels short and crisp so they fit cleanly inside schematic boxes.
Rules:
1. Keep the handwritten answer compact enough to fit cleanly on ONE single A4 page (roughly 12 to 24 concise lines). Use actual newline characters (\\n) between sections so each lab record heading starts on its own line in black ink followed by blue-ink paragraph text.
2. Preserve and display ALL EXACT NUMBERS, equations, units, fractions, decimals, and special math/science symbols accurately.
3. In the spoken narration ("fullNarration" and each step's "spoken"), READ EVERY NUMBER, FORMULA, UNIT, AND SPECIAL CHARACTER aloud naturally in **${safeLang.label}**.
4. Keep "fullNarration" concise and strictly under ${maxWords} words so the spoken video finishes cleanly within ${clampedDuration} seconds.
5. Produce 3 to 6 sequential steps whose combined "writeChunk" text matches the complete "handwrittenText".
6. ALWAYS include a crisp, accurate "diagram" object illustrating the concept visually:
   - Choose "type" from: "circuit", "waveform", "flowchart", "block", "comparison", or "cycle".
   - Provide 3 to 6 well-spaced "nodes" with normalized x (0.12..0.88) and y (0.18..0.82) coordinates so NO nodes overlap. For electronics/electrical topics set accurate "kind" values ("source", "diode", "resistor", "capacitor", "ground", "output"). For algorithms/programs use "input", "process", "decision", "output". For general concepts use "concept", "process", "output".
   - Assign each node and edge a "stepIndex" (0 to steps.length - 1) so the diagram builds live in sync with the spoken explanation steps.
   - Provide directed "edges" connecting node ids with short labels.
   - Whenever the topic involves waves, AC/DC, signals, rectifiers, optics, frequency, filters, sound, or oscillations, include 2 to 3 "waveforms" ("sine", "halfwave", "fullwave", "filtered_dc", "square", "triangle") with clear labels & stepIndex.
   - Add 2 to 4 concise "annotations" highlighting exact key numeric values/units.
7. Output ONLY valid JSON matching the requested schema. Do not wrap in markdown code fences.`;

      const userPrompt =
        safeMode === 'question'
          ? `Solve and explain this question with exact numbers, units, special symbols, a 1-page lab record answer with newline breaks between sections, spoken narration, and an accurate step-by-step animated diagram:\n\nQuestion:\n${sourceContent}`
          : `Analyze this exact single A4 page content. Preserve its exact answers, numbers, equations, and special characters faithfully with clean newline breaks between sections, organize it into sequential writing steps, write a clear teacher narration reading every exact number and special symbol aloud, and design an accurate step-by-step animated diagram that visually explains this page:\n\nPage Content:\n${sourceContent.slice(0, 6000)}`;

      const callExplain = () =>
        ai.interactions.create({
          model: 'gemini-helium',
          input: userPrompt,
          system_instruction: systemInstruction,
          store: false,
          generation_config: {
            thinking_level: 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: {
                  type: 'string',
                  description: 'Short clear title for the single A4 page.',
                },
                handwrittenText: {
                  type: 'string',
                  description:
                    'Complete single-page A4 answer text with newline breaks, exact numbers, units, and special characters.',
                },
                fullNarration: {
                  type: 'string',
                  description: `Clear teacher voiceover script reading exact numbers and special symbols in words, max ${maxWords} words.`,
                },
                steps: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: {
                        type: 'string',
                        description: 'Brief step caption shown on video (2-6 words).',
                      },
                      writeChunk: {
                        type: 'string',
                        description: 'Exact text chunk written on paper during this step.',
                      },
                      spoken: {
                        type: 'string',
                        description:
                          'Spoken explanation sentence(s) for this step with numbers and symbols written as clear words.',
                      },
                    },
                    required: ['label', 'writeChunk', 'spoken'],
                  },
                },
                diagram: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    type: {
                      type: 'string',
                      enum: ['circuit', 'waveform', 'flowchart', 'block', 'comparison', 'cycle'],
                    },
                    nodes: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          id: { type: 'string' },
                          label: { type: 'string' },
                          sublabel: { type: 'string' },
                          x: { type: 'number' },
                          y: { type: 'number' },
                          kind: {
                            type: 'string',
                            enum: [
                              'source',
                              'diode',
                              'resistor',
                              'capacitor',
                              'ground',
                              'process',
                              'decision',
                              'input',
                              'output',
                              'concept',
                            ],
                          },
                          stepIndex: { type: 'integer' },
                        },
                        required: ['id', 'label', 'x', 'y'],
                      },
                    },
                    edges: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          from: { type: 'string' },
                          to: { type: 'string' },
                          label: { type: 'string' },
                          stepIndex: { type: 'integer' },
                        },
                        required: ['from', 'to'],
                      },
                    },
                    waveforms: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          label: { type: 'string' },
                          kind: {
                            type: 'string',
                            enum: [
                              'sine',
                              'halfwave',
                              'fullwave',
                              'filtered_dc',
                              'square',
                              'triangle',
                            ],
                          },
                          color: { type: 'string' },
                          amplitude: { type: 'number' },
                          frequency: { type: 'number' },
                          stepIndex: { type: 'integer' },
                        },
                        required: ['label', 'kind'],
                      },
                    },
                    annotations: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                  },
                  required: ['title', 'type', 'nodes', 'edges'],
                },
              },
              required: ['title', 'handwrittenText', 'fullNarration', 'steps', 'diagram'],
            },
          },
        });

      let parsed: {
        title?: string;
        handwrittenText?: string;
        fullNarration?: string;
        steps?: Array<{ label: string; writeChunk: string; spoken: string }>;
        diagram?: unknown;
      };

      try {
        const interaction = await callExplain();
        const rawJson = interaction.output_text?.trim();
        if (!rawJson) {
          throw new Error('Gemini did not return an explanation response.');
        }
        parsed = safeParseModelJson(rawJson) as typeof parsed;
      } catch {
        // Automatic single retry handles occasional truncated JSON on regional scripts
        const retryInteraction = await callExplain();
        const retryRaw = retryInteraction.output_text?.trim();
        if (!retryRaw) {
          res.status(502).json({ error: 'Gemini did not return an explanation response.' });
          return;
        }
        parsed = safeParseModelJson(retryRaw) as typeof parsed;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.json({
        title: parsed.title || 'Explained Answer',
        handwrittenText: parsed.handwrittenText || sourceContent,
        fullNarration: parsed.fullNarration || '',
        steps: Array.isArray(parsed.steps) ? parsed.steps : [],
        diagram: parsed.diagram,
        maxDurationSec: clampedDuration,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  /**
   * Generates crystal-clear WAV narration audio reading exact numbers and special characters
   * via Gemini 3.8 Flash Lite TTS. Returns binary audio/wav directly to avoid base64 JSON bloat.
   */
  app.post('/api/ai/tts', async (req, res) => {
    try {
      const { text, voice, language } = req.body as {
        text?: string;
        voice?: string;
        language?: string;
      };
      const spokenText = (text || '').trim().slice(0, 3200);
      if (!spokenText) {
        res.status(400).json({ error: 'Narration text is required for voice generation.' });
        return;
      }

      const safeLang = resolveLanguage(language);
      const selectedVoice = voice && ALLOWED_VOICES.has(voice) ? voice : 'Kore';

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: spokenText,
            annotations: [
              {
                type: 'speech_metadata',
                style: safeLang.ttsStyle,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: safeLang.bcp47,
              voice: selectedVoice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'Voice model returned no audio data.' });
        return;
      }

      const wavBuffer = Buffer.from(audio.data, 'base64');
      const isRiffWav =
        wavBuffer.length >= 12 &&
        wavBuffer.slice(0, 4).toString('ascii') === 'RIFF' &&
        wavBuffer.slice(8, 12).toString('ascii') === 'WAVE';
      res.setHeader('Content-Type', isRiffWav ? 'audio/wav' : audio.mime_type || 'audio/wav');
      res.setHeader('Content-Length', String(wavBuffer.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.send(wavBuffer);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  /**
   * Generates fresh AI-suggested lab/academic questions ideal for 1-page
   * handwritten diagram explainer videos.
   */
  app.post('/api/ai/questions', async (req, res) => {
    try {
      const { topic } = req.body as { topic?: string };
      const cleanTopic = (topic || '').trim();

      const prompt = cleanTopic
        ? `Generate 4 diverse, concise academic/lab explainer video questions strictly about "${cleanTopic}". Each question should work well as a 1-page handwritten A4 lab record answer (with AIM, THEORY, OBSERVATIONS, RESULT or clear steps) and include specific numeric values/units plus a visual diagram or waveform.`
        : `Generate 4 diverse, concise academic/lab explainer video questions across different subjects (for example: Electronics/Circuits, Physics/Optics, Signals/Systems, and C Programming/Algorithms). Each question should work well as a 1-page handwritten A4 answer with exact numeric values/units and a clear visual diagram or flowchart. Do NOT include Half-Wave Rectifier, Ohm's Law, or Full-Wave Bridge.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You generate concise, engaging college-level explainer questions with realistic numbers and units. Output ONLY valid JSON matching the requested schema. No markdown fences.',
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: {
                      type: 'string',
                      description: 'Short 2 to 4 word button title',
                    },
                    text: {
                      type: 'string',
                      description: 'Full 1-sentence question including exact numeric values/units',
                    },
                  },
                  required: ['label', 'text'],
                },
              },
            },
            required: ['questions'],
          },
        },
      });

      const raw = interaction.output_text || '';
      const parsed = safeParseModelJson(raw) as {
        questions?: Array<{ label: string; text: string }>;
      };

      const validQuestions = Array.isArray(parsed.questions)
        ? parsed.questions
            .filter((q) => q && typeof q.label === 'string' && typeof q.text === 'string')
            .slice(0, 6)
        : [];

      if (validQuestions.length === 0) {
        res.status(502).json({ error: 'Could not generate AI questions. Please try again.' });
        return;
      }

      res.json({ questions: validQuestions });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Ensure unknown /api/* routes always return JSON instead of falling through to index.html
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // JSON error middleware (e.g. malformed request body or payload too large)
  app.use(
    (
      err: Error & { status?: number; statusCode?: number },
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith('/api/')) {
        const status = err.status || err.statusCode || 500;
        res.status(status).json({ error: err.message || 'Server error processing API request.' });
        return;
      }
      next(err);
    }
  );

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // In middleware mode with HMR disabled, Vite 8's /@vite/client still attempts
    // a WebSocket connection on port 24678, triggering unhandled rejections in preview iframes.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace('transport.connect(createHMRHandler(handleMessage));', 'void 0;')
          .replace('setupForwardConsoleHandler(transport, forwardConsole);', 'void 0;');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Inkflow server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
