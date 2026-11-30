import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Eye, Edit2, FileText } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { extractErrorMessage, formatCurrency, formatDate } from '@/lib/formatters';
import { validateRtoPlate } from '@/lib/rto';
import { logActivity } from '@/lib/audit';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { JobStatusBadge } from '@/components/ui/StatusBadge';
import { RtoNumberPlateInput, RtoPlateBadge } from '@/components/ui/RtoNumberPlateInput';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import type { Customer, FuelType, Invoice, RepairJob, Vehicle, VehicleType } from '@/types/database';

export function VehiclesPage() {
  const { user } = useAuth();
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const currency = settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Create/Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [editing, setEditing] = useState<Vehicle | null>(null);
  const [saving, setSaving] = useState(false);

  const [customerId, setCustomerId] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('Motorcycle');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [regNumber, setRegNumber] = useState('');
  const [engineNo, setEngineNo] = useState('');
  const [chassisNo, setChassisNo] = useState('');
  const [fuelType, setFuelType] = useState<FuelType>('Petrol');
  const [mfgYear, setMfgYear] = useState('');
  const [odometer, setOdometer] = useState('0');
  const [notes, setNotes] = useState('');

  // Service History Modal
  const [historyVehicle, setHistoryVehicle] = useState<Vehicle | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyJobs, setHistoryJobs] = useState<RepairJob[]>([]);
  const [historyInvoices, setHistoryInvoices] = useState<Invoice[]>([]);

  const fetchData = useCallback(async () => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let query = supabase
        .from('vehicles')
        .select('*, customer:customers(id, customer_code, full_name, mobile_number, whatsapp_number)')
        .eq('garage_id', garageId)
        .order('created_at', { ascending: false });

      if (search.trim()) {
        const s = search.trim();
        query = query.or(`registration_number.ilike.%${s}%,brand.ilike.%${s}%,model.ilike.%${s}%`);
      }

      const [vehRes, custRes] = await Promise.all([
        query,
        supabase.from('customers').select('*').eq('garage_id', garageId).order('full_name'),
      ]);
      if (vehRes.error) throw vehRes.error;
      setVehicles((vehRes.data ?? []) as Vehicle[]);
      setCustomers((custRes.data ?? []) as Customer[]);
    } catch (err) {
      toast.error('Failed to load vehicles', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [garageId, search, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openCreate = () => {
    setEditing(null);
    setFormSubmitted(false);
    setCustomerId(customers[0]?.id ?? '');
    setVehicleType('Motorcycle');
    setBrand('');
    setModel('');
    setRegNumber('');
    setEngineNo('');
    setChassisNo('');
    setFuelType('Petrol');
    setMfgYear('');
    setOdometer('0');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (v: Vehicle) => {
    setEditing(v);
    setFormSubmitted(false);
    setCustomerId(v.customer_id);
    setVehicleType(v.vehicle_type);
    setBrand(v.brand);
    setModel(v.model);
    setRegNumber(v.registration_number);
    setEngineNo(v.engine_number ?? '');
    setChassisNo(v.chassis_number ?? '');
    setFuelType(v.fuel_type);
    setMfgYear(v.manufacturing_year ? String(v.manufacturing_year) : '');
    setOdometer(String(v.current_odometer));
    setNotes(v.notes ?? '');
    setFormOpen(true);
  };

  const openHistory = async (v: Vehicle) => {
    setHistoryVehicle(v);
    setHistoryLoading(true);
    try {
      const [jobsRes, invRes] = await Promise.all([
        supabase
          .from('repair_jobs')
          .select('*, mechanic:mechanics(full_name)')
          .eq('vehicle_id', v.id)
          .order('received_date', { ascending: false }),
        supabase
          .from('invoices')
          .select('*')
          .eq('vehicle_id', v.id)
          .order('invoice_date', { ascending: false }),
      ]);
      setHistoryJobs((jobsRes.data ?? []) as RepairJob[]);
      setHistoryInvoices((invRes.data ?? []) as Invoice[]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormSubmitted(true);
    if (!customerId) {
      toast.error('Customer required', 'Please select or register a customer first.');
      return;
    }

    const plateCheck = validateRtoPlate(regNumber);
    if (!plateCheck.valid) {
      toast.error('Invalid Number Plate', plateCheck.error || 'Enter a valid vehicle registration number plate.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        customer_id: customerId,
        vehicle_type: vehicleType,
        brand: brand.trim(),
        model: model.trim(),
        registration_number: plateCheck.normalized,
        engine_number: engineNo.trim() || null,
        chassis_number: chassisNo.trim() || null,
        fuel_type: fuelType,
        manufacturing_year: mfgYear ? Number(mfgYear) : null,
        current_odometer: Math.max(0, Number(odometer) || 0),
        notes: notes.trim() || null,
      };

      if (editing) {
        const { error } = await supabase.from('vehicles').update(payload).eq('id', editing.id);
        if (error) throw error;
        await logActivity({
          action: 'Vehicle Updated',
          entityType: 'vehicle',
          entityId: editing.id,
          entityLabel: payload.registration_number,
        });
        toast.success('Vehicle updated', `${payload.registration_number} saved.`);
      } else {
        const { data, error } = await supabase
          .from('vehicles')
          .insert({ ...payload, garage_id: garageId, created_by: user?.id ?? null })
          .select('*')
          .single();
        if (error || !data) throw error || new Error('Insert failed.');
        await logActivity({
          action: 'Vehicle Created',
          entityType: 'vehicle',
          entityId: data.id,
          entityLabel: `${payload.brand} ${payload.model} (${payload.registration_number})`,
        });
        toast.success('Vehicle registered', `${payload.registration_number} added.`);
      }
      setFormOpen(false);
      fetchData();
    } catch (err) {
      toast.error('Failed to save vehicle', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const totalVehicleExpenses = historyInvoices
    .filter((i) => i.status !== 'Cancelled')
    .reduce((sum, i) => sum + Number(i.grand_total), 0);

  const columns: TableColumn<Vehicle>[] = [
    {
      key: 'reg',
      header: 'Registration No',
      render: (v) => (
        <div className="space-y-1">
          <RtoPlateBadge registrationNumber={v.registration_number} fuelType={v.fuel_type} />
          <p className="text-[11px] text-slate-500">{v.vehicle_code}</p>
        </div>
      ),
    },
    {
      key: 'model',
      header: 'Two-Wheeler',
      render: (v) => (
        <div>
          <p className="font-semibold text-slate-900">
            {v.brand} {v.model}
          </p>
          <p className="text-xs text-slate-500">
            {v.vehicle_type} • {v.fuel_type}
            {v.manufacturing_year ? ` • ${v.manufacturing_year}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Owner',
      render: (v) => (
        <div>
          <p className="font-medium text-slate-800">{v.customer?.full_name || '—'}</p>
          <p className="text-xs text-slate-500">{v.customer?.mobile_number}</p>
        </div>
      ),
    },
    {
      key: 'odo',
      header: 'Odometer',
      align: 'right',
      render: (v) => `${v.current_odometer.toLocaleString('en-IN')} km`,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (v) => (
        <div className="inline-flex items-center gap-1.5">
          <Link
            to={`/app/invoices?plate=${encodeURIComponent(v.registration_number)}`}
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 inline-flex items-center gap-1"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Bill
          </Link>
          <button
            type="button"
            onClick={() => openHistory(v)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Service History
          </button>
          <button
            type="button"
            onClick={() => openEdit(v)}
            aria-label={`Edit ${v.registration_number}`}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ),
    },
  ];

  if (!garageId) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Vehicles</h1>
          <p className="text-sm text-slate-500">Motorcycles &amp; scooters linked to customers with complete repair history.</p>
        </div>
        <NoGarageEmptyState featureName="Registered vehicles and service history" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Vehicles</h1>
          <p className="text-sm text-slate-500">Motorcycles &amp; scooters linked to customers with complete repair history.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Vehicle
        </button>
      </div>

      <search>
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search vehicles by registration number, brand, or model"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by registration number, brand, or model..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </search>

      <DataTable
        caption="Registered Two-Wheelers"
        columns={columns}
        data={vehicles}
        rowKey={(v) => v.id}
        loading={loading}
        emptyTitle="No vehicles found"
        emptyDescription="Add a motorcycle or scooter and link it to a registered customer."
      />

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Vehicle (${editing.registration_number})` : 'Register Two-Wheeler'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Customer" required>
            {(props) => (
              <select
                {...props}
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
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

          <RtoNumberPlateInput
            id="vehicle-modal-rto-plate"
            value={regNumber}
            onChange={setRegNumber}
            fuelType={fuelType}
            submitted={formSubmitted}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Vehicle Type" required>
              {(props) => (
                <select
                  {...props}
                  value={vehicleType}
                  onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                  className={inputBaseClass}
                >
                  <option value="Motorcycle">Motorcycle</option>
                  <option value="Scooter">Scooter</option>
                </select>
              )}
            </FormField>

            <FormField label="Fuel Type" required>
              {(props) => (
                <select
                  {...props}
                  value={fuelType}
                  onChange={(e) => setFuelType(e.target.value as FuelType)}
                  className={inputBaseClass}
                >
                  <option value="Petrol">Petrol (White Plate)</option>
                  <option value="Electric">Electric EV (Green Plate)</option>
                  <option value="CNG">CNG</option>
                  <option value="Hybrid">Hybrid</option>
                </select>
              )}
            </FormField>

            <FormField label="Brand" required>
              {(props) => (
                <input
                  {...props}
                  required
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Honda, Hero, Bajaj, TVS..."
                  className={inputBaseClass}
                />
              )}
            </FormField>

            <FormField label="Model" required>
              {(props) => (
                <input
                  {...props}
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="Activa 6G, Splendor+, Apache RTR..."
                  className={inputBaseClass}
                />
              )}
            </FormField>

            <FormField label="Manufacturing Year">
              {(props) => (
                <input
                  {...props}
                  type="number"
                  min={1950}
                  max={2100}
                  value={mfgYear}
                  onChange={(e) => setMfgYear(e.target.value)}
                  className={inputBaseClass}
                />
              )}
            </FormField>

            <FormField label="Current Odometer (km)" required>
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

            <FormField label="Engine Number (optional)">
              {(props) => (
                <input
                  {...props}
                  value={engineNo}
                  onChange={(e) => setEngineNo(e.target.value)}
                  className={inputBaseClass}
                />
              )}
            </FormField>

            <FormField label="Chassis Number (optional)">
              {(props) => (
                <input
                  {...props}
                  value={chassisNo}
                  onChange={(e) => setChassisNo(e.target.value)}
                  className={inputBaseClass}
                />
              )}
            </FormField>
          </div>

          <FormField label="Notes">
            {(props) => (
              <textarea
                {...props}
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={inputBaseClass}
              />
            )}
          </FormField>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editing ? 'Update Vehicle' : 'Save Vehicle'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Vehicle Service History & Expenses Modal */}
      <Modal
        open={Boolean(historyVehicle)}
        onClose={() => setHistoryVehicle(null)}
        title={historyVehicle ? `Service History: ${historyVehicle.registration_number}` : 'Vehicle Service History'}
        subtitle={
          historyVehicle
            ? `${historyVehicle.brand} ${historyVehicle.model} • Owner: ${historyVehicle.customer?.full_name || '—'}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {historyVehicle && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Total Visits</p>
                <p className="text-lg font-bold text-slate-900">{historyJobs.length}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Current Odometer</p>
                <p className="text-lg font-bold text-slate-900">
                  {historyVehicle.current_odometer.toLocaleString('en-IN')} km
                </p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xs text-emerald-700">Total Service Expenses</p>
                <p className="text-lg font-bold text-emerald-900">{formatCurrency(totalVehicleExpenses, currency)}</p>
              </div>
            </div>

            {historyLoading ? (
              <p className="text-sm text-slate-500">Loading service records...</p>
            ) : historyJobs.length === 0 ? (
              <p className="text-sm text-slate-500">No previous repairs recorded for this vehicle.</p>
            ) : (
              <div className="space-y-2">
                {historyJobs.map((job) => (
                  <div key={job.id} className="rounded-xl border border-slate-200 p-4 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-blue-700">{job.job_card_number}</span>
                      <div className="flex items-center gap-2">
                        <JobStatusBadge status={job.status} />
                        <span className="text-slate-500">{formatDate(job.received_date, dateFmt)}</span>
                      </div>
                    </div>
                    <p className="text-slate-800">
                      <span className="font-semibold">Complaint:</span> {job.complaint}
                    </p>
                    <div className="flex flex-wrap justify-between text-slate-600 pt-1">
                      <span>Mechanic: {job.mechanic?.full_name || 'Unassigned'} • Odometer: {job.odometer_reading} km</span>
                      <span className="font-semibold text-slate-900">
                        Bill: {formatCurrency(job.final_bill_amount || job.estimated_total, currency)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
