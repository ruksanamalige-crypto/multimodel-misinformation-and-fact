import { z } from 'zod';
import { getGeminiClient, parseStrictJson, withRetry } from '../lib/gemini.ts';
import type { ExifExtractionResult } from './exifAnalysis.ts';
import type { ForensicAnalysisResult } from './imageForensics.ts';
import type { VisionAndOcrResult } from './visionAndOcrService.ts';
import type { CaptionNlpResult } from './captionAnalysis.ts';
import type { EvidenceRetrievalOutput } from './evidenceRetrieval.ts';

export const VerdictEnum = z.enum([
  'TRUE',
  'MISLEADING',
  'FALSE',
  'INSUFFICIENT_EVIDENCE',
]);

export const VerdictOutputSchema = z.object({
  verdict: VerdictEnum,
  confidence_score: z.number().int().min(0).max(100),
  confidence_breakdown: z.object({
    evidenceQuality: z.number().int().min(0).max(100),
    sourceReliability: z.number().int().min(0).max(100),
    evidenceAgreement: z.number().int().min(0).max(100),
    visualTextConsistency: z.number().int().min(0).max(100),
    metadataAlignment: z.number().int().min(0).max(100),
    calibrationNote: z.string(),
  }),
  summary: z.string(),
  temporal_analysis: z.string(),
  geographical_analysis: z.string(),
  contextual_analysis: z.string(),
  visual_text_consistency: z.string(),
  explanation: z.string(),
  claim_statuses: z.array(
    z.object({
      claimText: z.string(),
      status: z.enum(['supported', 'misleading', 'contradicted', 'unverified']),
    }),
  ),
  source_stances: z.array(
    z.object({
      url: z.string(),
      stance: z.enum(['supporting', 'contradicting', 'neutral']),
      relevanceScore: z.number().int().min(0).max(100),
    }),
  ),
  supporting_evidence: z.array(z.string()),
  contradicting_evidence: z.array(z.string()),
  limitations: z.array(z.string()),
  uncertainties: z.array(z.string()),
});

export type VerdictEngineResult = z.infer<typeof VerdictOutputSchema>;

