import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, Eye, Printer, FileText, QrCode, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { extractErrorMessage, formatCurrency, formatDateTime } from '@/lib/formatters';
import { normalizeRtoPlate, validateRtoPlate } from '@/lib/rto';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { JobStatusBadge } from '@/components/ui/StatusBadge';
import { ProductScannerModal } from '@/components/ui/ProductScannerModal';
import { RtoNumberPlateInput, RtoPlateBadge } from '@/components/ui/RtoNumberPlateInput';
import { PrintableJobCard } from '@/components/print/PrintableJobCard';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import { inputBaseClass } from '@/components/ui/FormField';
import type {
  LabourService,
  Mechanic,
  Product,
  RepairJob,
  RepairJobPart,
  RepairJobService,
  RepairJobStatus,
} from '@/types/database';

const JOB_STATUSES: RepairJobStatus[] = [
  'Received',
  'Inspection Pending',
  'Waiting for Approval',
  'In Progress',
  'Waiting for Spare Parts',
  'Completed',
  'Delivered',
  'Cancelled',
];

export function RepairJobsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const currency = settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  const [jobs, setJobs] = useState<RepairJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Reference catalogs for job editing
  const [mechanics, setMechanics] = useState<Mechanic[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [labourServices, setLabourServices] = useState<LabourService[]>([]);

  // Active Job Detail Modal
  const [activeJob, setActiveJob] = useState<RepairJob | null>(null);
  const [jobParts, setJobParts] = useState<RepairJobPart[]>([]);
  const [jobServices, setJobServices] = useState<RepairJobService[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [newStatus, setNewStatus] = useState<RepairJobStatus>('Received');
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [selectedPartId, setSelectedPartId] = useState('');
  const [selectedPartQty, setSelectedPartQty] = useState(1);
  const [selectedPartPrice, setSelectedPartPrice] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [printMode, setPrintMode] = useState(false);
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [billPlateOpen, setBillPlateOpen] = useState(false);
  const [billPlateValue, setBillPlateValue] = useState('');
  const [billPlateSubmitted, setBillPlateSubmitted] = useState(false);

  const fetchJobs = useCallback(async () => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let query = supabase
        .from('repair_jobs')
        .select(
          '*, customer:customers(*), vehicle:vehicles(*), mechanic:mechanics(*)',
        )
        .eq('garage_id', garageId)
        .order('received_date', { ascending: false });

      if (statusFilter) {
        query = query.eq('status', statusFilter);
      }

      const [jRes, mRes, pRes, lRes] = await Promise.all([
        query,
        supabase.from('mechanics').select('*').eq('garage_id', garageId).eq('status', 'Active').order('full_name'),
        supabase.from('products').select('*').eq('garage_id', garageId).eq('is_active', true).order('name'),
        supabase.from('labour_services').select('*').eq('garage_id', garageId).eq('is_active', true).order('name'),
      ]);

      if (jRes.error) throw jRes.error;
      let list = (jRes.data ?? []) as RepairJob[];
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        list = list.filter(
          (j) =>
            j.job_card_number.toLowerCase().includes(q) ||
            (j.customer?.full_name ?? '').toLowerCase().includes(q) ||
            (j.customer?.mobile_number ?? '').includes(q) ||
            (j.vehicle?.registration_number ?? '').toLowerCase().includes(q),
        );
      }
      setJobs(list);
      setMechanics((mRes.data ?? []) as Mechanic[]);
      setProducts((pRes.data ?? []) as Product[]);
      setLabourServices((lRes.data ?? []) as LabourService[]);
    } catch (err) {
      toast.error('Failed to load repair jobs', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [garageId, statusFilter, search, toast]);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  const openJobDetail = useCallback(async (jobId: string) => {
    setLoadingDetail(true);
    setPrintMode(false);
    try {
      const [jobRes, partsRes, srvRes] = await Promise.all([
        supabase
          .from('repair_jobs')
          .select('*, customer:customers(*), vehicle:vehicles(*), mechanic:mechanics(*)')
          .eq('id', jobId)
          .single(),
        supabase
          .from('repair_job_parts')
          .select('*, product:products(*)')
          .eq('repair_job_id', jobId)
          .order('created_at'),
        supabase
          .from('repair_job_services')
          .select('*, mechanic:mechanics(id, full_name)')
          .eq('repair_job_id', jobId)
          .order('created_at'),
      ]);
      if (jobRes.error || !jobRes.data) throw jobRes.error || new Error('Job not found.');
      const job = jobRes.data as RepairJob;
      setActiveJob(job);
      setNewStatus(job.status);
      setStatusNote('');
      setJobParts((partsRes.data ?? []) as RepairJobPart[]);
      setJobServices((srvRes.data ?? []) as RepairJobService[]);
    } catch (err) {
      toast.error('Unable to open repair job', extractErrorMessage(err));
    } finally {
      setLoadingDetail(false);
    }
  }, [toast]);

  useEffect(() => {
    const paramJobId = searchParams.get('jobId');
    if (paramJobId) {
      openJobDetail(paramJobId);
    }
  }, [searchParams, openJobDetail]);

  const closeDetail = () => {
    setActiveJob(null);
    setPrintMode(false);
    if (searchParams.has('jobId')) {
      setSearchParams({}, { replace: true });
    }
  };

  const handleStatusUpdate = async () => {
    if (!activeJob) return;
    setUpdatingStatus(true);
    try {
      const { error } = await supabase.rpc('update_repair_job_status', {
        p_job_id: activeJob.id,
        p_new_status: newStatus,
        p_note: statusNote,
      });
      if (error) throw error;
      toast.success('Status updated', `Job ${activeJob.job_card_number} marked as ${newStatus}.`);
      await openJobDetail(activeJob.id);
      fetchJobs();
    } catch (err) {
      toast.error('Status update failed', extractErrorMessage(err));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleAssignMechanic = async (mechId: string) => {
    if (!activeJob) return;
    try {
      const { error } = await supabase
        .from('repair_jobs')
        .update({ assigned_mechanic_id: mechId || null })
        .eq('id', activeJob.id);
      if (error) throw error;
      toast.success('Mechanic updated');
      await openJobDetail(activeJob.id);
      fetchJobs();
    } catch (err) {
      toast.error('Failed to assign mechanic', extractErrorMessage(err));
    }
  };

  const addPartToJob = async (product: Product, qty: number, unitPrice: number) => {
    if (!activeJob) return;
    try {
      const { error } = await supabase.from('repair_job_parts').insert({
        repair_job_id: activeJob.id,
        product_id: product.id,
        quantity: qty,
        unit_price: unitPrice,
        gst_percentage: product.gst_percentage,
        line_total: qty * unitPrice,
      });
      if (error) throw error;
      toast.success('Part added', `${product.name} × ${qty} @ ${formatCurrency(unitPrice, currency)}`);
      await openJobDetail(activeJob.id);
      fetchJobs();
    } catch (err) {
      toast.error('Failed to add part', extractErrorMessage(err));
    }
  };

  const removePart = async (partRowId: string) => {
    if (!activeJob) return;
    const { error } = await supabase.from('repair_job_parts').delete().eq('id', partRowId);
    if (error) {
      toast.error('Error', extractErrorMessage(error));
      return;
    }
    await openJobDetail(activeJob.id);
    fetchJobs();
  };

  const addServiceToJob = async () => {
    if (!activeJob || !selectedServiceId) return;
    const srv = labourServices.find((s) => s.id === selectedServiceId);
    if (!srv) return;
    const { error } = await supabase.from('repair_job_services').insert({
      repair_job_id: activeJob.id,
      labour_service_id: srv.id,
      service_name: srv.name,
      mechanic_id: srv.default_mechanic_id || activeJob.assigned_mechanic_id || null,
      charge: srv.standard_charge,
      gst_percentage: srv.gst_percentage,
    });
    if (error) {
      toast.error('Failed to add service', extractErrorMessage(error));
      return;
    }
    setSelectedServiceId('');
    await openJobDetail(activeJob.id);
    fetchJobs();
  };

  const removeService = async (srvRowId: string) => {
    if (!activeJob) return;
    const { error } = await supabase.from('repair_job_services').delete().eq('id', srvRowId);
    if (error) {
      toast.error('Error', extractErrorMessage(error));
      return;
    }
    await openJobDetail(activeJob.id);
    fetchJobs();
  };

  const handleGenerateInvoice = async () => {
    if (!activeJob) return;
    setGeneratingInvoice(true);
    try {
      const { data: existingInv } = await supabase
        .from('invoices')
        .select('id')
        .eq('repair_job_id', activeJob.id)
        .maybeSingle();
      if (existingInv?.id) {
        closeDetail();
        navigate(`/app/invoices?invoiceId=${existingInv.id}`);
        return;
      }
      setBillPlateValue(normalizeRtoPlate(activeJob.vehicle?.registration_number ?? ''));
      setBillPlateSubmitted(false);
      setBillPlateOpen(true);
    } catch (err) {
      toast.error('Invoice preparation failed', extractErrorMessage(err));
    } finally {
      setGeneratingInvoice(false);
    }
  };

  const handleConfirmPlateAndGenerateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setBillPlateSubmitted(true);
    if (!activeJob) return;
    const plateCheck = validateRtoPlate(billPlateValue);
    if (!plateCheck.valid) {
      toast.error('Invalid Number Plate', plateCheck.error || 'Enter a valid vehicle registration number plate.');
      return;
    }
    setGeneratingInvoice(true);
    try {
      if (activeJob.vehicle && plateCheck.normalized !== normalizeRtoPlate(activeJob.vehicle.registration_number)) {
        const { error: vehErr } = await supabase
          .from('vehicles')
          .update({ registration_number: plateCheck.normalized })
          .eq('id', activeJob.vehicle.id);
        if (vehErr) throw vehErr;
      }
      const { data, error } = await supabase.rpc('create_invoice_from_repair_job', {
        p_repair_job_id: activeJob.id,
      });
      if (error || !data) throw error || new Error('Failed to create invoice.');
      toast.success('Bill generated', `Invoice ${data.invoice_number} created for ${plateCheck.formatted}.`);
      setBillPlateOpen(false);
      closeDetail();
      navigate(`/app/invoices?invoiceId=${data.id}`);
    } catch (err) {
      toast.error('Invoice generation failed', extractErrorMessage(err));
    } finally {
      setGeneratingInvoice(false);
    }
  };

  const columns: TableColumn<RepairJob>[] = [
    {
      key: 'job_card',
      header: 'Job Card',
      render: (j) => (
        <div>
          <span className="font-mono font-bold text-blue-700">{j.job_card_number}</span>
          <p className="text-[11px] text-slate-500">{formatDateTime(j.received_date, dateFmt)}</p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer & Vehicle',
      render: (j) => (
        <div className="space-y-1">
          <p className="font-semibold text-slate-900">{j.customer?.full_name}</p>
          <p className="text-xs text-slate-500">
            {j.vehicle?.brand} {j.vehicle?.model}
          </p>
          {j.vehicle?.registration_number && (
            <RtoPlateBadge registrationNumber={j.vehicle.registration_number} fuelType={j.vehicle.fuel_type} />
          )}
        </div>
      ),
    },
    {
      key: 'mechanic',
      header: 'Mechanic',
      render: (j) => j.mechanic?.full_name || 'Unassigned',
    },
    {
      key: 'status',
      header: 'Status',
      render: (j) => <JobStatusBadge status={j.status} />,
    },
    {
      key: 'estimate',
      header: 'Estimate / Bill',
      align: 'right',
      render: (j) => (
        <span className="font-semibold text-slate-900">
          {formatCurrency(j.final_bill_amount > 0 ? j.final_bill_amount : j.estimated_total, currency)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (j) => (
        <button
          type="button"
          onClick={() => openJobDetail(j.id)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Manage Job
        </button>
      ),
    },
  ];

  if (!garageId) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Repair Jobs &amp; Service Cards</h1>
          <p className="text-sm text-slate-500">Manage complaints, assigned mechanics, parts, labour services, timelines, and billing.</p>
        </div>
        <NoGarageEmptyState featureName="Repair jobs and service cards" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Repair Jobs &amp; Service Cards</h1>
          <p className="text-sm text-slate-500">
            Manage complaints, assigned mechanics, parts, labour services, timelines, and billing.
          </p>
        </div>
        <Link
          to="/app/repair-jobs/new"
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Repair Job
        </Link>
      </div>

      <search className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search repair jobs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job card, customer, mobile, reg number..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by job status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All Statuses</option>
          {JOB_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </search>

      <DataTable
        caption="Repair Jobs"
        columns={columns}
        data={jobs}
        rowKey={(j) => j.id}
        loading={loading}
        emptyTitle="No repair jobs found"
        emptyDescription="Create a new repair job to start tracking parts, services, and invoicing."
      />

      {/* Manage / Print Repair Job Modal */}
      <Modal
        open={Boolean(activeJob) && !billPlateOpen}
        onClose={closeDetail}
        title={activeJob ? `Repair Job: ${activeJob.job_card_number}` : 'Repair Job'}
        subtitle={
          activeJob
            ? `${activeJob.customer?.full_name} (${activeJob.customer?.mobile_number}) • ${activeJob.vehicle?.brand} ${activeJob.vehicle?.model} (${activeJob.vehicle?.registration_number})`
            : undefined
        }
        maxWidthClass="max-w-4xl"
      >
        {loadingDetail || !activeJob ? (
          <p className="text-sm text-slate-500">Loading job details...</p>
        ) : printMode ? (
          <div className="space-y-4">
            <div className="no-print flex justify-between items-center">
              <button
                type="button"
                onClick={() => setPrintMode(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                ← Back to Job Editor
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Print Job Card
              </button>
            </div>
            <PrintableJobCard job={activeJob} parts={jobParts} services={jobServices} settings={settings} />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Top Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center gap-2">
                <JobStatusBadge status={activeJob.status} />
                <span className="text-xs text-slate-600">
                  Estimate: <strong className="text-slate-900">{formatCurrency(activeJob.estimated_total, currency)}</strong>
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPrintMode(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  Print Job Card
                </button>
                <button
                  type="button"
                  disabled={generatingInvoice}
                  onClick={handleGenerateInvoice}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  {generatingInvoice ? 'Preparing...' : 'Generate / Open Invoice'}
                </button>
              </div>
            </div>

            {/* Complaint, Mechanic & Status Update */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
                <p><span className="font-semibold text-slate-700">Complaint:</span> {activeJob.complaint}</p>
                <p><span className="font-semibold text-slate-700">Inspection Notes:</span> {activeJob.inspection_notes || '—'}</p>
                <p><span className="font-semibold text-slate-700">Odometer:</span> {activeJob.odometer_reading.toLocaleString('en-IN')} km</p>
                <div className="pt-2">
                  <label htmlFor="detail-mech-select" className="block text-xs font-semibold text-slate-700 mb-1">
                    Assigned Mechanic
                  </label>
                  <select
                    id="detail-mech-select"
                    value={activeJob.assigned_mechanic_id ?? ''}
                    onChange={(e) => handleAssignMechanic(e.target.value)}
                    className={inputBaseClass}
                  >
                    <option value="">Unassigned</option>
                    {mechanics.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">Update Status</p>
                <select
                  aria-label="New repair job status"
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as RepairJobStatus)}
                  className={inputBaseClass}
                >
                  {JOB_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Optional timeline note..."
                  className={inputBaseClass}
                />
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={handleStatusUpdate}
                  className="w-full rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {updatingStatus ? 'Updating...' : 'Save Status Update'}
                </button>
              </div>
            </div>

            {/* Parts Used */}
            <section className="rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">Spare Parts ({jobParts.length})</h2>
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  Scan Part
                </button>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  aria-label="Add spare part"
                  value={selectedPartId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedPartId(id);
                    const p = products.find((x) => x.id === id);
                    setSelectedPartPrice(p && p.selling_price > 0 ? String(p.selling_price) : '');
                  }}
                  className={`${inputBaseClass} flex-1`}
                >
                  <option value="">Select spare part to add...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.barcode || p.sku}) — Stock: {p.available_stock}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  aria-label="Manual unit price"
                  placeholder="Price (₹)"
                  value={selectedPartPrice}
                  onChange={(e) => setSelectedPartPrice(e.target.value)}
                  className={`${inputBaseClass} w-28`}
                />
                <input
                  type="number"
                  min={1}
                  aria-label="Part quantity"
                  value={selectedPartQty}
                  onChange={(e) => setSelectedPartQty(Math.max(1, Number(e.target.value) || 1))}
                  className={`${inputBaseClass} w-20`}
                />
                <button
                  type="button"
                  disabled={!selectedPartId}
                  onClick={() => {
                    const p = products.find((x) => x.id === selectedPartId);
                    if (!p) return;
                    if (selectedPartPrice.trim() === '' || Number(selectedPartPrice) < 0) {
                      toast.error('Price required', 'Enter part price (₹) manually.');
                      return;
                    }
                    addPartToJob(p, selectedPartQty, Math.max(0, Number(selectedPartPrice) || 0));
                    setSelectedPartId('');
                    setSelectedPartQty(1);
                    setSelectedPartPrice('');
                  }}
                  className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                >
                  Add Part
                </button>
              </div>

              {jobParts.length > 0 && (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th scope="col" className="px-2 py-1.5 text-left">Part</th>
                      <th scope="col" className="px-2 py-1.5 text-right">Qty</th>
                      <th scope="col" className="px-2 py-1.5 text-right">Rate</th>
                      <th scope="col" className="px-2 py-1.5 text-right">Total</th>
                      <th scope="col" className="px-2 py-1.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {jobParts.map((jp) => (
                      <tr key={jp.id}>
                        <td className="px-2 py-1.5 font-medium">{jp.product?.name}</td>
                        <td className="px-2 py-1.5 text-right">{jp.quantity}</td>
                        <td className="px-2 py-1.5 text-right">{formatCurrency(jp.unit_price, currency)}</td>
                        <td className="px-2 py-1.5 text-right font-semibold">{formatCurrency(jp.line_total, currency)}</td>
                        <td className="px-2 py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => removePart(jp.id)}
                            aria-label={`Remove ${jp.product?.name}`}
                            className="text-red-600 hover:text-red-800"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            {/* Labour Services */}
            <section className="rounded-xl border border-slate-200 p-4 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Labour Services ({jobServices.length})</h2>
              <div className="flex gap-2">
                <select
                  aria-label="Add labour service"
                  value={selectedServiceId}
                  onChange={(e) => setSelectedServiceId(e.target.value)}
                  className={`${inputBaseClass} flex-1`}
                >
                  <option value="">Select labour service...</option>
                  {labourServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {formatCurrency(s.standard_charge, currency)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedServiceId}
                  onClick={addServiceToJob}
                  className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                >
                  Add Service
                </button>
              </div>
              {jobServices.length > 0 && (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th scope="col" className="px-2 py-1.5 text-left">Service</th>
                      <th scope="col" className="px-2 py-1.5 text-left">Mechanic</th>
                      <th scope="col" className="px-2 py-1.5 text-right">Charge</th>
                      <th scope="col" className="px-2 py-1.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {jobServices.map((js) => (
                      <tr key={js.id}>
                        <td className="px-2 py-1.5 font-medium">{js.service_name}</td>
                        <td className="px-2 py-1.5">{js.mechanic?.full_name || '—'}</td>
                        <td className="px-2 py-1.5 text-right font-semibold">{formatCurrency(js.charge, currency)}</td>
                        <td className="px-2 py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => removeService(js.id)}
                            aria-label={`Remove ${js.service_name}`}
                            className="text-red-600 hover:text-red-800"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            {/* Job Timeline */}
            <section className="rounded-xl border border-slate-200 p-4 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Job Timeline</h2>
              <ol className="space-y-2 border-l-2 border-slate-200 pl-4">
                {(activeJob.status_history ?? []).map((ev, idx) => (
                  <li key={`${ev.changed_at}-${idx}`} className="text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">{ev.status}</span>
                      <span className="text-slate-400">•</span>
                      <span className="text-slate-500">{formatDateTime(ev.changed_at, dateFmt)}</span>
                      <span className="text-slate-400">by {ev.changed_by_name}</span>
                    </div>
                    {ev.note && <p className="text-slate-600">{ev.note}</p>}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </Modal>

      <ProductScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        actionLabel="Add Scanned Part to Job"
        onProductConfirmed={(prod, qty, unitPrice) => addPartToJob(prod, qty, unitPrice)}
      />

      <Modal
        open={billPlateOpen}
        onClose={() => setBillPlateOpen(false)}
        title="Generate Bill"
        subtitle="Verify or enter the vehicle registration number plate to generate the invoice."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleConfirmPlateAndGenerateInvoice} className="space-y-4">
          <RtoNumberPlateInput
            id="repair-job-bill-plate"
            value={billPlateValue}
            onChange={setBillPlateValue}
            fuelType={activeJob?.vehicle?.fuel_type}
            submitted={billPlateSubmitted}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBillPlateOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={generatingInvoice}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              {generatingInvoice ? 'Generating...' : 'Generate Bill'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
