import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit2, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/context/ToastContext';
import { useGarage } from '@/context/GarageContext';
import { extractErrorMessage, formatDate } from '@/lib/formatters';
import { logActivity } from '@/lib/audit';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { MechanicStatusBadge } from '@/components/ui/StatusBadge';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import type { Mechanic, MechanicStatus, Profile } from '@/types/database';

export function MechanicsPage() {
  const { settings, garageId } = useGarage();
  const toast = useToast();
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  const [mechanics, setMechanics] = useState<Mechanic[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Mechanic | null>(null);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [address, setAddress] = useState('');
  const [joiningDate, setJoiningDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<MechanicStatus>('Active');
  const [profileId, setProfileId] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Mechanic | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [mRes, gmRes] = await Promise.all([
        supabase.from('mechanics').select('*').eq('garage_id', garageId).order('full_name'),
        supabase
          .from('garage_members')
          .select('profiles(*)')
          .eq('garage_id', garageId)
          .eq('is_active', true),
      ]);
      if (mRes.error) throw mRes.error;
      setMechanics((mRes.data ?? []) as Mechanic[]);
      const profs = ((gmRes.data ?? []) as unknown as Array<{ profiles: Profile | null }>)
        .map((r) => r.profiles)
        .filter((p): p is Profile => Boolean(p && p.is_active));
      setStaffProfiles(profs);
    } catch (err) {
      toast.error('Failed to load mechanics', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [garageId, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setFullName('');
    setMobile('');
    setSpecialization('');
    setAddress('');
    setJoiningDate(new Date().toISOString().slice(0, 10));
    setStatus('Active');
    setProfileId('');
    setFormOpen(true);
  };

  const openEdit = (m: Mechanic) => {
    setEditing(m);
    setFullName(m.full_name);
    setMobile(m.mobile_number);
    setSpecialization(m.specialization ?? '');
    setAddress(m.address ?? '');
    setJoiningDate(m.joining_date);
    setStatus(m.status);
    setProfileId(m.profile_id ?? '');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        full_name: fullName.trim(),
        mobile_number: mobile.trim(),
        specialization: specialization.trim() || null,
        address: address.trim() || null,
        joining_date: joiningDate,
        status,
        profile_id: profileId || null,
      };
      if (editing) {
        const { error } = await supabase.from('mechanics').update(payload).eq('id', editing.id);
        if (error) throw error;
        await logActivity({
          action: 'Mechanic Updated',
          entityType: 'mechanic',
          entityId: editing.id,
          entityLabel: payload.full_name,
        });
        toast.success('Mechanic updated');
      } else {
        const { data, error } = await supabase.from('mechanics').insert({ ...payload, garage_id: garageId }).select('*').single();
        if (error || !data) throw error || new Error('Insert failed.');
        await logActivity({
          action: 'Mechanic Added',
          entityType: 'mechanic',
          entityId: data.id,
          entityLabel: payload.full_name,
        });
        toast.success('Mechanic added');
      }
      setFormOpen(false);
      loadData();
    } catch (err) {
      toast.error('Failed to save mechanic', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('mechanics').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      toast.success('Mechanic removed');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error('Cannot delete mechanic', extractErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: TableColumn<Mechanic>[] = [
    {
      key: 'code',
      header: 'Mechanic ID',
      render: (m) => <span className="font-mono text-xs font-semibold text-blue-700">{m.mechanic_code}</span>,
    },
    {
      key: 'name',
      header: 'Full Name',
      render: (m) => (
        <div>
          <p className="font-semibold text-slate-900">{m.full_name}</p>
          <p className="text-xs text-slate-500">{m.mobile_number}</p>
        </div>
      ),
    },
    {
      key: 'spec',
      header: 'Specialization',
      render: (m) => m.specialization || 'General Two-Wheeler',
    },
    {
      key: 'joining',
      header: 'Joined',
      render: (m) => formatDate(m.joining_date, dateFmt),
    },
    {
      key: 'status',
      header: 'Status',
      render: (m) => <MechanicStatusBadge status={m.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (m) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => openEdit(m)}
            aria-label={`Edit ${m.full_name}`}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(m)}
            aria-label={`Delete ${m.full_name}`}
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
          <h1 className="text-2xl font-bold text-slate-900">Mechanics</h1>
          <p className="text-sm text-slate-500">Manage workshop mechanics, specializations, and login account links.</p>
        </div>
        <NoGarageEmptyState featureName="Workshop mechanics directory" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Mechanics</h1>
          <p className="text-sm text-slate-500">Manage workshop mechanics, specializations, and login account links.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Mechanic
        </button>
      </div>

      <DataTable caption="Workshop Mechanics" columns={columns} data={mechanics} rowKey={(m) => m.id} loading={loading} />

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Mechanic (${editing.mechanic_code})` : 'Add Mechanic'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Full Name" required>
              {(props) => (
                <input {...props} required value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Mobile Number" required>
              {(props) => (
                <input {...props} required type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Specialization">
              {(props) => (
                <input
                  {...props}
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  placeholder="Engine Overhaul, EV Diagnostics, Brakes..."
                  className={inputBaseClass}
                />
              )}
            </FormField>
            <FormField label="Joining Date" required>
              {(props) => (
                <input {...props} type="date" required value={joiningDate} onChange={(e) => setJoiningDate(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Status" required>
              {(props) => (
                <select {...props} value={status} onChange={(e) => setStatus(e.target.value as MechanicStatus)} className={inputBaseClass}>
                  <option value="Active">Active</option>
                  <option value="On Leave">On Leave</option>
                  <option value="Inactive">Inactive</option>
                </select>
              )}
            </FormField>
            <FormField label="Link Staff Login Account" hint="Allows mechanic to view assigned jobs when logged in.">
              {(props) => (
                <select {...props} value={profileId} onChange={(e) => setProfileId(e.target.value)} className={inputBaseClass}>
                  <option value="">Not linked</option>
                  {staffProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.email})
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          </div>
          <FormField label="Address">
            {(props) => (
              <textarea {...props} rows={2} value={address} onChange={(e) => setAddress(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving...' : 'Save Mechanic'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Mechanic"
        message={`Delete mechanic "${deleteTarget?.full_name}"?`}
        confirmLabel="Delete"
      />
    </div>
  );
}
