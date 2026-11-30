import React, { useEffect, useState, useCallback } from 'react';
import { BookOpen, Building2, CheckCircle, AlertTriangle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Subscription, SubscriptionPlan, SubscriptionStatus } from '@/types/database';

interface SubRow extends Subscription {
  garage_name: string | null;
}

const PLAN_BADGE: Record<SubscriptionPlan, string> = {
  free:       'bg-slate-100 text-slate-700',
  basic:      'bg-blue-100 text-blue-700',
  pro:        'bg-indigo-100 text-indigo-700',
  enterprise: 'bg-purple-100 text-purple-700',
};

const STATUS_BADGE: Record<SubscriptionStatus, string> = {
  active:    'bg-green-100 text-green-700',
  expired:   'bg-red-100 text-red-700',
  cancelled: 'bg-slate-100 text-slate-700',
  trial:     'bg-amber-100 text-amber-700',
};

export function PlatformSubscriptionsPage() {
  const [subscriptions, setSubscriptions] = useState<SubRow[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchSubs = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('subscriptions')
      .select('*, garages(name)')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setSubscriptions(
        (data as unknown[]).map((s: unknown) => {
          const row = s as Subscription & { garages: { name: string } | null };
          return { ...row, garage_name: row.garages?.name ?? null };
        }),
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => { fetchSubs(); }, [fetchSubs]);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Subscriptions</h1>
        <p className="mt-1 text-sm text-slate-500">{subscriptions.length} garage subscriptions</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Garage</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Plan</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Status</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Started</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Expires</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {subscriptions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                    <BookOpen className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                    No subscriptions yet
                  </td>
                </tr>
              ) : (
                subscriptions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-900">
                        <Building2 className="h-3.5 w-3.5 text-slate-400" />
                        {s.garage_name ?? 'Unknown Garage'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold uppercase ${PLAN_BADGE[s.plan]}`}>
                        {s.plan}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[s.status]}`}>
                        {s.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(s.starts_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {s.expires_at ? new Date(s.expires_at).toLocaleDateString() : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
