import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Eye, Edit2, Trash2, Bike, Phone, MessageSquare } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { canDeleteOperationalRecord } from '@/lib/permissions';
import { extractErrorMessage, formatCurrency, formatDate } from '@/lib/formatters';
import { validateRtoPlate } from '@/lib/rto';
import { logActivity } from '@/lib/audit';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { InvoiceStatusBadge, JobStatusBadge } from '@/components/ui/StatusBadge';
import { RtoNumberPlateInput, RtoPlateBadge } from '@/components/ui/RtoNumberPlateInput';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import type { Customer, FuelType, Invoice, Payment, RepairJob, Vehicle, VehicleType } from '@/types/database';

export function CustomersPage() {
  const { user, role } = useAuth();
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const canDelete = canDeleteOperationalRecord(role);
  const currency = settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Create / Edit Customer Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [notes, setNotes] = useState('');

  // Customer Profile Detail Modal
  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [custVehicles, setCustVehicles] = useState<Vehicle[]>([]);
  const [custJobs, setCustJobs] = useState<RepairJob[]>([]);
  const [custInvoices, setCustInvoices] = useState<Invoice[]>([]);
  const [custPayments, setCustPayments] = useState<Payment[]>([]);

  // Quick Add Vehicle inside Customer Detail (Workflow A)
  const [addVehOpen, setAddVehOpen] = useState(false);
  const [vehType, setVehType] = useState<VehicleType>('Motorcycle');
  const [vehBrand, setVehBrand] = useState('');
  const [vehModel, setVehModel] = useState('');
  const [vehReg, setVehReg] = useState('');
  const [vehFuel, setVehFuel] = useState<FuelType>('Petrol');
  const [vehYear, setVehYear] = useState('');
  const [vehOdo, setVehOdo] = useState('0');
  const [vehSubmitted, setVehSubmitted] = useState(false);
  const [savingVeh, setSavingVeh] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchCustomers = useCallback(async () => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      let query = supabase
        .from('customers')
        .select('*')
        .eq('garage_id', garageId)
        .order('created_at', { ascending: false });
      if (search.trim()) {
        const s = search.trim();
        query = query.or(`full_name.ilike.%${s}%,mobile_number.ilike.%${s}%,customer_code.ilike.%${s}%`);
      }
      const { data, error } = await query;
      if (error) throw error;
      setCustomers((data ?? []) as Customer[]);
    } catch (err) {
      toast.error('Failed to load customers', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [garageId, search, toast]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const openCreateModal = () => {
    setEditingCustomer(null);
    setFullName('');
    setMobile('');
    setWhatsapp('');
    setAltPhone('');
    setAddress('');
    setCity('');
    setNotes('');
    setFormOpen(true);
  };

  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setFullName(c.full_name);
    setMobile(c.mobile_number);
    setWhatsapp(c.whatsapp_number ?? '');
    setAltPhone(c.alternate_phone ?? '');
    setAddress(c.address ?? '');
    setCity(c.city ?? '');
    setNotes(c.notes ?? '');
    setFormOpen(true);
  };

  const openDetailModal = async (c: Customer) => {
    setDetailCustomer(c);
    setDetailLoading(true);
    try {
      const [vehRes, jobRes, invRes, payRes] = await Promise.all([
        supabase.from('vehicles').select('*').eq('customer_id', c.id).order('created_at', { ascending: false }),
        supabase
          .from('repair_jobs')
          .select('*, vehicle:vehicles(brand, model, registration_number), mechanic:mechanics(full_name)')
          .eq('customer_id', c.id)
          .order('received_date', { ascending: false }),
        supabase
          .from('invoices')
          .select('*, vehicle:vehicles(registration_number)')
          .eq('customer_id', c.id)
          .order('invoice_date', { ascending: false }),
        supabase
          .from('payments')
          .select('*, invoice:invoices(invoice_number)')
          .eq('customer_id', c.id)
          .order('payment_date', { ascending: false }),
      ]);
      setCustVehicles((vehRes.data ?? []) as Vehicle[]);
      setCustJobs((jobRes.data ?? []) as RepairJob[]);
      setCustInvoices((invRes.data ?? []) as Invoice[]);
      setCustPayments((payRes.data ?? []) as Payment[]);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        full_name: fullName.trim(),
        mobile_number: mobile.trim(),
        whatsapp_number: whatsapp.trim() || mobile.trim(),
        alternate_phone: altPhone.trim() || null,
        address: address.trim() || null,
        city: city.trim() || null,
        notes: notes.trim() || null,
      };

      if (editingCustomer) {
        const { error } = await supabase.from('customers').update(payload).eq('id', editingCustomer.id);
        if (error) throw error;
        await logActivity({
          action: 'Customer Updated',
          entityType: 'customer',
          entityId: editingCustomer.id,
          entityLabel: payload.full_name,
        });
        toast.success('Customer updated', `${payload.full_name} saved.`);
        setFormOpen(false);
        fetchCustomers();
      } else {
        const { data, error } = await supabase
          .from('customers')
          .insert({ ...payload, garage_id: garageId, created_by: user?.id ?? null })
          .select('*')
          .single();
        if (error || !data) throw error || new Error('Insert failed.');
        const created = data as Customer;
        await logActivity({
          action: 'Customer Created',
          entityType: 'customer',
          entityId: created.id,
          entityLabel: `${created.full_name} (${created.customer_code})`,
        });
        toast.success('Customer created', `${created.full_name} registered (${created.customer_code}).`);
        setFormOpen(false);
        fetchCustomers();
        openDetailModal(created);
      }
    } catch (err) {
      toast.error('Unable to save customer', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCustomer = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('customers').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      await logActivity({
        action: 'Customer Deleted',
        entityType: 'customer',
        entityId: deleteTarget.id,
        entityLabel: deleteTarget.full_name,
      });
      toast.success('Customer deleted', `${deleteTarget.full_name} removed.`);
      setDeleteTarget(null);
      fetchCustomers();
    } catch (err) {
      toast.error('Cannot delete customer', extractErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleAddVehicleForCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setVehSubmitted(true);
    if (!detailCustomer) return;
    const plateCheck = validateRtoPlate(vehReg);
    if (!plateCheck.valid) {
      toast.error('Invalid Number Plate', plateCheck.error || 'Enter a valid vehicle registration number plate.');
      return;
    }
    setSavingVeh(true);
    try {
      const { data, error } = await supabase
        .from('vehicles')
        .insert({
          garage_id: garageId,
          customer_id: detailCustomer.id,
          vehicle_type: vehType,
          brand: vehBrand.trim(),
          model: vehModel.trim(),
          registration_number: plateCheck.normalized,
          fuel_type: vehFuel,
          manufacturing_year: vehYear ? Number(vehYear) : null,
          current_odometer: Math.max(0, Number(vehOdo) || 0),
          created_by: user?.id ?? null,
        })
        .select('*')
        .single();
      if (error || !data) throw error || new Error('Failed to add vehicle');
      await logActivity({
        action: 'Vehicle Created',
        entityType: 'vehicle',
        entityId: data.id,
        entityLabel: `${data.brand} ${data.model} (${data.registration_number})`,
      });
      toast.success('Vehicle added', `${data.registration_number} linked to ${detailCustomer.full_name}.`);
      setAddVehOpen(false);
      setVehSubmitted(false);
      setVehBrand('');
      setVehModel('');
      setVehReg('');
      openDetailModal(detailCustomer);
    } catch (err) {
      toast.error('Failed to add vehicle', extractErrorMessage(err));
    } finally {
      setSavingVeh(false);
    }
  };

  const columns: TableColumn<Customer>[] = [
    {
      key: 'code',
      header: 'Customer ID',
      render: (c) => <span className="font-mono text-xs font-semibold text-blue-700">{c.customer_code}</span>,
    },
    {
      key: 'name',
      header: 'Full Name',
      render: (c) => <span className="font-semibold text-slate-900">{c.full_name}</span>,
    },
    {
      key: 'mobile',
      header: 'Mobile / WhatsApp',
      render: (c) => (
        <div className="space-y-0.5 text-xs">
          <div className="flex items-center gap-1 text-slate-700">
            <Phone className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>{c.mobile_number}</span>
          </div>
          {c.whatsapp_number && (
            <div className="flex items-center gap-1 text-emerald-700">
              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{c.whatsapp_number}</span>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'city',
      header: 'City',
      render: (c) => c.city || '—',
    },
    {
      key: 'date',
      header: 'Registered',
      render: (c) => formatDate(c.registration_date, dateFmt),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (c) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openDetailModal(c)}
            aria-label={`View profile for ${c.full_name}`}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Profile
          </button>
          <button
            type="button"
            onClick={() => openEditModal(c)}
            aria-label={`Edit ${c.full_name}`}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={() => setDeleteTarget(c)}
              aria-label={`Delete ${c.full_name}`}
              className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  if (!garageId) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Customers</h1>
          <p className="text-sm text-slate-500">Manage vehicle owners, contact details, and full service ledgers.</p>
        </div>
        <NoGarageEmptyState featureName="Customer records and service ledgers" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Customers</h1>
          <p className="text-sm text-slate-500">Manage vehicle owners, contact details, and full service ledgers.</p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Customer
        </button>
      </div>

      {/* Search Bar */}
      <search>
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search customers by name, mobile, or ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer name, mobile, or ID..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </search>

      <DataTable
        caption="Customer Directory"
        columns={columns}
        data={customers}
        rowKey={(c) => c.id}
        loading={loading}
        emptyTitle="No customers found"
        emptyDescription="Register your first two-wheeler customer to track vehicles, repairs, and invoices."
      />

      {/* Add / Edit Customer Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingCustomer ? `Edit Customer (${editingCustomer.customer_code})` : 'Register New Customer'}
      >
        <form onSubmit={handleSaveCustomer} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Full Name" required>
              {(props) => (
                <input
                  {...props}
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={inputBaseClass}
                />
              )}
            </FormField>

            <FormField label="Mobile Number" required>
              {(props) => (
                <input
                  {...props}
                  type="tel"
                  required
                  autoComplete="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="10-digit mobile number"
                  className={inputBaseClass}
                />
              )}
            </FormField>

            <FormField label="WhatsApp Number" hint="Defaults to mobile number if left blank.">
              {(props) => (
                <input
                  {...props}
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  className={inputBaseClass}
                />
              )}
            </FormField>

            <FormField label="Alternate Phone">
              {(props) => (
                <input
                  {...props}
                  type="tel"
                  value={altPhone}
                  onChange={(e) => setAltPhone(e.target.value)}
                  className={inputBaseClass}
                />
              )}
            </FormField>

            <FormField label="City">
              {(props) => (
                <input
                  {...props}
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className={inputBaseClass}
                />
              )}
            </FormField>
          </div>

          <FormField label="Address">
            {(props) => (
              <textarea
                {...props}
                rows={2}
                autoComplete="street-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className={inputBaseClass}
              />
            )}
          </FormField>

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
              {saving ? 'Saving...' : editingCustomer ? 'Update Customer' : 'Save Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Profile & Service History Modal */}
      <Modal
        open={Boolean(detailCustomer)}
        onClose={() => {
          setDetailCustomer(null);
          setAddVehOpen(false);
        }}
        title={detailCustomer ? `${detailCustomer.full_name} (${detailCustomer.customer_code})` : 'Customer Profile'}
        subtitle={detailCustomer ? `Mobile: ${detailCustomer.mobile_number} • Registered ${formatDate(detailCustomer.registration_date, dateFmt)}` : undefined}
        maxWidthClass="max-w-4xl"
      >
        {detailCustomer && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
              <div>
                <p className="font-semibold text-slate-500">WhatsApp / Alt Phone</p>
                <p className="mt-0.5 text-slate-900">
                  {detailCustomer.whatsapp_number || '—'} / {detailCustomer.alternate_phone || '—'}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-500">Address &amp; City</p>
                <p className="mt-0.5 text-slate-900">
                  {[detailCustomer.address, detailCustomer.city].filter(Boolean).join(', ') || '—'}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-500">Notes</p>
                <p className="mt-0.5 text-slate-900">{detailCustomer.notes || '—'}</p>
              </div>
            </div>

            {detailLoading ? (
              <p className="text-sm text-slate-500">Loading vehicles, repairs, invoices, and payments...</p>
            ) : (
              <>
                {/* Registered Vehicles */}
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">
                      Registered Vehicles ({custVehicles.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setVehSubmitted(false);
                        setAddVehOpen((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <Bike className="h-3.5 w-3.5" aria-hidden="true" />
                      {addVehOpen ? 'Cancel' : 'Add Vehicle'}
                    </button>
                  </div>

                  {addVehOpen && (
                    <form onSubmit={handleAddVehicleForCustomer} className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <FormField label="Type" required>
                          {(props) => (
                            <select
                              {...props}
                              value={vehType}
                              onChange={(e) => setVehType(e.target.value as VehicleType)}
                              className={inputBaseClass}
                            >
                              <option value="Motorcycle">Motorcycle</option>
                              <option value="Scooter">Scooter</option>
                            </select>
                          )}
                        </FormField>
                        <FormField label="Brand" required>
                          {(props) => (
                            <input
                              {...props}
                              required
                              value={vehBrand}
                              onChange={(e) => setVehBrand(e.target.value)}
                              placeholder="Honda, TVS, Bajaj..."
                              className={inputBaseClass}
                            />
                          )}
                        </FormField>
                        <FormField label="Model" required>
                          {(props) => (
                            <input
                              {...props}
                              required
                              value={vehModel}
                              onChange={(e) => setVehModel(e.target.value)}
                              placeholder="Activa 6G, Pulsar 150..."
                              className={inputBaseClass}
                            />
                          )}
                        </FormField>
                        <div className="sm:col-span-2">
                          <RtoNumberPlateInput
                            id="customer-add-vehicle-rto"
                            value={vehReg}
                            onChange={setVehReg}
                            fuelType={vehFuel}
                            submitted={vehSubmitted}
                          />
                        </div>
                        <FormField label="Fuel Type">
                          {(props) => (
                            <select
                              {...props}
                              value={vehFuel}
                              onChange={(e) => setVehFuel(e.target.value as FuelType)}
                              className={inputBaseClass}
                            >
                              <option value="Petrol">Petrol</option>
                              <option value="Electric">Electric</option>
                              <option value="CNG">CNG</option>
                              <option value="Hybrid">Hybrid</option>
                            </select>
                          )}
                        </FormField>
                        <div className="grid grid-cols-2 gap-2">
                          <FormField label="Year">
                            {(props) => (
                              <input
                                {...props}
                                type="number"
                                value={vehYear}
                                onChange={(e) => setVehYear(e.target.value)}
                                className={inputBaseClass}
                              />
                            )}
                          </FormField>
                          <FormField label="Odometer">
                            {(props) => (
                              <input
                                {...props}
                                type="number"
                                min={0}
                                value={vehOdo}
                                onChange={(e) => setVehOdo(e.target.value)}
                                className={inputBaseClass}
                              />
                            )}
                          </FormField>
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingVeh}
                          className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          {savingVeh ? 'Saving...' : 'Save Vehicle'}
                        </button>
                      </div>
                    </form>
                  )}

                  {custVehicles.length === 0 ? (
                    <p className="text-xs text-slate-500">No vehicles registered for this customer yet.</p>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {custVehicles.map((v) => (
                        <div key={v.id} className="rounded-lg border border-slate-200 p-3 text-xs flex items-center justify-between gap-2">
                          <div className="space-y-1">
                            <p className="font-bold text-slate-900">
                              {v.brand} {v.model} <span className="text-slate-500">({v.vehicle_type})</span>
                            </p>
                            <RtoPlateBadge registrationNumber={v.registration_number} fuelType={v.fuel_type} />
                            <p className="text-slate-500">Odometer: {v.current_odometer.toLocaleString('en-IN')} km</p>
                          </div>
                          <div className="flex flex-col gap-1.5 shrink-0">
                            <Link
                              to={`/app/invoices?plate=${encodeURIComponent(v.registration_number)}`}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-center text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              Generate Bill
                            </Link>
                            <Link
                              to={`/app/repair-jobs/new?customerId=${detailCustomer.id}&vehicleId=${v.id}`}
                              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-center text-xs font-semibold text-blue-700 hover:bg-blue-100"
                            >
                              New Job
                            </Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Repair History */}
                <section className="space-y-2">
                  <h2 className="text-sm font-bold text-slate-900">Repair History ({custJobs.length})</h2>
                  {custJobs.length === 0 ? (
                    <p className="text-xs text-slate-500">No repair jobs found.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr>
                            <th scope="col" className="px-3 py-2 text-left">Job Card</th>
                            <th scope="col" className="px-3 py-2 text-left">Vehicle</th>
                            <th scope="col" className="px-3 py-2 text-left">Status</th>
                            <th scope="col" className="px-3 py-2 text-right">Amount</th>
                            <th scope="col" className="px-3 py-2 text-right">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {custJobs.map((j) => (
                            <tr key={j.id}>
                              <td className="px-3 py-2 font-mono font-semibold text-blue-700">{j.job_card_number}</td>
                              <td className="px-3 py-2">{j.vehicle?.registration_number}</td>
                              <td className="px-3 py-2"><JobStatusBadge status={j.status} /></td>
                              <td className="px-3 py-2 text-right">{formatCurrency(j.final_bill_amount || j.estimated_total, currency)}</td>
                              <td className="px-3 py-2 text-right">{formatDate(j.received_date, dateFmt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* Invoices & Payment History */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <section className="space-y-2">
                    <h2 className="text-sm font-bold text-slate-900">Invoices ({custInvoices.length})</h2>
                    {custInvoices.length === 0 ? (
                      <p className="text-xs text-slate-500">No invoices found.</p>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50">
                            <tr>
                              <th scope="col" className="px-2.5 py-2 text-left">Invoice</th>
                              <th scope="col" className="px-2.5 py-2 text-left">Status</th>
                              <th scope="col" className="px-2.5 py-2 text-right">Total</th>
                              <th scope="col" className="px-2.5 py-2 text-right">Bal</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {custInvoices.map((inv) => (
                              <tr key={inv.id}>
                                <td className="px-2.5 py-2 font-mono font-semibold">{inv.invoice_number}</td>
                                <td className="px-2.5 py-2"><InvoiceStatusBadge status={inv.status} /></td>
                                <td className="px-2.5 py-2 text-right">{formatCurrency(inv.grand_total, currency)}</td>
                                <td className="px-2.5 py-2 text-right">{formatCurrency(inv.balance_due, currency)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>

                  <section className="space-y-2">
                    <h2 className="text-sm font-bold text-slate-900">Payment History ({custPayments.length})</h2>
                    {custPayments.length === 0 ? (
                      <p className="text-xs text-slate-500">No payments recorded.</p>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50">
                            <tr>
                              <th scope="col" className="px-2.5 py-2 text-left">Receipt</th>
                              <th scope="col" className="px-2.5 py-2 text-left">Method</th>
                              <th scope="col" className="px-2.5 py-2 text-right">Amount</th>
                              <th scope="col" className="px-2.5 py-2 text-right">Date</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {custPayments.map((p) => (
                              <tr key={p.id}>
                                <td className="px-2.5 py-2 font-mono">{p.receipt_number}</td>
                                <td className="px-2.5 py-2">{p.payment_method} ({p.payment_type})</td>
                                <td className="px-2.5 py-2 text-right font-semibold">{formatCurrency(p.amount, currency)}</td>
                                <td className="px-2.5 py-2 text-right">{formatDate(p.payment_date, dateFmt)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteCustomer}
        loading={deleting}
        title="Delete Customer"
        message={`Are you sure you want to delete ${deleteTarget?.full_name}? Deletion will be blocked if linked vehicles, repair jobs, or invoices exist.`}
        confirmLabel="Delete Customer"
      />
    </div>
  );
}
