import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Bike,
  Wrench,
  PlusCircle,
  Package,
  QrCode,
  Hammer,
  UserCog,
  FileText,
  CreditCard,
  Truck,
  BarChart3,
  ShieldCheck,
  History,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { isAdminRole, ROLE_LABELS } from '@/lib/permissions';

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
}

export function AppLayout() {
  const { profile, role, signOut } = useAuth();
  const { settings } = useGarage();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isAdmin = isAdminRole(role);

  // Strictly match Section 19 Sidebar Navigation (Admin Panel vs User Panel)
  const adminNavItems: NavItem[] = [
    { label: 'Dashboard', to: '/dashboard', icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Customers', to: '/customers', icon: <Users className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Vehicles', to: '/vehicles', icon: <Bike className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Repair Jobs', to: '/repair-jobs', icon: <Wrench className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Spare Parts', to: '/spare-parts', icon: <Package className="h-4 w-4" aria-hidden="true" /> },
    { label: 'QR Scanner', to: '/scanner', icon: <QrCode className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Labour Services', to: '/labour-services', icon: <Hammer className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Mechanics', to: '/mechanics', icon: <UserCog className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Invoices', to: '/invoices', icon: <FileText className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Payments', to: '/payments', icon: <CreditCard className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Suppliers', to: '/suppliers', icon: <Truck className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Reports', to: '/reports', icon: <BarChart3 className="h-4 w-4" aria-hidden="true" /> },
    { label: 'User Management', to: '/users', icon: <ShieldCheck className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Activity Logs', to: '/activity-logs', icon: <History className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Settings', to: '/settings', icon: <Settings className="h-4 w-4" aria-hidden="true" /> },
  ];

  const userNavItems: NavItem[] = [
    { label: 'Dashboard', to: '/dashboard', icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Customers', to: '/customers', icon: <Users className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Vehicles', to: '/vehicles', icon: <Bike className="h-4 w-4" aria-hidden="true" /> },
    { label: 'New Repair Job', to: '/repair-jobs/new', icon: <PlusCircle className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Repair Jobs', to: '/repair-jobs', icon: <Wrench className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Spare Parts', to: '/spare-parts', icon: <Package className="h-4 w-4" aria-hidden="true" /> },
    { label: 'QR Scanner', to: '/scanner', icon: <QrCode className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Invoices', to: '/invoices', icon: <FileText className="h-4 w-4" aria-hidden="true" /> },
    { label: 'Payments', to: '/payments', icon: <CreditCard className="h-4 w-4" aria-hidden="true" /> },
  ];

  const navItems = isAdmin ? adminNavItems : userNavItems;

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  const renderNavLinks = (onNavigate?: () => void) => (
    <ul className="space-y-1 px-3 py-4">
      {navItems.map((item) => (
        <li key={item.to}>
          <NavLink
            to={item.to}
            end={item.to === '/repair-jobs'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`
            }
          >
            {item.icon}
            <span className="truncate">{item.label}</span>
          </NavLink>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <a
        href="#main-content"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop Fixed Navy Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-900 text-white border-r border-slate-800">
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-4">
          {settings?.logo_url ? (
            <img
              src={settings.logo_url}
              alt={settings.garage_name}
              className="h-9 w-9 rounded-lg object-cover bg-white shrink-0"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Bike className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">
              {settings?.garage_name || 'Two-Wheeler Garage Pro'}
            </p>
            <p className="text-[11px] font-medium uppercase tracking-wider text-blue-300">
              {isAdmin ? 'Admin Panel' : 'Staff Panel'}
            </p>
          </div>
        </div>

        <nav aria-label="Primary" className="flex-1 overflow-y-auto">
          {renderNavLinks()}
        </nav>

        <div className="border-t border-slate-800 p-3">
          <div className="mb-2 rounded-lg bg-slate-800/70 px-3 py-2">
            <p className="truncate text-xs font-semibold text-white">{profile?.full_name || 'Staff'}</p>
            <p className="text-[11px] text-slate-400">{role ? ROLE_LABELS[role] : 'Staff'}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-red-950/60 hover:text-red-200 transition"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile Navigation"
            className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-slate-900 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600">
                  <Bike className="h-4 w-4" aria-hidden="true" />
                </div>
                <span className="truncate text-sm font-bold">
                  {settings?.garage_name || 'Two-Wheeler Garage Pro'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Mobile Primary" className="flex-1 overflow-y-auto">
              {renderNavLinks(() => setMobileMenuOpen(false))}
            </nav>
            <div className="border-t border-slate-800 p-3">
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-red-950/60 hover:text-red-200"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="hidden sm:block">
              <p className="text-xs font-medium text-slate-500">
                {settings?.opening_hours || 'Two-Wheeler Service & Billing Suite'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <NavLink
              to="/repair-jobs/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-blue-700 transition"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>New Job</span>
            </NavLink>
            <NavLink
              to="/scanner"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <QrCode className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span className="hidden sm:inline">Scan Part</span>
            </NavLink>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 lg:p-8 focus:outline-none">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
