import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit2, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { extractErrorMessage } from '@/lib/formatters';
import { logActivity } from '@/lib/audit';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import { NoGarageEmptyState } from '@/components/ui/NoGarageEmptyState';
import type { Supplier } from '@/types/database';

export function SuppliersPage() {
  const { garageId } = useGarage();
  const toast = useToast();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadSuppliers = useCallback(async () => {
    if (!garageId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.from('suppliers').select('*').eq('garage_id', garageId).order('name');
      if (error) throw error;
      setSuppliers((data ?? []) as Supplier[]);
    } catch (err) {
      toast.error('Failed to load suppliers', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [garageId, toast]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setContactPerson('');
    setMobile('');
    setEmail('');
    setGstin('');
    setCity('');
    setAddress('');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setName(s.name);
    setContactPerson(s.contact_person ?? '');
    setMobile(s.mobile_number);
    setEmail(s.email ?? '');
    setGstin(s.gstin ?? '');
    setCity(s.city ?? '');
    setAddress(s.address ?? '');
    setNotes(s.notes ?? '');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        contact_person: contactPerson.trim() || null,
        mobile_number: mobile.trim(),
        email: email.trim() || null,
        gstin: gstin.trim().toUpperCase() || null,
        city: city.trim() || null,
        address: address.trim() || null,
        notes: notes.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from('suppliers').update(payload).eq('id', editing.id);
        if (error) throw error;
        await logActivity({
          action: 'Supplier Updated',
          entityType: 'supplier',
          entityId: editing.id,
          entityLabel: payload.name,
        });
        toast.success('Supplier updated');
      } else {
        const { data, error } = await supabase.from('suppliers').insert({ ...payload, garage_id: garageId }).select('*').single();
        if (error || !data) throw error || new Error('Insert failed.');
        await logActivity({
          action: 'Supplier Created',
          entityType: 'supplier',
          entityId: data.id,
          entityLabel: payload.name,
        });
        toast.success('Supplier added');
      }
      setFormOpen(false);
      loadSuppliers();
    } catch (err) {
      toast.error('Failed to save supplier', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('suppliers').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      toast.success('Supplier removed');
      setDeleteTarget(null);
      loadSuppliers();
    } catch (err) {
      toast.error('Cannot delete supplier', extractErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: TableColumn<Supplier>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (s) => <span className="font-mono text-xs font-semibold text-blue-700">{s.supplier_code}</span>,
    },
    {
      key: 'name',
      header: 'Supplier',
      render: (s) => (
        <div>
          <p className="font-semibold text-slate-900">{s.name}</p>
          {s.contact_person && <p className="text-xs text-slate-500">Contact: {s.contact_person}</p>}
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Phone / Email',
      render: (s) => (
        <div className="text-xs">
          <p>{s.mobile_number}</p>
          {s.email && <p className="text-slate-500">{s.email}</p>}
        </div>
      ),
    },
    {
      key: 'gstin',
      header: 'GSTIN / City',
      render: (s) => (
        <div className="text-xs">
          <p className="font-mono">{s.gstin || '—'}</p>
          <p className="text-slate-500">{s.city || '—'}</p>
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
          <h1 className="text-2xl font-bold text-slate-900">Suppliers</h1>
          <p className="text-sm text-slate-500">Manage spare-parts wholesalers, distributors, and GSTIN records.</p>
        </div>
        <NoGarageEmptyState featureName="Spare parts supplier records" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Suppliers</h1>
          <p className="text-sm text-slate-500">Manage spare-parts wholesalers, distributors, and GSTIN records.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Supplier
        </button>
      </div>

      <DataTable caption="Spare Parts Suppliers" columns={columns} data={suppliers} rowKey={(s) => s.id} loading={loading} />

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? `Edit Supplier (${editing.supplier_code})` : 'Add Supplier'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Supplier Name" required>
              {(props) => (
                <input {...props} required value={name} onChange={(e) => setName(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Contact Person">
              {(props) => (
                <input {...props} value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Mobile Number" required>
              {(props) => (
                <input {...props} required type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Email">
              {(props) => (
                <input {...props} type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="GSTIN">
              {(props) => (
                <input {...props} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className={`${inputBaseClass} font-mono uppercase`} />
              )}
            </FormField>
            <FormField label="City">
              {(props) => (
                <input {...props} value={city} onChange={(e) => setCity(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
          </div>
          <FormField label="Address">
            {(props) => (
              <textarea {...props} rows={2} value={address} onChange={(e) => setAddress(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>
          <FormField label="Notes">
            {(props) => (
              <textarea {...props} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving...' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Supplier"
        message={`Delete supplier "${deleteTarget?.name}"?`}
        confirmLabel="Delete"
      />
    </div>
  );
}
