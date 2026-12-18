import { useEffect, useState } from 'react';
import { ArrowUpRight, Download, Search, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { PageRoute, VerificationListItem } from '../types/verification.ts';
import { VerdictIndicator } from '../components/VerdictBadge.tsx';

interface HistoryPageProps {
  onNavigate: (page: PageRoute, verificationId?: number) => void;
}

export function HistoryPage({ onNavigate }: HistoryPageProps) {
  const [items, setItems] = useState<VerificationListItem[]>([]);
  const [verdictFilter, setVerdictFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = async (verdict = verdictFilter, query = search) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (verdict && verdict !== 'ALL') params.set('verdict', verdict);
      if (query.trim()) params.set('search', query.trim());
      const res = await authFetch(`/api/history?${params.toString()}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to load history.');
      setItems((body.items ?? []) as VerificationListItem[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHistory('ALL', '');
  }, []);

  const handleDelete = async (id: number) => {
    try {
      const res = await authFetch(`/api/results/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to delete record.');
      }
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete item.');
    }
  };

  const handleDownloadPdf = async (id: number) => {
    try {
      const res = await authFetch(`/api/results/${id}/pdf`);
      if (!res.ok) throw new Error('PDF report not available for this record.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `veritaslens-report-${id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download PDF.');
    }
  };

  const filters = ['ALL', 'TRUE', 'MISLEADING', 'FALSE', 'INSUFFICIENT_EVIDENCE'];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Analysis History</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Search, filter, inspect, export PDFs, or remove past verifications from Cloud SQL.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('upload')}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F172A] text-white hover:bg-slate-800 whitespace-nowrap"
        >
          New Verification
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                setVerdictFilter(f);
                void loadHistory(f, search);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                verdictFilter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f === 'INSUFFICIENT_EVIDENCE' ? 'INSUFFICIENT' : f}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadHistory(verdictFilter, search);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search caption or file..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
          >
            Search
          </button>
        </form>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading history...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">No matching verifications found</p>
            <p className="text-xs text-slate-500">
              Try clearing your filter or upload a new image and caption.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-medium">ID</th>
                  <th className="py-3 px-4 font-medium">Caption & File</th>
                  <th className="py-3 px-4 font-medium">Verdict</th>
                  <th className="py-3 px-4 font-medium text-right">Score</th>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                      #{item.id}
                    </td>
                    <td className="py-3 px-4 max-w-md">
                      <div className="font-medium text-slate-900 truncate">
                        {item.caption || '(No caption)'}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {item.originalFilename}
                        {item.width && item.height ? ` · ${item.width}×${item.height}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {item.verdict ? (
                        <VerdictIndicator verdict={item.verdict} size="sm" />
                      ) : (
                        <span className="text-xs text-slate-500">{item.status}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {typeof item.confidenceScore === 'number'
                        ? `${item.confidenceScore}%`
                        : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onNavigate('results', item.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                        >
                          <span>View</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                        {item.verdict && (
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(item.id)}
                            title="Download PDF"
                            className="p-1 text-slate-500 hover:text-slate-800"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          title="Delete record"
                          className="p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
