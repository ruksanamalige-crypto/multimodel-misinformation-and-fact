import { useEffect, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { ArrowUpRight, Plus, RefreshCw } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { DashboardResponse, PageRoute } from '../types/verification.ts';
import { VerdictIndicator } from '../components/VerdictBadge.tsx';

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement);

interface DashboardPageProps {
  onNavigate: (page: PageRoute, verificationId?: number) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/dashboard');
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to load dashboard');
      setData(body as DashboardResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
          <div className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 space-y-3">
        <p className="text-sm font-semibold text-red-700">Dashboard Error</p>
        <p className="text-sm text-slate-600">{error}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800"
        >
          Retry
        </button>
      </div>
    );
  }

  const stats = data?.stats ?? {
    totalRequests: 0,
    completedCount: 0,
    trueCount: 0,
    misleadingCount: 0,
    falseCount: 0,
    insufficientCount: 0,
    averageConfidence: 0,
  };

  const doughnutData = {
    labels: ['TRUE', 'MISLEADING', 'FALSE', 'INSUFFICIENT_EVIDENCE'],
    datasets: [
      {
        data: [
          stats.trueCount,
          stats.misleadingCount,
          stats.falseCount,
          stats.insufficientCount,
        ],
        backgroundColor: ['#16A34A', '#D97706', '#DC2626', '#64748B'],
        borderWidth: 0,
      },
    ],
  };

  const recentCompleted = (data?.recentVerifications ?? []).filter(
    (v) => typeof v.confidenceScore === 'number',
  );

  const barData = {
    labels: recentCompleted.map((v) => `#${v.id}`),
    datasets: [
      {
        label: 'Confidence Index (0-100)',
        data: recentCompleted.map((v) => v.confidenceScore ?? 0),
        backgroundColor: '#1E3A8A',
        borderRadius: 6,
      },
    ],
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Verification Analytics Dashboard</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Live statistics aggregated from your Cloud SQL PostgreSQL verification records.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F172A] text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Verification</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Requests</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {stats.totalRequests}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-emerald-700 font-medium">TRUE</div>
          <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {stats.trueCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-amber-700 font-medium">MISLEADING</div>
          <div className="text-2xl font-bold text-amber-700 tabular-nums mt-1">
            {stats.misleadingCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-red-700 font-medium">FALSE</div>
          <div className="text-2xl font-bold text-red-700 tabular-nums mt-1">
            {stats.falseCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-600 font-medium">INSUFFICIENT</div>
          <div className="text-2xl font-bold text-slate-700 tabular-nums mt-1">
            {stats.insufficientCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Avg Confidence</div>
          <div className="text-2xl font-bold text-blue-900 tabular-nums mt-1">
            {stats.averageConfidence}%
          </div>
        </div>
      </div>

      {stats.totalRequests === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">No verification records yet</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Upload an image and caption to run your first multimodal verification. Live statistics
            and verdict charts will populate automatically.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('upload')}
            className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
          >
            Upload First Image
          </button>
        </div>
      ) : (
        <>
          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Verdict Distribution</h2>
              <div className="h-64 flex items-center justify-center">
                {stats.completedCount > 0 ? (
                  <Doughnut
                    data={doughnutData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: { legend: { position: 'bottom' } },
                    }}
                  />
                ) : (
                  <p className="text-sm text-slate-500">No completed verdicts yet.</p>
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">
                Recent Confidence Index Scores
              </h2>
              <div className="h-64">
                {recentCompleted.length > 0 ? (
                  <Bar
                    data={barData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      scales: { y: { min: 0, max: 100 } },
                      plugins: { legend: { display: false } },
                    }}
                  />
                ) : (
                  <div className="h-full flex items-center justify-center">
                    <p className="text-sm text-slate-500">Complete a verification to view scores.</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Recent Verifications + Activity Log */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Recent Verifications</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('history')}
                  className="text-xs font-medium text-blue-700 hover:text-blue-800"
                >
                  View all history
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">ID</th>
                      <th className="py-2.5 px-4 font-medium">Image / Caption</th>
                      <th className="py-2.5 px-4 font-medium">Verdict</th>
                      <th className="py-2.5 px-4 font-medium text-right">Score</th>
                      <th className="py-2.5 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data?.recentVerifications ?? []).map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                          #{item.id}
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="font-medium text-slate-900 truncate">
                            {item.caption || item.originalFilename}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {item.originalFilename}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {item.verdict ? (
                            <VerdictIndicator verdict={item.verdict} size="sm" />
                          ) : (
                            <span className="text-xs text-slate-500">{item.status}</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700">
                          {typeof item.confidenceScore === 'number'
                            ? `${item.confidenceScore}%`
                            : '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onNavigate('results', item.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                          >
                            <span>Open</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">Recent Activity</h2>
              <div className="space-y-3">
                {(data?.recentActivity ?? []).map((act) => (
                  <div
                    key={act.id}
                    className="pb-3 border-b border-slate-100 last:border-0 last:pb-0 space-y-1"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">{act.action}</span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        #{act.verificationId}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{act.details}</p>
                    <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {new Date(act.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
