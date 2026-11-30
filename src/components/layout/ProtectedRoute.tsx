import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { isPlatformAdmin, isGarageStaff } from '@/lib/permissions';

function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <div className="text-center">
        <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
        <p className="mt-3 text-sm font-medium text-slate-600">Verifying session and permissions...</p>
      </div>
    </div>
  );
}

/** Protects /admin/* — platform admin only */
export function AdminProtectedRoute({
  children,
  requireSuperAdmin = false,
}: {
  children: React.ReactNode;
  requireSuperAdmin?: boolean;
}) {
  const { user, profile, role, platformRole, loading } = useAuth();

  if (loading) return <AuthLoadingScreen />;

  if (!user || !profile || !profile.is_active || !role) {
    return <Navigate to="/admin/login" replace />;
  }

  const isVerifiedPlatformAdmin =
    platformRole === 'super_admin' || platformRole === 'admin' || isPlatformAdmin(role);

  if (!isVerifiedPlatformAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Access Denied</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            You do not have authorization to access this area.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            {isGarageStaff(role) && (
              <Link
                to="/app/dashboard"
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Return to Garage App
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (requireSuperAdmin && platformRole !== 'super_admin' && role !== 'super_admin') {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm mt-10">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">Super Admin Access Required</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          This action requires Super Admin privileges.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}

/** Protects /app/* — garage staff OR platform super_admin (no garage required for super_admin) */
export function GarageProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, profile, role, isSuperAdmin, garageId, loading } = useAuth();

  if (loading) return <AuthLoadingScreen />;

  if (!user || !profile || !profile.is_active || !role) {
    return <Navigate to="/login" replace />;
  }

  if (isSuperAdmin) {
    return <>{children}</>;
  }

  if (!isGarageStaff(role)) {
    if (isPlatformAdmin(role)) {
      return <Navigate to="/admin/dashboard" replace />;
    }
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Access Denied</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            You do not have permission to access the garage application.
          </p>
        </div>
      </div>
    );
  }

  if (!garageId) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">No Garage Linked</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Your account is not linked to any garage. Please contact your garage owner or register a garage.
          </p>
          <div className="mt-5">
            <Link
              to="/register"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Register a Garage
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

// Backwards compat alias
export const ProtectedRoute = AdminProtectedRoute;
