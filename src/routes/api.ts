import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import sharp from 'sharp';
import { and, desc, eq, lt } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  analysisHistory,
  evidenceSources,
  extractedClaims,
  imageMetadata,
  verificationRecords,
  verificationVerdicts,
} from '../db/schema.ts';
import { getOrCreateUser } from '../db/users.ts';
import { isGeminiConfigured } from '../lib/gemini.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { analyzeCaptionAndExtractClaims } from '../services/captionAnalysis.ts';
import { retrieveExternalEvidence } from '../services/evidenceRetrieval.ts';
import { extractImageExif } from '../services/exifAnalysis.ts';
import { analyzeImageForensics, hammingDistanceHex } from '../services/imageForensics.ts';
import { generateVerificationPdfBuffer } from '../services/reportGenerator.ts';
import { generateMultimodalVerdict } from '../services/verdictEngine.ts';
import { analyzeImageVisionAndOcr } from '../services/visionAndOcrService.ts';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_FORMATS = new Set(['jpeg', 'jpg', 'png', 'webp']);
const RETENTION_DAYS = 30;

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
});

const CaptionAnalyzeSchema = z.object({
  caption: z.string().trim().min(1, 'Caption cannot be empty').max(4000),
  sourceType: z.enum(['caption', 'social_post', 'headline', 'statement']).optional().default('caption'),
  verificationId: z.number().int().positive().optional(),
});

const VerifyExistingSchema = z.object({
  verificationId: z.coerce.number().int().positive(),
  caption: z.string().max(4000).optional().default(''),
  sourceType: z.enum(['caption', 'social_post', 'headline', 'statement']).optional().default('caption'),
});

function resolveConfinedUploadPath(filename: string): string {
  const safeBase = path.basename(filename);
  const resolved = path.resolve(UPLOADS_DIR, safeBase);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

async function validateAndSaveImageBuffer(buffer: Buffer, originalName: string) {
  let meta;
  try {
    meta = await sharp(buffer).metadata();
  } catch {
    throw new Error('Corrupted or unreadable image file. Please upload a valid JPEG, PNG, or WebP image.');
  }

  const format = (meta.format ?? '').toLowerCase();
  if (!ALLOWED_FORMATS.has(format)) {
    throw new Error(
      `Unsupported image format "${format || 'unknown'}". Allowed formats: JPEG, JPG, PNG, WebP.`,
    );
  }

  const ext = format === 'jpeg' ? 'jpg' : format;
  const mimeType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  const storedFilename = `${crypto.randomUUID()}.${ext}`;
  const targetPath = resolveConfinedUploadPath(storedFilename);
  await fs.promises.writeFile(targetPath, buffer);

  return {
    storedFilename,
    targetPath,
    mimeType,
    format: ext,
    originalFilename: path.basename(originalName || `upload.${ext}`).slice(0, 180),
    fileSizeBytes: buffer.length,
  };
}

async function cleanupExpiredRecords(): Promise<void> {
  try {
    const now = new Date();
    const expired = await db
      .select({ id: verificationRecords.id, imagePath: verificationRecords.imagePath })
      .from(verificationRecords)
      .where(lt(verificationRecords.expiresAt, now))
      .limit(20);

    for (const row of expired) {
      try {
        const filePath = resolveConfinedUploadPath(row.imagePath);
        if (fs.existsSync(filePath)) {
          await fs.promises.unlink(filePath);
        }
      } catch {
        // Ignore cleanup errors for already-removed files
      }
      await db.delete(verificationRecords).where(eq(verificationRecords.id, row.id));
    }
  } catch {
    // Non-fatal background retention check
  }
}

async function countNearDuplicateHashes(userId: number, perceptualHash: string, excludeId?: number): Promise<number> {
  const existing = await db
    .select({ id: verificationRecords.id, perceptualHash: verificationRecords.perceptualHash })
    .from(verificationRecords)
    .where(eq(verificationRecords.userId, userId));

  let matches = 0;
  for (const row of existing) {
    if (excludeId && row.id === excludeId) continue;
    if (hammingDistanceHex(perceptualHash, row.perceptualHash) <= 6) {
      matches++;
    }
  }
  return matches;
}

const verifyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded for verification requests. Please wait a moment and try again.' },
});

const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});

