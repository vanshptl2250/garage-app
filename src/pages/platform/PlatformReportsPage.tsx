import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  AlertTriangle,
  Building2,
  Activity,
  Users,
  CheckCircle,
  XCircle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { supabase } from '@/lib/supabase';
import { ROLE_LABELS } from '@/lib/permissions';
import type { AppRole } from '@/types/database';

interface DailyPoint {
  day: string;
  logins?: number;
  registrations?: number;
}

interface GarageUsageRow {
  id: string;
  name: string;
  owner_name: string;
  status: 'active' | 'inactive' | 'suspended';
  created_at: string;
  staff_count: number;
  repair_jobs_count: number;
  invoices_count: number;
}

interface RecentLoginRow {
  id: string;
  logged_in_at: string;
  full_name: string | null;
  email: string | null;
  role: AppRole | null;
  garage_name: string | null;
}

interface AnalyticsData {
  daily_logins: DailyPoint[];
  daily_registrations: DailyPoint[];
  garage_usage: GarageUsageRow[];
  recent_logins: RecentLoginRow[];
}

export function PlatformReportsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data: res, error: rpcErr } = await supabase.rpc('get_platform_analytics');
    if (rpcErr) {
      setError(rpcErr.message);
    } else if (res) {
      setData(res as AnalyticsData);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const mergedTrend = (data?.daily_logins ?? []).map((pt, idx) => ({
    day: pt.day.slice(5),
    logins: pt.logins ?? 0,
    registrations: data?.daily_registrations?.[idx]?.registrations ?? 0,
  }));

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-red-700">
        <AlertTriangle className="mx-auto mb-2 h-8 w-8" />
        <p className="font-medium">Failed to load platform analytics</p>
        <p className="mt-1 text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Platform Analytics &amp; Reports</h1>
        <p className="mt-1 text-sm text-slate-500">
          System usage trends, garage adoption counts, and login activity across the SaaS platform.
        </p>
      </div>

      {/* 14-day Login & Registration Trend */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">14-Day Logins &amp; New Garage Registrations</h2>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={mergedTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="day" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Area
                type="monotone"
                dataKey="logins"
                name="User Logins"
                stroke="#4f46e5"
                fill="#c7d2fe"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="registrations"
                name="New Garages"
                stroke="#10b981"
                fill="#a7f3d0"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Per-Garage System Usage Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4 flex items-center gap-2">
          <Building2 className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">Garage Activity Breakdown</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Garage</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Owner</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Status</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase">Staff</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase">Repair Jobs</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase">Invoices</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.garage_usage ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                    No registered garages yet.
                  </td>
                </tr>
              ) : (
                (data?.garage_usage ?? []).map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{g.name}</td>
                    <td className="px-4 py-3 text-slate-600">{g.owner_name}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                          g.status === 'active'
                            ? 'bg-green-100 text-green-700'
                            : g.status === 'suspended'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {g.status === 'active' ? (
                          <CheckCircle className="h-3 w-3" />
                        ) : (
                          <XCircle className="h-3 w-3" />
                        )}
                        {g.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs">{g.staff_count}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs">{g.repair_jobs_count}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900">
                      {g.invoices_count}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Authentication Logins */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4 flex items-center gap-2">
          <Activity className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">Recent User Logins</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Timestamp</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">User</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Role</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Workspace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.recent_logins ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-sm text-slate-500">
                    <Users className="mx-auto mb-2 h-7 w-7 text-slate-300" />
                    No login events recorded yet.
                  </td>
                </tr>
              ) : (
                (data?.recent_logins ?? []).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {new Date(log.logged_in_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{log.full_name || 'User'}</p>
                      <p className="text-xs text-slate-500">{log.email || '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {log.role ? ROLE_LABELS[log.role] || log.role : 'User'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {log.garage_name || (log.role === 'super_admin' ? 'Platform Owner (No Garage)' : '—')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
