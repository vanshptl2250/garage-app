import React, { useEffect, useState } from 'react';
import { Building2, Users, Activity, FileText, TrendingUp, ShieldCheck, AlertTriangle, CheckCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface PlatformStats {
  total_garages: number;
  active_garages: number;
  inactive_garages: number;
  suspended_garages: number;
  total_users: number;
  total_staff: number;
  total_repair_jobs: number;
  total_invoices: number;
  today_logins: number;
  month_logins: number;
}

function StatCard({
  label,
  value,
  icon,
  color = 'blue',
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  color?: 'blue' | 'green' | 'red' | 'amber' | 'indigo' | 'purple';
}) {
  const colorMap = {
    blue:   'bg-blue-50 text-blue-600',
    green:  'bg-green-50 text-green-600',
    red:    'bg-red-50 text-red-600',
    amber:  'bg-amber-50 text-amber-600',
    indigo: 'bg-indigo-50 text-indigo-600',
    purple: 'bg-purple-50 text-purple-600',
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-center gap-3">
        <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${colorMap[color]}`}>{icon}</div>
        <div>
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="text-2xl font-bold text-slate-900">{value.toLocaleString()}</p>
        </div>
      </div>
    </div>
  );
}

export function PlatformDashboardPage() {
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .rpc('get_platform_stats')
      .then(({ data, error: err }) => {
        if (err) setError(err.message);
        else setStats(data as PlatformStats);
        setLoading(false);
      });
  }, []);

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
        <p className="font-medium">Failed to load platform stats</p>
        <p className="mt-1 text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Platform Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">System-wide analytics and health overview</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <StatCard label="Total Garages"    value={stats?.total_garages ?? 0}    icon={<Building2 className="h-5 w-5" />}   color="indigo" />
        <StatCard label="Active Garages"   value={stats?.active_garages ?? 0}   icon={<CheckCircle className="h-5 w-5" />} color="green" />
        <StatCard label="Inactive Garages" value={stats?.inactive_garages ?? 0} icon={<AlertTriangle className="h-5 w-5" />} color="amber" />
        <StatCard label="Suspended"        value={stats?.suspended_garages ?? 0} icon={<ShieldCheck className="h-5 w-5" />} color="red" />
        <StatCard label="Total Users"      value={stats?.total_users ?? 0}      icon={<Users className="h-5 w-5" />}       color="blue" />
        <StatCard label="Active Staff"     value={stats?.total_staff ?? 0}      icon={<Users className="h-5 w-5" />}       color="purple" />
        <StatCard label="Total Repair Jobs" value={stats?.total_repair_jobs ?? 0} icon={<TrendingUp className="h-5 w-5" />} color="blue" />
        <StatCard label="Total Invoices"   value={stats?.total_invoices ?? 0}   icon={<FileText className="h-5 w-5" />}    color="indigo" />
        <StatCard label="Logins Today"     value={stats?.today_logins ?? 0}     icon={<Activity className="h-5 w-5" />}    color="green" />
        <StatCard label="Logins This Month" value={stats?.month_logins ?? 0}    icon={<Activity className="h-5 w-5" />}    color="blue" />
      </div>
    </div>
  );
}
