import { getGeminiClient, parseStrictJson, withRetry } from '../lib/gemini.ts';

export interface VisionAndOcrResult {
  description: string;
  objects: string[];
  buildings: string[];
  vehicles: string[];
  naturalEnvironments: string[];
  landmarks: string[];
  sceneContext: string;
  ocrText: string;
  ocrConfidence: number;
  ocrRegions: Array<{
    text: string;
    region: string;
    confidence: number;
  }>;
  visualObservations: string[];
}

export async function analyzeImageVisionAndOcr(
  imageBuffer: Buffer,
  mimeType: string,
): Promise<VisionAndOcrResult> {
  const ai = getGeminiClient();
  const base64Data = imageBuffer.toString('base64');

  const prompt = `Analyze this uploaded image objectively as a forensic visual and OCR analyst.
Rules:
1. Report only what is directly visible in the image. Separate concrete observations from assumptions.
2. Identify visible objects, buildings/architecture, vehicles, natural environments, recognizable landmarks (only if genuinely identifiable), and overall scene context.
3. Extract ALL visible text in the image (OCR) including signs, banners, UI screenshots, timestamps, watermarks, or captions burned into the image. Estimate OCR confidence (0-100) and specify where each text region appears.
4. If no text is visible, return ocrText as "" and ocrRegions as [].
5. Do not fabricate landmark names or locations if uncertain.`;

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction:
        'You are a rigorous computer vision and OCR analysis engine. Be strictly factual, avoid speculation, and return valid JSON matching the requested schema.',
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: base64Data,
        },
        {
          type: 'text',
          text: prompt,
        },
      ],
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            description: { type: 'string' },
            objects: { type: 'array', items: { type: 'string' } },
            buildings: { type: 'array', items: { type: 'string' } },
            vehicles: { type: 'array', items: { type: 'string' } },
            naturalEnvironments: { type: 'array', items: { type: 'string' } },
            landmarks: { type: 'array', items: { type: 'string' } },
            sceneContext: { type: 'string' },
            ocrText: { type: 'string' },
            ocrConfidence: { type: 'integer' },
            ocrRegions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  text: { type: 'string' },
                  region: { type: 'string' },
                  confidence: { type: 'integer' },
                },
                required: ['text', 'region', 'confidence'],
              },
            },
            visualObservations: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'description',
            'objects',
            'buildings',
            'vehicles',
            'naturalEnvironments',
            'landmarks',
            'sceneContext',
            'ocrText',
            'ocrConfidence',
            'ocrRegions',
            'visualObservations',
          ],
        },
      },
    }),
  );

  return parseStrictJson<VisionAndOcrResult>(
    interaction.output_text,
    'vision and OCR analysis',
  );
}
