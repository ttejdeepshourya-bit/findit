import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function loadLocalImageInlinePart(imageUrl: string | null | undefined): {
  inlineData: { mimeType: string; data: string };
} | null {
  if (!imageUrl) return null;
  try {
    let resolved: string | null = null;
    if (imageUrl.startsWith('/uploads/')) {
      const base = path.resolve(process.cwd(), 'data', 'uploads');
      const candidate = path.resolve(base, path.basename(imageUrl));
      if (candidate.startsWith(base + path.sep) && fs.existsSync(candidate)) {
        resolved = candidate;
      }
    } else if (imageUrl.startsWith('/src/assets/images/')) {
      const base = path.resolve(process.cwd(), 'src', 'assets', 'images');
      const candidate = path.resolve(base, path.basename(imageUrl));
      if (candidate.startsWith(base + path.sep) && fs.existsSync(candidate)) {
        resolved = candidate;
      }
    }
    if (!resolved) return null;
    const ext = path.extname(resolved).toLowerCase();
    const mimeType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const data = fs.readFileSync(resolved).toString('base64');
    return { inlineData: { mimeType, data } };
  } catch {
    return null;
  }
}

export interface AnalyzedReportSignals {
  tags: string[];
  detectedBrand: string | null;
  detectedColor: string | null;
  highValueReason: string | null;
  usedGemini: boolean;
}

export async function analyzeItemReportWithAI(input: {
  title: string;
  category: string;
  description: string;
  brand: string;
  color: string;
  distinguishingFeatures: string;
  imageUrl?: string | null;
}): Promise<AnalyzedReportSignals> {
  const ai = getGeminiClient();
  if (!ai) {
    const fallbackTags = Array.from(
      new Set(
        `${input.title} ${input.category} ${input.brand} ${input.color} ${input.distinguishingFeatures}`
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 3),
      ),
    ).slice(0, 8);
    return {
      tags: fallbackTags,
      detectedBrand: input.brand || null,
      detectedColor: input.color || null,
      highValueReason: null,
      usedGemini: false,
    };
  }

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  const imagePart = loadLocalImageInlinePart(input.imageUrl);
  if (imagePart) {
    parts.push(imagePart);
  }
  parts.push({
    text: `Analyze this lost/found item report and extract concise search tags and physical attributes.\nTitle: ${input.title}\nCategory: ${input.category}\nDescription: ${input.description}\nBrand: ${input.brand}\nColor: ${input.color}\nDistinguishing features: ${input.distinguishingFeatures}`,
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      systemInstruction:
        'You are the FindIt AI Report Analysis Agent. Return clean lowercase search tags, detected brand/color if visible or stated, and whether the item appears high-value.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '5 to 8 concise lowercase descriptive tags for matching.',
          },
          detectedBrand: { type: Type.STRING },
          detectedColor: { type: Type.STRING },
          highValueReason: { type: Type.STRING },
        },
        required: ['tags'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    tags?: string[];
    detectedBrand?: string;
    detectedColor?: string;
    highValueReason?: string;
  };
  return {
    tags: (parsed.tags ?? []).map((t) => t.toLowerCase().trim()).filter(Boolean).slice(0, 10),
    detectedBrand: parsed.detectedBrand || input.brand || null,
    detectedColor: parsed.detectedColor || input.color || null,
    highValueReason: parsed.highValueReason || null,
    usedGemini: true,
  };
}

export async function generateTextEmbeddingWithAI(text: string): Promise<number[] | null> {
  const ai = getGeminiClient();
  if (!ai) return null;
  try {
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [text],
    });
    const values = result.embeddings?.[0]?.values;
    return Array.isArray(values) ? values : null;
  } catch (err) {
    console.warn('Gemini embedding fallback activated:', err);
    return null;
  }
}

export interface GeneratedVerificationQuestion {
  questionText: string;
  sourceClueType: string;
  expectedHint: string;
}

