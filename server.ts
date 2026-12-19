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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  /**
   * Generates an exact 1-page handwritten A4 answer and spoken explanation script
   * from either a typed question OR a single existing A4 page. Max video length: 180s (3 min).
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
      // Target comfortable narration pace (~2.15 words/sec) so audio fits safely under the 3-minute cap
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

      const systemInstruction = `You are a clear, precise educator creating a 1-page A4 handwritten explainer video (strictly maximum 3 minutes / ${clampedDuration} seconds).
Rules:
1. Keep the handwritten answer compact enough to fit cleanly on ONE single A4 page (roughly 12 to 24 concise lines).
2. Preserve and display ALL EXACT NUMBERS, equations, units, fractions, decimals, and special math/science symbols (such as +, -, ×, ÷, =, ≠, ≤, ≥, ±, √, π, Δ, λ, β, θ, α, °, %, →, ^2) accurately. Never omit numbers or special symbols.
3. In the spoken narration ("fullNarration" and each step's "spoken"), READ EVERY NUMBER, FORMULA, UNIT, AND SPECIAL CHARACTER aloud naturally in plain English words (for example write "equals", "plus", "minus", "times", "divided by", "squared", "square root of", "delta", "lambda", "pi", "percent", "degrees").
4. Keep "fullNarration" concise and strictly under ${maxWords} words so the spoken video finishes cleanly within ${clampedDuration} seconds.
5. Produce 3 to 6 sequential steps whose combined "writeChunk" text matches the complete "handwrittenText".
6. Output valid JSON matching the requested schema only.`;

      const userPrompt =
        safeMode === 'question'
          ? `Solve this question clearly with exact step-by-step calculations, final answer, exact numbers, and special symbols on ONE single A4 page, and produce a clear spoken video explanation:\n\nQuestion:\n${sourceContent}`
          : `Analyze this exact single A4 page content. Preserve its exact answers, numbers, equations, and special characters faithfully, organize it into sequential writing steps for a 1-page animation video, and write a clear teacher explanation reading every exact number and special symbol aloud:\n\nPage Content:\n${sourceContent.slice(0, 6000)}`;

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
                  'Complete single-page A4 answer text with exact numbers, formulas, and special characters (12-24 concise lines).',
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
            },
            required: ['title', 'handwrittenText', 'fullNarration', 'steps'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini did not return an explanation response.' });
        return;
      }

      const parsed = JSON.parse(rawJson) as {
        title?: string;
        handwrittenText?: string;
        fullNarration?: string;
        steps?: Array<{ label: string; writeChunk: string; spoken: string }>;
      };

      res.json({
        title: parsed.title || 'Explained Answer',
        handwrittenText: parsed.handwrittenText || sourceContent,
        fullNarration: parsed.fullNarration || '',
        steps: Array.isArray(parsed.steps) ? parsed.steps : [],
        maxDurationSec: clampedDuration,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  /**
   * Generates crystal-clear WAV narration audio reading exact numbers and special characters
   * via Gemini 3.8 Flash Lite TTS.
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
                  'Clear, calm, articulate teacher explaining an assignment answer step by step. Pronounce all numbers, equations, units, and mathematical symbols clearly.',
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

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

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
