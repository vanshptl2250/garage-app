import { Database, KeyRound, Terminal } from 'lucide-react';
import { supabaseConfigStatus } from '@/lib/supabase';

export function SetupRequiredPage() {
  return (
    <div className="min-h-screen bg-slate-900 px-4 py-12 text-slate-100 flex items-center justify-center">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-800 p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Database className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Supabase Backend Configuration Required</h1>
            <p className="mt-1 text-sm text-slate-300">
              Two-Wheeler Garage Pro uses real Supabase PostgreSQL, Auth, Storage, and Edge Functions—no static sample data is substituted.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-700 bg-slate-900/70 p-4 space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-300">VITE_SUPABASE_URL</span>
            <span className={supabaseConfigStatus.hasUrl ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
              {supabaseConfigStatus.hasUrl ? 'Configured' : 'Missing'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-300">VITE_SUPABASE_ANON_KEY</span>
            <span className={supabaseConfigStatus.hasAnonKey ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
              {supabaseConfigStatus.hasAnonKey ? 'Configured' : 'Missing'}
            </span>
          </div>
        </div>

        <ol className="space-y-3 text-sm text-slate-300 list-decimal list-inside">
          <li>
            Copy <code className="rounded bg-slate-900 px-1.5 py-0.5 text-blue-300">.env.example</code> to{' '}
            <code className="rounded bg-slate-900 px-1.5 py-0.5 text-blue-300">.env</code> and fill in your Supabase project URL and public Anon key (never add the service_role key).
          </li>
          <li>
            Run all SQL migrations in <code className="rounded bg-slate-900 px-1.5 py-0.5 text-blue-300">supabase/migrations/</code> (001 through 004) in your Supabase SQL Editor or via Supabase CLI.
          </li>
          <li>
            Deploy Edge Functions <code className="rounded bg-slate-900 px-1.5 py-0.5 text-blue-300">bootstrap-super-admin</code> and{' '}
            <code className="rounded bg-slate-900 px-1.5 py-0.5 text-blue-300">admin-users</code>, and set{' '}
            <code className="rounded bg-slate-900 px-1.5 py-0.5 text-blue-300">BOOTSTRAP_SECRET</code> in Edge Function secrets.
          </li>
          <li>Restart the Vite development server so the new environment variables load.</li>
        </ol>

        <div className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-xs font-mono text-slate-300 space-y-1">
          <div className="flex items-center gap-2 text-blue-400 font-sans font-semibold mb-1">
            <Terminal className="h-4 w-4" aria-hidden="true" />
            <span>.env template</span>
          </div>
          <p>VITE_SUPABASE_URL=https://your-project-ref.supabase.co</p>
          <p>VITE_SUPABASE_ANON_KEY=eyJ...</p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <KeyRound className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>Once configured, reload this page to sign in or bootstrap your initial Super Admin account.</span>
        </div>
      </div>
    </div>
  );
}
