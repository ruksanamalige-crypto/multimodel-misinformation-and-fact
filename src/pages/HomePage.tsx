import {
  ArrowRight,
  Database,
  FileSearch,
  Globe,
  ScanEye,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { PageRoute } from '../types/verification.ts';

interface HomePageProps {
  onNavigate: (page: PageRoute) => void;
  isSignedIn: boolean;
  onSignIn: () => void;
}

export function HomePage({ onNavigate, isSignedIn, onSignIn }: HomePageProps) {
  const capabilities = [
    {
      number: '01',
      title: 'EXIF & Pixel Forensics',
      detail:
        'Extracts camera make, model, timestamps, GPS coordinates, SHA-256, 64-bit dHash perceptual fingerprints, and recompression residuals. Missing EXIF is treated strictly as neutral.',
      Icon: FileSearch,
    },
    {
      number: '02',
      title: 'Computer Vision & OCR',
      detail:
        'Identifies visible objects, architecture, landmarks, and scene context while extracting embedded signage, watermarks, or overlaid text with regional confidence.',
      Icon: ScanEye,
    },
    {
      number: '03',
      title: 'NLP Claims & Web Grounding',
      detail:
        'Separates verifiable factual claims from opinions, extracts named entities, and retrieves corroborating or contradicting evidence from authoritative sources.',
      Icon: Globe,
    },
    {
      number: '04',
      title: 'Explainable Verdicts & PDF',
      detail:
        'Synthesizes temporal, geographical, and contextual consistency checks into a transparent verdict, multi-factor confidence index, Cloud SQL record, and downloadable PDF.',
      Icon: ShieldCheck,
    },
  ];

  return (
    <div className="space-y-10">
      {/* Hero Banner */}
      <section className="rounded-xl bg-[#0F172A] text-white border border-slate-800 p-8 lg:p-10">
        <div className="max-w-3xl space-y-5">
          <p className="text-xs font-medium tracking-wide text-blue-300">
            Multimodal Fact Verification Platform
          </p>
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-balance">
            Verify images and captions with transparent visual, metadata, and web evidence.
          </h1>
          <p className="text-slate-300 text-base leading-relaxed max-w-2xl">
            VeritasLens combines computer vision, EXIF metadata forensics, optical character
            recognition, NLP claim extraction, and real-time web grounding to detect outdated
            photographs, geographic mismatches, and misleading captions.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            {isSignedIn ? (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('upload')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Start New Verification</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium border border-slate-700 transition-colors whitespace-nowrap"
                >
                  <span>Open Analytics Dashboard</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Sign In with Google to Verify</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium border border-slate-700 transition-colors whitespace-nowrap"
                >
                  <span>View System Architecture</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Four-Stage Verification Pipeline */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">End-to-End Verification Pipeline</h2>
            <p className="text-sm text-slate-600 mt-1">
              Every verification links visual signals, camera headers, linguistic claims, and
              external citations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('help')}
            className="text-sm font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            Read methodology guide
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {capabilities.map((cap) => {
            const Icon = cap.Icon;
            return (
              <div
                key={cap.number}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-semibold text-blue-700 tabular-nums">
                    {cap.number}. {cap.title}
                  </span>
                  <Icon className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">{cap.detail}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Verdict Classification Reference */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-lg font-bold text-slate-900">Four-State Verdict Taxonomy</h2>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Persisted in Cloud SQL PostgreSQL</span>
            <span aria-hidden="true">·</span>
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Grounded via Google Search</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-1.5">
            <div className="text-xs font-semibold text-emerald-700">TRUE</div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Reliable external evidence and visual/metadata checks corroborate the main claim.
            </p>
          </div>
          <div className="p-4 rounded-lg bg-amber-50/70 border border-amber-200 space-y-1.5">
            <div className="text-xs font-semibold text-amber-700">MISLEADING</div>
            <p className="text-xs text-slate-700 leading-relaxed">
              The photo or partial details may be genuine, but caption context distorts time, place, or meaning.
            </p>
          </div>
          <div className="p-4 rounded-lg bg-red-50/70 border border-red-200 space-y-1.5">
            <div className="text-xs font-semibold text-red-700">FALSE</div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Authoritative evidence or visible OCR/metadata directly contradicts the stated claim.
            </p>
          </div>
          <div className="p-4 rounded-lg bg-slate-100 border border-slate-200 space-y-1.5">
            <div className="text-xs font-semibold text-slate-700">INSUFFICIENT_EVIDENCE</div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Available visual clues and external sources are not decisive enough for a definitive verdict.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
