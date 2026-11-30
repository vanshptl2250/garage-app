import React from 'react';
import { BarChart3 } from 'lucide-react';

export function PlatformReportsPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Platform Reports</h1>
        <p className="mt-1 text-sm text-slate-500">Aggregate analytics across all garages</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-12 text-center shadow-xs">
        <BarChart3 className="mx-auto mb-3 h-12 w-12 text-slate-300" />
        <h2 className="text-lg font-semibold text-slate-700">Coming Soon</h2>
        <p className="mt-1 text-sm text-slate-500">Platform-wide reports and analytics will be available here.</p>
      </div>
    </div>
  );
}