export function createApiRouter() {
  const router = express.Router();
  router.use(generalApiLimiter);

  // 1. Health Check (non-authenticated, safe status)
  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'VeritasLens Multimodal Fact Verification API',
      timestamp: new Date().toISOString(),
      integrations: {
        geminiConfigured: isGeminiConfigured(),
        factCheckApiConfigured: Boolean(process.env['GOOGLE_FACT_CHECK_API_KEY']?.trim()),
        programmableSearchConfigured: Boolean(
          process.env['SEARCH_API_KEY']?.trim() && process.env['SEARCH_ENGINE_ID']?.trim(),
        ),
        reverseImageSearchApiConfigured: false,
      },
    });
  });

  // 2. OpenAPI Documentation JSON
  router.get('/docs/openapi.json', (_req, res) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'VeritasLens Multimodal Fact Verification API',
        version: '1.0.0',
        description:
          'REST API for multimodal misinformation detection combining EXIF forensics, perceptual hashing, Gemini Vision & OCR, NLP claim extraction, web evidence grounding, Cloud SQL PostgreSQL persistence, and PDF report generation.',
      },
      paths: {
        '/api/health': { get: { summary: 'System health and integration readiness check' } },
        '/api/upload': { post: { summary: 'Upload and validate an image, extract EXIF, and store record' } },
        '/api/analyze-image': { post: { summary: 'Run EXIF, image forensics, computer vision, and OCR' } },
        '/api/analyze-caption': { post: { summary: 'Run NLP tokenization, NER, and factual claim extraction' } },
        '/api/verify': { post: { summary: 'Execute full multimodal fact-verification pipeline' } },
        '/api/results/{id}': {
          get: { summary: 'Fetch complete explainable verification result by ID' },
          delete: { summary: 'Delete a verification record and its uploaded file' },
        },
        '/api/results/{id}/pdf': { get: { summary: 'Download verification report as a PDF document' } },
        '/api/history': { get: { summary: 'List user verification history with filtering' } },
        '/api/dashboard': { get: { summary: 'Fetch real PostgreSQL verdict statistics and recent activity' } },
      },
    });
  });

  // 3. Upload Image (POST /api/upload)
  router.post(
    '/upload',
    requireAuth,
    upload.single('image'),
    async (req: AuthRequest, res) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Please select an image file (JPEG, PNG, or WebP, max 10 MB).' });
          return;
        }

        const dbUser = await getOrCreateUser(
          req.user!.uid,
          req.user!.email ?? 'unknown@user',
          req.user!.name ?? null,
        );

        const saved = await validateAndSaveImageBuffer(req.file.buffer, req.file.originalname);
        const exif = await extractImageExif(req.file.buffer);
        const forensics = await analyzeImageForensics(req.file.buffer, exif);
        const duplicateMatches = await countNearDuplicateHashes(dbUser.id, forensics.perceptualHash);

        const expiresAt = new Date(Date.now() + RETENTION_DAYS * 24 * 60 * 60 * 1000);
        const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 4000) : '';

        const [record] = await db
          .insert(verificationRecords)
          .values({
            userId: dbUser.id,
            imagePath: saved.storedFilename,
            originalFilename: saved.originalFilename,
            mimeType: saved.mimeType,
            fileSizeBytes: saved.fileSizeBytes,
            sha256Hash: forensics.sha256Hash,
            perceptualHash: forensics.perceptualHash,
            caption,
            sourceType: 'caption',
            status: 'uploaded',
            expiresAt,
          })
          .returning();

        await db.insert(imageMetadata).values({
          verificationId: record.id,
          width: exif.width,
          height: exif.height,
          format: exif.format,
          hasExif: exif.hasExif,
          cameraMake: exif.cameraMake,
          cameraModel: exif.cameraModel,
          software: exif.software,
          capturedAt: exif.capturedAt,
          orientation: exif.orientation,
          gpsLatitude: exif.gpsLatitude,
          gpsLongitude: exif.gpsLongitude,
          gpsSummary: exif.gpsSummary,
          forensicScore: forensics.forensicScore,
          forensicNotesJson: forensics.notes,
          duplicateCount: duplicateMatches,
          rawExifJson: exif.rawExif,
        });

        await db.insert(analysisHistory).values({
          verificationId: record.id,
          userId: dbUser.id,
          action: 'uploaded',
          details: `Uploaded ${saved.originalFilename} (${exif.width}x${exif.height}, ${saved.format.toUpperCase()})`,
        });

        void cleanupExpiredRecords();

        res.status(201).json({
          verificationId: record.id,
          filename: record.originalFilename,
          mimeType: record.mimeType,
          fileSizeBytes: record.fileSizeBytes,
          sha256Hash: record.sha256Hash,
          perceptualHash: record.perceptualHash,
          duplicateMatches,
          exif,
          forensics,
        });
      } catch (error) {
        console.error('Upload error:', error);
        const msg = error instanceof Error ? error.message : 'Failed to upload image';
        const status = msg.includes('Unsupported') || msg.includes('Corrupted') ? 400 : 500;
        res.status(status).json({ error: msg });
      }
    },
  );

  // 4. Analyze Image Standalone or By ID (POST /api/analyze-image)
  router.post(
    '/analyze-image',
    requireAuth,
    verifyLimiter,
    upload.single('image'),
    async (req: AuthRequest, res) => {
      try {
        const dbUser = await getOrCreateUser(
          req.user!.uid,
          req.user!.email ?? 'unknown@user',
          req.user!.name ?? null,
        );

        let imageBuffer: Buffer;
        let mimeType = 'image/jpeg';
        let verificationId: number | null = null;

        if (req.file) {
          const saved = await validateAndSaveImageBuffer(req.file.buffer, req.file.originalname);
          imageBuffer = req.file.buffer;
          mimeType = saved.mimeType;
          // Clean up standalone temp file immediately after reading into memory
          if (fs.existsSync(saved.targetPath)) {
            await fs.promises.unlink(saved.targetPath);
          }
        } else if (req.body?.verificationId) {
          verificationId = Number(req.body.verificationId);
          if (!Number.isInteger(verificationId) || verificationId <= 0) {
            res.status(400).json({ error: 'Invalid verificationId.' });
            return;
          }
          const [record] = await db
            .select()
            .from(verificationRecords)
            .where(
              and(
                eq(verificationRecords.id, verificationId),
                eq(verificationRecords.userId, dbUser.id),
              ),
            )
            .limit(1);
          if (!record) {
            res.status(404).json({ error: 'Verification record not found.' });
            return;
          }
          const filePath = resolveConfinedUploadPath(record.imagePath);
          imageBuffer = await fs.promises.readFile(filePath);
          mimeType = record.mimeType;
        } else {
          res.status(400).json({ error: 'Provide either an uploaded image or a valid verificationId.' });
          return;
        }

        const exif = await extractImageExif(imageBuffer);
        const forensics = await analyzeImageForensics(imageBuffer, exif);
        const vision = await analyzeImageVisionAndOcr(imageBuffer, mimeType);
        const duplicateMatches = await countNearDuplicateHashes(
          dbUser.id,
          forensics.perceptualHash,
          verificationId ?? undefined,
        );

        if (verificationId) {
          await db
            .update(imageMetadata)
            .set({
              visionSummary: vision.description,
              visionObjectsJson: vision.objects,
              visionLandmarksJson: vision.landmarks,
              ocrText: vision.ocrText,
              ocrConfidence: vision.ocrConfidence,
              ocrRegionsJson: vision.ocrRegions,
              forensicScore: forensics.forensicScore,
              forensicNotesJson: forensics.notes,
              duplicateCount: duplicateMatches,
            })
            .where(eq(imageMetadata.verificationId, verificationId));

          await db.insert(analysisHistory).values({
            verificationId,
            userId: dbUser.id,
            action: 'image_analyzed',
            details: `Vision & OCR completed (${vision.objects.length} objects, OCR ${vision.ocrText.length} chars)`,
          });
        }

        res.json({ exif, forensics, duplicateMatches, vision });
      } catch (error) {
        console.error('Image analysis error:', error);
        res.status(500).json({
          error: error instanceof Error ? error.message : 'Image analysis failed.',
        });
      }
    },
  );

  // 5. Analyze Caption Standalone (POST /api/analyze-caption)
  router.post('/analyze-caption', requireAuth, verifyLimiter, async (req: AuthRequest, res) => {
    try {
      const parsed = CaptionAnalyzeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid caption payload.' });
        return;
      }

      const dbUser = await getOrCreateUser(
        req.user!.uid,
        req.user!.email ?? 'unknown@user',
        req.user!.name ?? null,
      );

      const nlpResult = await analyzeCaptionAndExtractClaims(
        parsed.data.caption,
        parsed.data.sourceType,
      );

      if (parsed.data.verificationId) {
        const [record] = await db
          .select()
          .from(verificationRecords)
          .where(
            and(
              eq(verificationRecords.id, parsed.data.verificationId),
              eq(verificationRecords.userId, dbUser.id),
            ),
          )
          .limit(1);

        if (!record) {
          res.status(404).json({ error: 'Verification record not found.' });
          return;
        }

        await db
          .update(verificationRecords)
          .set({ caption: parsed.data.caption, sourceType: parsed.data.sourceType })
          .where(eq(verificationRecords.id, record.id));

        await db.delete(extractedClaims).where(eq(extractedClaims.verificationId, record.id));
        if (nlpResult.claims.length > 0) {
          await db.insert(extractedClaims).values(
            nlpResult.claims.map((c) => ({
              verificationId: record.id,
              claimText: c.claimText,
              isFactual: c.isFactual,
              category: c.category,
              entitiesJson: c.entities,
              keywordsJson: c.keywords,
              temporalMarkersJson: c.temporalMarkers,
              locationMarkersJson: c.locationMarkers,
              claimStatus: 'unverified',
            })),
          );
        }

        await db.insert(analysisHistory).values({
          verificationId: record.id,
          userId: dbUser.id,
          action: 'caption_analyzed',
          details: `Extracted ${nlpResult.claims.length} factual claim(s)`,
        });
      }

      res.json(nlpResult);
    } catch (error) {
      console.error('Caption analysis error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Caption analysis failed.',
      });
    }
  });

  // 6. Full End-to-End Verification Pipeline (POST /api/verify)
  router.post(
    '/verify',
    requireAuth,
    verifyLimiter,
    upload.single('image'),
    async (req: AuthRequest, res) => {
      try {
        const dbUser = await getOrCreateUser(
          req.user!.uid,
          req.user!.email ?? 'unknown@user',
          req.user!.name ?? null,
        );

        let recordId: number;
        let imageBuffer: Buffer;
        let mimeType: string;
        let caption = '';
        let sourceType: 'caption' | 'social_post' | 'headline' | 'statement' = 'caption';

        if (req.file) {
          caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 4000) : '';
          const rawSource = req.body?.sourceType;
          if (
            rawSource === 'caption' ||
            rawSource === 'social_post' ||
            rawSource === 'headline' ||
            rawSource === 'statement'
          ) {
            sourceType = rawSource;
          }

          const saved = await validateAndSaveImageBuffer(req.file.buffer, req.file.originalname);
          imageBuffer = req.file.buffer;
          mimeType = saved.mimeType;

          const exifPre = await extractImageExif(imageBuffer);
          const forensicsPre = await analyzeImageForensics(imageBuffer, exifPre);
          const expiresAt = new Date(Date.now() + RETENTION_DAYS * 24 * 60 * 60 * 1000);

          const [created] = await db
            .insert(verificationRecords)
            .values({
              userId: dbUser.id,
              imagePath: saved.storedFilename,
              originalFilename: saved.originalFilename,
              mimeType: saved.mimeType,
              fileSizeBytes: saved.fileSizeBytes,
              sha256Hash: forensicsPre.sha256Hash,
              perceptualHash: forensicsPre.perceptualHash,
              caption,
              sourceType,
              status: 'analyzing',
              expiresAt,
            })
            .returning();
          recordId = created.id;
        } else {
          const parsed = VerifyExistingSchema.safeParse(req.body);
          if (!parsed.success) {
            res.status(400).json({
              error: 'Upload an image or provide a valid verificationId to verify.',
            });
            return;
          }
          const [existing] = await db
            .select()
            .from(verificationRecords)
            .where(
              and(
                eq(verificationRecords.id, parsed.data.verificationId),
                eq(verificationRecords.userId, dbUser.id),
              ),
            )
            .limit(1);

          if (!existing) {
            res.status(404).json({ error: 'Verification record not found.' });
            return;
          }

          recordId = existing.id;
          caption = parsed.data.caption.trim() || existing.caption;
          sourceType = parsed.data.sourceType;
          mimeType = existing.mimeType;
          const filePath = resolveConfinedUploadPath(existing.imagePath);
          imageBuffer = await fs.promises.readFile(filePath);

          await db
            .update(verificationRecords)
            .set({ caption, sourceType, status: 'analyzing' })
            .where(eq(verificationRecords.id, recordId));
        }

        try {
          // Step A: EXIF & Forensics
          const exif = await extractImageExif(imageBuffer);
          const forensics = await analyzeImageForensics(imageBuffer, exif);
          const duplicateMatches = await countNearDuplicateHashes(
            dbUser.id,
            forensics.perceptualHash,
            recordId,
          );

          // Step B: Vision & OCR + Caption NLP in parallel
          const [vision, nlp] = await Promise.all([
            analyzeImageVisionAndOcr(imageBuffer, mimeType),
            analyzeCaptionAndExtractClaims(caption, sourceType),
          ]);

          // Step C: External Evidence Retrieval
          const evidence = await retrieveExternalEvidence({
            caption,
            visionSummary: vision.description,
            ocrText: vision.ocrText,
            searchQueries:
              nlp.searchQueries.length > 0
                ? nlp.searchQueries
                : [caption || vision.description.slice(0, 140)],
          });

          // Step D: Multimodal Comparison & Verdict Generation
          const verdictResult = await generateMultimodalVerdict({
            caption,
            exif,
            forensics,
            duplicateMatches,
            vision,
            nlp,
            evidence,
          });

          // Step E: Persist everything to Cloud SQL PostgreSQL
          await db.delete(imageMetadata).where(eq(imageMetadata.verificationId, recordId));
          await db.insert(imageMetadata).values({
            verificationId: recordId,
            width: exif.width,
            height: exif.height,
            format: exif.format,
            hasExif: exif.hasExif,
            cameraMake: exif.cameraMake,
            cameraModel: exif.cameraModel,
            software: exif.software,
            capturedAt: exif.capturedAt,
            orientation: exif.orientation,
            gpsLatitude: exif.gpsLatitude,
            gpsLongitude: exif.gpsLongitude,
            gpsSummary: exif.gpsSummary,
            forensicScore: forensics.forensicScore,
            forensicNotesJson: forensics.notes,
            duplicateCount: duplicateMatches,
            visionSummary: vision.description,
            visionObjectsJson: vision.objects,
            visionLandmarksJson: vision.landmarks,
            ocrText: vision.ocrText,
            ocrConfidence: vision.ocrConfidence,
            ocrRegionsJson: vision.ocrRegions,
            rawExifJson: exif.rawExif,
          });

          const claimStatusMap = new Map(
            verdictResult.claim_statuses.map((c) => [c.claimText.toLowerCase().trim(), c.status]),
          );
          await db.delete(extractedClaims).where(eq(extractedClaims.verificationId, recordId));
          if (nlp.claims.length > 0) {
            await db.insert(extractedClaims).values(
              nlp.claims.map((c) => ({
                verificationId: recordId,
                claimText: c.claimText,
                isFactual: c.isFactual,
                category: c.category,
                entitiesJson: c.entities,
                keywordsJson: c.keywords,
                temporalMarkersJson: c.temporalMarkers,
                locationMarkersJson: c.locationMarkers,
                claimStatus: claimStatusMap.get(c.claimText.toLowerCase().trim()) ?? 'unverified',
              })),
            );
          }

          const stanceMap = new Map(verdictResult.source_stances.map((s) => [s.url, s]));
          await db.delete(evidenceSources).where(eq(evidenceSources.verificationId, recordId));
          if (evidence.sources.length > 0) {
            await db.insert(evidenceSources).values(
              evidence.sources.map((s) => {
                const st = stanceMap.get(s.url);
                return {
                  verificationId: recordId,
                  title: s.title,
                  url: s.url,
                  domain: s.domain,
                  sourceCategory: s.sourceCategory,
                  publishedAt: s.publishedAt,
                  snippet: s.snippet,
                  stance: st?.stance ?? 'neutral',
                  credibilityScore: s.credibilityScore,
                  relevanceScore: st?.relevanceScore ?? s.relevanceScore,
                  retrievalMethod: s.retrievalMethod,
                };
              }),
            );
          }

          await db.delete(verificationVerdicts).where(eq(verificationVerdicts.verificationId, recordId));
          await db.insert(verificationVerdicts).values({
            verificationId: recordId,
            verdict: verdictResult.verdict,
            confidenceScore: verdictResult.confidence_score,
            confidenceBreakdownJson: verdictResult.confidence_breakdown,
            summary: verdictResult.summary,
            temporalAnalysis: verdictResult.temporal_analysis,
            geographicalAnalysis: verdictResult.geographical_analysis,
            contextualAnalysis: verdictResult.contextual_analysis,
            visualTextConsistency: verdictResult.visual_text_consistency,
            explanation: verdictResult.explanation,
            limitationsJson: verdictResult.limitations,
            uncertaintiesJson: verdictResult.uncertainties,
          });

          await db
            .update(verificationRecords)
            .set({ status: 'completed' })
            .where(eq(verificationRecords.id, recordId));

          await db.insert(analysisHistory).values({
            verificationId: recordId,
            userId: dbUser.id,
            action: 'verified',
            details: `Verdict: ${verdictResult.verdict} (${verdictResult.confidence_score}/100)`,
          });

          void cleanupExpiredRecords();

          res.json({
            verificationId: recordId,
            verdict: verdictResult.verdict,
            confidenceScore: verdictResult.confidence_score,
            status: 'completed',
          });
        } catch (pipelineError) {
          await db
            .update(verificationRecords)
            .set({ status: 'failed' })
            .where(eq(verificationRecords.id, recordId));
          throw pipelineError;
        }
      } catch (error) {
        console.error('Verification pipeline error:', error);
        const msg = error instanceof Error ? error.message : 'Verification failed.';
        const status = msg.includes('Unsupported') || msg.includes('Corrupted') ? 400 : 500;
        res.status(status).json({ error: msg });
      }
    },
  );

  // 7. Get Full Results (GET /api/results/:id)
  router.get('/results/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid verification ID.' });
        return;
      }

      const dbUser = await getOrCreateUser(
        req.user!.uid,
        req.user!.email ?? 'unknown@user',
        req.user!.name ?? null,
      );

      const [record] = await db
        .select()
        .from(verificationRecords)
        .where(and(eq(verificationRecords.id, id), eq(verificationRecords.userId, dbUser.id)))
        .limit(1);

      if (!record) {
        res.status(404).json({ error: 'Verification record not found.' });
        return;
      }

      const [metadataRows, claimsRows, sourcesRows, verdictRows, historyRows] = await Promise.all([
        db.select().from(imageMetadata).where(eq(imageMetadata.verificationId, id)).limit(1),
        db.select().from(extractedClaims).where(eq(extractedClaims.verificationId, id)),
        db
          .select()
          .from(evidenceSources)
          .where(eq(evidenceSources.verificationId, id))
          .orderBy(desc(evidenceSources.credibilityScore)),
        db.select().from(verificationVerdicts).where(eq(verificationVerdicts.verificationId, id)).limit(1),
        db
          .select()
          .from(analysisHistory)
          .where(eq(analysisHistory.verificationId, id))
          .orderBy(desc(analysisHistory.createdAt)),
      ]);

      res.json({
        record: {
          ...record,
          imageUrl: `/api/uploads/${record.id}`,
        },
        metadata: metadataRows[0] ?? null,
        claims: claimsRows,
        sources: sourcesRows,
        verdict: verdictRows[0] ?? null,
        history: historyRows,
        reverseImageFallback: {
          available: false,
          note:
            'Automated reverse-image-search API is not configured. Open Google Lens or TinEye manually to verify earlier web appearances.',
          manualLinks: [
            { label: 'Google Lens', url: 'https://lens.google.com/' },
            { label: 'TinEye', url: 'https://tineye.com/' },
          ],
        },
      });
    } catch (error) {
      console.error('Get results error:', error);
      res.status(500).json({ error: 'Failed to load verification result.' });
    }
  });

  // 8. Serve Uploaded Image Securely (GET /api/uploads/:id)
  router.get('/uploads/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid verification ID.' });
        return;
      }

      const dbUser = await getOrCreateUser(
        req.user!.uid,
        req.user!.email ?? 'unknown@user',
        req.user!.name ?? null,
      );

      const [record] = await db
        .select()
        .from(verificationRecords)
        .where(and(eq(verificationRecords.id, id), eq(verificationRecords.userId, dbUser.id)))
        .limit(1);

      if (!record) {
        res.status(404).json({ error: 'Image not found.' });
        return;
      }

      const safePath = resolveConfinedUploadPath(record.imagePath);
      if (!fs.existsSync(safePath)) {
        res.status(404).json({ error: 'Image file is no longer available.' });
        return;
      }

      res.setHeader('Content-Type', record.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.sendFile(safePath);
    } catch (error) {
      console.error('Serve upload error:', error);
      res.status(500).json({ error: 'Failed to load image.' });
    }
  });

  // 9. Download PDF Report (GET /api/results/:id/pdf)
  router.get('/results/:id/pdf', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid verification ID.' });
        return;
      }

      const dbUser = await getOrCreateUser(
        req.user!.uid,
        req.user!.email ?? 'unknown@user',
        req.user!.name ?? null,
      );

      const [record] = await db
        .select()
        .from(verificationRecords)
        .where(and(eq(verificationRecords.id, id), eq(verificationRecords.userId, dbUser.id)))
        .limit(1);

      if (!record) {
        res.status(404).json({ error: 'Verification record not found.' });
        return;
      }

      const [metaRows, claimsRows, sourcesRows, verdictRows] = await Promise.all([
        db.select().from(imageMetadata).where(eq(imageMetadata.verificationId, id)).limit(1),
        db.select().from(extractedClaims).where(eq(extractedClaims.verificationId, id)),
        db.select().from(evidenceSources).where(eq(evidenceSources.verificationId, id)),
        db.select().from(verificationVerdicts).where(eq(verificationVerdicts.verificationId, id)).limit(1),
      ]);

      const meta = metaRows[0];
      const verdict = verdictRows[0];

      if (!verdict) {
        res.status(400).json({ error: 'Verification has not completed yet for this record.' });
        return;
      }

      const pdfBuffer = await generateVerificationPdfBuffer({
        id: record.id,
        createdAt: record.createdAt,
        imagePath: record.imagePath,
        originalFilename: record.originalFilename,
        caption: record.caption,
        verdict: verdict.verdict,
        confidenceScore: verdict.confidenceScore,
        calibrationNote: verdict.confidenceBreakdownJson.calibrationNote,
        summary: verdict.summary,
        explanation: verdict.explanation,
        temporalAnalysis: verdict.temporalAnalysis,
        geographicalAnalysis: verdict.geographicalAnalysis,
        contextualAnalysis: verdict.contextualAnalysis,
        exif: {
          hasExif: meta?.hasExif ?? false,
          width: meta?.width ?? 0,
          height: meta?.height ?? 0,
          format: meta?.format ?? 'unknown',
          cameraMake: meta?.cameraMake ?? null,
          cameraModel: meta?.cameraModel ?? null,
          capturedAt: meta?.capturedAt ?? null,
          gpsSummary: meta?.gpsSummary ?? null,
          software: meta?.software ?? null,
        },
        visionSummary: meta?.visionSummary ?? '',
        ocrText: meta?.ocrText ?? '',
        claims: claimsRows.map((c) => ({
          claimText: c.claimText,
          category: c.category,
          claimStatus: c.claimStatus,
        })),
        sources: sourcesRows.map((s) => ({
          title: s.title,
          url: s.url,
          sourceCategory: s.sourceCategory,
          stance: s.stance,
          credibilityScore: s.credibilityScore,
        })),
        limitations: verdict.limitationsJson,
      });

      await db.insert(analysisHistory).values({
        verificationId: record.id,
        userId: dbUser.id,
        action: 'pdf_exported',
        details: 'Downloaded PDF verification report',
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="veritaslens-report-${record.id}.pdf"`,
      );
      res.send(pdfBuffer);
    } catch (error) {
      console.error('PDF export error:', error);
      res.status(500).json({ error: 'Failed to generate PDF report.' });
    }
  });

  // 10. Delete Verification Record (DELETE /api/results/:id)
  router.delete('/results/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid verification ID.' });
        return;
      }
      const dbUser = await getOrCreateUser(
        req.user!.uid,
        req.user!.email ?? 'unknown@user',
        req.user!.name ?? null,
      );

      const [record] = await db
        .select()
        .from(verificationRecords)
        .where(and(eq(verificationRecords.id, id), eq(verificationRecords.userId, dbUser.id)))
        .limit(1);

      if (!record) {
        res.status(404).json({ error: 'Record not found.' });
        return;
      }

      try {
        const filePath = resolveConfinedUploadPath(record.imagePath);
        if (fs.existsSync(filePath)) {
          await fs.promises.unlink(filePath);
        }
      } catch {
        // Ignore if file already removed
      }

      await db.delete(verificationRecords).where(eq(verificationRecords.id, id));
      res.json({ deleted: true, id });
    } catch (error) {
      console.error('Delete record error:', error);
      res.status(500).json({ error: 'Failed to delete verification record.' });
    }
  });

  // 11. Verification History (GET /api/history)
  router.get('/history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await getOrCreateUser(
        req.user!.uid,
        req.user!.email ?? 'unknown@user',
        req.user!.name ?? null,
      );

      const verdictFilter = typeof req.query['verdict'] === 'string' ? req.query['verdict'] : '';
      const searchFilter =
        typeof req.query['search'] === 'string' ? req.query['search'].trim().toLowerCase() : '';

      const rows = await db
        .select({
          id: verificationRecords.id,
          originalFilename: verificationRecords.originalFilename,
          caption: verificationRecords.caption,
          sourceType: verificationRecords.sourceType,
          status: verificationRecords.status,
          createdAt: verificationRecords.createdAt,
          verdict: verificationVerdicts.verdict,
          confidenceScore: verificationVerdicts.confidenceScore,
          summary: verificationVerdicts.summary,
          width: imageMetadata.width,
          height: imageMetadata.height,
          hasExif: imageMetadata.hasExif,
        })
        .from(verificationRecords)
        .leftJoin(
          verificationVerdicts,
          eq(verificationRecords.id, verificationVerdicts.verificationId),
        )
        .leftJoin(imageMetadata, eq(verificationRecords.id, imageMetadata.verificationId))
        .where(eq(verificationRecords.userId, dbUser.id))
        .orderBy(desc(verificationRecords.createdAt))
        .limit(100);

      const filtered = rows.filter((r) => {
        if (verdictFilter && verdictFilter !== 'ALL' && r.verdict !== verdictFilter) {
          return false;
        }
        if (searchFilter) {
          const haystack = `${r.caption} ${r.originalFilename} ${r.summary ?? ''}`.toLowerCase();
          if (!haystack.includes(searchFilter)) return false;
        }
        return true;
      });

      res.json({ items: filtered });
    } catch (error) {
      console.error('History fetch error:', error);
      res.status(500).json({ error: 'Failed to load verification history.' });
    }
  });

  // 12. Dashboard Analytics (GET /api/dashboard)
  router.get('/dashboard', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await getOrCreateUser(
        req.user!.uid,
        req.user!.email ?? 'unknown@user',
        req.user!.name ?? null,
      );

      const records = await db
        .select({
          id: verificationRecords.id,
          originalFilename: verificationRecords.originalFilename,
          caption: verificationRecords.caption,
          status: verificationRecords.status,
          createdAt: verificationRecords.createdAt,
          verdict: verificationVerdicts.verdict,
          confidenceScore: verificationVerdicts.confidenceScore,
        })
        .from(verificationRecords)
        .leftJoin(
          verificationVerdicts,
          eq(verificationRecords.id, verificationVerdicts.verificationId),
        )
        .where(eq(verificationRecords.userId, dbUser.id))
        .orderBy(desc(verificationRecords.createdAt));

      let trueCount = 0;
      let misleadingCount = 0;
      let falseCount = 0;
      let insufficientCount = 0;
      let confidenceSum = 0;
      let scoredCount = 0;

      for (const r of records) {
        if (r.verdict === 'TRUE') trueCount++;
        else if (r.verdict === 'MISLEADING') misleadingCount++;
        else if (r.verdict === 'FALSE') falseCount++;
        else if (r.verdict === 'INSUFFICIENT_EVIDENCE') insufficientCount++;

        if (typeof r.confidenceScore === 'number') {
          confidenceSum += r.confidenceScore;
          scoredCount++;
        }
      }

      const recentActivity = await db
        .select({
          id: analysisHistory.id,
          verificationId: analysisHistory.verificationId,
          action: analysisHistory.action,
          details: analysisHistory.details,
          createdAt: analysisHistory.createdAt,
        })
        .from(analysisHistory)
        .where(eq(analysisHistory.userId, dbUser.id))
        .orderBy(desc(analysisHistory.createdAt))
        .limit(12);

      res.json({
        stats: {
          totalRequests: records.length,
          completedCount: scoredCount,
          trueCount,
          misleadingCount,
          falseCount,
          insufficientCount,
          averageConfidence: scoredCount > 0 ? Math.round(confidenceSum / scoredCount) : 0,
        },
        recentVerifications: records.slice(0, 6),
        recentActivity,
      });
    } catch (error) {
      console.error('Dashboard fetch error:', error);
      res.status(500).json({ error: 'Failed to load dashboard statistics.' });
    }
  });

  // Safe JSON error middleware for Multer & API errors
  router.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      if (err instanceof multer.MulterError) {
        const message =
          err.code === 'LIMIT_FILE_SIZE'
            ? 'File exceeds maximum allowed size of 10 MB.'
            : `Upload error: ${err.message}`;
        res.status(400).json({ error: message });
        return;
      }
      console.error('Unhandled API error:', err);
      res.status(500).json({ error: 'An internal server error occurred.' });
    },
  );

  return router;
}