export async function generateMultimodalVerdict(input: {
  caption: string;
  exif: ExifExtractionResult;
  forensics: ForensicAnalysisResult;
  duplicateMatches: number;
  vision: VisionAndOcrResult;
  nlp: CaptionNlpResult;
  evidence: EvidenceRetrievalOutput;
}): Promise<VerdictEngineResult> {
  const ai = getGeminiClient();

  const allowedSourceUrls = input.evidence.sources.map((s) => s.url);

  const prompt = `Perform a comprehensive multimodal fact-verification evaluation combining all collected signals.

1. USER CAPTION:
"${input.caption || '(No caption provided)'}"

2. IMAGE VISION & OCR FINDINGS:
- Scene Description: ${input.vision.description}
- Objects: ${input.vision.objects.join(', ') || 'None noted'}
- Landmarks: ${input.vision.landmarks.join(', ') || 'None identified'}
- OCR Visible Text: "${input.vision.ocrText || 'None'}" (Confidence: ${input.vision.ocrConfidence}%)
- Visual Observations: ${input.vision.visualObservations.join(' | ')}

3. EXIF METADATA & FORENSICS:
- Has EXIF: ${input.exif.hasExif}
- Camera: ${[input.exif.cameraMake, input.exif.cameraModel].filter(Boolean).join(' ') || 'Unavailable'}
- Captured Timestamp: ${input.exif.capturedAt ?? 'Unavailable'}
- GPS: ${input.exif.gpsSummary ?? 'Unavailable'}
- Software Tag: ${input.exif.software ?? 'Unavailable'}
- Duplicate/Near-Duplicate Hash Matches in DB: ${input.duplicateMatches}
- Forensic Notes: ${input.forensics.notes.join(' | ')}
(CRITICAL RULE: Never treat missing EXIF metadata as proof that an image is fake or manipulated.)

4. EXTRACTED CLAIMS FROM CAPTION:
${JSON.stringify(input.nlp.claims)}

5. EXTERNAL RETRIEVED EVIDENCE & GROUNDING SYNTHESIS:
Grounded Synthesis:
${input.evidence.groundedSynthesis || 'No external web synthesis retrieved.'}

Retrieved Sources (ONLY cite URLs from this exact list):
${JSON.stringify(
  input.evidence.sources.map((s) => ({
    title: s.title,
    url: s.url,
    category: s.sourceCategory,
    credibilityScore: s.credibilityScore,
    snippet: s.snippet,
  })),
)}

INSTRUCTIONS:
- Determine final verdict strictly from: "TRUE", "MISLEADING", "FALSE", or "INSUFFICIENT_EVIDENCE".
  - TRUE: Reliable evidence supports the main factual claim and visual context matches.
  - MISLEADING: Image or partial details may be genuine, but caption/context creates a false or deceptive impression (e.g., old photo presented as current, wrong location/event).
  - FALSE: Reliable evidence directly contradicts the main claim or visual/OCR evidence disproves it.
  - INSUFFICIENT_EVIDENCE: Missing caption, lack of reliable corroborating/contradicting evidence, or inconclusive context.
- Evaluate temporal_analysis, geographical_analysis, contextual_analysis, and visual_text_consistency explicitly.
- Score confidence_score (0-100) and breakdown scores based on evidence quality, source reliability, agreement, visual-text consistency, and metadata alignment. Explain in calibrationNote that this is an evidence-weighted heuristic index, not a statistical probability.
- Never invent source URLs or fabricate evidence. Only classify stances for URLs present in the Retrieved Sources list above.
- Clearly document limitations and uncertainties.`;

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction:
        'You are an impartial, explainable multimodal fact-verification engine. Base verdicts strictly on verified visual, metadata, textual, and retrieved evidence. Return valid JSON matching the schema.',
      input: prompt,
      generation_config: {
        thinking_level: 'medium',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            verdict: {
              type: 'string',
              enum: ['TRUE', 'MISLEADING', 'FALSE', 'INSUFFICIENT_EVIDENCE'],
            },
            confidence_score: { type: 'integer' },
            confidence_breakdown: {
              type: 'object',
              properties: {
                evidenceQuality: { type: 'integer' },
                sourceReliability: { type: 'integer' },
                evidenceAgreement: { type: 'integer' },
                visualTextConsistency: { type: 'integer' },
                metadataAlignment: { type: 'integer' },
                calibrationNote: { type: 'string' },
              },
              required: [
                'evidenceQuality',
                'sourceReliability',
                'evidenceAgreement',
                'visualTextConsistency',
                'metadataAlignment',
                'calibrationNote',
              ],
            },
            summary: { type: 'string' },
            temporal_analysis: { type: 'string' },
            geographical_analysis: { type: 'string' },
            contextual_analysis: { type: 'string' },
            visual_text_consistency: { type: 'string' },
            explanation: { type: 'string' },
            claim_statuses: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  claimText: { type: 'string' },
                  status: {
                    type: 'string',
                    enum: ['supported', 'misleading', 'contradicted', 'unverified'],
                  },
                },
                required: ['claimText', 'status'],
              },
            },
            source_stances: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  url: { type: 'string' },
                  stance: { type: 'string', enum: ['supporting', 'contradicting', 'neutral'] },
                  relevanceScore: { type: 'integer' },
                },
                required: ['url', 'stance', 'relevanceScore'],
              },
            },
            supporting_evidence: { type: 'array', items: { type: 'string' } },
            contradicting_evidence: { type: 'array', items: { type: 'string' } },
            limitations: { type: 'array', items: { type: 'string' } },
            uncertainties: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'verdict',
            'confidence_score',
            'confidence_breakdown',
            'summary',
            'temporal_analysis',
            'geographical_analysis',
            'contextual_analysis',
            'visual_text_consistency',
            'explanation',
            'claim_statuses',
            'source_stances',
            'supporting_evidence',
            'contradicting_evidence',
            'limitations',
            'uncertainties',
          ],
        },
      },
    }),
  );

  const rawParsed = parseStrictJson<unknown>(interaction.output_text, 'multimodal verdict');
  const validated = VerdictOutputSchema.parse(rawParsed);

  // Filter source_stances strictly to retrieved URLs (zero fabricated URLs)
  const allowedSet = new Set(allowedSourceUrls);
  validated.source_stances = validated.source_stances.filter((s) => allowedSet.has(s.url));

  // Ensure calibration disclaimer is always present
  if (!validated.confidence_breakdown.calibrationNote.toLowerCase().includes('heuristic')) {
    validated.confidence_breakdown.calibrationNote =
      'Evidence-weighted heuristic confidence index (0–100), not a statistically calibrated probability.';
  }

  return validated;
}
