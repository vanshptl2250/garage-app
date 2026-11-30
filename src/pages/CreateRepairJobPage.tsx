import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { QrCode, Plus, Trash2, Wrench, Package } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { calculateInvoiceTotals } from '@/lib/billing';
import { extractErrorMessage, formatCurrency } from '@/lib/formatters';
import { logActivity } from '@/lib/audit';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { ProductScannerModal } from '@/components/ui/ProductScannerModal';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import type {
  Customer,
  DiscountType,
  LabourService,
  Mechanic,
  Product,
  RepairJobStatus,
  TaxMode,
  Vehicle,
} from '@/types/database';

interface DraftPartLine {
  key: string;
  product: Product;
  quantity: number;
  unitPrice: number;
  gstPercentage: number;
}

interface DraftServiceLine {
  key: string;
  labourServiceId: string | null;
  serviceName: string;
  mechanicId: string | null;
  charge: number;
  gstPercentage: number;
}

export function CreateRepairJobPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const currency = settings?.currency || 'INR';

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [mechanics, setMechanics] = useState<Mechanic[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [labourServices, setLabourServices] = useState<LabourService[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [customerId, setCustomerId] = useState(searchParams.get('customerId') ?? '');
  const [vehicleId, setVehicleId] = useState(searchParams.get('vehicleId') ?? '');
  const [mechanicId, setMechanicId] = useState('');
  const [odometer, setOdometer] = useState('0');
  const [complaint, setComplaint] = useState('');
  const [inspectionNotes, setInspectionNotes] = useState('');
  const [expectedDelivery, setExpectedDelivery] = useState('');
  const [status, setStatus] = useState<RepairJobStatus>('Received');

  const [parts, setParts] = useState<DraftPartLine[]>([]);
  const [services, setServices] = useState<DraftServiceLine[]>([]);
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [additionalNote, setAdditionalNote] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('fixed');
  const [discountValue, setDiscountValue] = useState('0');

  // Manual pickers
  const [selectedProductId, setSelectedProductId] = useState('');
  const [selectedProductQty, setSelectedProductQty] = useState(1);
  const [selectedProductPrice, setSelectedProductPrice] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [customServiceName, setCustomServiceName] = useState('');
  const [customServiceCharge, setCustomServiceCharge] = useState('0');

  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    Promise.all([
      supabase.from('customers').select('*').eq('garage_id', garageId).order('full_name'),
      supabase.from('vehicles').select('*').eq('garage_id', garageId).order('registration_number'),
      supabase.from('mechanics').select('*').eq('garage_id', garageId).eq('status', 'Active').order('full_name'),
      supabase.from('products').select('*').eq('garage_id', garageId).eq('is_active', true).order('name'),
      supabase.from('labour_services').select('*').eq('garage_id', garageId).eq('is_active', true).order('name'),
    ])
      .then(([cRes, vRes, mRes, pRes, lRes]) => {
        setCustomers((cRes.data ?? []) as Customer[]);
        setVehicles((vRes.data ?? []) as Vehicle[]);
        setMechanics((mRes.data ?? []) as Mechanic[]);
        setProducts((pRes.data ?? []) as Product[]);
        setLabourServices((lRes.data ?? []) as LabourService[]);
      })
      .finally(() => setLoading(false));
  }, [garageId]);

  const customerVehicles = useMemo(
    () => vehicles.filter((v) => !customerId || v.customer_id === customerId),
    [vehicles, customerId],
  );

  useEffect(() => {
    const veh = vehicles.find((v) => v.id === vehicleId);
    if (veh) {
      if (!customerId) setCustomerId(veh.customer_id);
      setOdometer(String(veh.current_odometer));
    }
  }, [vehicleId, vehicles, customerId]);

  const addProductLine = (product: Product, qty: number, unitPrice: number) => {
    setParts((prev) => {
      const existing = prev.find((p) => p.product.id === product.id);
      if (existing) {
        return prev.map((p) =>
          p.product.id === product.id ? { ...p, quantity: p.quantity + qty, unitPrice } : p,
        );
      }
      return [
        ...prev,
        {
          key: `${product.id}-${Date.now()}`,
          product,
          quantity: qty,
          unitPrice,
          gstPercentage: Number(product.gst_percentage),
        },
      ];
    });
  };

  const handleManualAddPart = () => {
    const prod = products.find((p) => p.id === selectedProductId);
    if (!prod) return;
    if (selectedProductPrice.trim() === '' || Number(selectedProductPrice) < 0) {
      toast.error('Price required', 'Enter the selling price (₹) manually before adding this part.');
      return;
    }
    if (selectedProductQty > prod.available_stock) {
      toast.warning('Low stock warning', `Available stock for ${prod.name} is ${prod.available_stock}.`);
    }
    addProductLine(prod, Math.max(1, selectedProductQty), Math.max(0, Number(selectedProductPrice) || 0));
    setSelectedProductId('');
    setSelectedProductQty(1);
    setSelectedProductPrice('');
  };

  const handleAddConfiguredService = () => {
    const srv = labourServices.find((s) => s.id === selectedServiceId);
    if (!srv) return;
    setServices((prev) => [
      ...prev,
      {
        key: `${srv.id}-${Date.now()}`,
        labourServiceId: srv.id,
        serviceName: srv.name,
        mechanicId: srv.default_mechanic_id || mechanicId || null,
        charge: Number(srv.standard_charge),
        gstPercentage: Number(srv.gst_percentage),
      },
    ]);
    setSelectedServiceId('');
  };

  const handleAddCustomService = () => {
    if (!customServiceName.trim()) return;
    setServices((prev) => [
      ...prev,
      {
        key: `custom-${Date.now()}`,
        labourServiceId: null,
        serviceName: customServiceName.trim(),
        mechanicId: mechanicId || null,
        charge: Math.max(0, Number(customServiceCharge) || 0),
        gstPercentage: Number(settings?.default_labour_gst ?? 18),
      },
    ]);
    setCustomServiceName('');
    setCustomServiceCharge('0');
  };

  const taxMode: TaxMode = settings?.tax_enabled === false ? 'none' : settings?.tax_mode ?? 'exclusive';

  const totals = useMemo(() => {
    const lines = [
      ...parts.map((p) => ({
        itemType: 'part' as const,
        quantity: p.quantity,
        unitPrice: p.unitPrice,
        gstPercentage: p.gstPercentage,
      })),
      ...services.map((s) => ({
        itemType: 'labour' as const,
        quantity: 1,
        unitPrice: s.charge,
        gstPercentage: s.gstPercentage,
      })),
      ...(Number(additionalCharges) > 0
        ? [
            {
              itemType: 'additional' as const,
              quantity: 1,
              unitPrice: Number(additionalCharges),
              gstPercentage: 0,
            },
          ]
        : []),
    ];
    return calculateInvoiceTotals(lines, discountType, Number(discountValue) || 0, taxMode);
  }, [parts, services, additionalCharges, discountType, discountValue, taxMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || !vehicleId) {
      toast.error('Customer & Vehicle required', 'Select both a customer and vehicle.');
      return;
    }

    setSaving(true);
    try {
      const { data: job, error: jobErr } = await supabase
        .from('repair_jobs')
        .insert({
          garage_id: garageId,
          job_card_number: '',
          customer_id: customerId,
          vehicle_id: vehicleId,
          assigned_mechanic_id: mechanicId || null,
          odometer_reading: Math.max(0, Number(odometer) || 0),
          complaint: complaint.trim(),
          inspection_notes: inspectionNotes.trim() || null,
          expected_delivery_date: expectedDelivery ? new Date(expectedDelivery).toISOString() : null,
          status,
          additional_charges: Math.max(0, Number(additionalCharges) || 0),
          additional_charges_note: additionalNote.trim() || null,
          discount_type: discountType,
          discount_value: Math.max(0, Number(discountValue) || 0),
          estimated_total: totals.grandTotal,
          created_by: user?.id ?? null,
        })
        .select('*')
        .single();

      if (jobErr || !job) throw jobErr || new Error('Failed to create repair job.');

      if (parts.length > 0) {
        const { error: partsErr } = await supabase.from('repair_job_parts').insert(
          parts.map((p) => ({
            repair_job_id: job.id,
            product_id: p.product.id,
            quantity: p.quantity,
            unit_price: p.unitPrice,
            gst_percentage: p.gstPercentage,
            line_total: p.quantity * p.unitPrice,
          })),
        );
        if (partsErr) throw partsErr;
      }

      if (services.length > 0) {
        const { error: srvErr } = await supabase.from('repair_job_services').insert(
          services.map((s) => ({
            repair_job_id: job.id,
            labour_service_id: s.labourServiceId,
            service_name: s.serviceName,
            mechanic_id: s.mechanicId || mechanicId || null,
            charge: s.charge,
            gst_percentage: s.gstPercentage,
          })),
        );
        if (srvErr) throw srvErr;
      }

      await logActivity({
        action: 'Repair Job Created',
        entityType: 'repair_job',
        entityId: job.id,
        entityLabel: job.job_card_number,
        details: { estimated_total: totals.grandTotal },
      });

      toast.success('Repair job created', `Job Card ${job.job_card_number} saved.`);
      navigate(`/app/repair-jobs?jobId=${job.id}`);
    } catch (err) {
      toast.error('Failed to create repair job', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-500">Loading customers, vehicles, mechanics, and catalog...</p>;
  }

  if (!garageId) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Create Repair Job</h1>
          <p className="text-sm text-slate-500">
            Select customer &amp; two-wheeler, record complaint, scan spare parts, and assign labour charges.
          </p>
        </div>
        <NoGarageEmptyState featureName="Creating a repair job card" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Create Repair Job</h1>
        <p className="text-sm text-slate-500">
          Select customer &amp; two-wheeler, record complaint, scan spare parts, and assign labour charges.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          {/* Job Details */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-slate-900">1. Customer, Vehicle &amp; Intake Details</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="Customer" required>
                {(props) => (
                  <select
                    {...props}
                    required
                    value={customerId}
                    onChange={(e) => {
                      setCustomerId(e.target.value);
                      setVehicleId('');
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
                    value={vehicleId}
                    onChange={(e) => setVehicleId(e.target.value)}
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

              <FormField label="Assigned Mechanic">
                {(props) => (
                  <select
                    {...props}
                    value={mechanicId}
                    onChange={(e) => setMechanicId(e.target.value)}
                    className={inputBaseClass}
                  >
                    <option value="">Unassigned</option>
                    {mechanics.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name} {m.specialization ? `(${m.specialization})` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </FormField>

              <FormField label="Odometer Reading (km)" required>
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min={0}
                    required
                    value={odometer}
                    onChange={(e) => setOdometer(e.target.value)}
                    className={inputBaseClass}
                  />
                )}
              </FormField>

              <FormField label="Initial Repair Status">
                {(props) => (
                  <select
                    {...props}
                    value={status}
                    onChange={(e) => setStatus(e.target.value as RepairJobStatus)}
                    className={inputBaseClass}
                  >
                    <option value="Received">Received</option>
                    <option value="Inspection Pending">Inspection Pending</option>
                    <option value="Waiting for Approval">Waiting for Approval</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Waiting for Spare Parts">Waiting for Spare Parts</option>
                  </select>
                )}
              </FormField>

              <FormField label="Expected Delivery Date">
                {(props) => (
                  <input
                    {...props}
                    type="datetime-local"
                    value={expectedDelivery}
                    onChange={(e) => setExpectedDelivery(e.target.value)}
                    className={inputBaseClass}
                  />
                )}
              </FormField>
            </div>

            <FormField label="Customer Complaint / Problem Description" required>
              {(props) => (
                <textarea
                  {...props}
                  required
                  rows={2}
                  value={complaint}
                  onChange={(e) => setComplaint(e.target.value)}
                  placeholder="Describe starting issue, brake squeaking, periodic service request..."
                  className={inputBaseClass}
                />
              )}
            </FormField>

            <FormField label="Inspection Notes">
              {(props) => (
                <textarea
                  {...props}
                  rows={2}
                  value={inspectionNotes}
                  onChange={(e) => setInspectionNotes(e.target.value)}
                  placeholder="Initial mechanic findings, battery voltage, tyre wear..."
                  className={inputBaseClass}
                />
              )}
            </FormField>
          </section>

          {/* Spare Parts */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Package className="h-4 w-4 text-blue-600" aria-hidden="true" />
                2. Spare Parts Used
              </h2>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                Scan Product (QR / Barcode)
              </button>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label htmlFor="job-part-picker" className="block text-xs font-medium text-slate-600 mb-1">
                  Or Select Spare Part Manually
                </label>
                <select
                  id="job-part-picker"
                  value={selectedProductId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedProductId(id);
                    const p = products.find((item) => item.id === id);
                    setSelectedProductPrice(p && p.selling_price > 0 ? String(p.selling_price) : '');
                  }}
                  className={inputBaseClass}
                >
                  <option value="">Choose spare part...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.barcode || p.sku}) [Stock: {p.available_stock}]
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-28">
                <label htmlFor="job-part-price" className="block text-xs font-medium text-slate-600 mb-1">
                  Price (₹)
                </label>
                <input
                  id="job-part-price"
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Enter price"
                  value={selectedProductPrice}
                  onChange={(e) => setSelectedProductPrice(e.target.value)}
                  className={inputBaseClass}
                />
              </div>
              <div className="w-24">
                <label htmlFor="job-part-qty" className="block text-xs font-medium text-slate-600 mb-1">
                  Qty
                </label>
                <input
                  id="job-part-qty"
                  type="number"
                  min={1}
                  value={selectedProductQty}
                  onChange={(e) => setSelectedProductQty(Math.max(1, Number(e.target.value) || 1))}
                  className={inputBaseClass}
                />
              </div>
              <button
                type="button"
                onClick={handleManualAddPart}
                disabled={!selectedProductId}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add
              </button>
            </div>

            {parts.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-left">Part</th>
                      <th scope="col" className="px-3 py-2 text-right">Qty</th>
                      <th scope="col" className="px-3 py-2 text-right">Unit Price</th>
                      <th scope="col" className="px-3 py-2 text-right">Total</th>
                      <th scope="col" className="px-3 py-2 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parts.map((line) => (
                      <tr key={line.key}>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {line.product.name}
                          <span className="block text-[11px] text-slate-500">
                            Stock: {line.product.available_stock} • GST {line.gstPercentage}%
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={1}
                            aria-label={`Quantity for ${line.product.name}`}
                            value={line.quantity}
                            onChange={(e) => {
                              const q = Math.max(1, Number(e.target.value) || 1);
                              setParts((prev) => prev.map((p) => (p.key === line.key ? { ...p, quantity: q } : p)));
                            }}
                            className="w-16 rounded border border-slate-300 px-2 py-1 text-right"
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            aria-label={`Unit price for ${line.product.name}`}
                            value={line.unitPrice}
                            onChange={(e) => {
                              const price = Math.max(0, Number(e.target.value) || 0);
                              setParts((prev) => prev.map((p) => (p.key === line.key ? { ...p, unitPrice: price } : p)));
                            }}
                            className="w-24 rounded border border-slate-300 px-2 py-1 text-right"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {formatCurrency(line.quantity * line.unitPrice, currency)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => setParts((prev) => prev.filter((p) => p.key !== line.key))}
                            aria-label={`Remove ${line.product.name}`}
                            className="text-red-600 hover:text-red-800 p-1"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Labour Services */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Wrench className="h-4 w-4 text-blue-600" aria-hidden="true" />
              3. Mechanic Labour Services
            </h2>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label htmlFor="job-service-picker" className="block text-xs font-medium text-slate-600 mb-1">
                  Standard Labour Service
                </label>
                <select
                  id="job-service-picker"
                  value={selectedServiceId}
                  onChange={(e) => setSelectedServiceId(e.target.value)}
                  className={inputBaseClass}
                >
                  <option value="">Choose service...</option>
                  {labourServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {formatCurrency(s.standard_charge, currency)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleAddConfiguredService}
                disabled={!selectedServiceId}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Service
              </button>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end rounded-lg bg-slate-50 p-3 border border-slate-200">
              <div className="flex-1">
                <label htmlFor="custom-srv-name" className="block text-xs font-medium text-slate-600 mb-1">
                  Custom Labour Description
                </label>
                <input
                  id="custom-srv-name"
                  value={customServiceName}
                  onChange={(e) => setCustomServiceName(e.target.value)}
                  placeholder="e.g. Silencer welding / Custom bracket"
                  className={inputBaseClass}
                />
              </div>
              <div className="w-32">
                <label htmlFor="custom-srv-charge" className="block text-xs font-medium text-slate-600 mb-1">
                  Charge (₹)
                </label>
                <input
                  id="custom-srv-charge"
                  type="number"
                  min={0}
                  step="0.01"
                  value={customServiceCharge}
                  onChange={(e) => setCustomServiceCharge(e.target.value)}
                  className={inputBaseClass}
                />
              </div>
              <button
                type="button"
                onClick={handleAddCustomService}
                disabled={!customServiceName.trim()}
                className="rounded-lg bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
              >
                Add Custom Labour
              </button>
            </div>

            {services.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-left">Service</th>
                      <th scope="col" className="px-3 py-2 text-left">Mechanic</th>
                      <th scope="col" className="px-3 py-2 text-right">Charge (₹)</th>
                      <th scope="col" className="px-3 py-2 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {services.map((srv) => (
                      <tr key={srv.key}>
                        <td className="px-3 py-2 font-medium text-slate-900">{srv.serviceName}</td>
                        <td className="px-3 py-2">
                          <select
                            aria-label={`Mechanic for ${srv.serviceName}`}
                            value={srv.mechanicId ?? ''}
                            onChange={(e) =>
                              setServices((prev) =>
                                prev.map((s) =>
                                  s.key === srv.key ? { ...s, mechanicId: e.target.value || null } : s,
                                ),
                              )
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          >
                            <option value="">Default</option>
                            {mechanics.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.full_name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            aria-label={`Charge for ${srv.serviceName}`}
                            value={srv.charge}
                            onChange={(e) => {
                              const c = Math.max(0, Number(e.target.value) || 0);
                              setServices((prev) => prev.map((s) => (s.key === srv.key ? { ...s, charge: c } : s)));
                            }}
                            className="w-24 rounded border border-slate-300 px-2 py-1 text-right"
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => setServices((prev) => prev.filter((s) => s.key !== srv.key))}
                            aria-label={`Remove ${srv.serviceName}`}
                            className="text-red-600 hover:text-red-800 p-1"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Estimate Sidebar */}
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4 sticky top-20">
            <h2 className="text-base font-bold text-slate-900">Estimated Cost Summary</h2>

            <div className="grid grid-cols-2 gap-3">
              <FormField label="Additional Charges (₹)">
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min={0}
                    step="0.01"
                    value={additionalCharges}
                    onChange={(e) => setAdditionalCharges(e.target.value)}
                    className={inputBaseClass}
                  />
                )}
              </FormField>
              <FormField label="Charge Note">
                {(props) => (
                  <input
                    {...props}
                    value={additionalNote}
                    onChange={(e) => setAdditionalNote(e.target.value)}
                    placeholder="e.g. Washing"
                    className={inputBaseClass}
                  />
                )}
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <FormField label="Discount Type">
                {(props) => (
                  <select
                    {...props}
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                    className={inputBaseClass}
                  >
                    <option value="fixed">Fixed (₹)</option>
                    <option value="percentage">Percent (%)</option>
                  </select>
                )}
              </FormField>
              <FormField label="Discount Value">
                {(props) => (
                  <input
                    {...props}
                    type="number"
                    min={0}
                    step="0.01"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className={inputBaseClass}
                  />
                )}
              </FormField>
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Spare Parts</span>
                <span>{formatCurrency(totals.partsSubtotal, currency)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Labour Charges</span>
                <span>{formatCurrency(totals.labourSubtotal, currency)}</span>
              </div>
              {totals.additionalCharges > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Additional Charges</span>
                  <span>{formatCurrency(totals.additionalCharges, currency)}</span>
                </div>
              )}
              {totals.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>-{formatCurrency(totals.discountAmount, currency)}</span>
                </div>
              )}
              {totals.taxAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>GST ({taxMode})</span>
                  <span>{formatCurrency(totals.taxAmount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                <span>Total Estimate</span>
                <span>{formatCurrency(totals.grandTotal, currency)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving Repair Job...' : 'Save Repair Job'}
            </button>
          </section>
        </div>
      </form>

      <ProductScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        actionLabel="Add Scanned Part to Job"
        onProductConfirmed={(product, qty, unitPrice) => addProductLine(product, qty, unitPrice)}
      />
    </div>
  );
}
