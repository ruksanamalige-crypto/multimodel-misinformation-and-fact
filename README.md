# VeritasLens — AI-Powered Multimodal Misinformation Detection & Fact Verification System

VeritasLens is a full-stack multimodal fact-verification platform that evaluates uploaded images alongside their accompanying captions, headlines, or social media claims. It combines EXIF metadata extraction, pixel-level image forensics, computer vision, optical character recognition (OCR), NLP claim extraction, web-based evidence retrieval, and explainable verdict generation backed by Cloud SQL PostgreSQL and Firebase Authentication.

---

## 1. System Architecture

```
+------------------------+       HTTPS + Bearer Token       +---------------------------+
|  React + Vite Client   |  ----------------------------->  |   Express Full-Stack API  |
|  - Home & Dashboard    |                                  |   - Firebase Auth Check   |
|  - Upload & Verify     |  <-----------------------------  |   - Multer + Sharp Check  |
|  - Caption NLP Lab     |        JSON / Blob / PDF         |   - exifr + dHash + ELA   |
|  - Results & History   |                                  |   - compromise NLP + NER  |
|  - Chart.js Analytics  |                                  |   - PDFKit Report Engine  |
+------------------------+                                  +-------------+-------------+
                                                                          |
                              +-------------------------------------------+-------------------------------------------+
                              |                                           |                                           |
                              v                                           v                                           v
              +-------------------------------+         +---------------------------------+         +-------------------------------+
              |   Gemini Interactions API     |         |   External Evidence Retrieval   |         |     Cloud SQL PostgreSQL      |
              |  - Vision & OCR Analysis      |         |  - Gemini Google Search Grounding|         |  - Drizzle ORM (7 Tables)     |
              |  - Claim Extraction & Class   |         |  - Google Fact Check Tools API  |         |  - users, verification_records|
              |  - Multimodal Verdict Engine  |         |  - Google Programmable Search   |         |  - image_metadata, claims     |
              +-------------------------------+         +---------------------------------+         |  - sources, verdicts, history |
                                                                                                    +-------------------------------+
```

---

## 2. Database ER Overview (Cloud SQL PostgreSQL)

- **users**: `id (PK)`, `uid (UNIQUE)`, `email`, `display_name`, `created_at`
- **verification_records**: `id (PK)`, `user_id (FK -> users.id)`, `image_path`, `original_filename`, `mime_type`, `file_size_bytes`, `sha256_hash`, `perceptual_hash`, `caption`, `source_type`, `status`, `created_at`, `expires_at`
- **image_metadata**: `id (PK)`, `verification_id (FK UNIQUE)`, `width`, `height`, `format`, `has_exif`, `camera_make`, `camera_model`, `software`, `captured_at`, `orientation`, `gps_latitude`, `gps_longitude`, `gps_summary`, `forensic_score`, `forensic_notes_json`, `duplicate_count`, `vision_summary`, `vision_objects_json`, `vision_landmarks_json`, `ocr_text`, `ocr_confidence`, `ocr_regions_json`, `raw_exif_json`
- **extracted_claims**: `id (PK)`, `verification_id (FK)`, `claim_text`, `is_factual`, `category`, `entities_json`, `keywords_json`, `temporal_markers_json`, `location_markers_json`, `claim_status`
- **evidence_sources**: `id (PK)`, `verification_id (FK)`, `title`, `url`, `domain`, `source_category`, `published_at`, `snippet`, `stance`, `credibility_score`, `relevance_score`, `retrieval_method`
- **verification_verdicts**: `id (PK)`, `verification_id (FK UNIQUE)`, `verdict`, `confidence_score`, `confidence_breakdown_json`, `summary`, `temporal_analysis`, `geographical_analysis`, `contextual_analysis`, `visual_text_consistency`, `explanation`, `limitations_json`, `uncertainties_json`, `created_at`
- **analysis_history**: `id (PK)`, `verification_id (FK)`, `user_id (FK)`, `action`, `details`, `created_at`

---

## 3. REST API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Health check and integration readiness status |
| `GET` | `/api/docs/openapi.json` | Public | Machine-readable OpenAPI 3.0 specification |
| `POST` | `/api/upload` | Bearer | Upload JPEG/PNG/WebP image, extract EXIF & dHash, save record |
| `POST` | `/api/analyze-image` | Bearer | Run EXIF, forensics, Gemini Vision, and OCR |
| `POST` | `/api/analyze-caption` | Bearer | Run NLP preprocessing, NER, and claim extraction |
| `POST` | `/api/verify` | Bearer | Run complete multimodal verification pipeline |
| `GET` | `/api/results/:id` | Bearer | Fetch full explainable verification report |
| `GET` | `/api/results/:id/pdf` | Bearer | Download PDF report with embedded media & sources |
| `GET` | `/api/uploads/:id` | Bearer | Securely stream owner's uploaded image |
| `DELETE` | `/api/results/:id` | Bearer | Delete verification record and uploaded file |
| `GET` | `/api/history` | Bearer | Filter and search verification history |
| `GET` | `/api/dashboard` | Bearer | Aggregate Cloud SQL verdict statistics and recent activity |

---

## 4. Environment Configuration

See `.env.example`:

- `GEMINI_API_KEY` — Required for Gemini Vision, OCR, claim extraction, search grounding, and verdict synthesis (automatically injected by AI Studio from **Settings > Secrets**).
- `APP_URL` — Public application URL injected at runtime.
- `GOOGLE_FACT_CHECK_API_KEY` *(Optional)* — Enables supplementary lookup against Google Fact Check Tools API.
- `SEARCH_API_KEY` & `SEARCH_ENGINE_ID` *(Optional)* — Enables supplementary Google Programmable Search results.
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` — Automatically injected by AI Studio Cloud SQL provisioning.

---

## 5. Local Development & Testing

```bash
npm install
npm run test     # Run Vitest unit & integration suite
npm run lint     # Run TypeScript type check
npm run build    # Build production Vite client bundle
npm run dev      # Start Express + Vite server on port 3000
```

---

## 6. Known Limitations & Future Enhancements

- **Automated Reverse Image Search**: Commercial reverse-image APIs require separate paid keys; manual Google Lens and TinEye verification links are provided in every report.
- **Unverified Confidence Calibration**: Confidence scores (0–100) are heuristic indices combining source reliability, evidence agreement, and multimodal alignment, not calibrated statistical probabilities.
- **30-Day Media Retention**: Uploaded images are scheduled for automatic cleanup 30 days after submission.
- **Future Enhancements**: Multi-frame video keyframe verification, automated C2PA content-credentials parsing, and webhook notifications for batch fact-checking queues.
