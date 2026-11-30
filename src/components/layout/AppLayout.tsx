import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Users,
  History,
  Settings,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  BarChart3,
  BookOpen,
  ArrowRightLeft,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { ROLE_LABELS } from '@/lib/permissions';

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
}

const ADMIN_NAV: NavItem[] = [
  { label: 'Dashboard',        to: '/admin/dashboard',      icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> },
  { label: 'Garages',          to: '/admin/garages',        icon: <Building2 className="h-4 w-4"       aria-hidden="true" /> },
  { label: 'Users',            to: '/admin/users',          icon: <Users className="h-4 w-4"           aria-hidden="true" /> },
  { label: 'Analytics',        to: '/admin/analytics',      icon: <BarChart3 className="h-4 w-4"       aria-hidden="true" /> },
  { label: 'Activity Logs',    to: '/admin/activity-logs',  icon: <History className="h-4 w-4"         aria-hidden="true" /> },
  { label: 'Subscriptions',    to: '/admin/subscriptions',  icon: <BookOpen className="h-4 w-4"        aria-hidden="true" /> },
  { label: 'Platform Settings',to: '/admin/settings',       icon: <Settings className="h-4 w-4"        aria-hidden="true" /> },
];

export function AppLayout() {
  const { profile, role, isSuperAdmin, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    navigate('/admin/login', { replace: true });
  };

  const renderNavLinks = (onNavigate?: () => void) => (
    <ul className="space-y-0.5 px-3 py-4">
      {ADMIN_NAV.map((item) => (
        <li key={item.to}>
          <NavLink
            to={item.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-xs'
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
        className="visually-hidden fixed left-3 top-3 z-50 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-900 text-white border-r border-slate-800">
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">Platform Admin</p>
            <p className="text-[11px] font-medium uppercase tracking-wider text-indigo-300">
              Garage Pro SaaS
            </p>
          </div>
        </div>

        <nav aria-label="Admin Primary" className="flex-1 overflow-y-auto">
          {renderNavLinks()}
        </nav>

        <div className="border-t border-slate-800 p-3">
          {isSuperAdmin && (
            <NavLink
              to="/app/dashboard"
              className="mb-2 flex w-full items-center gap-2 rounded-lg bg-indigo-600/20 border border-indigo-500/40 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-600/35 hover:text-white transition"
            >
              <ArrowRightLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Switch to User Site</span>
            </NavLink>
          )}
          <div className="mb-2 rounded-lg bg-slate-800/70 px-3 py-2">
            <p className="truncate text-xs font-semibold text-white">{profile?.full_name || 'Admin'}</p>
            <p className="text-[11px] text-slate-400">{role ? ROLE_LABELS[role] : 'Platform Admin'}</p>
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
            aria-label="Mobile Admin Navigation"
            className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-slate-900 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </div>
                <span className="truncate text-sm font-bold">Platform Admin</span>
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
            <nav aria-label="Mobile Admin Primary" className="flex-1 overflow-y-auto">
              {renderNavLinks(() => setMobileMenuOpen(false))}
            </nav>
            <div className="border-t border-slate-800 p-3">
              {isSuperAdmin && (
                <NavLink
                  to="/app/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className="mb-2 flex w-full items-center gap-2 rounded-lg bg-indigo-600/20 border border-indigo-500/40 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-600/35 hover:text-white"
                >
                  <ArrowRightLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Switch to User Site</span>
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
            <span className="hidden sm:block text-xs font-medium text-slate-500">
              Garage Pro — Platform Admin Panel
            </span>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-600">
            {isSuperAdmin && (
              <NavLink
                to="/app/dashboard"
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Switch to User Site</span>
              </NavLink>
            )}
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              <span className="font-medium">{profile?.full_name || 'Admin'}</span>
            </div>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 lg:p-8 focus:outline-none">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
