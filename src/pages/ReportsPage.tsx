import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { extractErrorMessage, formatCurrency, formatDate } from '@/lib/formatters';
import { exportReportPdf } from '@/lib/pdfGenerator';
import { exportToCsv, exportToExcel } from '@/lib/exportUtils';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { inputBaseClass } from '@/components/ui/FormField';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import type {
  Customer,
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  Mechanic,
  Payment,
  Product,
  RepairJob,
  Vehicle,
} from '@/types/database';

type ReportType =
  | 'daily_sales'
  | 'weekly_sales'
  | 'monthly_revenue'
  | 'yearly_revenue'
  | 'repair_jobs'
  | 'customers'
  | 'vehicle_history'
  | 'spare_parts_sales'
  | 'labour_income'
  | 'mechanic_performance'
  | 'stock'
  | 'low_stock'
  | 'payments'
  | 'outstanding_balance'
  | 'gst_tax';

const REPORT_OPTIONS: Array<{ id: ReportType; label: string }> = [
  { id: 'daily_sales', label: 'Daily Sales Report' },
  { id: 'weekly_sales', label: 'Weekly Sales Report' },
  { id: 'monthly_revenue', label: 'Monthly Revenue Report' },
  { id: 'yearly_revenue', label: 'Yearly Revenue Report' },
  { id: 'repair_jobs', label: 'Repair Job Report' },
  { id: 'customers', label: 'Customer Report' },
  { id: 'vehicle_history', label: 'Vehicle Repair History' },
  { id: 'spare_parts_sales', label: 'Spare-Parts Sales Report' },
  { id: 'labour_income', label: 'Labour Income Report' },
  { id: 'mechanic_performance', label: 'Mechanic Performance Report' },
  { id: 'stock', label: 'Stock Report' },
  { id: 'low_stock', label: 'Low-Stock Report' },
  { id: 'payments', label: 'Payment Report' },
  { id: 'outstanding_balance', label: 'Outstanding Balance Report' },
  { id: 'gst_tax', label: 'GST / Tax Report' },
];

interface ReportRow {
  id: string;
  cells: (string | number)[];
}

