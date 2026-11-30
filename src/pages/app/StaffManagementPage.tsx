import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { canManageStaff, ROLE_LABELS, GARAGE_ROLES } from '@/lib/permissions';
import type { GarageMember, AppRole } from '@/types/database';
import { Users, UserPlus, Shield, AlertCircle, CheckCircle, XCircle } from 'lucide-react';

interface MemberWithProfile extends GarageMember {
  full_name: string;
  email: string;
  phone: string | null;
}

export function StaffManagementPage() {
  const { role } = useAuth();
  const { garageId } = useGarage();
  const { showToast } = useToast();

  const [members, setMembers] = useState<MemberWithProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<AppRole>('mechanic');
  const [inviting, setInviting] = useState(false);

  const fetchMembers = useCallback(async () => {
    if (!garageId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('garage_members')
      .select(`
        *,
        profiles ( full_name, email, phone )
      `)
      .eq('garage_id', garageId)
      .order('joined_at', { ascending: false });

    if (!error && data) {
      setMembers(
        (data as unknown[]).map((m: unknown) => {
          const row = m as GarageMember & { profiles: { full_name: string; email: string; phone: string | null } | null };
          return {
            ...row,
            full_name: row.profiles?.full_name ?? 'Unknown',
            email:     row.profiles?.email ?? '',
            phone:     row.profiles?.phone ?? null,
          };
        }),
      );
    }
    setLoading(false);
  }, [garageId]);

  useEffect(() => { fetchMembers(); }, [fetchMembers]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);

    // Look up user by email
    const { data: profileData } = await supabase
      .from('profiles')
      .select('id')
      .eq('email', inviteEmail.trim().toLowerCase())
      .maybeSingle();

    if (!profileData) {
      showToast({ type: 'error', message: `No user found with email: ${inviteEmail}` });
      setInviting(false);
      return;
    }

    const { error } = await supabase.rpc('invite_garage_staff', {
      p_staff_user_id: profileData.id,
      p_role: inviteRole,
    });

    if (error) {
      showToast({ type: 'error', message: error.message });
    } else {
      showToast({ type: 'success', message: 'Staff member added successfully' });
      setInviteEmail('');
      fetchMembers();
    }
    setInviting(false);
  };

  const toggleActive = async (memberId: string, currentActive: boolean) => {
    const { error } = await supabase
      .from('garage_members')
      .update({ is_active: !currentActive })
      .eq('id', memberId);

    if (error) {
      showToast({ type: 'error', message: error.message });
    } else {
      showToast({ type: 'success', message: `Staff member ${currentActive ? 'deactivated' : 'activated'}` });
      fetchMembers();
    }
  };

  const canManage = canManageStaff(role);

  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Staff Management</h1>
        <p className="mt-1 text-sm text-slate-500">Manage your garage team members and their roles</p>
      </div>

      {/* Add Staff Form */}
      {canManage && (
        <div className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <UserPlus className="h-4 w-4 text-blue-600" />
            Add Staff Member
          </h2>
          <form onSubmit={handleInvite} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-slate-600">Email Address</label>
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="staff@example.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Role</label>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as AppRole)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none"
              >
                {(['manager', 'mechanic', 'billing_staff'] as AppRole[]).map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={inviting}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition"
            >
              {inviting ? 'Adding...' : 'Add Staff'}
            </button>
          </form>
          <p className="mt-2 text-xs text-slate-400">
            The staff member must already have a Garage Pro account. They will gain access to this garage.
          </p>
        </div>
      )}

      {/* Members List */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Member</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Role</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Status</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase">Joined</th>
                {canManage && <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {members.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="px-4 py-10 text-center text-sm text-slate-500">
                    <Users className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                    No staff members yet
                  </td>
                </tr>
              ) : (
                members.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{m.full_name}</p>
                      <p className="text-xs text-slate-500">{m.email}</p>
                      {m.phone && <p className="text-xs text-slate-400">{m.phone}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                        <Shield className="h-3 w-3" />
                        {ROLE_LABELS[m.role as AppRole]}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {m.is_active ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-green-600">
                          <CheckCircle className="h-3 w-3" /> Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600">
                          <XCircle className="h-3 w-3" /> Inactive
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {m.joined_at ? new Date(m.joined_at).toLocaleDateString() : '—'}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        {m.role !== 'garage_owner' && (
                          <button
                            onClick={() => toggleActive(m.id, m.is_active)}
                            className={`text-xs font-medium px-2 py-1 rounded transition ${
                              m.is_active
                                ? 'text-red-600 hover:bg-red-50'
                                : 'text-green-600 hover:bg-green-50'
                            }`}
                          >
                            {m.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
