import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Mail, Bike, ShieldCheck, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export function ForgotPasswordPage() {
  const [searchParams] = useSearchParams();
  const isAdminPortal = searchParams.get('portal') === 'admin';
  const backPath = isAdminPortal ? '/admin/login' : '/login';

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError('Please enter your registered email address.');
      return;
    }

    setLoading(true);
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(trimmed, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);

    if (resetErr) {
      const msg = resetErr.message.toLowerCase().includes('rate limit')
        ? 'Email rate limit reached on Supabase default mailer. Wait a moment or configure Custom SMTP (e.g. Gmail SMTP) in Supabase Authentication settings.'
        : resetErr.message;
      setError(msg);
      return;
    }

    setSent(true);
  };

  return (
    <div
      className={`min-h-screen flex items-center justify-center px-4 py-10 ${
        isAdminPortal ? 'bg-slate-950' : 'bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900'
      }`}
    >
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-8">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-lg ${
                isAdminPortal ? 'bg-indigo-600' : 'bg-blue-600'
              }`}
            >
              {isAdminPortal ? (
                <ShieldCheck className="h-7 w-7" aria-hidden="true" />
              ) : (
                <Bike className="h-7 w-7" aria-hidden="true" />
              )}
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">
                {isAdminPortal ? 'Platform Admin Portal' : 'Garage Pro'}
              </h1>
              <p className="text-xs text-slate-400">
                {isAdminPortal ? 'Garage Pro SaaS — System Administration' : 'Two-Wheeler Management SaaS'}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white shadow-2xl p-8">
          {sent ? (
            <div className="text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-600">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">Check Your Email</h2>
              <p className="text-sm text-slate-600">
                If an account exists for <strong>{email.trim().toLowerCase()}</strong>, we have sent a password
                reset link. Open the link in your inbox (or check your <strong>Spam / Promotions</strong> folder) to
                set a new password.
              </p>
              <Link
                to={backPath}
                className={`mt-2 inline-flex items-center justify-center gap-1.5 rounded-lg px-5 py-2.5 text-sm font-semibold text-white transition ${
                  isAdminPortal ? 'bg-slate-900 hover:bg-slate-800' : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Sign In
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-6 text-center">
                <h2 className="text-2xl font-bold text-slate-900">Forgot Password</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Enter your account email address and we will send you a password reset link.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
                >
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="reset-email" className="block text-sm font-medium text-slate-700 mb-1">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="reset-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      enterKeyHint="done"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none transition"
                      placeholder={isAdminPortal ? 'admin@example.com' : 'you@garage.com'}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className={`w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60 transition ${
                    isAdminPortal ? 'bg-slate-900 hover:bg-slate-800' : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {loading ? 'Sending reset link...' : 'Send Password Reset Link'}
                </button>
              </form>

              <div className="mt-6 text-center">
                <Link
                  to={backPath}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back to Sign In
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
