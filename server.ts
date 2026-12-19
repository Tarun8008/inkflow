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
  // Strip optional markdown ```json ... ``` fences
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(unfenced) as Record<string, unknown>;
  } catch {
    // Fallback: extract outermost JSON object { ... }
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const slice = unfenced.slice(start, end + 1);
      return JSON.parse(slice) as Record<string, unknown>;
    }
    throw new Error('The AI response could not be read as valid JSON. Please try again.');
  }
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
      const { mode, question, pageText, maxDurationSec } = req.body as {
        mode?: 'question' | 'page';
        question?: string;
        pageText?: string;
        maxDurationSec?: number;
      };

      const safeMode = mode === 'question' ? 'question' : 'page';
      const clampedDuration = Math.max(20, Math.min(180, Number(maxDurationSec) || 60));
      const maxWords = Math.max(55, Math.min(390, Math.floor(clampedDuration * 2.1)));

      const sourceContent =
        safeMode === 'question' ? (question || '').trim() : (pageText || '').trim();

      if (!sourceContent) {
        res.status(400).json({
          error:
            safeMode === 'question'
              ? 'Please enter a question to solve and explain.'
              : 'The selected A4 page is empty. Add text or switch to Type a Question.',
        });
        return;
      }

      const systemInstruction = `You are a clear, precise educator creating a 1-page A4 handwritten explainer video WITH animated visual diagrams (strictly maximum 3 minutes / ${clampedDuration} seconds).
Rules:
1. Keep the handwritten answer compact enough to fit cleanly on ONE single A4 page (roughly 12 to 24 concise lines). Use actual newline characters (\\n) between sections so each lab record heading (like AIM:, APPARATUS:, THEORY:, PROCEDURE:, OBSERVATIONS:, RESULT:) starts on its own line in black ink followed by blue-ink paragraph text.
2. Preserve and display ALL EXACT NUMBERS, equations, units, fractions, decimals, and special math/science symbols (such as +, -, ×, ÷, =, ≠, ≤, ≥, ±, √, π, Δ, λ, β, θ, α, °, %, →, Ω, µF) accurately.
3. In the spoken narration ("fullNarration" and each step's "spoken"), READ EVERY NUMBER, FORMULA, UNIT, AND SPECIAL CHARACTER aloud naturally in plain English words.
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

      const interaction = await ai.interactions.create({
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

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini did not return an explanation response.' });
        return;
      }

      const parsed = safeParseModelJson(rawJson) as {
        title?: string;
        handwrittenText?: string;
        fullNarration?: string;
        steps?: Array<{ label: string; writeChunk: string; spoken: string }>;
        diagram?: unknown;
      };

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
      const { text, voice } = req.body as { text?: string; voice?: string };
      const spokenText = (text || '').trim().slice(0, 3200);
      if (!spokenText) {
        res.status(400).json({ error: 'Narration text is required for voice generation.' });
        return;
      }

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
                style:
                  'Clear, calm, articulate teacher explaining an answer step by step. Pronounce all numbers, equations, units, and mathematical symbols clearly.',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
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
      res.setHeader('Content-Type', audio.mime_type || 'audio/wav');
      res.setHeader('Content-Length', String(wavBuffer.length));
      res.setHeader('Cache-Control', 'no-store');
      res.send(wavBuffer);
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
      server: { middlewareMode: true },
      appType: 'spa',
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