export async function generateVerificationQuestionsWithAI(params: {
  title: string;
  category: string;
  privateNotes: string;
  distinguishingFeatures: string;
  brand: string;
  color: string;
}): Promise<{ questions: GeneratedVerificationQuestion[]; usedGemini: boolean }> {
  const ai = getGeminiClient();

  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Generate 3 private ownership verification questions for a claimant trying to recover a found item.
Item title: ${params.title}
Category: ${params.category}
Brand/Color: ${params.brand} ${params.color}
Distinguishing details (kept hidden from public): ${params.distinguishingFeatures}
Private finder notes (kept hidden from public): ${params.privateNotes}

Rules:
- Questions MUST ask about specific undisclosed details (contents, markings, scratches, serial/ID suffix, lock screen, stickers, or accessories) WITHOUT revealing the answer inside the question.
- Also output expectedHint summarizing the exact ground-truth answer from the private notes for server-side evaluation (never shown to claimant).`,
        config: {
          systemInstruction:
            'You are the FindIt AI Verification Agent. Generate fair, unambiguous, non-leading ownership questions.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionText: { type: Type.STRING },
                sourceClueType: { type: Type.STRING },
                expectedHint: { type: Type.STRING },
              },
              required: ['questionText', 'sourceClueType', 'expectedHint'],
            },
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '[]').trim()) as GeneratedVerificationQuestion[];
      if (Array.isArray(parsed) && parsed.length >= 2) {
        return { questions: parsed.slice(0, 3), usedGemini: true };
      }
    } catch (err) {
      console.warn('Gemini verification question generation failed, using structured questions:', err);
    }
  }

  // Deterministic private-clue questions when API key is absent
  const questions: GeneratedVerificationQuestion[] = [
    {
      questionText:
        'Describe any hidden internal markings, engraving, sticker, or personal identifier on or inside this item that was not listed publicly.',
      sourceClueType: 'private_identifier',
      expectedHint: `${params.privateNotes} ${params.distinguishingFeatures}`.trim(),
    },
    {
      questionText:
        'What specific contents, companion accessories, or digital pairing/lock-screen details are associated with this item?',
      sourceClueType: 'contents_or_device_state',
      expectedHint: params.privateNotes || params.distinguishingFeatures,
    },
    {
      questionText:
        'Confirm the exact brand/model detail or visible wear mark (scuff, crease, or clasp detail) that distinguishes your item from similar ones.',
      sourceClueType: 'wear_and_brand_detail',
      expectedHint: `${params.brand} ${params.color} ${params.distinguishingFeatures}`.trim(),
    },
  ];
  return { questions, usedGemini: false };
}

export interface EvaluatedAnswerResult {
  similarityScore: number;
  evaluationNotes: string;
}

export async function evaluateVerificationAnswersWithAI(params: {
  itemTitle: string;
  privateGroundTruth: string;
  qaPairs: Array<{
    questionText: string;
    expectedHint: string;
    claimantAnswer: string;
  }>;
}): Promise<{
  overallScore: number;
  perQuestion: EvaluatedAnswerResult[];
  usedGemini: boolean;
}> {
  const ai = getGeminiClient();

  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Evaluate a claimant's ownership verification answers against the confidential finder record.
Item: ${params.itemTitle}
Confidential Ground Truth: ${params.privateGroundTruth}

Questions and Claimant Answers:
${params.qaPairs
  .map(
    (q, idx) =>
      `Q${idx + 1}: ${q.questionText}\nExpected clue: ${q.expectedHint}\nClaimant answer: ${q.claimantAnswer}`,
  )
  .join('\n\n')}

Score each answer 0-100 based on factual alignment with the expected clue and confidential ground truth. Be strict against vague guesses.`,
        config: {
          systemInstruction:
            'You are the FindIt AI Verification Evaluator. Return calibrated scores 0-100 and brief factual notes without leaking private clues.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallScore: { type: Type.INTEGER },
              perQuestion: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    similarityScore: { type: Type.INTEGER },
                    evaluationNotes: { type: Type.STRING },
                  },
                  required: ['similarityScore', 'evaluationNotes'],
                },
              },
            },
            required: ['overallScore', 'perQuestion'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        overallScore?: number;
        perQuestion?: EvaluatedAnswerResult[];
      };
      if (typeof parsed.overallScore === 'number' && Array.isArray(parsed.perQuestion)) {
        return {
          overallScore: Math.max(0, Math.min(100, Math.round(parsed.overallScore))),
          perQuestion: parsed.perQuestion.map((p) => ({
            similarityScore: Math.max(0, Math.min(100, Math.round(p.similarityScore))),
            evaluationNotes: p.evaluationNotes,
          })),
          usedGemini: true,
        };
      }
    } catch (err) {
      console.warn('Gemini answer evaluation failed, falling back to token verification:', err);
    }
  }

  // Deterministic lexical overlap evaluation fallback
  const truthTokens = new Set(
    params.privateGroundTruth
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3),
  );

  const perQuestion: EvaluatedAnswerResult[] = params.qaPairs.map((pair) => {
    const answerTokens = pair.claimantAnswer
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    const hintTokens = new Set(
      pair.expectedHint
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3),
    );
    let hits = 0;
    for (const tok of new Set(answerTokens)) {
      if (hintTokens.has(tok) || truthTokens.has(tok)) hits++;
    }
    const denom = Math.max(2, Math.min(6, hintTokens.size || 4));
    const score = Math.min(100, Math.round((hits / denom) * 100));
    return {
      similarityScore: score,
      evaluationNotes:
        score >= 70
          ? 'Answer aligns closely with confidential distinguishing attributes.'
          : score >= 40
            ? 'Partial match; recommended for human coordinator verification.'
            : 'Insufficient match against confidential record details.',
    };
  });

  const overallScore = perQuestion.length
    ? Math.round(
        perQuestion.reduce((acc, p) => acc + p.similarityScore, 0) / perQuestion.length,
      )
    : 0;

  return { overallScore, perQuestion, usedGemini: false };
}
