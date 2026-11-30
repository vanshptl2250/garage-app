import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  Eye,
  Printer,
  Download,
  Share2,
  Copy,
  CheckCircle2,
  XCircle,
  CreditCard,
  QrCode,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { canCancelInvoice } from '@/lib/permissions';
import { extractErrorMessage, formatCurrency, formatDate } from '@/lib/formatters';
import { buildInvoicePdf, downloadInvoicePdf } from '@/lib/pdfGenerator';
import { buildWhatsAppBillSummary, buildWhatsAppShareUrl } from '@/lib/whatsapp';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { InvoiceStatusBadge } from '@/components/ui/StatusBadge';
import { ProductScannerModal } from '@/components/ui/ProductScannerModal';
import { PrintableInvoice } from '@/components/print/PrintableInvoice';
import type {
  Customer,
  DiscountType,
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  LabourService,
  PaymentMethod,
  PaymentType,
  Product,
  TaxMode,
  Vehicle,
} from '@/types/database';

const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'UPI',
  'Google Pay',
  'PhonePe',
  'Paytm',
  'Bank Transfer',
  'Card',
  'Other',
];

export function InvoicesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, role } = useAuth();
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const currency = settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';
  const allowCancel = canCancelInvoice(role);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Reference data for new invoice & draft editing
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [labourServices, setLabourServices] = useState<LabourService[]>([]);

  // Create Standalone Draft Invoice Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newCustomerId, setNewCustomerId] = useState('');
  const [newVehicleId, setNewVehicleId] = useState('');
  const [creating, setCreating] = useState(false);

  // Active Invoice Detail Modal
  const [activeInvoice, setActiveInvoice] = useState<Invoice | null>(null);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [printFormat, setPrintFormat] = useState<'a4' | 'thermal'>('a4');

  // Draft editing state
  const [addPartId, setAddPartId] = useState('');
  const [addPartQty, setAddPartQty] = useState(1);
  const [addServiceId, setAddServiceId] = useState('');
  const [customChargeName, setCustomChargeName] = useState('');
  const [customChargeAmt, setCustomChargeAmt] = useState('0');
  const [customChargeType, setCustomChargeType] = useState<'labour' | 'additional'>('labour');
  const [discountType, setDiscountType] = useState<DiscountType>('fixed');
  const [discountValue, setDiscountValue] = useState('0');
  const [taxMode, setTaxMode] = useState<TaxMode>('exclusive');

  const [scannerOpen, setScannerOpen] = useState(false);
  const [finalizeConfirmOpen, setFinalizeConfirmOpen] = useState(false);
  const [finalizing, setFinalizing] = useState(false);

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Payment Modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('UPI');
  const [payType, setPayType] = useState<PaymentType>('Payment');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [recordingPay, setRecordingPay] = useState(false);

  // WhatsApp / Cloud PDF share state
  const [sharingCloudPdf, setSharingCloudPdf] = useState(false);

  const fetchInvoices = useCallback(async () => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let query = supabase
        .from('invoices')
        .select('*, customer:customers(*), vehicle:vehicles(*), repair_job:repair_jobs(id, job_card_number, odometer_reading, complaint)')
        .eq('garage_id', garageId)
        .order('invoice_date', { ascending: false });

      if (statusFilter) {
        query = query.eq('status', statusFilter);
      }

      const [invRes, cRes, vRes, pRes, lRes] = await Promise.all([
        query,
        supabase.from('customers').select('*').eq('garage_id', garageId).order('full_name'),
        supabase.from('vehicles').select('*').eq('garage_id', garageId).order('registration_number'),
        supabase.from('products').select('*').eq('garage_id', garageId).eq('is_active', true).order('name'),
        supabase.from('labour_services').select('*').eq('garage_id', garageId).eq('is_active', true).order('name'),
      ]);

      if (invRes.error) throw invRes.error;
      let list = (invRes.data ?? []) as Invoice[];
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        list = list.filter(
          (i) =>
            i.invoice_number.toLowerCase().includes(q) ||
            (i.customer?.full_name ?? i.snapshot_customer?.full_name ?? '').toLowerCase().includes(q) ||
            (i.vehicle?.registration_number ?? i.snapshot_vehicle?.registration_number ?? '')
              .toLowerCase()
              .includes(q),
        );
      }
      setInvoices(list);
      setCustomers((cRes.data ?? []) as Customer[]);
      setVehicles((vRes.data ?? []) as Vehicle[]);
      setProducts((pRes.data ?? []) as Product[]);
      setLabourServices((lRes.data ?? []) as LabourService[]);
    } catch (err) {
      toast.error('Failed to load invoices', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [garageId, statusFilter, search, toast]);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  const openInvoiceDetail = useCallback(
    async (invoiceId: string) => {
      setLoadingDetail(true);
      try {
        const [invRes, itemsRes] = await Promise.all([
          supabase
            .from('invoices')
            .select(
              '*, customer:customers(*), vehicle:vehicles(*), repair_job:repair_jobs(id, job_card_number, odometer_reading, complaint)',
            )
            .eq('id', invoiceId)
            .single(),
          supabase.from('invoice_items').select('*').eq('invoice_id', invoiceId).order('created_at'),
        ]);
        if (invRes.error || !invRes.data) throw invRes.error || new Error('Invoice not found.');
        const inv = invRes.data as Invoice;
        setActiveInvoice(inv);
        setItems((itemsRes.data ?? []) as InvoiceItem[]);
        setDiscountType(inv.discount_type);
        setDiscountValue(String(inv.discount_value));
        setTaxMode(inv.tax_mode);
      } catch (err) {
        toast.error('Failed to open invoice', extractErrorMessage(err));
      } finally {
        setLoadingDetail(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    const paramId = searchParams.get('invoiceId');
    if (paramId) {
      openInvoiceDetail(paramId);
    }
  }, [searchParams, openInvoiceDetail]);

  const closeDetail = () => {
    setActiveInvoice(null);
    if (searchParams.has('invoiceId')) {
      setSearchParams({}, { replace: true });
    }
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomerId || !newVehicleId) {
      toast.error('Customer & Vehicle required');
      return;
    }
    setCreating(true);
    try {
      const mode: TaxMode = settings?.tax_enabled === false ? 'none' : settings?.tax_mode ?? 'exclusive';
      const draftNo = `DRAFT-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
      const { data, error } = await supabase
        .from('invoices')
        .insert({
          garage_id: garageId,
          invoice_number: draftNo,
          customer_id: newCustomerId,
          vehicle_id: newVehicleId,
          status: 'Draft',
          tax_mode: mode,
          terms_and_conditions: settings?.terms_and_conditions ?? null,
          created_by: user?.id ?? null,
        })
        .select('*')
        .single();
      if (error || !data) throw error || new Error('Create draft failed.');
      toast.success('Draft invoice created');
      setCreateOpen(false);
      fetchInvoices();
      openInvoiceDetail(data.id);
    } catch (err) {
      toast.error('Failed to create invoice', extractErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const recalculateActiveDraft = async () => {
    if (!activeInvoice) return;
    const { error } = await supabase.rpc('recalculate_invoice_totals', { p_invoice_id: activeInvoice.id });
    if (error) {
      toast.error('Recalculation failed', extractErrorMessage(error));
      return;
    }
    await openInvoiceDetail(activeInvoice.id);
    fetchInvoices();
  };

  const addProductItem = async (product: Product, qty: number) => {
    if (!activeInvoice || activeInvoice.status !== 'Draft') return;
    try {
      const { error } = await supabase.from('invoice_items').insert({
        invoice_id: activeInvoice.id,
        item_type: 'part',
        product_id: product.id,
        item_name: product.name,
        part_number: product.part_number,
        sku: product.sku,
        quantity: qty,
        unit_price: product.selling_price,
        gst_percentage: product.gst_percentage,
        line_total: qty * product.selling_price,
      });
      if (error) throw error;
      await recalculateActiveDraft();
      toast.success('Part added to draft', `${product.name} × ${qty}`);
    } catch (err) {
      toast.error('Failed to add part', extractErrorMessage(err));
    }
  };

  const addLabourServiceItem = async () => {
    if (!activeInvoice || !addServiceId) return;
    const srv = labourServices.find((s) => s.id === addServiceId);
    if (!srv) return;
    try {
      const { error } = await supabase.from('invoice_items').insert({
        invoice_id: activeInvoice.id,
        item_type: 'labour',
        labour_service_id: srv.id,
        mechanic_id: srv.default_mechanic_id,
        item_name: srv.name,
        quantity: 1,
        unit_price: srv.standard_charge,
        gst_percentage: srv.gst_percentage,
        line_total: srv.standard_charge,
      });
      if (error) throw error;
      setAddServiceId('');
      await recalculateActiveDraft();
    } catch (err) {
      toast.error('Failed to add service', extractErrorMessage(err));
    }
  };

  const addCustomLine = async () => {
    if (!activeInvoice || !customChargeName.trim()) return;
    const amt = Math.max(0, Number(customChargeAmt) || 0);
    try {
      const { error } = await supabase.from('invoice_items').insert({
        invoice_id: activeInvoice.id,
        item_type: customChargeType,
        item_name: customChargeName.trim(),
        quantity: 1,
        unit_price: amt,
        gst_percentage: customChargeType === 'labour' ? Number(settings?.default_labour_gst ?? 18) : 0,
        line_total: amt,
      });
      if (error) throw error;
      setCustomChargeName('');
      setCustomChargeAmt('0');
      await recalculateActiveDraft();
    } catch (err) {
      toast.error('Failed to add charge', extractErrorMessage(err));
    }
  };

  const removeItem = async (itemId: string) => {
    if (!activeInvoice || activeInvoice.status !== 'Draft') return;
    const { error } = await supabase.from('invoice_items').delete().eq('id', itemId);
    if (error) {
      toast.error('Remove failed', extractErrorMessage(error));
      return;
    }
    await recalculateActiveDraft();
  };

  const applyDraftDiscountAndTax = async () => {
    if (!activeInvoice || activeInvoice.status !== 'Draft') return;
    const { error } = await supabase
      .from('invoices')
      .update({
        discount_type: discountType,
        discount_value: Math.max(0, Number(discountValue) || 0),
        tax_mode: taxMode,
      })
      .eq('id', activeInvoice.id);
    if (error) {
      toast.error('Failed to update discount/tax', extractErrorMessage(error));
      return;
    }
    await recalculateActiveDraft();
    toast.success('Invoice totals updated');
  };

  const handleFinalize = async () => {
    if (!activeInvoice) return;
    setFinalizing(true);
    try {
      const { data, error } = await supabase.rpc('finalize_invoice', { p_invoice_id: activeInvoice.id });
      if (error) throw error;
      toast.success('Invoice Finalized', `Invoice ${data.invoice_number} finalized and stock deducted atomically.`);
      setFinalizeConfirmOpen(false);
      await openInvoiceDetail(activeInvoice.id);
      fetchInvoices();
    } catch (err) {
      toast.error('Finalization blocked', extractErrorMessage(err));
    } finally {
      setFinalizing(false);
    }
  };

  const handleCancelInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvoice) return;
    setCancelling(true);
    try {
      const { error } = await supabase.rpc('cancel_invoice', {
        p_invoice_id: activeInvoice.id,
        p_reason: cancelReason.trim() || 'Cancelled by staff',
      });
      if (error) throw error;
      toast.success('Invoice Cancelled', 'Deducted spare-parts inventory has been restored.');
      setCancelModalOpen(false);
      setCancelReason('');
      await openInvoiceDetail(activeInvoice.id);
      fetchInvoices();
    } catch (err) {
      toast.error('Cancellation failed', extractErrorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvoice) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Invalid amount');
      return;
    }
    setRecordingPay(true);
    try {
      const { error } = await supabase.rpc('record_invoice_payment', {
        p_invoice_id: activeInvoice.id,
        p_amount: amt,
        p_payment_method: payMethod,
        p_payment_type: payType,
        p_reference_number: payRef.trim() || null,
        p_notes: payNotes.trim() || null,
      });
      if (error) throw error;
      toast.success('Payment recorded', `${formatCurrency(amt, currency)} via ${payMethod}`);
      setPaymentModalOpen(false);
      setPayRef('');
      setPayNotes('');
      await openInvoiceDetail(activeInvoice.id);
      fetchInvoices();
    } catch (err) {
      toast.error('Payment failed', extractErrorMessage(err));
    } finally {
      setRecordingPay(false);
    }
  };

  const handleWhatsAppShare = async (includeSignedPdfLink: boolean) => {
    if (!activeInvoice) return;
    let pdfLink: string | null = null;

    if (includeSignedPdfLink) {
      setSharingCloudPdf(true);
      try {
        const doc = buildInvoicePdf(activeInvoice, items, settings, printFormat);
        const blob = doc.output('blob');
        const path = `invoices/${activeInvoice.id}/${activeInvoice.invoice_number}-${printFormat}.pdf`;
        const { error: uploadErr } = await supabase.storage.from('invoice-pdfs').upload(path, blob, {
          contentType: 'application/pdf',
          upsert: true,
        });
        if (uploadErr) throw uploadErr;

        const { data: signedData, error: signErr } = await supabase.storage
          .from('invoice-pdfs')
          .createSignedUrl(path, 60 * 60 * 24 * 7); // 7 days
        if (signErr) throw signErr;
        pdfLink = signedData.signedUrl;
      } catch (err) {
        toast.warning('PDF link unavailable', `${extractErrorMessage(err)} Sharing text summary instead.`);
      } finally {
        setSharingCloudPdf(false);
      }
    }

    const summary = buildWhatsAppBillSummary({ invoice: activeInvoice, settings, pdfLink });
    const phone =
      activeInvoice.snapshot_customer?.whatsapp_number ||
      activeInvoice.customer?.whatsapp_number ||
      activeInvoice.snapshot_customer?.mobile_number ||
      activeInvoice.customer?.mobile_number;

    const url = buildWhatsAppShareUrl(phone, summary);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopySummary = async () => {
    if (!activeInvoice) return;
    const summary = buildWhatsAppBillSummary({ invoice: activeInvoice, settings });
    try {
      await navigator.clipboard.writeText(summary);
      toast.success('Invoice summary copied', 'Ready to paste into WhatsApp or SMS.');
    } catch {
      toast.error('Clipboard unavailable');
    }
  };

  const columns: TableColumn<Invoice>[] = [
    {
      key: 'number',
      header: 'Invoice #',
      render: (i) => (
        <div>
          <span className="font-mono font-bold text-blue-700">{i.invoice_number}</span>
          <p className="text-[11px] text-slate-500">{formatDate(i.invoice_date, dateFmt)}</p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer & Vehicle',
      render: (i) => (
        <div>
          <p className="font-semibold text-slate-900">
            {i.snapshot_customer?.full_name || i.customer?.full_name || '—'}
          </p>
          <p className="text-xs font-mono text-slate-500">
            {i.snapshot_vehicle?.registration_number || i.vehicle?.registration_number || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (i) => <InvoiceStatusBadge status={i.status} />,
    },
    {
      key: 'total',
      header: 'Grand Total',
      align: 'right',
      render: (i) => <span className="font-semibold text-slate-900">{formatCurrency(i.grand_total, currency)}</span>,
    },
    {
      key: 'balance',
      header: 'Paid / Balance',
      align: 'right',
      render: (i) => (
        <div className="text-xs">
          <p className="text-emerald-700">Paid: {formatCurrency(i.amount_paid, currency)}</p>
          <p className={i.balance_due > 0 ? 'font-bold text-red-600' : 'text-slate-500'}>
            Due: {formatCurrency(i.balance_due, currency)}
          </p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (i) => (
        <button
          type="button"
          onClick={() => openInvoiceDetail(i.id)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Open Bill
        </button>
      ),
    },
  ];

  const customerVehicles = vehicles.filter((v) => !newCustomerId || v.customer_id === newCustomerId);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Invoices &amp; Billing</h1>
          <p className="text-sm text-slate-500">
            Automatic GST calculation, transactional stock deduction, A4/Thermal PDF &amp; print, and WhatsApp bill sharing.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setNewCustomerId(customers[0]?.id ?? '');
            setNewVehicleId('');
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Counter Invoice
        </button>
      </div>

      <search className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search invoices"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice number, customer, registration no..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by invoice status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All Statuses</option>
          {(['Draft', 'Finalized', 'Partially Paid', 'Paid', 'Cancelled'] as InvoiceStatus[]).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </search>

      <DataTable
        caption="Invoices"
        columns={columns}
        data={invoices}
        rowKey={(i) => i.id}
        loading={loading}
        emptyTitle="No invoices yet"
        emptyDescription="Generate an invoice from a Repair Job or create a counter invoice."
      />

      {/* Create Draft Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New Counter Invoice" maxWidthClass="max-w-lg">
        <form onSubmit={handleCreateDraft} className="space-y-4">
          <FormField label="Customer" required>
            {(props) => (
              <select
                {...props}
                required
                value={newCustomerId}
                onChange={(e) => {
                  setNewCustomerId(e.target.value);
                  setNewVehicleId('');
                }}
                className={inputBaseClass}
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.mobile_number})
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField label="Vehicle" required>
            {(props) => (
              <select
                {...props}
                required
                value={newVehicleId}
                onChange={(e) => setNewVehicleId(e.target.value)}
                className={inputBaseClass}
              >
                <option value="">Select vehicle...</option>
                {customerVehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registration_number} — {v.brand} {v.model}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={creating} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              {creating ? 'Creating...' : 'Create Draft Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Invoice Detail, Finalize, Print, PDF, WhatsApp Modal */}
      <Modal
        open={Boolean(activeInvoice)}
        onClose={closeDetail}
        title={activeInvoice ? `Invoice ${activeInvoice.invoice_number}` : 'Invoice'}
        subtitle={activeInvoice ? `Status: ${activeInvoice.status}` : undefined}
        maxWidthClass="max-w-5xl"
      >
        {loadingDetail || !activeInvoice ? (
          <p className="text-sm text-slate-500">Loading invoice...</p>
        ) : (
          <div className="space-y-6">
            {/* Action Bar */}
            <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <InvoiceStatusBadge status={activeInvoice.status} />
                <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setPrintFormat('a4')}
                    className={`rounded-md px-2.5 py-1 font-medium ${printFormat === 'a4' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                  >
                    A4 Format
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintFormat('thermal')}
                    className={`rounded-md px-2.5 py-1 font-medium ${printFormat === 'thermal' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                  >
                    80mm Thermal
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {activeInvoice.status === 'Draft' && (
                  <button
                    type="button"
                    onClick={() => setFinalizeConfirmOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Finalize &amp; Deduct Stock
                  </button>
                )}

                {activeInvoice.status !== 'Draft' && activeInvoice.status !== 'Cancelled' && activeInvoice.balance_due > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPayAmount(String(activeInvoice.balance_due));
                      setPayType('Payment');
                      setPaymentModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                    Record Payment
                  </button>
                )}

                {activeInvoice.status === 'Draft' && (
                  <button
                    type="button"
                    onClick={() => {
                      setPayAmount(String(activeInvoice.balance_due || activeInvoice.grand_total));
                      setPayType('Advance');
                      setPaymentModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                    Record Advance
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => downloadInvoicePdf(activeInvoice, items, settings, printFormat)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download PDF
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  Print
                </button>

                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Summary
                </button>

                <button
                  type="button"
                  onClick={() => handleWhatsAppShare(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  WhatsApp Share
                </button>

                <button
                  type="button"
                  disabled={sharingCloudPdf}
                  onClick={() => handleWhatsAppShare(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                >
                  <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                  {sharingCloudPdf ? 'Uploading PDF...' : 'WhatsApp + PDF Link'}
                </button>

                {allowCancel && activeInvoice.status !== 'Cancelled' && (
                  <button
                    type="button"
                    onClick={() => setCancelModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Cancel Bill
                  </button>
                )}
              </div>
            </div>

            {activeInvoice.status !== 'Draft' && (
              <p className="no-print text-[11px] text-slate-500">
                WhatsApp click-to-chat prefills your bill summary. Standard WhatsApp links cannot attach local PDF files automatically—use <strong>Download PDF</strong> to attach manually, or click <strong>WhatsApp + PDF Link</strong> to include a 7-day private link.
              </p>
            )}

            {/* Draft Item Editor */}
            {activeInvoice.status === 'Draft' && (
              <div className="no-print rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">Edit Draft Line Items, Discount &amp; GST</h2>
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                    Scan Spare Part
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {/* Add Part */}
                  <div className="flex gap-2">
                    <select
                      aria-label="Add spare part to invoice"
                      value={addPartId}
                      onChange={(e) => setAddPartId(e.target.value)}
                      className={`${inputBaseClass} flex-1`}
                    >
                      <option value="">Add spare part...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatCurrency(p.selling_price, currency)}, Stock: {p.available_stock})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      aria-label="Part quantity"
                      value={addPartQty}
                      onChange={(e) => setAddPartQty(Math.max(1, Number(e.target.value) || 1))}
                      className={`${inputBaseClass} w-18`}
                    />
                    <button
                      type="button"
                      disabled={!addPartId}
                      onClick={() => {
                        const prod = products.find((p) => p.id === addPartId);
                        if (prod) addProductItem(prod, addPartQty);
                        setAddPartId('');
                        setAddPartQty(1);
                      }}
                      className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                    >
                      Add
                    </button>
                  </div>

                  {/* Add Labour */}
                  <div className="flex gap-2">
                    <select
                      aria-label="Add labour service to invoice"
                      value={addServiceId}
                      onChange={(e) => setAddServiceId(e.target.value)}
                      className={`${inputBaseClass} flex-1`}
                    >
                      <option value="">Add labour service...</option>
                      {labourServices.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({formatCurrency(s.standard_charge, currency)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!addServiceId}
                      onClick={addLabourServiceItem}
                      className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Custom Charge + Discount & Tax Controls */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="flex gap-2">
                    <select
                      aria-label="Custom line type"
                      value={customChargeType}
                      onChange={(e) => setCustomChargeType(e.target.value as 'labour' | 'additional')}
                      className={`${inputBaseClass} w-32`}
                    >
                      <option value="labour">Labour</option>
                      <option value="additional">Additional</option>
                    </select>
                    <input
                      value={customChargeName}
                      onChange={(e) => setCustomChargeName(e.target.value)}
                      placeholder="Custom charge (e.g. Washing)"
                      className={`${inputBaseClass} flex-1`}
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={customChargeAmt}
                      onChange={(e) => setCustomChargeAmt(e.target.value)}
                      className={`${inputBaseClass} w-24`}
                    />
                    <button
                      type="button"
                      disabled={!customChargeName.trim()}
                      onClick={addCustomLine}
                      className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                    >
                      Add
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2 items-center">
                    <select
                      aria-label="Discount type"
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                      className={`${inputBaseClass} w-28`}
                    >
                      <option value="fixed">₹ Off</option>
                      <option value="percentage">% Off</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      aria-label="Discount value"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      className={`${inputBaseClass} w-24`}
                    />
                    <select
                      aria-label="GST tax mode"
                      value={taxMode}
                      onChange={(e) => setTaxMode(e.target.value as TaxMode)}
                      className={`${inputBaseClass} w-36`}
                    >
                      <option value="exclusive">GST Exclusive</option>
                      <option value="inclusive">GST Inclusive</option>
                      <option value="none">No GST</option>
                    </select>
                    <button
                      type="button"
                      onClick={applyDraftDiscountAndTax}
                      className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                {/* Removable Draft Items List */}
                {items.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {items.map((item) => (
                      <span
                        key={item.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      >
                        <span>
                          {item.item_name} × {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={`Remove ${item.item_name}`}
                          className="text-red-600 hover:text-red-800"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Printable Invoice View */}
            <PrintableInvoice invoice={activeInvoice} items={items} settings={settings} format={printFormat} />
          </div>
        )}
      </Modal>

      {/* Finalize Confirmation */}
      <ConfirmDialog
        open={finalizeConfirmOpen}
        onClose={() => setFinalizeConfirmOpen(false)}
        onConfirm={handleFinalize}
        loading={finalizing}
        variant="primary"
        title="Finalize Invoice & Deduct Stock"
        message={`Finalizing this invoice assigns an official invoice number, locks all item prices permanently, and atomically deducts spare parts from inventory.\n\nTotal Payable: ${activeInvoice ? formatCurrency(activeInvoice.grand_total, currency) : ''}`}
        confirmLabel="Finalize Invoice"
      />

      {/* Cancel Invoice Modal */}
      <Modal
        open={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        title="Cancel Invoice & Restore Inventory"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCancelInvoice} className="space-y-4">
          <p className="text-xs text-slate-600">
            Cancelling a finalized invoice restores all deducted spare parts back into inventory and records a reversal ledger entry.
          </p>
          <FormField label="Cancellation Reason" required>
            {(props) => (
              <textarea
                {...props}
                required
                rows={2}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Duplicate entry, customer cancelled job..."
                className={inputBaseClass}
              />
            )}
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCancelModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Keep Invoice
            </button>
            <button type="submit" disabled={cancelling} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
              {cancelling ? 'Cancelling...' : 'Confirm Cancel'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        title={`Record Payment — ${activeInvoice?.invoice_number || ''}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <FormField label="Payment Type" required>
            {(props) => (
              <select
                {...props}
                value={payType}
                onChange={(e) => setPayType(e.target.value as PaymentType)}
                className={inputBaseClass}
              >
                <option value="Payment">Payment (Full / Partial)</option>
                <option value="Advance">Advance</option>
                <option value="Refund">Refund</option>
                <option value="Reversal">Reversal</option>
              </select>
            )}
          </FormField>
          <FormField label="Amount (₹)" required hint={activeInvoice ? `Remaining balance: ${formatCurrency(activeInvoice.balance_due, currency)}` : undefined}>
            {(props) => (
              <input
                {...props}
                type="number"
                min={0.01}
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className={inputBaseClass}
              />
            )}
          </FormField>
          <FormField label="Payment Method" required>
            {(props) => (
              <select
                {...props}
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className={inputBaseClass}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField label="UPI / Transaction Reference">
            {(props) => (
              <input {...props} value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="UTR / Ref No." className={inputBaseClass} />
            )}
          </FormField>
          <FormField label="Notes">
            {(props) => (
              <textarea {...props} rows={2} value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPaymentModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={recordingPay} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              {recordingPay ? 'Saving...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>

      <ProductScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        actionLabel="Add Scanned Part to Invoice"
        onProductConfirmed={(prod, qty) => addProductItem(prod, qty)}
      />
    </div>
  );
}
