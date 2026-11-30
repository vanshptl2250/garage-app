import React, { useCallback, useEffect, useState } from 'react';
import { Plus, IndianRupee, CheckCircle2, Clock, Printer } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { extractErrorMessage, formatCurrency, formatDateTime } from '@/lib/formatters';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { StatCard } from '@/components/ui/StatCard';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import type { Invoice, Payment, PaymentMethod, PaymentType } from '@/types/database';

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

export function PaymentsPage() {
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const currency = settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  const [payments, setPayments] = useState<Payment[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [payType, setPayType] = useState<PaymentType>('Payment');
  const [refNo, setRefNo] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  const loadData = useCallback(async () => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [payRes, invRes] = await Promise.all([
        supabase
          .from('payments')
          .select('*, invoice:invoices(id, invoice_number, grand_total, balance_due, status), customer:customers(id, full_name, mobile_number)')
          .eq('garage_id', garageId)
          .order('payment_date', { ascending: false }),
        supabase
          .from('invoices')
          .select('*, customer:customers(id, full_name, mobile_number)')
          .eq('garage_id', garageId)
          .neq('status', 'Cancelled')
          .order('invoice_date', { ascending: false }),
      ]);
      if (payRes.error) throw payRes.error;
      if (invRes.error) throw invRes.error;
      setPayments((payRes.data ?? []) as Payment[]);
      setInvoices((invRes.data ?? []) as Invoice[]);
    } catch (err) {
      toast.error('Failed to load payments', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [garageId, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalBilled = invoices.filter((i) => i.status !== 'Draft').reduce((s, i) => s + Number(i.grand_total), 0);
  const totalReceived = invoices.reduce((s, i) => s + Number(i.amount_paid), 0);
  const outstanding = invoices
    .filter((i) => i.status === 'Finalized' || i.status === 'Partially Paid')
    .reduce((s, i) => s + Number(i.balance_due), 0);
  const paidCount = invoices.filter((i) => i.status === 'Paid').length;
  const pendingCount = invoices.filter((i) => i.status === 'Finalized' || i.status === 'Partially Paid').length;

  const openPayableInvoices = invoices.filter((i) => i.status === 'Finalized' || i.status === 'Partially Paid' || i.status === 'Draft');

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoiceId) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('record_invoice_payment', {
        p_invoice_id: selectedInvoiceId,
        p_amount: Number(amount),
        p_payment_method: method,
        p_payment_type: payType,
        p_reference_number: refNo.trim() || null,
        p_notes: notes.trim() || null,
      });
      if (error) throw error;
      toast.success('Payment recorded');
      setPayModalOpen(false);
      setAmount('');
      setRefNo('');
      setNotes('');
      loadData();
    } catch (err) {
      toast.error('Payment failed', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const columns: TableColumn<Payment>[] = [
    {
      key: 'receipt',
      header: 'Receipt #',
      render: (p) => (
        <div>
          <span className="font-mono text-xs font-bold text-blue-700">{p.receipt_number}</span>
          <p className="text-[11px] text-slate-500">{formatDateTime(p.payment_date, dateFmt)}</p>
        </div>
      ),
    },
    {
      key: 'invoice',
      header: 'Invoice & Customer',
      render: (p) => (
        <div>
          <p className="font-semibold text-slate-900">{p.customer?.full_name || '—'}</p>
          <p className="text-xs font-mono text-slate-500">{p.invoice?.invoice_number || '—'}</p>
        </div>
      ),
    },
    {
      key: 'method',
      header: 'Method & Type',
      render: (p) => (
        <div>
          <span className="font-medium text-slate-800">{p.payment_method}</span>
          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
            {p.payment_type}
          </span>
          {p.reference_number && <p className="text-[11px] font-mono text-slate-500">Ref: {p.reference_number}</p>}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (p) => (
        <span
          className={`font-bold ${
            p.payment_type === 'Refund' || p.payment_type === 'Reversal' ? 'text-red-600' : 'text-emerald-700'
          }`}
        >
          {p.payment_type === 'Refund' || p.payment_type === 'Reversal' ? '-' : ''}
          {formatCurrency(p.amount, currency)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Receipt',
      align: 'right',
      render: (p) => (
        <button
          type="button"
          onClick={() => setReceiptPayment(p)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
          Receipt
        </button>
      ),
    },
  ];

  if (!garageId) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Payments &amp; Receipts</h1>
          <p className="text-sm text-slate-500">
            Track full, partial, advance, and refund payments across Cash, UPI, Cards, and Bank Transfer.
          </p>
        </div>
        <NoGarageEmptyState featureName="Payments and receipts ledger" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Payments &amp; Receipts</h1>
          <p className="text-sm text-slate-500">
            Track full, partial, advance, and refund payments across Cash, UPI, Cards, and Bank Transfer.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const first = openPayableInvoices[0];
            setSelectedInvoiceId(first?.id ?? '');
            setAmount(first ? String(first.balance_due) : '');
            setPayModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Record Payment
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Total Billed" value={formatCurrency(totalBilled, currency)} icon={<IndianRupee className="h-5 w-5" aria-hidden="true" />} tone="blue" />
        <StatCard label="Total Received" value={formatCurrency(totalReceived, currency)} icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />} tone="emerald" />
        <StatCard label="Outstanding" value={formatCurrency(outstanding, currency)} icon={<Clock className="h-5 w-5" aria-hidden="true" />} tone={outstanding > 0 ? 'red' : 'emerald'} />
        <StatCard label="Paid Invoices" value={paidCount} icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />} tone="emerald" />
        <StatCard label="Pending Invoices" value={pendingCount} icon={<Clock className="h-5 w-5" aria-hidden="true" />} tone="amber" />
      </div>

      <DataTable caption="Payment Ledger" columns={columns} data={payments} rowKey={(p) => p.id} loading={loading} />

      <Modal open={payModalOpen} onClose={() => setPayModalOpen(false)} title="Record Customer Payment" maxWidthClass="max-w-lg">
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <FormField label="Invoice" required>
            {(props) => (
              <select
                {...props}
                required
                value={selectedInvoiceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedInvoiceId(id);
                  const inv = invoices.find((x) => x.id === id);
                  if (inv) {
                    setAmount(String(inv.balance_due));
                    setPayType(inv.status === 'Draft' ? 'Advance' : 'Payment');
                  }
                }}
                className={inputBaseClass}
              >
                <option value="">Select invoice...</option>
                {invoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoice_number} — {inv.customer?.full_name} (Due: {formatCurrency(inv.balance_due, currency)}, Paid: {formatCurrency(inv.amount_paid, currency)})
                  </option>
                ))}
              </select>
            )}
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Transaction Type" required>
              {(props) => (
                <select {...props} value={payType} onChange={(e) => setPayType(e.target.value as PaymentType)} className={inputBaseClass}>
                  <option value="Payment">Payment</option>
                  <option value="Advance">Advance</option>
                  <option value="Refund">Refund</option>
                  <option value="Reversal">Reversal</option>
                </select>
              )}
            </FormField>
            <FormField label="Method" required>
              {(props) => (
                <select {...props} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={inputBaseClass}>
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          </div>

          <FormField label="Amount (₹)" required>
            {(props) => (
              <input {...props} type="number" min={0.01} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>

          <FormField label="Reference Number (UPI / Bank / Card)">
            {(props) => (
              <input {...props} value={refNo} onChange={(e) => setRefNo(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>

          <FormField label="Notes">
            {(props) => (
              <textarea {...props} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayModalOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Recording...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Payment Receipt Modal */}
      <Modal
        open={Boolean(receiptPayment)}
        onClose={() => setReceiptPayment(null)}
        title={`Payment Receipt: ${receiptPayment?.receipt_number || ''}`}
        maxWidthClass="max-w-md"
      >
        {receiptPayment && (
          <div className="space-y-4">
            <div className="print-sheet-a4 rounded-xl border border-slate-200 p-5 text-sm space-y-3">
              <div className="text-center border-b border-slate-200 pb-3">
                <p className="font-bold text-slate-900">{settings?.garage_name || 'Two-Wheeler Garage Pro'}</p>
                <p className="text-xs text-slate-500">OFFICIAL PAYMENT RECEIPT</p>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between"><span className="text-slate-500">Receipt No:</span><span className="font-mono font-bold">{receiptPayment.receipt_number}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Date:</span><span>{formatDateTime(receiptPayment.payment_date, dateFmt)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Customer:</span><span className="font-semibold">{receiptPayment.customer?.full_name}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Invoice:</span><span className="font-mono">{receiptPayment.invoice?.invoice_number}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Type / Method:</span><span>{receiptPayment.payment_type} ({receiptPayment.payment_method})</span></div>
                {receiptPayment.reference_number && (
                  <div className="flex justify-between"><span className="text-slate-500">Reference:</span><span className="font-mono">{receiptPayment.reference_number}</span></div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                  <span>Amount</span>
                  <span>{formatCurrency(receiptPayment.amount, currency)}</span>
                </div>
              </div>
            </div>
            <div className="no-print flex justify-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Print Receipt
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