export function ReportsPage() {
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const currency = settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  const [reportType, setReportType] = useState<ReportType>('daily_sales');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [mechanicId, setMechanicId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [invoiceStatus, setInvoiceStatus] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [mechanics, setMechanics] = useState<Mechanic[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [jobs, setJobs] = useState<RepairJob[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const loadAll = useCallback(async () => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [cRes, mRes, vRes, iRes, iiRes, pRes, jRes, prRes] = await Promise.all([
        supabase.from('customers').select('*').eq('garage_id', garageId).order('full_name'),
        supabase.from('mechanics').select('*').eq('garage_id', garageId).order('full_name'),
        supabase.from('vehicles').select('*, customer:customers(full_name)').eq('garage_id', garageId).order('registration_number'),
        supabase.from('invoices').select('*, customer:customers(*), vehicle:vehicles(*)').eq('garage_id', garageId).order('invoice_date', { ascending: false }),
        supabase.from('invoice_items').select('*, invoice:invoices!inner(garage_id)').eq('invoice.garage_id', garageId),
        supabase.from('payments').select('*, invoice:invoices(invoice_number, status), customer:customers(full_name)').eq('garage_id', garageId).order('payment_date', { ascending: false }),
        supabase.from('repair_jobs').select('*, customer:customers(*), vehicle:vehicles(*), mechanic:mechanics(*)').eq('garage_id', garageId).order('received_date', { ascending: false }),
        supabase.from('products').select('*, category:product_categories(name), supplier:suppliers(name)').eq('garage_id', garageId).order('name'),
      ]);

      setCustomers((cRes.data ?? []) as Customer[]);
      setMechanics((mRes.data ?? []) as Mechanic[]);
      setVehicles((vRes.data ?? []) as Vehicle[]);
      setInvoices((iRes.data ?? []) as Invoice[]);
      setInvoiceItems((iiRes.data ?? []) as InvoiceItem[]);
      setPayments((pRes.data ?? []) as Payment[]);
      setJobs((jRes.data ?? []) as RepairJob[]);
      setProducts((prRes.data ?? []) as Product[]);
    } catch (err) {
      toast.error('Failed to load report data', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [garageId, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const inDateRange = useCallback(
    (iso: string) => {
      const d = new Date(iso).getTime();
      if (startDate) {
        const s = new Date(startDate).setHours(0, 0, 0, 0);
        if (d < s) return false;
      }
      if (endDate) {
        const e = new Date(endDate).setHours(23, 59, 59, 999);
        if (d > e) return false;
      }
      return true;
    },
    [startDate, endDate],
  );

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (!inDateRange(inv.invoice_date)) return false;
      if (customerId && inv.customer_id !== customerId) return false;
      if (vehicleId && inv.vehicle_id !== vehicleId) return false;
      if (invoiceStatus && inv.status !== invoiceStatus) return false;
      if (paymentStatusFilter === 'paid' && inv.status !== 'Paid') return false;
      if (paymentStatusFilter === 'unpaid' && inv.balance_due <= 0) return false;
      return true;
    });
  }, [invoices, inDateRange, customerId, vehicleId, invoiceStatus, paymentStatusFilter]);

  const filteredJobs = useMemo(() => {
    return jobs.filter((j) => {
      if (!inDateRange(j.received_date)) return false;
      if (customerId && j.customer_id !== customerId) return false;
      if (vehicleId && j.vehicle_id !== vehicleId) return false;
      if (mechanicId && j.assigned_mechanic_id !== mechanicId) return false;
      return true;
    });
  }, [jobs, inDateRange, customerId, vehicleId, mechanicId]);

  const { headers, rows } = useMemo((): { headers: string[]; rows: ReportRow[] } => {
    const activeInvoices = filteredInvoices.filter((i) => i.status !== 'Draft' && i.status !== 'Cancelled');

    if (reportType === 'daily_sales' || reportType === 'weekly_sales' || reportType === 'monthly_revenue' || reportType === 'yearly_revenue') {
      const map = new Map<string, { count: number; parts: number; labour: number; tax: number; total: number; paid: number }>();
      for (const inv of activeInvoices) {
        const d = new Date(inv.invoice_date);
        let key = d.toISOString().slice(0, 10);
        if (reportType === 'weekly_sales') {
          const day = d.getDay();
          const diff = d.getDate() - day + (day === 0 ? -6 : 1);
          const monday = new Date(d);
          monday.setDate(diff);
          key = `Week of ${monday.toISOString().slice(0, 10)}`;
        } else if (reportType === 'monthly_revenue') {
          key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        } else if (reportType === 'yearly_revenue') {
          key = String(d.getFullYear());
        }
        const cur = map.get(key) ?? { count: 0, parts: 0, labour: 0, tax: 0, total: 0, paid: 0 };
        cur.count += 1;
        cur.parts += Number(inv.parts_subtotal);
        cur.labour += Number(inv.labour_subtotal);
        cur.tax += Number(inv.tax_amount);
        cur.total += Number(inv.grand_total);
        cur.paid += Number(inv.amount_paid);
        map.set(key, cur);
      }

      return {
        headers: ['Period', 'Invoices', 'Parts Total', 'Labour Total', 'GST Tax', 'Billed Total', 'Collected'],
        rows: Array.from(map.entries()).map(([k, v]) => ({
          id: k,
          cells: [k, v.count, v.parts, v.labour, v.tax, v.total, v.paid],
        })),
      };
    }

    if (reportType === 'repair_jobs') {
      return {
        headers: ['Job Card', 'Date', 'Customer', 'Vehicle', 'Mechanic', 'Status', 'Bill / Est.'],
        rows: filteredJobs.map((j) => ({
          id: j.id,
          cells: [
            j.job_card_number,
            formatDate(j.received_date, dateFmt),
            j.customer?.full_name || '—',
            j.vehicle?.registration_number || '—',
            j.mechanic?.full_name || 'Unassigned',
            j.status,
            j.final_bill_amount > 0 ? j.final_bill_amount : j.estimated_total,
          ],
        })),
      };
    }

    if (reportType === 'customers') {
      const custInvMap = new Map<string, { billed: number; paid: number; due: number; count: number }>();
      for (const inv of activeInvoices) {
        const cur = custInvMap.get(inv.customer_id) ?? { billed: 0, paid: 0, due: 0, count: 0 };
        cur.count += 1;
        cur.billed += Number(inv.grand_total);
        cur.paid += Number(inv.amount_paid);
        cur.due += Number(inv.balance_due);
        custInvMap.set(inv.customer_id, cur);
      }
      return {
        headers: ['Customer ID', 'Name', 'Mobile', 'City', 'Invoices', 'Total Billed', 'Paid', 'Balance'],
        rows: customers
          .filter((c) => !customerId || c.id === customerId)
          .map((c) => {
            const s = custInvMap.get(c.id) ?? { billed: 0, paid: 0, due: 0, count: 0 };
            return {
              id: c.id,
              cells: [c.customer_code, c.full_name, c.mobile_number, c.city || '—', s.count, s.billed, s.paid, s.due],
            };
          }),
      };
    }

    if (reportType === 'vehicle_history') {
      return {
        headers: ['Reg No', 'Brand / Model', 'Owner', 'Job Card', 'Date', 'Status', 'Complaint', 'Amount'],
        rows: filteredJobs.map((j) => ({
          id: j.id,
          cells: [
            j.vehicle?.registration_number || '—',
            `${j.vehicle?.brand || ''} ${j.vehicle?.model || ''}`.trim(),
            j.customer?.full_name || '—',
            j.job_card_number,
            formatDate(j.received_date, dateFmt),
            j.status,
            j.complaint,
            j.final_bill_amount > 0 ? j.final_bill_amount : j.estimated_total,
          ],
        })),
      };
    }

    if (reportType === 'spare_parts_sales') {
      const invIds = new Set(activeInvoices.map((i) => i.id));
      const map = new Map<string, { sku: string; qty: number; revenue: number; tax: number }>();
      for (const item of invoiceItems) {
        if (item.item_type !== 'part' || !invIds.has(item.invoice_id)) continue;
        const cur = map.get(item.item_name) ?? { sku: item.sku || '-', qty: 0, revenue: 0, tax: 0 };
        cur.qty += item.quantity;
        cur.revenue += Number(item.line_total);
        cur.tax += Number(item.tax_amount);
        map.set(item.item_name, cur);
      }
      return {
        headers: ['Spare Part', 'SKU', 'Qty Sold', 'GST Collected', 'Sales Total'],
        rows: Array.from(map.entries()).map(([name, v]) => ({
          id: name,
          cells: [name, v.sku, v.qty, v.tax, v.revenue],
        })),
      };
    }

    if (reportType === 'labour_income') {
      const invIds = new Set(activeInvoices.map((i) => i.id));
      const map = new Map<string, { count: number; total: number }>();
      for (const item of invoiceItems) {
        if (item.item_type === 'part' || !invIds.has(item.invoice_id)) continue;
        if (mechanicId && item.mechanic_id !== mechanicId) continue;
        const cur = map.get(item.item_name) ?? { count: 0, total: 0 };
        cur.count += item.quantity;
        cur.total += Number(item.line_total);
        map.set(item.item_name, cur);
      }
      return {
        headers: ['Service / Charge', 'Times Billed', 'Total Income'],
        rows: Array.from(map.entries()).map(([name, v]) => ({
          id: name,
          cells: [name, v.count, v.total],
        })),
      };
    }

    if (reportType === 'mechanic_performance') {
      const mechMap = new Map<string, { totalJobs: number; completed: number; revenue: number }>();
      for (const j of filteredJobs) {
        const key = j.mechanic?.full_name || 'Unassigned';
        const cur = mechMap.get(key) ?? { totalJobs: 0, completed: 0, revenue: 0 };
        cur.totalJobs += 1;
        if (j.status === 'Completed' || j.status === 'Delivered') cur.completed += 1;
        cur.revenue += Number(j.final_bill_amount > 0 ? j.final_bill_amount : j.estimated_total);
        mechMap.set(key, cur);
      }
      return {
        headers: ['Mechanic', 'Assigned Jobs', 'Completed / Delivered', 'Total Value'],
        rows: Array.from(mechMap.entries()).map(([name, v]) => ({
          id: name,
          cells: [name, v.totalJobs, v.completed, v.revenue],
        })),
      };
    }

    if (reportType === 'stock' || reportType === 'low_stock') {
      const list =
        reportType === 'low_stock'
          ? products.filter((p) => p.available_stock <= p.minimum_stock)
          : products;
      return {
        headers: ['SKU', 'Part Name', 'Category', 'Available', 'Min Stock', 'Buy Price', 'Sell Price', 'Stock Value'],
        rows: list.map((p) => ({
          id: p.id,
          cells: [
            p.sku,
            p.name,
            p.category?.name || '—',
            p.available_stock,
            p.minimum_stock,
            p.purchase_price,
            p.selling_price,
            p.available_stock * p.purchase_price,
          ],
        })),
      };
    }

    if (reportType === 'payments') {
      const filteredPays = payments.filter((p) => {
        if (!inDateRange(p.payment_date)) return false;
        if (customerId && p.customer_id !== customerId) return false;
        if (paymentStatusFilter && p.payment_method !== paymentStatusFilter) return false;
        return true;
      });
      return {
        headers: ['Receipt #', 'Date', 'Customer', 'Invoice #', 'Type', 'Method', 'Amount'],
        rows: filteredPays.map((p) => ({
          id: p.id,
          cells: [
            p.receipt_number,
            formatDate(p.payment_date, dateFmt),
            p.customer?.full_name || '—',
            p.invoice?.invoice_number || '—',
            p.payment_type,
            p.payment_method,
            p.payment_type === 'Refund' || p.payment_type === 'Reversal' ? -p.amount : p.amount,
          ],
        })),
      };
    }

    if (reportType === 'outstanding_balance') {
      const unpaid = filteredInvoices.filter(
        (i) => (i.status === 'Finalized' || i.status === 'Partially Paid') && Number(i.balance_due) > 0,
      );
      return {
        headers: ['Invoice #', 'Date', 'Customer', 'Mobile', 'Grand Total', 'Paid', 'Balance Due'],
        rows: unpaid.map((i) => ({
          id: i.id,
          cells: [
            i.invoice_number,
            formatDate(i.invoice_date, dateFmt),
            i.snapshot_customer?.full_name || i.customer?.full_name || '—',
            i.snapshot_customer?.mobile_number || i.customer?.mobile_number || '—',
            i.grand_total,
            i.amount_paid,
            i.balance_due,
          ],
        })),
      };
    }

    // gst_tax
    return {
      headers: ['Invoice #', 'Date', 'Customer', 'Mode', 'Taxable Amt', 'CGST', 'SGST', 'Total GST', 'Grand Total'],
      rows: activeInvoices.map((i) => ({
        id: i.id,
        cells: [
          i.invoice_number,
          formatDate(i.invoice_date, dateFmt),
          i.snapshot_customer?.full_name || i.customer?.full_name || '—',
          i.tax_mode,
          i.taxable_amount,
          i.cgst_amount,
          i.sgst_amount,
          i.tax_amount,
          i.grand_total,
        ],
      })),
    };
  }, [reportType, filteredInvoices, filteredJobs, customers, customerId, invoiceItems, mechanicId, products, payments, inDateRange, paymentStatusFilter, dateFmt]);

  const activeLabel = REPORT_OPTIONS.find((r) => r.id === reportType)?.label ?? 'Report';

  const columns: TableColumn<ReportRow>[] = headers.map((h, idx) => ({
    key: `col-${idx}`,
    header: h,
    align: typeof rows[0]?.cells[idx] === 'number' ? 'right' : 'left',
    render: (row) => {
      const val = row.cells[idx];
      if (
        typeof val === 'number' &&
        /total|revenue|tax|cgst|sgst|price|value|paid|balance|amount|income|bill/i.test(h)
      ) {
        return formatCurrency(val, currency);
      }
      return String(val ?? '—');
    },
  }));

  const exportRows = rows.map((r) => r.cells);

  if (!garageId) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports &amp; Analytics</h1>
          <p className="text-sm text-slate-500">
            Generate, filter, print, and export real-time financial, workshop, and inventory reports.
          </p>
        </div>
        <NoGarageEmptyState featureName="Garage financial and workshop reports" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports &amp; Analytics</h1>
          <p className="text-sm text-slate-500">
            Generate, filter, print, and export real-time financial, workshop, and inventory reports.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportToCsv(headers, exportRows, reportType)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => exportToExcel(headers, exportRows, reportType)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Excel
          </button>
          <button
            type="button"
            onClick={() =>
              exportReportPdf(
                activeLabel,
                `${settings?.garage_name || 'Two-Wheeler Garage Pro'} • Generated ${new Date().toLocaleDateString()}`,
                headers,
                exportRows,
                reportType,
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileDown className="h-4 w-4 text-red-600" aria-hidden="true" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="no-print rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="report-type-select" className="block text-xs font-medium text-slate-600 mb-1">
            Report Type
          </label>
          <select
            id="report-type-select"
            value={reportType}
            onChange={(e) => setReportType(e.target.value as ReportType)}
            className={inputBaseClass}
          >
            {REPORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="rep-start-date" className="block text-xs font-medium text-slate-600 mb-1">
            Start Date
          </label>
          <input id="rep-start-date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputBaseClass} />
        </div>

        <div>
          <label htmlFor="rep-end-date" className="block text-xs font-medium text-slate-600 mb-1">
            End Date
          </label>
          <input id="rep-end-date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputBaseClass} />
        </div>

        <div>
          <label htmlFor="rep-customer" className="block text-xs font-medium text-slate-600 mb-1">
            Customer
          </label>
          <select id="rep-customer" value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={inputBaseClass}>
            <option value="">All Customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="rep-mechanic" className="block text-xs font-medium text-slate-600 mb-1">
            Mechanic
          </label>
          <select id="rep-mechanic" value={mechanicId} onChange={(e) => setMechanicId(e.target.value)} className={inputBaseClass}>
            <option value="">All Mechanics</option>
            {mechanics.map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="rep-vehicle" className="block text-xs font-medium text-slate-600 mb-1">
            Vehicle
          </label>
          <select id="rep-vehicle" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={inputBaseClass}>
            <option value="">All Vehicles</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.registration_number} — {v.brand} {v.model}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="rep-inv-status" className="block text-xs font-medium text-slate-600 mb-1">
            Invoice Status
          </label>
          <select id="rep-inv-status" value={invoiceStatus} onChange={(e) => setInvoiceStatus(e.target.value)} className={inputBaseClass}>
            <option value="">All Statuses</option>
            {(['Draft', 'Finalized', 'Partially Paid', 'Paid', 'Cancelled'] as InvoiceStatus[]).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="rep-pay-status" className="block text-xs font-medium text-slate-600 mb-1">
            Payment Status / Method
          </label>
          <select id="rep-pay-status" value={paymentStatusFilter} onChange={(e) => setPaymentStatusFilter(e.target.value)} className={inputBaseClass}>
            <option value="">All</option>
            <option value="paid">Fully Paid</option>
            <option value="unpaid">Has Balance Due</option>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Google Pay">Google Pay</option>
            <option value="PhonePe">PhonePe</option>
            <option value="Paytm">Paytm</option>
            <option value="Bank Transfer">Bank Transfer</option>
            <option value="Card">Card</option>
          </select>
        </div>
      </div>

      <DataTable
        caption={activeLabel}
        columns={columns}
        data={rows}
        rowKey={(r) => r.id}
        loading={loading}
        emptyTitle="No matching data for this report"
        emptyDescription="Try clearing date or status filters."
      />
    </div>
  );
}
