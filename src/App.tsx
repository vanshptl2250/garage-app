import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { isSupabaseConfigured } from '@/lib/supabase';
import { AuthProvider } from '@/context/AuthContext';
import { GarageProvider } from '@/context/GarageContext';
import { ToastProvider } from '@/context/ToastContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { GarageAppLayout } from '@/components/layout/GarageAppLayout';
import { AdminProtectedRoute, GarageProtectedRoute } from '@/components/layout/ProtectedRoute';
import { SetupRequiredPage } from '@/pages/SetupRequiredPage';

// ── Auth Pages ───────────────────────────────────────────────
const GarageLoginPage    = lazy(() => import('@/pages/GarageLoginPage').then((m) => ({ default: m.GarageLoginPage })));
const GarageRegisterPage = lazy(() => import('@/pages/GarageRegisterPage').then((m) => ({ default: m.GarageRegisterPage })));
const AdminLoginPage     = lazy(() => import('@/pages/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage })));
const ForgotPasswordPage = lazy(() => import('@/pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage  = lazy(() => import('@/pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })));

// ── Platform Admin Pages ─────────────────────────────────────
const PlatformDashboardPage     = lazy(() => import('@/pages/platform/PlatformDashboardPage').then((m) => ({ default: m.PlatformDashboardPage })));
const GaragesManagementPage     = lazy(() => import('@/pages/platform/GaragesManagementPage').then((m) => ({ default: m.GaragesManagementPage })));
const PlatformUserManagementPage= lazy(() => import('@/pages/platform/PlatformUserManagementPage').then((m) => ({ default: m.PlatformUserManagementPage })));
const PlatformActivityLogsPage  = lazy(() => import('@/pages/ActivityLogsPage').then((m) => ({ default: m.ActivityLogsPage })));
const PlatformReportsPage       = lazy(() => import('@/pages/platform/PlatformReportsPage').then((m) => ({ default: m.PlatformReportsPage })));
const PlatformSubscriptionsPage = lazy(() => import('@/pages/platform/PlatformSubscriptionsPage').then((m) => ({ default: m.PlatformSubscriptionsPage })));
const PlatformSettingsPage      = lazy(() => import('@/pages/platform/PlatformSettingsPage').then((m) => ({ default: m.PlatformSettingsPage })));

// ── Garage App Pages ─────────────────────────────────────────
const DashboardPage      = lazy(() => import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const CustomersPage      = lazy(() => import('@/pages/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const VehiclesPage       = lazy(() => import('@/pages/VehiclesPage').then((m) => ({ default: m.VehiclesPage })));
const RepairJobsPage     = lazy(() => import('@/pages/RepairJobsPage').then((m) => ({ default: m.RepairJobsPage })));
const CreateRepairJobPage= lazy(() => import('@/pages/CreateRepairJobPage').then((m) => ({ default: m.CreateRepairJobPage })));
const SparePartsPage     = lazy(() => import('@/pages/SparePartsPage').then((m) => ({ default: m.SparePartsPage })));
const ScannerPage        = lazy(() => import('@/pages/ScannerPage').then((m) => ({ default: m.ScannerPage })));
const LabourServicesPage = lazy(() => import('@/pages/LabourServicesPage').then((m) => ({ default: m.LabourServicesPage })));
const MechanicsPage      = lazy(() => import('@/pages/MechanicsPage').then((m) => ({ default: m.MechanicsPage })));
const InvoicesPage       = lazy(() => import('@/pages/InvoicesPage').then((m) => ({ default: m.InvoicesPage })));
const PaymentsPage       = lazy(() => import('@/pages/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const SuppliersPage      = lazy(() => import('@/pages/SuppliersPage').then((m) => ({ default: m.SuppliersPage })));
const ReportsPage        = lazy(() => import('@/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const SettingsPage       = lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const ActivityLogsPage   = lazy(() => import('@/pages/ActivityLogsPage').then((m) => ({ default: m.ActivityLogsPage })));
const StaffManagementPage= lazy(() => import('@/pages/app/StaffManagementPage').then((m) => ({ default: m.StaffManagementPage })));
const ProfilePage        = lazy(() => import('@/pages/app/ProfilePage').then((m) => ({ default: m.ProfilePage })));

function PageLoader() {
  return (
    <div className="flex items-center justify-center py-16">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
    </div>
  );
}

export function App() {
  if (!isSupabaseConfigured) {
    return <SetupRequiredPage />;
  }

  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <GarageProvider>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                {/* ── Auth Routes ───────────────────────────────── */}
                <Route path="/login"           element={<GarageLoginPage />} />
                <Route path="/register"        element={<GarageRegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password"  element={<ResetPasswordPage />} />
                <Route path="/admin/login"     element={<AdminLoginPage />} />

                {/* ── Platform Admin Panel ─────────────────────── */}
                <Route
                  path="/admin"
                  element={
                    <AdminProtectedRoute>
                      <AppLayout />
                    </AdminProtectedRoute>
                  }
                >
                  <Route index element={<Navigate to="/admin/dashboard" replace />} />
                  <Route path="dashboard"     element={<PlatformDashboardPage />} />
                  <Route path="garages"       element={<GaragesManagementPage />} />
                  <Route path="users"         element={<PlatformUserManagementPage />} />
                  <Route path="analytics"     element={<PlatformReportsPage />} />
                  <Route path="activity-logs" element={<PlatformActivityLogsPage />} />
                  <Route path="reports"       element={<PlatformReportsPage />} />
                  <Route path="subscriptions" element={<PlatformSubscriptionsPage />} />
                  <Route path="settings"      element={<PlatformSettingsPage />} />
                </Route>

                {/* ── Garage Application ───────────────────────── */}
                <Route
                  path="/app"
                  element={
                    <GarageProtectedRoute>
                      <GarageAppLayout />
                    </GarageProtectedRoute>
                  }
                >
                  <Route index element={<Navigate to="/app/dashboard" replace />} />
                  <Route path="dashboard"      element={<DashboardPage />} />
                  <Route path="customers"      element={<CustomersPage />} />
                  <Route path="vehicles"       element={<VehiclesPage />} />
                  <Route path="repair-jobs"    element={<RepairJobsPage />} />
                  <Route path="repair-jobs/new" element={<CreateRepairJobPage />} />
                  <Route path="inventory"      element={<SparePartsPage />} />
                  <Route path="qr-scanner"     element={<ScannerPage />} />
                  <Route path="labour-services" element={<LabourServicesPage />} />
                  <Route path="mechanics"      element={<MechanicsPage />} />
                  <Route path="invoices"       element={<InvoicesPage />} />
                  <Route path="payments"       element={<PaymentsPage />} />
                  <Route path="suppliers"      element={<SuppliersPage />} />
                  <Route path="reports"        element={<ReportsPage />} />
                  <Route path="activity-logs"  element={<ActivityLogsPage />} />
                  <Route path="staff"          element={<StaffManagementPage />} />
                  <Route path="settings"       element={<SettingsPage />} />
                  <Route path="profile"        element={<ProfilePage />} />
                </Route>

                {/* ── Catch-all ─────────────────────────────────── */}
                <Route path="/" element={<Navigate to="/login" replace />} />
                <Route path="*" element={<Navigate to="/login" replace />} />
              </Routes>
            </Suspense>
          </GarageProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
