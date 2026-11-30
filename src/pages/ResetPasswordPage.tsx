import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, Eye, EyeOff, AlertCircle, CheckCircle2, Bike } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { isPlatformAdmin } from '@/lib/permissions';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { user, role, loading: authLoading, updatePassword, clearPasswordRecovery } = useAuth();

  const [sessionReady, setSessionReady] = useState(false);
  const [verifyingToken, setVerifyingToken] = useState(true);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;

    async function verifyRecoveryLink() {
      const url = new URL(window.location.href);
      const searchParams = url.searchParams;
      const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));

      const urlErrorDesc = searchParams.get('error_description') || hashParams.get('error_description');
      if (urlErrorDesc) {
        if (active) {
          setLinkError(urlErrorDesc.replace(/\+/g, ' '));
          setVerifyingToken(false);
        }
        return;
      }

      const tokenHash = searchParams.get('token_hash');
      const tokenType = searchParams.get('type');
      const pkceCode = searchParams.get('code');

      if (tokenHash && tokenType === 'recovery') {
        const { data, error: otpErr } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: 'recovery',
        });
        if (active) {
          if (otpErr) {
            setLinkError(otpErr.message);
          } else if (data.session?.user) {
            setSessionReady(true);
          }
          setVerifyingToken(false);
        }
        return;
      }

      if (pkceCode) {
        const { data, error: codeErr } = await supabase.auth.exchangeCodeForSession(pkceCode);
        if (active) {
          if (codeErr) {
            setLinkError(codeErr.message);
          } else if (data.session?.user) {
            setSessionReady(true);
          }
          setVerifyingToken(false);
        }
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (active) {
        if (data.session?.user) {
          setSessionReady(true);
        }
        setVerifyingToken(false);
      }
    }

    verifyRecoveryLink();
    return () => {
      active = false;
    };
  }, [user]);

  const tooShort = newPassword.length > 0 && newPassword.length < 8;
  const emptySubmit = submitted && newPassword.length === 0;
  const showInvalid = (touched || submitted) && (newPassword.length < 8 || emptySubmit);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSaving(true);
    const { error: updErr } = await updatePassword(newPassword);
    setSaving(false);

    if (updErr) {
      setError(updErr);
      return;
    }

    clearPasswordRecovery();
    setDone(true);
  };

  if (authLoading || verifyingToken) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center px-4">
        <div className="text-center text-white">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
          <p className="mt-3 text-sm text-slate-300">Verifying password reset link...</p>
        </div>
      </div>
    );
  }

  const hasValidRecoverySession = Boolean((user || sessionReady) && !linkError);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="flex justify-center mb-8">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg">
              <Bike className="h-7 w-7" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Garage Pro</h1>
              <p className="text-xs text-slate-400">Account Security</p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white shadow-2xl p-8">
          {done ? (
            <div className="text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-600">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">Password Updated</h2>
              <p className="text-sm text-slate-600">
                Your password has been updated successfully. You can now continue with your new password.
              </p>
              <button
                type="button"
                onClick={() => navigate(isPlatformAdmin(role) ? '/admin/dashboard' : '/app/dashboard', { replace: true })}
                className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition"
              >
                Continue to Dashboard
              </button>
            </div>
          ) : !hasValidRecoverySession ? (
            <div className="text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                <AlertCircle className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">Reset Link Expired or Invalid</h2>
              <p className="text-sm text-slate-600">
                {linkError || 'This password recovery link has expired or already been used. Request a fresh reset link to continue.'}
              </p>
              <div className="flex flex-col gap-2">
                <Link
                  to="/forgot-password"
                  className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition"
                >
                  Request New Reset Link
                </Link>
                <Link
                  to="/login"
                  className="text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Back to Sign In
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-6 text-center">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <KeyRound className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="text-2xl font-bold text-slate-900">Set New Password</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Enter a new password for <strong>{user?.email}</strong>.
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
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="new-password" className="block text-sm font-medium text-slate-700">
                      New Password
                    </label>
                    <button
                      type="button"
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((p) => !p)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                      {showPassword ? 'Hide password' : 'Show password'}
                    </button>
                  </div>
                  <p id="new-password-hint" className="text-xs text-slate-500 mb-1.5">
                    Minimum 8 characters.
                  </p>
                  <input
                    id="new-password"
                    name="new-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    enterKeyHint="done"
                    required
                    minLength={8}
                    aria-invalid={showInvalid ? 'true' : 'false'}
                    aria-describedby={showInvalid ? 'new-password-hint new-password-error' : 'new-password-hint'}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    onBlur={() => setTouched(true)}
                    className={`w-full rounded-lg border px-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition ${
                      showInvalid
                        ? 'border-red-500 focus:border-red-600 focus:ring-2 focus:ring-red-500/20'
                        : 'border-slate-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20'
                    }`}
                    placeholder="Enter at least 8 characters"
                  />
                  {showInvalid && (
                    <p id="new-password-error" className="mt-1 text-xs font-medium text-red-600">
                      {tooShort || emptySubmit ? 'Password must be at least 8 characters.' : 'Enter a valid password.'}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition"
                >
                  {saving ? 'Updating password...' : 'Reset Password'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
