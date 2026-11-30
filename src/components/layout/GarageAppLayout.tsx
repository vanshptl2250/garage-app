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
  Settings,
  LogOut,
  Menu,
  X,
  UserCircle,
  ShieldCheck,
  ArrowRightLeft,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { isGarageOwnerOrManager, ROLE_LABELS } from '@/lib/permissions';

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard',         to: '/app/dashboard',       icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> },
  { label: 'Customers',         to: '/app/customers',        icon: <Users className="h-4 w-4"          aria-hidden="true" /> },
  { label: 'Vehicles',          to: '/app/vehicles',         icon: <Bike className="h-4 w-4"           aria-hidden="true" /> },
  { label: 'Repair Jobs',       to: '/app/repair-jobs',      icon: <Wrench className="h-4 w-4"         aria-hidden="true" /> },
  { label: 'Inventory',         to: '/app/inventory',        icon: <Package className="h-4 w-4"        aria-hidden="true" /> },
  { label: 'QR Scanner',        to: '/app/qr-scanner',       icon: <QrCode className="h-4 w-4"         aria-hidden="true" /> },
  { label: 'Labour Services',   to: '/app/labour-services',  icon: <Hammer className="h-4 w-4"         aria-hidden="true" />, adminOnly: true },
  { label: 'Mechanics',         to: '/app/mechanics',        icon: <UserCog className="h-4 w-4"        aria-hidden="true" />, adminOnly: true },
  { label: 'Invoices',          to: '/app/invoices',         icon: <FileText className="h-4 w-4"       aria-hidden="true" /> },
  { label: 'Payments',          to: '/app/payments',         icon: <CreditCard className="h-4 w-4"     aria-hidden="true" /> },
  { label: 'Suppliers',         to: '/app/suppliers',        icon: <Truck className="h-4 w-4"          aria-hidden="true" />, adminOnly: true },
  { label: 'Reports',           to: '/app/reports',          icon: <BarChart3 className="h-4 w-4"      aria-hidden="true" />, adminOnly: true },
  { label: 'Staff',             to: '/app/staff',            icon: <ShieldCheck className="h-4 w-4"   aria-hidden="true" />, adminOnly: true },
  { label: 'Garage Settings',   to: '/app/settings',         icon: <Settings className="h-4 w-4"       aria-hidden="true" />, adminOnly: true },
  { label: 'My Profile',        to: '/app/profile',          icon: <UserCircle className="h-4 w-4"     aria-hidden="true" /> },
];

export function GarageAppLayout() {
  const { profile, role, isSuperAdmin, signOut } = useAuth();
  const { settings, garageId } = useGarage();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const canAccessAdminRoutes = isGarageOwnerOrManager(role) || isSuperAdmin;
  const navItems = NAV_ITEMS.filter((item) => !item.adminOnly || canAccessAdminRoutes);

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const renderNavLinks = (onNavigate?: () => void) => (
    <ul className="space-y-0.5 px-3 py-4">
      {navItems.map((item) => (
        <li key={item.to}>
          <NavLink
            to={item.to}
            end={item.to === '/app/repair-jobs'}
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

      {/* Desktop Sidebar */}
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
              {settings?.garage_name || (isSuperAdmin && !garageId ? 'Garage Pro (Preview)' : 'Garage App')}
            </p>
            <p className="text-[11px] font-medium uppercase tracking-wider text-blue-300">
              {role ? ROLE_LABELS[role] : 'Staff'}
            </p>
          </div>
        </div>

        <nav aria-label="Garage Primary" className="flex-1 overflow-y-auto">
          {renderNavLinks()}
        </nav>

        <div className="border-t border-slate-800 p-3">
          {isSuperAdmin && (
            <NavLink
              to="/admin/dashboard"
              className="mb-2 flex w-full items-center gap-2 rounded-lg bg-indigo-600/20 border border-indigo-500/40 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-600/35 hover:text-white transition"
            >
              <ArrowRightLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Return to Admin Panel</span>
            </NavLink>
          )}
          <div className="mb-2 rounded-lg bg-slate-800/70 px-3 py-2">
            <p className="truncate text-xs font-semibold text-white">{profile?.full_name || 'Staff'}</p>
            <p className="text-[11px] text-slate-400">{role ? ROLE_LABELS[role] : ''}</p>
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

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            aria-label="Mobile Garage Navigation"
            className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-slate-900 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600">
                  <Bike className="h-4 w-4" aria-hidden="true" />
                </div>
                <span className="truncate text-sm font-bold">
                  {settings?.garage_name || (isSuperAdmin && !garageId ? 'Garage Pro (Preview)' : 'Garage App')}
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
            <nav aria-label="Mobile Garage Primary" className="flex-1 overflow-y-auto">
              {renderNavLinks(() => setMobileMenuOpen(false))}
            </nav>
            <div className="border-t border-slate-800 p-3">
              {isSuperAdmin && (
                <NavLink
                  to="/admin/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className="mb-2 flex w-full items-center gap-2 rounded-lg bg-indigo-600/20 border border-indigo-500/40 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-600/35 hover:text-white"
                >
                  <ArrowRightLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Return to Admin Panel</span>
                </NavLink>
              )}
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

      {/* Main Content */}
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
            {isSuperAdmin && (
              <NavLink
                to="/admin/dashboard"
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs sm:text-sm font-semibold text-indigo-700 hover:bg-indigo-100 transition"
              >
                <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                <span>Return to Admin Panel</span>
              </NavLink>
            )}
            <NavLink
              to="/app/repair-jobs/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-blue-700 transition"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>New Job</span>
            </NavLink>
            <NavLink
              to="/app/qr-scanner"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <QrCode className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <span className="hidden sm:inline">Scan Box</span>
            </NavLink>
          </div>
        </header>

        {isSuperAdmin && !garageId && (
          <div className="no-print border-b border-indigo-200 bg-indigo-50 px-4 py-2.5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-indigo-600 shrink-0" aria-hidden="true" />
                <span>
                  <strong>Super Admin View (No Garage Linked):</strong> Browsing user site without a{' '}
                  <code className="rounded bg-indigo-100 px-1 py-0.5 font-mono text-[11px]">garage_id</code>. All
                  garage-specific data stays protected by membership RLS.
                </span>
              </div>
              <NavLink
                to="/admin/dashboard"
                className="font-semibold text-indigo-700 underline hover:text-indigo-900"
              >
                Return to Admin Panel →
              </NavLink>
            </div>
          </div>
        )}

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 lg:p-8 focus:outline-none">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
