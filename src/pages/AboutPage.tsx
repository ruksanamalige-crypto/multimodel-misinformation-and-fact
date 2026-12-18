export function AboutPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">System Architecture & Methodology</h1>
        <p className="text-sm text-slate-600 mt-1">
          Overview of the multimodal misinformation detection architecture, database design, and
          ethical verification safeguards.
        </p>
      </div>

      {/* Inline SVG System Architecture Diagram */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">System Architecture Diagram</h2>
        <div className="overflow-x-auto">
          <svg
            viewBox="0 0 880 280"
            className="w-full min-w-[680px] h-auto"
            role="img"
            aria-label="VeritasLens Multimodal System Architecture Diagram"
          >
            <rect width="880" height="280" rx="10" fill="#F8FAFC" />

            {/* Frontend */}
            <rect x="24" y="80" width="160" height="120" rx="8" fill="#0F172A" />
            <text x="104" y="116" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="700">
              React + Vite UI
            </text>
            <text x="104" y="138" textAnchor="middle" fill="#94A3B8" fontSize="11">
              Upload, Chart.js
            </text>
            <text x="104" y="155" textAnchor="middle" fill="#94A3B8" fontSize="11">
              Firebase Auth Client
            </text>
            <text x="104" y="172" textAnchor="middle" fill="#94A3B8" fontSize="11">
              PDF Export Viewer
            </text>

            <line x1="184" y1="140" x2="234" y2="140" stroke="#334155" strokeWidth="2" />
            <polygon points="234,135 244,140 234,145" fill="#334155" />

            {/* Express REST API */}
            <rect x="244" y="60" width="180" height="160" rx="8" fill="#1E3A8A" />
            <text x="334" y="94" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="700">
              Express REST API
            </text>
            <text x="334" y="118" textAnchor="middle" fill="#DBEAFE" fontSize="11">
              Firebase Token Check
            </text>
            <text x="334" y="138" textAnchor="middle" fill="#DBEAFE" fontSize="11">
              exifr + sharp Forensics
            </text>
            <text x="334" y="158" textAnchor="middle" fill="#DBEAFE" fontSize="11">
              compromise NLP + NER
            </text>
            <text x="334" y="178" textAnchor="middle" fill="#DBEAFE" fontSize="11">
              Rate Limit + PDFKit
            </text>
            <text x="334" y="198" textAnchor="middle" fill="#DBEAFE" fontSize="11">
              30-Day Retention Cleanup
            </text>

            {/* Arrows to Right Services */}
            <line x1="424" y1="95" x2="484" y2="62" stroke="#334155" strokeWidth="2" />
            <line x1="424" y1="140" x2="484" y2="140" stroke="#334155" strokeWidth="2" />
            <line x1="424" y1="185" x2="484" y2="218" stroke="#334155" strokeWidth="2" />

            {/* Gemini AI */}
            <rect x="484" y="24" width="180" height="72" rx="8" fill="#FFFFFF" stroke="#CBD5E1" />
            <text x="574" y="52" textAnchor="middle" fill="#0F172A" fontSize="12" fontWeight="700">
              Gemini Interactions API
            </text>
            <text x="574" y="72" textAnchor="middle" fill="#475569" fontSize="11">
              Vision, OCR, Claims, Verdict
            </text>

            {/* Evidence Retrieval */}
            <rect x="484" y="106" width="180" height="68" rx="8" fill="#FFFFFF" stroke="#CBD5E1" />
            <text x="574" y="133" textAnchor="middle" fill="#0F172A" fontSize="12" fontWeight="700">
              External Evidence APIs
            </text>
            <text x="574" y="153" textAnchor="middle" fill="#475569" fontSize="11">
              Search Grounding & Fact Check
            </text>

            {/* Cloud SQL */}
            <rect x="484" y="186" width="180" height="70" rx="8" fill="#FFFFFF" stroke="#CBD5E1" />
            <text x="574" y="213" textAnchor="middle" fill="#0F172A" fontSize="12" fontWeight="700">
              Cloud SQL PostgreSQL
            </text>
            <text x="574" y="233" textAnchor="middle" fill="#475569" fontSize="11">
              Drizzle ORM (7 Tables)
            </text>

            {/* Output Box */}
            <line x1="664" y1="140" x2="706" y2="140" stroke="#334155" strokeWidth="2" />
            <polygon points="706,135 716,140 706,145" fill="#334155" />
            <rect x="716" y="78" width="140" height="124" rx="8" fill="#0F172A" />
            <text x="786" y="114" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="700">
              Explainable Output
            </text>
            <text x="786" y="138" textAnchor="middle" fill="#86EFAC" fontSize="11">
              4-State Verdict
            </text>
            <text x="786" y="158" textAnchor="middle" fill="#94A3B8" fontSize="11">
              Confidence Breakdown
            </text>
            <text x="786" y="178" textAnchor="middle" fill="#94A3B8" fontSize="11">
              Auditable PDF Report
            </text>
          </svg>
        </div>
      </section>

      {/* Database & Ethical Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">PostgreSQL Relational Schema</h2>
          <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
            <li>
              <span className="font-mono font-semibold text-slate-900">users</span> — Authenticated
              Firebase accounts linked atomically on sign-in.
            </li>
            <li>
              <span className="font-mono font-semibold text-slate-900">verification_records</span> —
              Uploaded media metadata, SHA-256, dHash perceptual fingerprint, caption, and 30-day
              expiry timestamp.
            </li>
            <li>
              <span className="font-mono font-semibold text-slate-900">image_metadata</span> —
              Dimensions, EXIF camera/GPS headers, forensic score, Vision summary, and OCR regions.
            </li>
            <li>
              <span className="font-mono font-semibold text-slate-900">extracted_claims</span> —
              Structured factual claims, categories, entities, and verification status.
            </li>
            <li>
              <span className="font-mono font-semibold text-slate-900">evidence_sources</span> —
              Retrieved URLs, credibility tiers, stances, and retrieval method.
            </li>
            <li>
              <span className="font-mono font-semibold text-slate-900">verification_verdicts</span>{' '}
              & <span className="font-mono font-semibold text-slate-900">analysis_history</span> —
              Verdict, 5-factor confidence breakdown, explainable notes, and audit trail.
            </li>
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Responsible Verification Principles
          </h2>
          <ul className="space-y-2 text-xs text-slate-700 leading-relaxed list-disc pl-4">
            <li>
              <strong>Missing EXIF is Neutral:</strong> Social media platforms strip EXIF tags
              automatically; absence of EXIF never marks an image as manipulated.
            </li>
            <li>
              <strong>Forensics Are Supporting Signals:</strong> Recompression residuals and dHash
              matches aid investigation but are never presented as absolute proof of tampering.
            </li>
            <li>
              <strong>Zero Fabricated URLs:</strong> Every source link shown in reports is
              server-validated against retrieved search grounding or configured external APIs.
            </li>
            <li>
              <strong>Heuristic Confidence:</strong> Confidence scores (0–100) represent an
              evidence-weighted consistency index rather than a calibrated statistical probability.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
