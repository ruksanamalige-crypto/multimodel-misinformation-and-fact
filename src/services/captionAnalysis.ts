import nlp from 'compromise';
import { getGeminiClient, isGeminiConfigured, parseStrictJson, withRetry } from '../lib/gemini.ts';

export type ClaimCategory =
  | 'Political'
  | 'Historical'
  | 'Geographical'
  | 'Scientific'
  | 'Social'
  | 'News-related'
  | 'Other';

export interface ExtractedClaimItem {
  claimText: string;
  isFactual: boolean;
  category: ClaimCategory;
  entities: {
    people: string[];
    places: string[];
    organizations: string[];
    dates: string[];
    numbers: string[];
    events: string[];
  };
  keywords: string[];
  temporalMarkers: string[];
  locationMarkers: string[];
}

export interface CaptionNlpResult {
  cleanedText: string;
  sentenceCount: number;
  sentences: string[];
  tokenCount: number;
  localEntities: {
    people: string[];
    places: string[];
    organizations: string[];
    dates: string[];
    numbers: string[];
  };
  keywords: string[];
  claims: ExtractedClaimItem[];
  opinionStatements: string[];
  searchQueries: string[];
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'this', 'that', 'these', 'those', 'it', 'its', 'as', 'into', 'over', 'after', 'before',
  'during', 'about', 'showing', 'shows', 'photo', 'image', 'picture', 'video',
]);

export function runLocalNlpPreprocessing(rawCaption: string) {
  const cleanedText = rawCaption.replace(/\s+/g, ' ').trim();
  if (!cleanedText) {
    return {
      cleanedText: '',
      sentences: [] as string[],
      tokenCount: 0,
      localEntities: {
        people: [] as string[],
        places: [] as string[],
        organizations: [] as string[],
        dates: [] as string[],
        numbers: [] as string[],
      },
      keywords: [] as string[],
    };
  }

  const doc = nlp(cleanedText);
  const sentences = doc.sentences().out('array') as string[];
  const terms = doc.terms().out('array') as string[];
  const people = Array.from(new Set(doc.people().out('array') as string[])).slice(0, 12);
  const places = Array.from(new Set(doc.places().out('array') as string[])).slice(0, 12);
  const organizations = Array.from(new Set(doc.organizations().out('array') as string[])).slice(0, 12);
  const numbers = Array.from(new Set(doc.numbers().out('array') as string[])).slice(0, 12);

  // Extract year/date patterns reliably via regex + compromise nouns
  const dateMatches =
    cleanedText.match(
      /\b(?:\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4}|(?:19|20)\d{2}|\d{4}-\d{2}-\d{2}|yesterday|today|last week|last month|last year)\b/gi,
    ) ?? [];
  const dates = Array.from(new Set(dateMatches.map((d) => d.trim()))).slice(0, 12);

  const nounTerms = (doc.nouns().out('array') as string[])
    .flatMap((n) => n.toLowerCase().split(/[^a-z0-9-]+/))
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  const keywords = Array.from(new Set(nounTerms)).slice(0, 12);

  return {
    cleanedText,
    sentences,
    tokenCount: terms.length,
    localEntities: {
      people,
      places,
      organizations,
      dates,
      numbers,
    },
    keywords,
  };
}

export async function analyzeCaptionAndExtractClaims(
  rawCaption: string,
  sourceType = 'caption',
): Promise<CaptionNlpResult> {
  const local = runLocalNlpPreprocessing(rawCaption);

  if (!local.cleanedText) {
    return {
      cleanedText: '',
      sentenceCount: 0,
      sentences: [],
      tokenCount: 0,
      localEntities: local.localEntities,
      keywords: [],
      claims: [],
      opinionStatements: [],
      searchQueries: [],
    };
  }

  if (!isGeminiConfigured()) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to extract and verify claims.',
    );
  }

  const ai = getGeminiClient();
  const prompt = `Analyze the following user-provided ${sourceType} for fact-checking.
Caption: "${local.cleanedText}"
Local NLP pre-extracted entities: ${JSON.stringify(local.localEntities)}

Tasks:
1. Extract distinct factual claims that can be independently verified or refuted.
2. Separate factual claims from subjective opinions or emotional commentary (list opinions in opinionStatements).
3. Classify each factual claim into exactly one category: "Political", "Historical", "Geographical", "Scientific", "Social", "News-related", or "Other".
4. Extract people, places, organizations, dates, numbers, events, temporalMarkers, locationMarkers, and keywords for each claim.
5. Propose 2 to 4 concise, neutral web search queries to verify the factual claims and visual context.
Do not invent facts not present in the caption.`;

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: 'gemini-4-hydrogen',
      system_instruction:
        'You are an NLP claim-extraction analyst. Separate verifiable factual claims from opinions and output strict JSON.',
      input: prompt,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            claims: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  claimText: { type: 'string' },
                  isFactual: { type: 'boolean' },
                  category: {
                    type: 'string',
                    enum: [
                      'Political',
                      'Historical',
                      'Geographical',
                      'Scientific',
                      'Social',
                      'News-related',
                      'Other',
                    ],
                  },
                  entities: {
                    type: 'object',
                    properties: {
                      people: { type: 'array', items: { type: 'string' } },
                      places: { type: 'array', items: { type: 'string' } },
                      organizations: { type: 'array', items: { type: 'string' } },
                      dates: { type: 'array', items: { type: 'string' } },
                      numbers: { type: 'array', items: { type: 'string' } },
                      events: { type: 'array', items: { type: 'string' } },
                    },
                    required: ['people', 'places', 'organizations', 'dates', 'numbers', 'events'],
                  },
                  keywords: { type: 'array', items: { type: 'string' } },
                  temporalMarkers: { type: 'array', items: { type: 'string' } },
                  locationMarkers: { type: 'array', items: { type: 'string' } },
                },
                required: [
                  'claimText',
                  'isFactual',
                  'category',
                  'entities',
                  'keywords',
                  'temporalMarkers',
                  'locationMarkers',
                ],
              },
            },
            opinionStatements: { type: 'array', items: { type: 'string' } },
            searchQueries: { type: 'array', items: { type: 'string' } },
          },
          required: ['claims', 'opinionStatements', 'searchQueries'],
        },
      },
    }),
  );

  const parsed = parseStrictJson<{
    claims: ExtractedClaimItem[];
    opinionStatements: string[];
    searchQueries: string[];
  }>(interaction.output_text, 'caption claim extraction');

  return {
    cleanedText: local.cleanedText,
    sentenceCount: local.sentences.length,
    sentences: local.sentences,
    tokenCount: local.tokenCount,
    localEntities: local.localEntities,
    keywords: local.keywords,
    claims: parsed.claims,
    opinionStatements: parsed.opinionStatements,
    searchQueries: parsed.searchQueries.slice(0, 4),
  };
}
