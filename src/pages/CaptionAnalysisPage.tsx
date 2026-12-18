import { useState } from 'react';
import { Loader2, SearchCheck } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { CaptionAnalysisResponse } from '../types/verification.ts';

export function CaptionAnalysisPage() {
  const [caption, setCaption] = useState('');
  const [sourceType, setSourceType] = useState<'caption' | 'social_post' | 'headline' | 'statement'>('caption');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CaptionAnalysisResponse | null>(null);

  const handleAnalyze = async () => {
    if (!caption.trim()) {
      setError('Please enter a caption, headline, or factual statement to analyze.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/analyze-caption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caption: caption.trim(), sourceType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Caption analysis failed.');
      setResult(data as CaptionAnalysisResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze caption.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Caption NLP & Claim Extraction</h1>
        <p className="text-sm text-slate-600 mt-1">
          Test standalone text cleaning, tokenization, Named Entity Recognition, claim extraction,
          and opinion separation.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label htmlFor="standalone-caption" className="text-sm font-semibold text-slate-900">
            Input Text
          </label>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['caption', 'Caption'],
                ['social_post', 'Social Post'],
                ['headline', 'Headline'],
                ['statement', 'Statement'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setSourceType(val)}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  sourceType === val ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <textarea
          id="standalone-caption"
          rows={4}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Example: NASA confirmed on March 14, 2024 that floodwaters submerged downtown Dubai after 250mm of rainfall in 24 hours."
          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
        />

        {error && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={loading}
          onClick={handleAnalyze}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-semibold disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Analyzing NLP & Claims...</span>
            </>
          ) : (
            <>
              <SearchCheck className="w-4 h-4" />
              <span>Extract Claims & Entities</span>
            </>
          )}
        </button>
      </div>

      {result && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Sentences</div>
              <div className="text-xl font-bold tabular-nums mt-1">{result.sentenceCount}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Tokens</div>
              <div className="text-xl font-bold tabular-nums mt-1">{result.tokenCount}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Factual Claims</div>
              <div className="text-xl font-bold tabular-nums text-blue-900 mt-1">
                {result.claims.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Opinion Statements</div>
              <div className="text-xl font-bold tabular-nums mt-1">
                {result.opinionStatements.length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Named Entity Recognition</h2>
              <div className="space-y-2 text-xs text-slate-700">
                <div>
                  <span className="font-semibold text-slate-900">People:</span>{' '}
                  {result.localEntities.people.join(', ') || 'None detected'}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Places:</span>{' '}
                  {result.localEntities.places.join(', ') || 'None detected'}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Organizations:</span>{' '}
                  {result.localEntities.organizations.join(', ') || 'None detected'}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Dates / Temporal:</span>{' '}
                  {result.localEntities.dates.join(', ') || 'None detected'}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Numbers:</span>{' '}
                  {result.localEntities.numbers.join(', ') || 'None detected'}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Keywords:</span>{' '}
                  {result.keywords.join(' · ') || 'None'}
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">
                Recommended Verification Queries
              </h2>
              {result.searchQueries.length > 0 ? (
                <ul className="space-y-2 text-xs text-slate-700">
                  {result.searchQueries.map((q) => (
                    <li key={q} className="font-mono bg-slate-50 border border-slate-200 rounded p-2">
                      {q}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">No verification queries generated.</p>
              )}

              {result.opinionStatements.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <h3 className="text-xs font-semibold text-slate-800 mb-1">
                    Filtered Non-Factual / Opinion Statements
                  </h3>
                  <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                    {result.opinionStatements.map((op, i) => (
                      <li key={i}>{op}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Extracted Factual Claims</h2>
            {result.claims.length === 0 ? (
              <p className="text-sm text-slate-500">No verifiable factual claims identified.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {result.claims.map((claim, idx) => (
                  <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-blue-800">{claim.category}</span>
                      <span className="text-xs text-slate-500">
                        {claim.isFactual ? 'Verifiable Factual Claim' : 'Contextual Statement'}
                      </span>
                    </div>
                    <p className="text-sm text-slate-900 font-medium">{claim.claimText}</p>
                    <div className="text-xs text-slate-500">
                      Keywords: {claim.keywords.join(' · ') || '—'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
