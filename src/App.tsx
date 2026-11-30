import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { isSupabaseConfigured } from '@/lib/supabase';
import { AuthProvider } from '@/context/AuthContext';
import { GarageProvider } from '@/context/GarageContext';
import { ToastProvider } from '@/context/ToastContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { SetupRequiredPage } from '@/pages/SetupRequiredPage';
import { LoginPage } from '@/pages/LoginPage';

const DashboardPage = lazy(() => import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const CustomersPage = lazy(() => import('@/pages/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const VehiclesPage = lazy(() => import('@/pages/VehiclesPage').then((m) => ({ default: m.VehiclesPage })));
const RepairJobsPage = lazy(() => import('@/pages/RepairJobsPage').then((m) => ({ default: m.RepairJobsPage })));
const CreateRepairJobPage = lazy(() =>
  import('@/pages/CreateRepairJobPage').then((m) => ({ default: m.CreateRepairJobPage })),
);
const SparePartsPage = lazy(() => import('@/pages/SparePartsPage').then((m) => ({ default: m.SparePartsPage })));
const ScannerPage = lazy(() => import('@/pages/ScannerPage').then((m) => ({ default: m.ScannerPage })));
const LabourServicesPage = lazy(() =>
  import('@/pages/LabourServicesPage').then((m) => ({ default: m.LabourServicesPage })),
);
const MechanicsPage = lazy(() => import('@/pages/MechanicsPage').then((m) => ({ default: m.MechanicsPage })));
const InvoicesPage = lazy(() => import('@/pages/InvoicesPage').then((m) => ({ default: m.InvoicesPage })));
const PaymentsPage = lazy(() => import('@/pages/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const SuppliersPage = lazy(() => import('@/pages/SuppliersPage').then((m) => ({ default: m.SuppliersPage })));
const ReportsPage = lazy(() => import('@/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const UserManagementPage = lazy(() =>
  import('@/pages/UserManagementPage').then((m) => ({ default: m.UserManagementPage })),
);
const ActivityLogsPage = lazy(() =>
  import('@/pages/ActivityLogsPage').then((m) => ({ default: m.ActivityLogsPage })),
);
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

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
                <Route path="/login" element={<LoginPage />} />

                <Route
                  element={
                    <ProtectedRoute>
                      <AppLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/customers" element={<CustomersPage />} />
                  <Route path="/vehicles" element={<VehiclesPage />} />
                  <Route path="/repair-jobs" element={<RepairJobsPage />} />
                  <Route path="/repair-jobs/new" element={<CreateRepairJobPage />} />
                  <Route path="/spare-parts" element={<SparePartsPage />} />
                  <Route path="/scanner" element={<ScannerPage />} />
                  <Route path="/invoices" element={<InvoicesPage />} />
                  <Route path="/payments" element={<PaymentsPage />} />

                  {/* Admin-Only Protected Routes */}
                  <Route
                    path="/labour-services"
                    element={
                      <ProtectedRoute requireAdmin>
                        <LabourServicesPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/mechanics"
                    element={
                      <ProtectedRoute requireAdmin>
                        <MechanicsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/suppliers"
                    element={
                      <ProtectedRoute requireAdmin>
                        <SuppliersPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/reports"
                    element={
                      <ProtectedRoute requireAdmin>
                        <ReportsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/users"
                    element={
                      <ProtectedRoute requireAdmin>
                        <UserManagementPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/activity-logs"
                    element={
                      <ProtectedRoute requireAdmin>
                        <ActivityLogsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedRoute requireAdmin>
                        <SettingsPage />
                      </ProtectedRoute>
                    }
                  />
                </Route>

                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </Suspense>
          </GarageProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
