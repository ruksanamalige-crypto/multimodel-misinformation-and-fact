import { useEffect, useState } from 'react';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PageRoute, VerificationDetailResponse } from '../types/verification.ts';
import { AuthenticatedImage } from '../components/AuthenticatedImage.tsx';
import { VerdictIndicator, getVerdictStyle } from '../components/VerdictBadge.tsx';

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

interface ResultsPageProps {
  verificationId: number | null;
  onNavigate: (page: PageRoute, verificationId?: number) => void;
}

export function ResultsPage({ verificationId, onNavigate }: ResultsPageProps) {
  const [data, setData] = useState<VerificationDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!verificationId) return;
    let active = true;
    setLoading(true);
    setError(null);

    authFetch(`/api/results/${verificationId}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Failed to load verification report.');
        if (active) setData(body as VerificationDetailResponse);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load result.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [verificationId]);

  const handleDownloadPdf = async () => {
    if (!verificationId) return;
    setDownloadingPdf(true);
    setError(null);
    try {
      const res = await authFetch(`/api/results/${verificationId}/pdf`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to generate PDF report.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `veritaslens-report-${verificationId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF download failed.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (!verificationId) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <h1 className="text-xl font-bold text-slate-900">Select a Verification Report</h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Open an item from Analysis History or upload a new image and caption to view detailed
          multimodal findings.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            Browse History
          </button>
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F172A] text-white hover:bg-slate-800"
          >
            Verify Image & Caption
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-32 rounded-xl bg-white border border-slate-200 animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
          <div className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 space-y-3">
        <p className="text-sm font-semibold text-red-700">Unable to load report</p>
        <p className="text-sm text-slate-600">{error}</p>
        <button
          type="button"
          onClick={() => onNavigate('history')}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white"
        >
          Back to History
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { record, metadata, claims, sources, verdict, reverseImageFallback } = data;
  const verdictStyle = getVerdictStyle(verdict?.verdict);

  const supportingSources = sources.filter((s) => s.stance === 'supporting');
  const contradictingSources = sources.filter((s) => s.stance === 'contradicting');
  const neutralSources = sources.filter((s) => s.stance === 'neutral');

  const breakdown = verdict?.confidenceBreakdownJson;
  const breakdownChartData = breakdown
    ? {
        labels: [
          'Evidence Quality',
          'Source Reliability',
          'Agreement',
          'Visual-Text Match',
          'Metadata Alignment',
        ],
        datasets: [
          {
            label: 'Factor Score (0-100)',
            data: [
              breakdown.evidenceQuality,
              breakdown.sourceReliability,
              breakdown.evidenceAgreement,
              breakdown.visualTextConsistency,
              breakdown.metadataAlignment,
            ],
            backgroundColor: '#1E3A8A',
            borderRadius: 5,
          },
        ],
      }
    : null;

  return (
    <div className="space-y-6">
      {/* Top Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('history')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Analysis History</span>
        </button>

        {verdict && (
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
          >
            {downloadingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Download PDF Report</span>
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Verdict Summary Header */}
      <section className={`border rounded-xl p-6 space-y-4 ${verdictStyle.bgClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              Record #{record.id} · {new Date(record.createdAt).toLocaleString()}
            </div>
            <VerdictIndicator verdict={verdict?.verdict} size="lg" />
          </div>
          {verdict && (
            <div className="text-right">
              <div className="text-xs text-slate-600">Confidence Index</div>
              <div className="text-3xl font-bold text-slate-900 tabular-nums">
                {verdict.confidenceScore} / 100
              </div>
            </div>
          )}
        </div>

        <p className="text-sm text-slate-800 leading-relaxed font-medium">
          {verdict?.summary || 'Analysis pending or incomplete.'}
        </p>

        {breakdown && (
          <p className="text-xs text-slate-600">{breakdown.calibrationNote}</p>
        )}
      </section>

      {/* Media Preview + Confidence Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Submitted Media & Caption</h2>
            <div className="rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center max-h-72">
              <AuthenticatedImage
                src={record.imageUrl}
                alt={record.originalFilename}
                className="max-h-72 w-auto object-contain"
              />
            </div>
          </div>
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="text-xs font-medium text-slate-500">
              {record.originalFilename} · {record.sourceType}
            </div>
            <p className="text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg p-3">
              {record.caption || '(No caption submitted)'}
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Explainable Confidence Breakdown
          </h2>
          {breakdownChartData ? (
            <div className="h-56">
              <Bar
                data={breakdownChartData}
                options={{
                  indexAxis: 'y',
                  responsive: true,
                  maintainAspectRatio: false,
                  scales: { x: { min: 0, max: 100 } },
                  plugins: { legend: { display: false } },
                }}
              />
            </div>
          ) : (
            <p className="text-sm text-slate-500">No confidence breakdown available.</p>
          )}
          {verdict && (
            <div className="pt-2 border-t border-slate-100 space-y-2 text-xs text-slate-700 leading-relaxed">
              <p className="font-semibold text-slate-900">Detailed Reasoning</p>
              <p>{verdict.explanation}</p>
            </div>
          )}
        </div>
      </div>

      {/* Multimodal Consistency Grid */}
      {verdict && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Multimodal Consistency Evaluation
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-blue-900">Temporal Analysis</div>
              <p className="text-xs text-slate-700 leading-relaxed">{verdict.temporalAnalysis}</p>
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-blue-900">Geographical Analysis</div>
              <p className="text-xs text-slate-700 leading-relaxed">
                {verdict.geographicalAnalysis}
              </p>
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-blue-900">Contextual Analysis</div>
              <p className="text-xs text-slate-700 leading-relaxed">{verdict.contextualAnalysis}</p>
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-blue-900">Visual-Text Consistency</div>
              <p className="text-xs text-slate-700 leading-relaxed">
                {verdict.visualTextConsistency}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* EXIF, Forensics, Vision & OCR */}
      {metadata && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">EXIF Metadata & Forensics</h2>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                Forensic Signal: {metadata.forensicScore}/100
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <div>
                <dt className="text-slate-500">Dimensions & Format</dt>
                <dd className="font-mono text-slate-900 tabular-nums">
                  {metadata.width} × {metadata.height} ({metadata.format.toUpperCase()})
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Embedded EXIF</dt>
                <dd className="text-slate-900 font-medium">
                  {metadata.hasExif ? 'Present' : 'Not present (Neutral)'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Camera Device</dt>
                <dd className="text-slate-900">
                  {[metadata.cameraMake, metadata.cameraModel].filter(Boolean).join(' ') ||
                    'Unavailable'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Capture Timestamp</dt>
                <dd className="font-mono text-slate-900">
                  {metadata.capturedAt || 'Unavailable'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">GPS Coordinates</dt>
                <dd className="text-slate-900 inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-slate-400" />
                  <span>{metadata.gpsSummary || 'None'}</span>
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Software Tag</dt>
                <dd className="text-slate-900">{metadata.software || 'None'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Perceptual Hash (dHash)</dt>
                <dd className="font-mono text-slate-900">{record.perceptualHash}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Similar Uploads in DB</dt>
                <dd className="font-mono text-slate-900 tabular-nums">
                  {metadata.duplicateCount}
                </dd>
              </div>
            </dl>

            <div className="pt-2 border-t border-slate-100 space-y-1">
              <div className="text-xs font-semibold text-slate-700">Forensic Notes</div>
              <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                {metadata.forensicNotesJson.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Computer Vision & OCR</h2>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">Visual Description</div>
              <p className="text-xs text-slate-700 leading-relaxed">
                {metadata.visionSummary || 'No visual description recorded.'}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="font-semibold text-slate-700">Detected Objects:</span>{' '}
                <span className="text-slate-600">
                  {metadata.visionObjectsJson.join(', ') || 'None'}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">Landmarks:</span>{' '}
                <span className="text-slate-600">
                  {metadata.visionLandmarksJson.join(', ') || 'None identified'}
                </span>
              </div>
            </div>
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Extracted Visible Text (OCR)</span>
                <span className="font-mono text-slate-500 tabular-nums">
                  Confidence: {metadata.ocrConfidence}%
                </span>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 font-mono text-xs text-slate-800 whitespace-pre-wrap">
                {metadata.ocrText || 'No visible text detected in image.'}
              </div>
              {metadata.ocrRegionsJson.length > 0 && (
                <div className="space-y-1">
                  {metadata.ocrRegionsJson.map((reg, i) => (
                    <div key={i} className="text-xs text-slate-600">
                      <span className="font-medium text-slate-800">{reg.region}:</span> “{reg.text}”
                      ({reg.confidence}%)
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Extracted Claims */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          Extracted Factual Claims ({claims.length})
        </h2>
        {claims.length === 0 ? (
          <p className="text-xs text-slate-500">
            No structured factual claims were extracted from the caption.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {claims.map((c) => (
              <div key={c.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-blue-900">{c.category}</span>
                  <span className="font-mono text-slate-600 uppercase">{c.claimStatus}</span>
                </div>
                <p className="text-sm font-medium text-slate-900">{c.claimText}</p>
                <div className="text-xs text-slate-500">
                  Entities:{' '}
                  {[
                    ...c.entitiesJson.people,
                    ...c.entitiesJson.places,
                    ...c.entitiesJson.organizations,
                    ...c.entitiesJson.dates,
                  ].join(' · ') || 'None'}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* External Evidence Sources */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            External Evidence Sources ({sources.length})
          </h2>
          <span className="text-xs text-slate-500">
            Ranked by domain reliability tier, HTTPS, and corroboration
          </span>
        </div>

        {sources.length === 0 ? (
          <p className="text-xs text-slate-500">
            No external web sources were returned for this query.
          </p>
        ) : (
          <div className="space-y-6">
            {[
              { title: 'Supporting Evidence', items: supportingSources, color: 'text-emerald-700' },
              { title: 'Contradicting Evidence', items: contradictingSources, color: 'text-red-700' },
              { title: 'Contextual / Neutral Sources', items: neutralSources, color: 'text-slate-700' },
            ]
              .filter((g) => g.items.length > 0)
              .map((group) => (
                <div key={group.title} className="space-y-2.5">
                  <h3 className={`text-xs font-semibold ${group.color}`}>
                    {group.title} ({group.items.length})
                  </h3>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {group.items.map((src) => (
                      <div key={src.id} className="p-3.5 space-y-1">
                        <div className="flex items-start justify-between gap-3">
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm font-semibold text-blue-800 hover:underline inline-flex items-center gap-1"
                          >
                            <span>{src.title}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </a>
                          <span className="text-xs font-mono text-slate-600 tabular-nums shrink-0">
                            Credibility {src.credibilityScore}/100
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {src.domain} · {src.sourceCategory} · {src.retrievalMethod}
                          {src.publishedAt ? ` · ${src.publishedAt}` : ''}
                        </div>
                        {src.snippet && (
                          <p className="text-xs text-slate-700 leading-relaxed">{src.snippet}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Reverse Image Search Fallback */}
        <div className="pt-4 border-t border-slate-100 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Search className="w-3.5 h-3.5" />
            <span>Manual Reverse Image Verification</span>
          </div>
          <p className="text-xs text-slate-600">{reverseImageFallback.note}</p>
          <div className="flex flex-wrap gap-2">
            {reverseImageFallback.manualLinks.map((link) => (
              <a
                key={link.url}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>{link.label}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Limitations & Uncertainties */}
      {verdict && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Limitations & Uncertainties
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-slate-600">
            <div>
              <div className="font-semibold text-slate-800 mb-1">Methodological Limitations</div>
              <ul className="list-disc pl-4 space-y-1">
                {verdict.limitationsJson.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-slate-800 mb-1">Remaining Uncertainties</div>
              <ul className="list-disc pl-4 space-y-1">
                {verdict.uncertaintiesJson.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
