import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Bike, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { Modal } from '@/components/ui/Modal';
import { FormField, inputBaseClass } from '@/components/ui/FormField';

export function LoginPage() {
  const { user, signIn, authError, loading } = useAuth();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // First-time Super Admin Bootstrap modal
  const [setupOpen, setSetupOpen] = useState(false);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [bootstrapSecret, setBootstrapSecret] = useState('');
  const [bootstrapping, setBootstrapping] = useState(false);

  if (!loading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    const { error } = await signIn(email, password);
    setSubmitting(false);
    if (error) {
      setFormError(error);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setBootstrapping(true);
    try {
      const { data, error } = await supabase.functions.invoke('bootstrap-super-admin', {
        body: {
          full_name: adminName,
          email: adminEmail,
          phone: adminPhone,
          password: adminPassword,
          bootstrap_secret: bootstrapSecret,
        },
      });

      if (error || data?.error) {
        throw new Error(data?.error || error?.message || 'Bootstrap failed.');
      }

      toast.success('Super Admin created', 'Sign in now using your new Super Admin credentials.');
      setEmail(adminEmail);
      setSetupOpen(false);
    } catch (err) {
      toast.error('Super Admin setup failed', err instanceof Error ? err.message : 'Unable to complete setup.');
    } finally {
      setBootstrapping(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="text-center mb-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg">
            <Bike className="h-8 w-8" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">Two-Wheeler Garage Pro</h1>
          <p className="mt-1 text-sm text-slate-300">Workshop Operations, Inventory &amp; Billing Platform</p>
        </div>

        <div className="rounded-2xl bg-white p-6 sm:p-8 shadow-2xl ring-1 ring-slate-200">
          <h2 className="text-lg font-bold text-slate-900">Sign in to your account</h2>
          <p className="mt-1 text-xs text-slate-500">
            Accounts are provisioned securely by your garage administrator.
          </p>

          {(formError || authError) && (
            <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {formError || authError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="login-email" className="text-sm font-medium text-slate-700">
                Email Address
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@yourgarage.com"
                className={inputBaseClass}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="text-sm font-medium text-slate-700">
                  Password
                </label>
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-describedby="password-visibility-warning"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  {showPassword ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Hide password
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Show password
                    </>
                  )}
                </button>
              </div>
              <span id="password-visibility-warning" className="visually-hidden">
                Warning: showing your password will display it on screen.
              </span>
              <input
                id="login-password"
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
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200 pt-4 flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">New installation?</span>
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Initial Super Admin Setup
            </button>
          </div>
        </div>
      </div>

      <Modal
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        title="Initial Super Admin Setup"
        subtitle="Creates the first Super Admin once using your server-side BOOTSTRAP_SECRET."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleBootstrap} className="space-y-4">
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 flex items-start gap-2">
            <KeyRound className="h-4 w-4 shrink-0 mt-0.5 text-blue-600" aria-hidden="true" />
            <span>
              Protected by the server-side <code className="font-mono font-semibold">bootstrap-super-admin</code> Edge Function. It works only when no Super Admin exists yet.
            </span>
          </div>

          <FormField label="Full Name" required>
            {(props) => (
              <input
                {...props}
                type="text"
                required
                autoComplete="name"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                className={inputBaseClass}
              />
            )}
          </FormField>

          <FormField label="Admin Email" required>
            {(props) => (
              <input
                {...props}
                type="email"
                required
                autoComplete="email"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
                className={inputBaseClass}
              />
            )}
          </FormField>

          <FormField label="Mobile Number">
            {(props) => (
              <input
                {...props}
                type="tel"
                autoComplete="tel"
                value={adminPhone}
                onChange={(e) => setAdminPhone(e.target.value)}
                className={inputBaseClass}
              />
            )}
          </FormField>

          <FormField label="Password" required hint="Minimum 8 characters.">
            {(props) => (
              <input
                {...props}
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                className={inputBaseClass}
              />
            )}
          </FormField>

          <FormField label="Server Bootstrap Secret" required hint="Must match BOOTSTRAP_SECRET in Supabase Edge Function Secrets.">
            {(props) => (
              <input
                {...props}
                type="password"
                required
                value={bootstrapSecret}
                onChange={(e) => setBootstrapSecret(e.target.value)}
                className={inputBaseClass}
              />
            )}
          </FormField>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSetupOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={bootstrapping}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {bootstrapping ? 'Creating Super Admin...' : 'Create Super Admin'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
