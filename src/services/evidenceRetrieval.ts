import { getGeminiClient, withRetry } from '../lib/gemini.ts';

export type SourceCategory = 'government' | 'fact_checker' | 'academic' | 'news' | 'other';

export interface RetrievedEvidenceItem {
  title: string;
  url: string;
  domain: string;
  sourceCategory: SourceCategory;
  publishedAt: string | null;
  snippet: string;
  credibilityScore: number;
  relevanceScore: number;
  retrievalMethod: 'google_search_grounding' | 'google_fact_check' | 'programmable_search';
}

export interface EvidenceRetrievalOutput {
  sources: RetrievedEvidenceItem[];
  groundedSynthesis: string;
  integrationsUsed: {
    geminiSearchGrounding: boolean;
    googleFactCheckApi: boolean;
    programmableSearchApi: boolean;
    reverseImageSearchApi: boolean;
  };
  reverseImageFallback: {
    available: boolean;
    note: string;
    manualLinks: Array<{ label: string; url: string }>;
  };
  warnings: string[];
}

const FACT_CHECK_DOMAINS = [
  'snopes.com',
  'factcheck.org',
  'politifact.com',
  'fullfact.org',
  'altnews.in',
  'boomlive.in',
  'checkyourfact.com',
  'leadstories.com',
  'factcheck.afp.com',
  'poynter.org',
];

const NEWS_DOMAINS = [
  'reuters.com',
  'apnews.com',
  'bbc.com',
  'bbc.co.uk',
  'nytimes.com',
  'washingtonpost.com',
  'theguardian.com',
  'npr.org',
  'aljazeera.com',
  'bloomberg.com',
  'wsj.com',
  'pbs.org',
  'dw.com',
  'france24.com',
  'abcnews.go.com',
  'nbcnews.com',
  'cbsnews.com',
  'cnn.com',
];

const ACADEMIC_DOMAINS = [
  'nature.com',
  'science.org',
  'arxiv.org',
  'pubmed.ncbi.nlm.nih.gov',
  'ncbi.nlm.nih.gov',
  'scholar.google.com',
  'ieee.org',
  'springer.com',
  'sciencedirect.com',
  'thelancet.com',
  'nejm.org',
];

const GOVERNMENT_INTL_DOMAINS = [
  'who.int',
  'un.org',
  'nasa.gov',
  'noaa.gov',
  'cdc.gov',
  'usgs.gov',
  'europa.eu',
  'nih.gov',
];

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return 'unknown';
  }
}

export function classifySourceDomain(domain: string): SourceCategory {
  if (
    domain.endsWith('.gov') ||
    domain.endsWith('.gov.uk') ||
    domain.endsWith('.gov.in') ||
    domain.endsWith('.mil') ||
    GOVERNMENT_INTL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))
  ) {
    return 'government';
  }
  if (FACT_CHECK_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) {
    return 'fact_checker';
  }
  if (
    domain.endsWith('.edu') ||
    domain.endsWith('.ac.uk') ||
    ACADEMIC_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))
  ) {
    return 'academic';
  }
  if (NEWS_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) {
    return 'news';
  }
  return 'other';
}

export function computeSourceCredibilityScore(
  url: string,
  category: SourceCategory,
  publishedAt: string | null,
  corroborationCount: number,
): number {
  let score = 45;
  switch (category) {
    case 'government':
      score = 88;
      break;
    case 'fact_checker':
      score = 86;
      break;
    case 'academic':
      score = 85;
      break;
    case 'news':
      score = 76;
      break;
    case 'other':
      score = 48;
      break;
  }
  if (url.startsWith('https://')) score += 3;
  if (publishedAt) score += 3;
  if (corroborationCount > 1) score += Math.min(6, corroborationCount * 2);
  return Math.max(20, Math.min(98, score));
}

