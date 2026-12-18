import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const verificationRecords = pgTable('verification_records', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  imagePath: text('image_path').notNull(),
  originalFilename: text('original_filename').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  sha256Hash: text('sha256_hash').notNull(),
  perceptualHash: text('perceptual_hash').notNull(),
  caption: text('caption').notNull().default(''),
  sourceType: text('source_type').notNull().default('caption'),
  status: text('status').notNull().default('uploaded'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
});

export const imageMetadata = pgTable('image_metadata', {
  id: serial('id').primaryKey(),
  verificationId: integer('verification_id')
    .references(() => verificationRecords.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  width: integer('width').notNull().default(0),
  height: integer('height').notNull().default(0),
  format: text('format').notNull().default('unknown'),
  hasExif: boolean('has_exif').notNull().default(false),
  cameraMake: text('camera_make'),
  cameraModel: text('camera_model'),
  software: text('software'),
  capturedAt: text('captured_at'),
  orientation: text('orientation'),
  gpsLatitude: doublePrecision('gps_latitude'),
  gpsLongitude: doublePrecision('gps_longitude'),
  gpsSummary: text('gps_summary'),
  forensicScore: integer('forensic_score').notNull().default(50),
  forensicNotesJson: jsonb('forensic_notes_json').$type<string[]>().notNull().default([]),
  duplicateCount: integer('duplicate_count').notNull().default(0),
  visionSummary: text('vision_summary').notNull().default(''),
  visionObjectsJson: jsonb('vision_objects_json').$type<string[]>().notNull().default([]),
  visionLandmarksJson: jsonb('vision_landmarks_json').$type<string[]>().notNull().default([]),
  ocrText: text('ocr_text').notNull().default(''),
  ocrConfidence: integer('ocr_confidence').notNull().default(0),
  ocrRegionsJson: jsonb('ocr_regions_json').$type<Array<{ text: string; region: string; confidence: number }>>().notNull().default([]),
  rawExifJson: jsonb('raw_exif_json').$type<Record<string, unknown>>().notNull().default({}),
});

export const extractedClaims = pgTable('extracted_claims', {
  id: serial('id').primaryKey(),
  verificationId: integer('verification_id')
    .references(() => verificationRecords.id, { onDelete: 'cascade' })
    .notNull(),
  claimText: text('claim_text').notNull(),
  isFactual: boolean('is_factual').notNull().default(true),
  category: text('category').notNull().default('Other'),
  entitiesJson: jsonb('entities_json').$type<{
    people: string[];
    places: string[];
    organizations: string[];
    dates: string[];
    numbers: string[];
    events: string[];
  }>().notNull(),
  keywordsJson: jsonb('keywords_json').$type<string[]>().notNull().default([]),
  temporalMarkersJson: jsonb('temporal_markers_json').$type<string[]>().notNull().default([]),
  locationMarkersJson: jsonb('location_markers_json').$type<string[]>().notNull().default([]),
  claimStatus: text('claim_status').notNull().default('unverified'),
});

export const evidenceSources = pgTable('evidence_sources', {
  id: serial('id').primaryKey(),
  verificationId: integer('verification_id')
    .references(() => verificationRecords.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  url: text('url').notNull(),
  domain: text('domain').notNull(),
  sourceCategory: text('source_category').notNull().default('other'),
  publishedAt: text('published_at'),
  snippet: text('snippet').notNull().default(''),
  stance: text('stance').notNull().default('neutral'),
  credibilityScore: integer('credibility_score').notNull().default(50),
  relevanceScore: integer('relevance_score').notNull().default(50),
  retrievalMethod: text('retrieval_method').notNull().default('google_search_grounding'),
});

export const verificationVerdicts = pgTable('verification_verdicts', {
  id: serial('id').primaryKey(),
  verificationId: integer('verification_id')
    .references(() => verificationRecords.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  verdict: text('verdict').notNull(),
  confidenceScore: integer('confidence_score').notNull(),
  confidenceBreakdownJson: jsonb('confidence_breakdown_json').$type<{
    evidenceQuality: number;
    sourceReliability: number;
    evidenceAgreement: number;
    visualTextConsistency: number;
    metadataAlignment: number;
    calibrationNote: string;
  }>().notNull(),
  summary: text('summary').notNull(),
  temporalAnalysis: text('temporal_analysis').notNull(),
  geographicalAnalysis: text('geographical_analysis').notNull(),
  contextualAnalysis: text('contextual_analysis').notNull(),
  visualTextConsistency: text('visual_text_consistency').notNull(),
  explanation: text('explanation').notNull(),
  limitationsJson: jsonb('limitations_json').$type<string[]>().notNull().default([]),
  uncertaintiesJson: jsonb('uncertainties_json').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const analysisHistory = pgTable('analysis_history', {
  id: serial('id').primaryKey(),
  verificationId: integer('verification_id')
    .references(() => verificationRecords.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  action: text('action').notNull(),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  verifications: many(verificationRecords),
  history: many(analysisHistory),
}));

export const verificationRecordsRelations = relations(verificationRecords, ({ one, many }) => ({
  user: one(users, { fields: [verificationRecords.userId], references: [users.id] }),
  metadata: one(imageMetadata, { fields: [verificationRecords.id], references: [imageMetadata.verificationId] }),
  verdict: one(verificationVerdicts, { fields: [verificationRecords.id], references: [verificationVerdicts.verificationId] }),
  claims: many(extractedClaims),
  sources: many(evidenceSources),
  history: many(analysisHistory),
}));
