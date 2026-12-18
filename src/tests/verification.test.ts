import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { extractImageExif } from '../services/exifAnalysis.ts';
import {
  analyzeImageForensics,
  computeDifferenceHash,
  hammingDistanceHex,
} from '../services/imageForensics.ts';
import { runLocalNlpPreprocessing } from '../services/captionAnalysis.ts';
import {
  classifySourceDomain,
  computeSourceCredibilityScore,
  isSafePublicHttpUrl,
} from '../services/evidenceRetrieval.ts';
import { VerdictOutputSchema } from '../services/verdictEngine.ts';
import { generateVerificationPdfBuffer } from '../services/reportGenerator.ts';

describe('Module 2: EXIF Extraction & Image Forensics', () => {
  it('handles images without EXIF metadata neutrally and extracts dimensions', async () => {
    const pngBuffer = await sharp({
      create: {
        width: 320,
        height: 240,
        channels: 3,
        background: { r: 24, g: 58, b: 138 },
      },
    })
      .png()
      .toBuffer();

    const exif = await extractImageExif(pngBuffer);
    expect(exif.width).toBe(320);
    expect(exif.height).toBe(240);
    expect(exif.format).toBe('png');
    expect(exif.hasExif).toBe(false);
    expect(exif.notes.join(' ').toLowerCase()).toContain('never proves an image is fake');

    const forensics = await analyzeImageForensics(pngBuffer, exif);
    expect(forensics.sha256Hash).toHaveLength(64);
    expect(forensics.perceptualHash).toHaveLength(16);
    expect(forensics.forensicScore).toBeGreaterThanOrEqual(15);
    expect(forensics.forensicScore).toBeLessThanOrEqual(95);
  });

  it('computes identical dHash for identical images and rejects corrupted buffers', async () => {
    const jpgA = await sharp({
      create: {
        width: 120,
        height: 120,
        channels: 3,
        background: { r: 200, g: 40, b: 40 },
      },
    })
      .jpeg()
      .toBuffer();

    const hashA = await computeDifferenceHash(jpgA);
    const hashB = await computeDifferenceHash(jpgA);
    expect(hammingDistanceHex(hashA, hashB)).toBe(0);

    await expect(extractImageExif(Buffer.from('not-an-image'))).rejects.toThrow();
  });
});

describe('Module 3: Local NLP Preprocessing & Evidence Credibility', () => {
  it('handles empty captions gracefully', () => {
    const result = runLocalNlpPreprocessing('   ');
    expect(result.cleanedText).toBe('');
    expect(result.sentences).toHaveLength(0);
    expect(result.tokenCount).toBe(0);
  });

  it('extracts entities, dates, numbers, and keywords from factual captions', () => {
    const result = runLocalNlpPreprocessing(
      'On March 14, 2024, Mayor Jane Doe opened the 50 million dollar bridge in Seattle.',
    );
    expect(result.sentences.length).toBeGreaterThan(0);
    expect(result.localEntities.dates).toContain('March 14, 2024');
    expect(result.keywords.length).toBeGreaterThan(0);
  });

  it('classifies authoritative domains and blocks unsafe internal SSRF URLs', () => {
    expect(classifySourceDomain('nasa.gov')).toBe('government');
    expect(classifySourceDomain('snopes.com')).toBe('fact_checker');
    expect(classifySourceDomain('nature.com')).toBe('academic');
    expect(classifySourceDomain('reuters.com')).toBe('news');

    const govScore = computeSourceCredibilityScore('https://nasa.gov/report', 'government', '2025-01-01', 2);
    const otherScore = computeSourceCredibilityScore('http://example.com/post', 'other', null, 1);
    expect(govScore).toBeGreaterThan(otherScore);

    expect(isSafePublicHttpUrl('https://reuters.com/world')).toBe(true);
    expect(isSafePublicHttpUrl('http://127.0.0.1:3000/api')).toBe(false);
    expect(isSafePublicHttpUrl('http://169.254.169.254/latest')).toBe(false);
    expect(isSafePublicHttpUrl('javascript:alert(1)')).toBe(false);
  });
});

describe('Module 4 & 5: Verdict Schema Validation & PDF Report Generation', () => {
  it('validates structured verdict payloads strictly with Zod', () => {
    const sample = {
      verdict: 'MISLEADING',
      confidence_score: 78,
      confidence_breakdown: {
        evidenceQuality: 80,
        sourceReliability: 85,
        evidenceAgreement: 74,
        visualTextConsistency: 60,
        metadataAlignment: 75,
        calibrationNote: 'Evidence-weighted heuristic index, not a calibrated statistical probability.',
      },
      summary: 'Photo is genuine from 2018, not 2025 as claimed.',
      temporal_analysis: 'Archival news matches confirm 2018 origin.',
      geographical_analysis: 'Location matches coastal region.',
      contextual_analysis: 'Repurposed out of original timeframe.',
      visual_text_consistency: 'Visual scene contradicts recent date claim.',
      explanation: 'Authoritative sources document the photo in 2018.',
      claim_statuses: [{ claimText: 'Photo taken yesterday', status: 'contradicted' }],
      source_stances: [{ url: 'https://reuters.com/example', stance: 'contradicting', relevanceScore: 90 }],
      supporting_evidence: [],
      contradicting_evidence: ['Reuters archive confirms 2018 publication.'],
      limitations: ['EXIF metadata stripped prior to upload.'],
      uncertainties: ['Exact camera model unknown.'],
    };

    const parsed = VerdictOutputSchema.parse(sample);
    expect(parsed.verdict).toBe('MISLEADING');
    expect(parsed.confidence_score).toBe(78);
  });

  it('generates a valid downloadable PDF binary buffer', async () => {
    const pdf = await generateVerificationPdfBuffer({
      id: 42,
      createdAt: new Date('2026-01-15T12:00:00Z'),
      imagePath: 'nonexistent-test.jpg',
      originalFilename: 'test.jpg',
      caption: 'Sample factual claim for PDF test.',
      verdict: 'TRUE',
      confidenceScore: 88,
      calibrationNote: 'Heuristic confidence index.',
      summary: 'Corroborated by official sources.',
      explanation: 'All visual and textual markers align.',
      temporalAnalysis: 'Dates match.',
      geographicalAnalysis: 'Location matches.',
      contextualAnalysis: 'Context matches.',
      exif: {
        hasExif: false,
        width: 800,
        height: 600,
        format: 'jpeg',
        cameraMake: null,
        cameraModel: null,
        capturedAt: null,
        gpsSummary: 'None',
        software: null,
      },
      visionSummary: 'City skyline at dusk.',
      ocrText: '',
      claims: [{ claimText: 'Skyline shown at dusk.', category: 'Geographical', claimStatus: 'supported' }],
      sources: [
        {
          title: 'Official Municipal Portal',
          url: 'https://example.gov/skyline',
          sourceCategory: 'government',
          stance: 'supporting',
          credibilityScore: 91,
        },
      ],
      limitations: ['No EXIF header embedded.'],
    });

    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(500);
  });
});
