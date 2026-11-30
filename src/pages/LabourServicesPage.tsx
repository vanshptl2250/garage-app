import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit2, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { extractErrorMessage, formatCurrency } from '@/lib/formatters';
import { logActivity } from '@/lib/audit';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import type { LabourService, Mechanic } from '@/types/database';

export function LabourServicesPage() {
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const currency = settings?.currency || 'INR';

  const [services, setServices] = useState<LabourService[]>([]);
  const [mechanics, setMechanics] = useState<Mechanic[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<LabourService | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [charge, setCharge] = useState('0');
  const [duration, setDuration] = useState('30');
  const [gstPct, setGstPct] = useState('18');
  const [defaultMechanicId, setDefaultMechanicId] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [deleteTarget, setDeleteTarget] = useState<LabourService | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [sRes, mRes] = await Promise.all([
        supabase.from('labour_services').select('*, default_mechanic:mechanics(id, full_name)').eq('garage_id', garageId).order('name'),
        supabase.from('mechanics').select('*').eq('garage_id', garageId).eq('status', 'Active').order('full_name'),
      ]);
      if (sRes.error) throw sRes.error;
      setServices((sRes.data ?? []) as LabourService[]);
      setMechanics((mRes.data ?? []) as Mechanic[]);
    } catch (err) {
      toast.error('Failed to load labour services', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [garageId, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setCharge('200');
    setDuration('30');
    setGstPct(String(settings?.default_labour_gst ?? 18));
    setDefaultMechanicId('');
    setIsActive(true);
    setFormOpen(true);
  };

  const openEdit = (s: LabourService) => {
    setEditing(s);
    setName(s.name);
    setDescription(s.description ?? '');
    setCharge(String(s.standard_charge));
    setDuration(String(s.estimated_duration_minutes));
    setGstPct(String(s.gst_percentage));
    setDefaultMechanicId(s.default_mechanic_id ?? '');
    setIsActive(s.is_active);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        standard_charge: Math.max(0, Number(charge) || 0),
        estimated_duration_minutes: Math.max(0, Math.floor(Number(duration) || 0)),
        gst_percentage: Math.min(100, Math.max(0, Number(gstPct) || 0)),
        default_mechanic_id: defaultMechanicId || null,
        is_active: isActive,
      };
      if (editing) {
        const { error } = await supabase.from('labour_services').update(payload).eq('id', editing.id);
        if (error) throw error;
        await logActivity({
          action: 'Labour Service Updated',
          entityType: 'labour_service',
          entityId: editing.id,
          entityLabel: payload.name,
        });
        toast.success('Service updated');
      } else {
        const { data, error } = await supabase.from('labour_services').insert({ ...payload, garage_id: garageId }).select('*').single();
        if (error || !data) throw error || new Error('Insert failed.');
        await logActivity({
          action: 'Labour Service Created',
          entityType: 'labour_service',
          entityId: data.id,
          entityLabel: payload.name,
        });
        toast.success('Service created');
      }
      setFormOpen(false);
      loadData();
    } catch (err) {
      toast.error('Failed to save labour service', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('labour_services').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      toast.success('Labour service deleted');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error('Cannot delete service', extractErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: TableColumn<LabourService>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (s) => <span className="font-mono text-xs font-semibold text-blue-700">{s.service_code}</span>,
    },
    {
      key: 'name',
      header: 'Service Name',
      render: (s) => (
        <div>
          <p className="font-semibold text-slate-900">{s.name}</p>
          {s.description && <p className="text-xs text-slate-500">{s.description}</p>}
        </div>
      ),
    },
    {
      key: 'duration',
      header: 'Est. Duration',
      render: (s) => `${s.estimated_duration_minutes} mins`,
    },
    {
      key: 'mechanic',
      header: 'Default Mechanic',
      render: (s) => s.default_mechanic?.full_name || 'Any',
    },
    {
      key: 'charge',
      header: 'Standard Charge',
      align: 'right',
      render: (s) => (
        <div>
          <p className="font-semibold text-slate-900">{formatCurrency(s.standard_charge, currency)}</p>
          <p className="text-[11px] text-slate-500">GST {s.gst_percentage}%</p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (s) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => openEdit(s)}
            aria-label={`Edit ${s.name}`}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(s)}
            aria-label={`Delete ${s.name}`}
            className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ),
    },
  ];

  if (!garageId) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Labour Services &amp; Rates</h1>
          <p className="text-sm text-slate-500">Configure standard mechanic service rates, durations, and GST settings.</p>
        </div>
        <NoGarageEmptyState featureName="Labour services and pricing rules" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Labour Services &amp; Rates</h1>
          <p className="text-sm text-slate-500">Configure standard mechanic service rates, durations, and GST settings.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Labour Service
        </button>
      </div>

      <DataTable caption="Labour Services" columns={columns} data={services} rowKey={(s) => s.id} loading={loading} />

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Service (${editing.service_code})` : 'Add Labour Service'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Service Name" required>
            {(props) => (
              <input {...props} required value={name} onChange={(e) => setName(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>
          <FormField label="Description">
            {(props) => (
              <textarea {...props} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField label="Standard Charge (₹)" required>
              {(props) => (
                <input {...props} type="number" min={0} step="0.01" required value={charge} onChange={(e) => setCharge(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Est. Duration (mins)" required>
              {(props) => (
                <input {...props} type="number" min={0} required value={duration} onChange={(e) => setDuration(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="GST %" required>
              {(props) => (
                <input {...props} type="number" min={0} max={100} step="0.01" required value={gstPct} onChange={(e) => setGstPct(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
          </div>
          <FormField label="Default Assigned Mechanic">
            {(props) => (
              <select {...props} value={defaultMechanicId} onChange={(e) => setDefaultMechanicId(e.target.value)} className={inputBaseClass}>
                <option value="">Any available mechanic</option>
                {mechanics.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
            <span>Service is active</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving...' : 'Save Service'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Labour Service"
        message={`Delete "${deleteTarget?.name}"? Existing repair jobs and finalized invoices retain their historical snapshots.`}
        confirmLabel="Delete"
      />
    </div>
  );
}