async function queryGoogleFactCheckApi(query: string): Promise<RetrievedEvidenceItem[]> {
  const apiKey = process.env['GOOGLE_FACT_CHECK_API_KEY']?.trim();
  if (!apiKey || !query.trim()) return [];

  const endpoint = new URL('https://factchecktools.googleapis.com/v1alpha1/claims:search');
  endpoint.searchParams.set('query', query.slice(0, 200));
  endpoint.searchParams.set('pageSize', '5');
  endpoint.searchParams.set('key', apiKey);

  const response = await fetch(endpoint.toString(), { signal: AbortSignal.timeout(8000) });
  if (!response.ok) {
    throw new Error(`Fact Check API returned HTTP ${response.status}`);
  }
  const data = (await response.json()) as {
    claims?: Array<{
      text?: string;
      claimReview?: Array<{
        publisher?: { name?: string; site?: string };
        url?: string;
        title?: string;
        reviewDate?: string;
        textualRating?: string;
      }>;
    }>;
  };

  const items: RetrievedEvidenceItem[] = [];
  for (const claim of data.claims ?? []) {
    for (const review of claim.claimReview ?? []) {
      if (!review.url || !isSafePublicHttpUrl(review.url)) continue;
      const domain = extractDomain(review.url);
      const category = classifySourceDomain(domain);
      items.push({
        title: review.title || `Fact Check: ${review.publisher?.name ?? domain}`,
        url: review.url,
        domain,
        sourceCategory: category === 'other' ? 'fact_checker' : category,
        publishedAt: review.reviewDate ?? null,
        snippet: `Rating: ${review.textualRating ?? 'Reviewed'} — ${claim.text ?? ''}`.trim(),
        credibilityScore: computeSourceCredibilityScore(
          review.url,
          category === 'other' ? 'fact_checker' : category,
          review.reviewDate ?? null,
          1,
        ),
        relevanceScore: 88,
        retrievalMethod: 'google_fact_check',
      });
    }
  }
  return items;
}

async function queryProgrammableSearchApi(query: string): Promise<RetrievedEvidenceItem[]> {
  const apiKey = process.env['SEARCH_API_KEY']?.trim();
  const cx = process.env['SEARCH_ENGINE_ID']?.trim();
  if (!apiKey || !cx || !query.trim()) return [];

  const endpoint = new URL('https://www.googleapis.com/customsearch/v1');
  endpoint.searchParams.set('key', apiKey);
  endpoint.searchParams.set('cx', cx);
  endpoint.searchParams.set('q', query.slice(0, 200));
  endpoint.searchParams.set('num', '5');

  const response = await fetch(endpoint.toString(), { signal: AbortSignal.timeout(8000) });
  if (!response.ok) {
    throw new Error(`Programmable Search API returned HTTP ${response.status}`);
  }
  const data = (await response.json()) as {
    items?: Array<{
      title?: string;
      link?: string;
      snippet?: string;
    }>;
  };

  const results: RetrievedEvidenceItem[] = [];
  for (const item of data.items ?? []) {
    if (!item.link || !isSafePublicHttpUrl(item.link)) continue;
    const domain = extractDomain(item.link);
    const category = classifySourceDomain(domain);
    results.push({
      title: item.title || domain,
      url: item.link,
      domain,
      sourceCategory: category,
      publishedAt: null,
      snippet: item.snippet || '',
      credibilityScore: computeSourceCredibilityScore(item.link, category, null, 1),
      relevanceScore: 78,
      retrievalMethod: 'programmable_search',
    });
  }
  return results;
}

