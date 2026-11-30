import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { isGarageStaff, isPlatformAdmin } from '@/lib/permissions';
import { inputBaseClass } from '@/components/ui/FormField';

export function AdminLoginPage() {
  const navigate = useNavigate();
  const { user, role, platformRole, passwordRecovery, signIn, authError, loading } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (!loading && passwordRecovery && user) {
    return <Navigate to="/reset-password" replace />;
  }

  const isCurrentPlatformAdmin =
    platformRole === 'super_admin' || platformRole === 'admin' || isPlatformAdmin(role);

  if (!loading && user && role && isCurrentPlatformAdmin) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    const { error, role: signedRole, platformRole: signedPlatformRole } = await signIn(email, password);
    setSubmitting(false);

    if (error) {
      setFormError(error);
      return;
    }

    const authorized =
      signedPlatformRole === 'super_admin' || signedPlatformRole === 'admin' || isPlatformAdmin(signedRole);

    if (!authorized) {
      setFormError('Access denied: Platform Admin credentials are required for this portal.');
      return;
    }

    navigate('/admin/dashboard', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="text-center mb-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg">
            <ShieldCheck className="h-8 w-8" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">Platform Admin Portal</h1>
          <p className="mt-1 text-sm text-slate-400">Garage Pro SaaS — System Administration</p>
        </div>

        <div className="rounded-2xl bg-white p-6 sm:p-8 shadow-2xl ring-1 ring-slate-800">
          <h2 className="text-lg font-bold text-slate-900">Platform Administrator Sign In</h2>
          <p className="mt-1 text-xs text-slate-500">
            Authorized platform owners only. Platform admin roles are provisioned directly in Supabase.
          </p>

          {(formError || authError) && (
            <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {formError || authError}
            </div>
          )}

          {user && isGarageStaff(role) && (
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              You are currently signed in with a Garage account.{' '}
              <Link to="/app/dashboard" className="font-semibold underline">
                Open Garage Dashboard →
              </Link>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="admin-login-email" className="text-sm font-medium text-slate-700">
                Platform Admin Email
              </label>
              <input
                id="admin-login-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@garagepro.com"
                className={inputBaseClass}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="admin-login-password" className="text-sm font-medium text-slate-700">
                  Password
                </label>
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-describedby="admin-pw-warning"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                  {showPassword ? 'Hide password' : 'Show password'}
                </button>
              </div>
                <span id="admin-pw-warning" className="visually-hidden">
                Warning: showing your password will display it on screen.
              </span>
              <input
                id="admin-login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                enterKeyHint="done"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className={inputBaseClass}
              />
              <div className="flex justify-end">
                <Link
                  to="/forgot-password?portal=admin"
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? 'Authenticating...' : 'Sign In to Admin Portal'}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200 pt-4 text-center">
            <Link to="/login" className="text-xs font-medium text-slate-500 hover:text-slate-800">
              ← Go to Garage Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
