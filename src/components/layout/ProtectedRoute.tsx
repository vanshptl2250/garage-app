import React from 'react';
import { Navigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { isAdminRole } from '@/lib/permissions';

export function ProtectedRoute({
  children,
  requireAdmin = false,
}: {
  children: React.ReactNode;
  requireAdmin?: boolean;
}) {
  const { user, profile, role, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-3 border-blue-600 border-t-transparent" />
          <p className="mt-3 text-sm font-medium text-slate-600">Verifying session and permissions...</p>
        </div>
      </div>
    );
  }

  if (!user || !profile || !profile.is_active || !role) {
    return <Navigate to="/login" replace />;
  }

  if (requireAdmin && !isAdminRole(role)) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm mt-10">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">Administrator Access Required</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          You do not have permission to access administrative configuration, reports, or user management pages.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
