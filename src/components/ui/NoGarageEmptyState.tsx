import { Link } from 'react-router-dom';
import { Building2, ArrowRightLeft } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

interface NoGarageEmptyStateProps {
  featureName?: string;
}

/**
 * Shown on the User Site when the Developer Super Admin browses without a garage_id
 * or garage_members record — avoids inventing fake garages or leaking tenant data.
 */
export function NoGarageEmptyState({ featureName = 'This garage feature' }: NoGarageEmptyStateProps) {
  const { isSuperAdmin } = useAuth();

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
        <Building2 className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="text-base font-bold text-slate-900">Garage Membership Required</h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
        {featureName} requires an active garage workspace. Because your developer account intentionally has no{' '}
        <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">garage_id</code>, no placeholder
        garage or tenant records are created.
      </p>
      {isSuperAdmin && (
        <div className="mt-5 flex justify-center">
          <Link
            to="/admin/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 transition"
          >
            <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
            Return to Admin Panel
          </Link>
        </div>
      )}
    </div>
  );
}
