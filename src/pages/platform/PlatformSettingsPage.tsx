import { ShieldCheck, Lock, Database, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { ROLE_LABELS } from '@/lib/permissions';

export function PlatformSettingsPage() {
  const { profile, role, platformRole, garageId } = useAuth();

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Platform Settings &amp; Security</h1>
        <p className="mt-1 text-sm text-slate-500">
          Multi-tenant isolation policies, developer privilege model, and Super Admin session status.
        </p>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">Active Platform Administrator</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-lg bg-slate-50 p-4 border border-slate-200 text-sm">
          <div>
            <p className="text-xs text-slate-500">Name</p>
            <p className="font-semibold text-slate-900">{profile?.full_name || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Email</p>
            <p className="font-semibold text-slate-900">{profile?.email || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Verified DB platform_role</p>
            <p className="font-mono font-semibold text-indigo-700">{platformRole || role || 'none'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Linked Garage ID</p>
            <p className="font-mono text-slate-700">{garageId ?? 'None (Developer Account)'}</p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <Lock className="h-5 w-5 text-emerald-600" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">Enforced Multi-Tenant &amp; Access Rules</h2>
        </div>
        <ul className="space-y-2.5 text-sm text-slate-700">
          <li className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              <strong>SQL-Only Super Admin Assignment:</strong> Public registration cannot select{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">super_admin</code> and client updates
              to <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">profiles.platform_role</code> are
              blocked by trigger guard.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              <strong>Strict Garage Membership RLS:</strong> Customer, vehicle, repair job, inventory, invoice, and payment
              tables enforce <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">has_garage_membership(garage_id)</code>.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              <strong>Role-Separated UI Switching:</strong> Interface switching controls render solely when{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs">platform_role = 'super_admin'</code>{' '}
              ({role ? ROLE_LABELS[role] : '—'}).
            </span>
          </li>
        </ul>
      </section>

      <section className="rounded-xl border border-slate-200 bg-slate-900 p-5 text-slate-100 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-300">
          <Database className="h-4 w-4" aria-hidden="true" />
          <span>Manual Developer Super Admin Promotion (Supabase SQL Editor)</span>
        </div>
        <pre className="overflow-x-auto rounded-lg bg-slate-950 p-3 text-xs font-mono text-emerald-300">
{`UPDATE public.profiles
SET platform_role = 'super_admin'
WHERE LOWER(email) = LOWER('your-developer-email@example.com');`}
        </pre>
      </section>
    </div>
  );
}
