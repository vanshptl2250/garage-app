import React, { useEffect, useState, useCallback } from 'react';
import { Building2, Search, CheckCircle, AlertTriangle, XCircle, Eye } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/context/ToastContext';
import { Modal } from '@/components/ui/Modal';
import type { Garage, GarageStatus } from '@/types/database';

const STATUS_BADGE: Record<GarageStatus, { label: string; className: string; icon: React.ReactNode }> = {
  active: { label: 'Active', className: 'bg-green-100 text-green-700', icon: <CheckCircle className="h-3 w-3" /> },
  inactive: { label: 'Inactive', className: 'bg-amber-100 text-amber-700', icon: <AlertTriangle className="h-3 w-3" /> },
  suspended: { label: 'Suspended', className: 'bg-red-100 text-red-700', icon: <XCircle className="h-3 w-3" /> },
};

export function GaragesManagementPage() {
  const toast = useToast();
  const [garages, setGarages] = useState<Garage[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [updating, setUpdating] = useState<string | null>(null);
  const [selectedGarage, setSelectedGarage] = useState<Garage | null>(null);

  const fetchGarages = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('garages')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      toast.error('Failed to load garages', error.message);
    } else if (data) {
      setGarages(data as Garage[]);
    }
    setLoading(false);
  }, [toast]);

  useEffect(() => {
    fetchGarages();
  }, [fetchGarages]);

  const updateStatus = async (garageId: string, status: GarageStatus) => {
    setUpdating(garageId);
    const { error } = await supabase.from('garages').update({ status }).eq('id', garageId);
    if (error) {
      toast.error('Status update failed', error.message);
    } else {
      toast.success(`Garage status updated to ${status}`);
      if (selectedGarage?.id === garageId) {
        setSelectedGarage({ ...selectedGarage, status });
      }
      fetchGarages();
    }
    setUpdating(null);
  };

  const filtered = garages.filter(
    (g) =>
      g.name.toLowerCase().includes(search.toLowerCase()) ||
      g.owner_name.toLowerCase().includes(search.toLowerCase()) ||
      (g.email ?? '').toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Garage Management</h1>
          <p className="mt-1 text-sm text-slate-500">{garages.length} registered garages</p>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            placeholder="Search garages..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none w-64"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Garage</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Owner</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Contact</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Status</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Registered</th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    <Building2 className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                    No garages found
                  </td>
                </tr>
              ) : (
                filtered.map((g) => {
                  const badge = STATUS_BADGE[g.status];
                  return (
                    <tr key={g.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{g.name}</p>
                        {g.city && (
                          <p className="text-xs text-slate-500">
                            {g.city}
                            {g.state ? `, ${g.state}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{g.owner_name}</td>
                      <td className="px-4 py-3 text-slate-600">
                        <p>{g.phone || '—'}</p>
                        {g.email && <p className="text-xs text-slate-400">{g.email}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
                        >
                          {badge.icon}
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {new Date(g.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedGarage(g)}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            View
                          </button>
                          {g.status !== 'active' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(g.id, 'active')}
                              disabled={updating === g.id}
                              className="rounded px-2 py-1 text-xs font-medium text-green-700 hover:bg-green-50 disabled:opacity-50 transition"
                            >
                              Activate
                            </button>
                          )}
                          {g.status !== 'inactive' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(g.id, 'inactive')}
                              disabled={updating === g.id}
                              className="rounded px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 disabled:opacity-50 transition"
                            >
                              Deactivate
                            </button>
                          )}
                          {g.status !== 'suspended' && (
                            <button
                              type="button"
                              onClick={() => updateStatus(g.id, 'suspended')}
                              disabled={updating === g.id}
                              className="rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 transition"
                            >
                              Suspend
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(selectedGarage)}
        onClose={() => setSelectedGarage(null)}
        title={selectedGarage?.name || 'Garage Details'}
        subtitle={selectedGarage ? `Owner: ${selectedGarage.owner_name}` : undefined}
        maxWidthClass="max-w-lg"
      >
        {selectedGarage && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 border border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Email</p>
                <p className="font-medium text-slate-900">{selectedGarage.email || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Phone</p>
                <p className="font-medium text-slate-900">{selectedGarage.phone || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">City / State</p>
                <p className="font-medium text-slate-900">
                  {[selectedGarage.city, selectedGarage.state].filter(Boolean).join(', ') || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <p className="font-medium capitalize text-slate-900">{selectedGarage.status}</p>
              </div>
              <div className="col-span-2">
                <p className="text-xs text-slate-500">Address</p>
                <p className="font-medium text-slate-900">{selectedGarage.address || '—'}</p>
              </div>
              {selectedGarage.gstin && (
                <div className="col-span-2">
                  <p className="text-xs text-slate-500">GSTIN</p>
                  <p className="font-mono font-medium text-slate-900">{selectedGarage.gstin}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
