import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Bike,
  Wrench,
  Clock,
  CheckCircle2,
  IndianRupee,
  AlertTriangle,
  Package,
  UserCog,
  CalendarDays,
  QrCode,
  PlusCircle,
  Table as TableIcon,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { isGarageOwnerOrManager } from '@/lib/permissions';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { StatCard } from '@/components/ui/StatCard';
import { JobStatusBadge } from '@/components/ui/StatusBadge';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import type { RepairJob } from '@/types/database';

const CHART_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4', '#64748b'];

interface DashboardStats {
  totalCustomers: number;
  totalVehicles: number;
  totalJobs: number;
  todayJobs: number;
  pendingJobs: number;
  completedJobs: number;
  todayRevenue: number;
  monthlyRevenue: number;
  outstandingAmount: number;
  totalParts: number;
  lowStockParts: number;
  totalStaffAndMechanics: number;
}

export function DashboardPage() {
  const { role, profile } = useAuth();
  const { settings, garageId } = useGarage();
  const isAdmin = isGarageOwnerOrManager(role);
  const currency = settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  const [loading, setLoading] = useState(true);
  const [showDataTables, setShowDataTables] = useState(false);
  const [stats, setStats] = useState<DashboardStats>({
    totalCustomers: 0,
    totalVehicles: 0,
    totalJobs: 0,
    todayJobs: 0,
    pendingJobs: 0,
    completedJobs: 0,
    todayRevenue: 0,
    monthlyRevenue: 0,
    outstandingAmount: 0,
    totalParts: 0,
    lowStockParts: 0,
    totalStaffAndMechanics: 0,
  });

  const [dailyRevenueData, setDailyRevenueData] = useState<Array<{ date: string; revenue: number }>>([]);
  const [monthlyRevenueData, setMonthlyRevenueData] = useState<Array<{ month: string; revenue: number }>>([]);
  const [jobsByStatusData, setJobsByStatusData] = useState<Array<{ status: string; count: number }>>([]);
  const [topBrandsData, setTopBrandsData] = useState<Array<{ brand: string; count: number }>>([]);
  const [topPartsData, setTopPartsData] = useState<Array<{ part: string; qty: number }>>([]);
  const [paymentMethodsData, setPaymentMethodsData] = useState<Array<{ method: string; amount: number }>>([]);
  const [recentJobs, setRecentJobs] = useState<RepairJob[]>([]);

  const loadDashboard = useCallback(async () => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);

      const [
        custCountRes,
        vehRes,
        jobsRes,
        productsRes,
        invoicesRes,
        paymentsRes,
        jobPartsRes,
        mechanicsCountRes,
        staffCountRes,
      ] = await Promise.all([
        supabase.from('customers').select('id', { count: 'exact', head: true }).eq('garage_id', garageId),
        supabase.from('vehicles').select('id, brand').eq('garage_id', garageId),
        supabase
          .from('repair_jobs')
          .select('*, customer:customers(full_name, mobile_number), vehicle:vehicles(brand, model, registration_number), mechanic:mechanics(full_name)')
          .eq('garage_id', garageId)
          .order('received_date', { ascending: false }),
        supabase.from('products').select('id, available_stock, minimum_stock').eq('garage_id', garageId),
        supabase.from('invoices').select('id, status, grand_total, balance_due, invoice_date').eq('garage_id', garageId),
        supabase.from('payments').select('id, amount, payment_method, payment_type, payment_date').eq('garage_id', garageId),
        supabase.from('repair_job_parts').select('quantity, product:products(name), repair_job:repair_jobs!inner(garage_id)').eq('repair_job.garage_id', garageId),
        supabase.from('mechanics').select('id', { count: 'exact', head: true }).eq('garage_id', garageId),
        isAdmin ? supabase.from('garage_members').select('id', { count: 'exact', head: true }).eq('garage_id', garageId).eq('is_active', true) : Promise.resolve({ count: 0 }),
      ]);

      const jobs = (jobsRes.data ?? []) as RepairJob[];
      const products = (productsRes.data ?? []) as Array<{ id: string; available_stock: number; minimum_stock: number }>;
      const invoices = (invoicesRes.data ?? []) as Array<{
        id: string;
        status: string;
        grand_total: number;
        balance_due: number;
        invoice_date: string;
      }>;
      const payments = (paymentsRes.data ?? []) as Array<{
        id: string;
        amount: number;
        payment_method: string;
        payment_type: string;
        payment_date: string;
      }>;

      const todayJobs = jobs.filter((j) => new Date(j.received_date) >= todayStart).length;
      const pendingStatuses = new Set([
        'Received',
        'Inspection Pending',
        'Waiting for Approval',
        'In Progress',
        'Waiting for Spare Parts',
      ]);
      const pendingJobs = jobs.filter((j) => pendingStatuses.has(j.status)).length;
      const completedJobs = jobs.filter((j) => j.status === 'Completed' || j.status === 'Delivered').length;

      const signedNet = (p: { amount: number; payment_type: string }) =>
        p.payment_type === 'Refund' || p.payment_type === 'Reversal' ? -Number(p.amount) : Number(p.amount);

      const todayRevenue = payments
        .filter((p) => new Date(p.payment_date) >= todayStart)
        .reduce((acc, p) => acc + signedNet(p), 0);

      const monthlyRevenue = payments
        .filter((p) => new Date(p.payment_date) >= monthStart)
        .reduce((acc, p) => acc + signedNet(p), 0);

      const outstandingAmount = invoices
        .filter((inv) => inv.status === 'Finalized' || inv.status === 'Partially Paid')
        .reduce((acc, inv) => acc + Number(inv.balance_due), 0);

      const lowStockParts = products.filter((p) => p.available_stock <= p.minimum_stock).length;

      setStats({
        totalCustomers: custCountRes.count ?? 0,
        totalVehicles: (vehRes.data ?? []).length,
        totalJobs: jobs.length,
        todayJobs,
        pendingJobs,
        completedJobs,
        todayRevenue,
        monthlyRevenue,
        outstandingAmount,
        totalParts: products.length,
        lowStockParts,
        totalStaffAndMechanics: (mechanicsCountRes.count ?? 0) + (staffCountRes.count ?? 0),
      });

      setRecentJobs(jobs.slice(0, 8));

      // Chart 1: Daily Revenue (Last 14 days)
      const dailyMap = new Map<string, number>();
      for (let i = 13; i >= 0; i--) {
        const d = new Date(todayStart);
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        dailyMap.set(key, 0);
      }
      for (const p of payments) {
        const key = new Date(p.payment_date).toISOString().slice(0, 10);
        if (dailyMap.has(key)) {
          dailyMap.set(key, (dailyMap.get(key) ?? 0) + signedNet(p));
        }
      }
      setDailyRevenueData(
        Array.from(dailyMap.entries()).map(([iso, revenue]) => ({
          date: iso.slice(5),
          revenue: Math.round(revenue * 100) / 100,
        })),
      );

      // Chart 2: Monthly Revenue (Last 6 months)
      const monthlyMap = new Map<string, number>();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(todayStart.getFullYear(), todayStart.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthlyMap.set(key, 0);
      }
      for (const p of payments) {
        const d = new Date(p.payment_date);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (monthlyMap.has(key)) {
          monthlyMap.set(key, (monthlyMap.get(key) ?? 0) + signedNet(p));
        }
      }
      setMonthlyRevenueData(
        Array.from(monthlyMap.entries()).map(([month, revenue]) => ({
          month,
          revenue: Math.round(revenue * 100) / 100,
        })),
      );

      // Chart 3: Repair Jobs by Status
      const statusCounts = new Map<string, number>();
      for (const j of jobs) {
        statusCounts.set(j.status, (statusCounts.get(j.status) ?? 0) + 1);
      }
      setJobsByStatusData(Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })));

      // Chart 4: Most Repaired Vehicle Brands
      const brandCounts = new Map<string, number>();
      for (const j of jobs) {
        const b = j.vehicle?.brand || 'Unknown';
        brandCounts.set(b, (brandCounts.get(b) ?? 0) + 1);
      }
      setTopBrandsData(
        Array.from(brandCounts.entries())
          .map(([brand, count]) => ({ brand, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 7),
      );

      // Chart 5: Most Frequently Used Spare Parts
      const partQtyMap = new Map<string, number>();
      for (const row of (jobPartsRes.data ?? []) as Array<{ quantity: number; product: { name: string } | { name: string }[] | null }>) {
        const prodName = Array.isArray(row.product) ? row.product[0]?.name : row.product?.name;
        const name = prodName || 'Spare Part';
        partQtyMap.set(name, (partQtyMap.get(name) ?? 0) + Number(row.quantity));
      }
      setTopPartsData(
        Array.from(partQtyMap.entries())
          .map(([part, qty]) => ({ part, qty }))
          .sort((a, b) => b.qty - a.qty)
          .slice(0, 7),
      );

      // Chart 6: Payment Method Analytics
      const methodMap = new Map<string, number>();
      for (const p of payments) {
        if (p.payment_type === 'Payment' || p.payment_type === 'Advance') {
          methodMap.set(p.payment_method, (methodMap.get(p.payment_method) ?? 0) + Number(p.amount));
        }
      }
      setPaymentMethodsData(
        Array.from(methodMap.entries())
          .map(([method, amount]) => ({ method, amount: Math.round(amount * 100) / 100 }))
          .sort((a, b) => b.amount - a.amount),
      );
    } finally {
      setLoading(false);
    }
  }, [garageId, isAdmin]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      </div>
    );
  }

  if (!garageId) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">
            Workshop metrics, revenue analytics, and active service operations.
          </p>
        </div>
        <NoGarageEmptyState featureName="Garage live workshop metrics and analytics" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {isAdmin ? 'Admin Garage Dashboard' : `Welcome, ${profile?.full_name || 'Staff'}`}
          </h1>
          <p className="text-sm text-slate-500">
            Live workshop metrics, revenue analytics, and active service operations.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setShowDataTables((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <TableIcon className="h-4 w-4" aria-hidden="true" />
              {showDataTables ? 'Hide Chart Tables' : 'Show Accessible Data Tables'}
            </button>
          )}
          <Link
            to="/app/repair-jobs/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Create Repair Job
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      {isAdmin ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <StatCard label="Total Customers" value={stats.totalCustomers} icon={<Users className="h-5 w-5" aria-hidden="true" />} tone="blue" />
          <StatCard label="Registered Vehicles" value={stats.totalVehicles} icon={<Bike className="h-5 w-5" aria-hidden="true" />} tone="slate" />
          <StatCard label="Total Repair Jobs" value={stats.totalJobs} icon={<Wrench className="h-5 w-5" aria-hidden="true" />} tone="blue" />
          <StatCard label="Today's Repair Jobs" value={stats.todayJobs} icon={<CalendarDays className="h-5 w-5" aria-hidden="true" />} tone="blue" />
          <StatCard label="Pending Repair Jobs" value={stats.pendingJobs} icon={<Clock className="h-5 w-5" aria-hidden="true" />} tone="amber" />
          <StatCard label="Completed Repair Jobs" value={stats.completedJobs} icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />} tone="emerald" />
          <StatCard label="Today's Revenue" value={formatCurrency(stats.todayRevenue, currency)} icon={<IndianRupee className="h-5 w-5" aria-hidden="true" />} tone="emerald" />
          <StatCard label="Monthly Revenue" value={formatCurrency(stats.monthlyRevenue, currency)} icon={<IndianRupee className="h-5 w-5" aria-hidden="true" />} tone="emerald" />
          <StatCard label="Outstanding Payments" value={formatCurrency(stats.outstandingAmount, currency)} icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />} tone="red" />
          <StatCard label="Total Spare Parts" value={stats.totalParts} icon={<Package className="h-5 w-5" aria-hidden="true" />} tone="slate" />
          <StatCard label="Low-Stock Spare Parts" value={stats.lowStockParts} icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />} tone={stats.lowStockParts > 0 ? 'red' : 'emerald'} />
          <StatCard label="Mechanics & Staff" value={stats.totalStaffAndMechanics} icon={<UserCog className="h-5 w-5" aria-hidden="true" />} tone="slate" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Today's Jobs" value={stats.todayJobs} icon={<CalendarDays className="h-5 w-5" aria-hidden="true" />} tone="blue" />
            <StatCard label="Pending Jobs" value={stats.pendingJobs} icon={<Clock className="h-5 w-5" aria-hidden="true" />} tone="amber" />
            <StatCard label="Completed Jobs" value={stats.completedJobs} icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />} tone="emerald" />
            <StatCard label="Low-Stock Alerts" value={stats.lowStockParts} icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />} tone={stats.lowStockParts > 0 ? 'red' : 'emerald'} />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Link to="/app/customers" className="rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 transition flex items-center gap-3">
              <Users className="h-5 w-5 text-blue-600" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Customers &amp; Vehicles</p>
                <p className="text-xs text-slate-500">Register rider or add two-wheeler</p>
              </div>
            </Link>
            <Link to="/app/qr-scanner" className="rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 transition flex items-center gap-3">
              <QrCode className="h-5 w-5 text-blue-600" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-slate-900">QR / Barcode Scanner</p>
                <p className="text-xs text-slate-500">Look up spare parts by camera or USB</p>
              </div>
            </Link>
            <Link to="/app/invoices" className="rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 transition flex items-center gap-3">
              <IndianRupee className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Invoices &amp; Payments</p>
                <p className="text-xs text-slate-500">Finalize bills &amp; share on WhatsApp</p>
              </div>
            </Link>
          </div>
        </div>
      )}

      {/* Admin Interactive Charts (All 6 required charts) */}
      {isAdmin && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* 1. Daily Revenue Chart */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 mb-4">Daily Revenue (Last 14 Days)</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyRevenueData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => formatCurrency(Number(val), currency)} />
                  <Area type="monotone" dataKey="revenue" stroke="#2563eb" fill="#dbeafe" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            {showDataTables && (
              <table className="mt-4 w-full text-xs border-t border-slate-200">
                <thead><tr><th scope="col" className="py-1 text-left">Date</th><th scope="col" className="py-1 text-right">Revenue</th></tr></thead>
                <tbody>
                  {dailyRevenueData.map((r) => (
                    <tr key={r.date} className="border-t border-slate-100">
                      <td className="py-1">{r.date}</td>
                      <td className="py-1 text-right">{formatCurrency(r.revenue, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* 2. Monthly Revenue Chart */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 mb-4">Monthly Revenue (Last 6 Months)</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyRevenueData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => formatCurrency(Number(val), currency)} />
                  <Bar dataKey="revenue" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {showDataTables && (
              <table className="mt-4 w-full text-xs border-t border-slate-200">
                <thead><tr><th scope="col" className="py-1 text-left">Month</th><th scope="col" className="py-1 text-right">Revenue</th></tr></thead>
                <tbody>
                  {monthlyRevenueData.map((r) => (
                    <tr key={r.month} className="border-t border-slate-100">
                      <td className="py-1">{r.month}</td>
                      <td className="py-1 text-right">{formatCurrency(r.revenue, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {/* 3. Repair Jobs Chart */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 mb-4">Repair Jobs by Status</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={jobsByStatusData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="status" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#2563eb" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* 4. Most Repaired Vehicle Brands */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 mb-4">Most Repaired Vehicle Brands</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topBrandsData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis dataKey="brand" type="category" width={90} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#f59e0b" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* 5. Most Frequently Used Spare Parts */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 mb-4">Most Frequently Used Spare Parts</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topPartsData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis dataKey="part" type="category" width={120} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="qty" fill="#8b5cf6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* 6. Payment Method Analytics */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 mb-4">Payment Method Analytics</h2>
            <div className="h-64 w-full">
              {paymentMethodsData.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  No payments recorded yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentMethodsData}
                      dataKey="amount"
                      nameKey="method"
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={88}
                      paddingAngle={2}
                    >
                      {paymentMethodsData.map((entry, idx) => (
                        <Cell key={entry.method} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatCurrency(Number(val), currency)} />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Recent Repair Jobs */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900">Recent Repair Jobs</h2>
          <Link to="/app/repair-jobs" className="text-xs font-semibold text-blue-600 hover:text-blue-700">
            View all jobs →
          </Link>
        </div>
        {recentJobs.length === 0 ? (
          <p className="text-sm text-slate-500">No repair jobs logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th scope="col" className="py-2 pr-4">Job Card</th>
                  <th scope="col" className="py-2 pr-4">Customer</th>
                  <th scope="col" className="py-2 pr-4">Vehicle</th>
                  <th scope="col" className="py-2 pr-4">Mechanic</th>
                  <th scope="col" className="py-2 pr-4">Status</th>
                  <th scope="col" className="py-2 text-right">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 font-mono font-semibold text-blue-700">
                      <Link to={`/app/repair-jobs?jobId=${job.id}`}>{job.job_card_number}</Link>
                    </td>
                    <td className="py-2.5 pr-4">{job.customer?.full_name || '—'}</td>
                    <td className="py-2.5 pr-4">
                      {job.vehicle?.brand} {job.vehicle?.model}{' '}
                      <span className="font-mono text-xs text-slate-500">({job.vehicle?.registration_number})</span>
                    </td>
                    <td className="py-2.5 pr-4">{job.mechanic?.full_name || 'Unassigned'}</td>
                    <td className="py-2.5 pr-4">
                      <JobStatusBadge status={job.status} />
                    </td>
                    <td className="py-2.5 text-right text-slate-500">{formatDate(job.received_date, dateFmt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