export async function retrieveExternalEvidence(params: {
  caption: string;
  visionSummary: string;
  ocrText: string;
  searchQueries: string[];
}): Promise<EvidenceRetrievalOutput> {
  const warnings: string[] = [];
  const allSources: RetrievedEvidenceItem[] = [];
  let groundedSynthesis = '';
  let geminiSearchGrounding = false;
  let googleFactCheckApi = false;
  let programmableSearchApi = false;

  const primaryQuery =
    params.searchQueries[0] ||
    params.caption.slice(0, 160) ||
    params.visionSummary.slice(0, 160);

  // 1. Primary Retrieval: Gemini Google Search Grounding
  try {
    const ai = getGeminiClient();
    const searchPrompt = `Fact-check and retrieve authoritative external context for the following claim and visual description.
Caption / Claim: "${params.caption || 'No caption provided'}"
Visual Description: "${params.visionSummary}"
Visible OCR Text: "${params.ocrText || 'None'}"
Search Focus Queries: ${params.searchQueries.join(' | ')}

Prioritize official government sources, recognized fact-checking organizations, academic research, and established news outlets. Summarize what verified sources report about the event, date, location, or image origin, and note any contradictions or lack of evidence.`;

    const interaction = await withRetry(() =>
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: searchPrompt,
        tools: [{ type: 'google_search' }],
        store: false,
      }),
    );

    groundedSynthesis = interaction.output_text?.trim() || '';
    geminiSearchGrounding = true;

    const seenUrls = new Set<string>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && isSafePublicHttpUrl(ann.url)) {
                if (seenUrls.has(ann.url)) continue;
                seenUrls.add(ann.url);
                const domain = extractDomain(ann.url);
                const category = classifySourceDomain(domain);
                allSources.push({
                  title: ann.title || domain,
                  url: ann.url,
                  domain,
                  sourceCategory: category,
                  publishedAt: null,
                  snippet: 'Cited during Google Search grounding verification.',
                  credibilityScore: computeSourceCredibilityScore(ann.url, category, null, 1),
                  relevanceScore: 84,
                  retrievalMethod: 'google_search_grounding',
                });
              }
            }
          }
        }
      }
    }
  } catch (err) {
    warnings.push(
      `Google Search grounding encountered an issue: ${err instanceof Error ? err.message : 'Unknown error'}`,
    );
  }

  // 2. Optional: Google Fact Check Tools API
  if (process.env['GOOGLE_FACT_CHECK_API_KEY']?.trim() && primaryQuery) {
    try {
      const fcItems = await queryGoogleFactCheckApi(primaryQuery);
      googleFactCheckApi = true;
      allSources.push(...fcItems);
    } catch (err) {
      warnings.push(
        `Google Fact Check API unavailable: ${err instanceof Error ? err.message : 'Request failed'}`,
      );
    }
  }

  // 3. Optional: Google Programmable Search API
  if (
    process.env['SEARCH_API_KEY']?.trim() &&
    process.env['SEARCH_ENGINE_ID']?.trim() &&
    primaryQuery
  ) {
    try {
      const psItems = await queryProgrammableSearchApi(primaryQuery);
      programmableSearchApi = true;
      allSources.push(...psItems);
    } catch (err) {
      warnings.push(
        `Google Programmable Search API unavailable: ${err instanceof Error ? err.message : 'Request failed'}`,
      );
    }
  }

  // Deduplicate by URL and boost credibility slightly for multi-source corroboration
  const dedupedMap = new Map<string, RetrievedEvidenceItem>();
  for (const src of allSources) {
    if (!dedupedMap.has(src.url)) {
      dedupedMap.set(src.url, src);
    }
  }
  const deduped = Array.from(dedupedMap.values());
  const corroborationCount = deduped.length;
  const finalSources = deduped
    .map((s) => ({
      ...s,
      credibilityScore: computeSourceCredibilityScore(
        s.url,
        s.sourceCategory,
        s.publishedAt,
        corroborationCount,
      ),
    }))
    .sort((a, b) => b.credibilityScore - a.credibilityScore);

  return {
    sources: finalSources,
    groundedSynthesis,
    integrationsUsed: {
      geminiSearchGrounding,
      googleFactCheckApi,
      programmableSearchApi,
      reverseImageSearchApi: false,
    },
    reverseImageFallback: {
      available: false,
      note:
        'Automated reverse-image-search API is not configured. Use the manual reverse-image tools below to inspect prior online appearances of this image.',
      manualLinks: [
        { label: 'Google Lens (Manual Upload)', url: 'https://lens.google.com/' },
        { label: 'TinEye Reverse Search', url: 'https://tineye.com/' },
      ],
    },
    warnings,
  };
}
