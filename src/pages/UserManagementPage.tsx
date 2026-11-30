import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Edit2, KeyRound, Trash2, History, UserCheck, UserX } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useGarage } from '@/context/GarageContext';
import { useToast } from '@/context/ToastContext';
import { ALL_ROLES, isSuperAdminRole, ROLE_LABELS } from '@/lib/permissions';
import { extractErrorMessage, formatDateTime } from '@/lib/formatters';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { FormField, inputBaseClass } from '@/components/ui/FormField';
import type { ActivityLog, AppRole, StaffAccount } from '@/types/database';

export function UserManagementPage() {
  const { user, role: callerRole } = useAuth();
  const { settings } = useGarage();
  const toast = useToast();
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';
  const isSuper = isSuperAdminRole(callerRole);

  const [users, setUsers] = useState<StaffAccount[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StaffAccount | null>(null);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [assignedRole, setAssignedRole] = useState<AppRole>('billing_staff');
  const [isActive, setIsActive] = useState(true);

  const [resetTarget, setResetTarget] = useState<StaffAccount | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const [logsUser, setLogsUser] = useState<StaffAccount | null>(null);
  const [userLogs, setUserLogs] = useState<ActivityLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<StaffAccount | null>(null);
  const [deleting, setDeleting] = useState(false);

  const invokeAdminUsers = useCallback(async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('admin-users', { body });
    if (error) throw new Error(error.message);
    if (data?.error) throw new Error(data.error);
    return data;
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await invokeAdminUsers({ action: 'list_users' });
      setUsers((data.users ?? []) as StaffAccount[]);
    } catch (err) {
      toast.error('Failed to load users', extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [invokeAdminUsers, toast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const openCreate = () => {
    setEditing(null);
    setFullName('');
    setEmail('');
    setPhone('');
    setPassword('');
    setAssignedRole('billing_staff');
    setIsActive(true);
    setFormOpen(true);
  };

  const openEdit = (u: StaffAccount) => {
    setEditing(u);
    setFullName(u.full_name);
    setEmail(u.email);
    setPhone(u.phone ?? '');
    setPassword('');
    setAssignedRole(u.role);
    setIsActive(u.is_active);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await invokeAdminUsers({
          action: 'update_user',
          user_id: editing.id,
          full_name: fullName.trim(),
          phone: phone.trim(),
          role: assignedRole,
          is_active: isActive,
        });
        toast.success('User updated');
      } else {
        await invokeAdminUsers({
          action: 'create_user',
          full_name: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          role: assignedRole,
        });
        toast.success('Staff account created');
      }
      setFormOpen(false);
      loadUsers();
    } catch (err) {
      toast.error('User operation failed', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (u: StaffAccount) => {
    try {
      await invokeAdminUsers({
        action: 'update_user',
        user_id: u.id,
        is_active: !u.is_active,
      });
      toast.success(u.is_active ? 'Account deactivated' : 'Account activated');
      loadUsers();
    } catch (err) {
      toast.error('Failed to update status', extractErrorMessage(err));
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    try {
      await invokeAdminUsers({
        action: 'reset_password',
        user_id: resetTarget.id,
        new_password: newPassword,
      });
      toast.success('Password reset', `Password updated for ${resetTarget.full_name}.`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      toast.error('Password reset failed', extractErrorMessage(err));
    } finally {
      setResetting(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await invokeAdminUsers({ action: 'delete_user', user_id: deleteTarget.id });
      toast.success('User deleted');
      setDeleteTarget(null);
      loadUsers();
    } catch (err) {
      toast.error('Delete failed', extractErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const openUserLogs = async (u: StaffAccount) => {
    setLogsUser(u);
    setLoadingLogs(true);
    try {
      const { data, error } = await supabase
        .from('activity_logs')
        .select('*')
        .eq('user_id', u.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      setUserLogs((data ?? []) as ActivityLog[]);
    } catch (err) {
      toast.error('Failed to load user logs', extractErrorMessage(err));
    } finally {
      setLoadingLogs(false);
    }
  };

  const assignableRoles = ALL_ROLES.filter((r) => isSuper || r !== 'super_admin');

  const columns: TableColumn<StaffAccount>[] = [
    {
      key: 'user',
      header: 'Staff Member',
      render: (u) => (
        <div>
          <p className="font-semibold text-slate-900">{u.full_name}</p>
          <p className="text-xs text-slate-500">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => (
        <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
          {ROLE_LABELS[u.role]}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) =>
        u.is_active ? (
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
            Active
          </span>
        ) : (
          <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
            Inactive
          </span>
        ),
    },
    {
      key: 'dates',
      header: 'Created / Last Login',
      render: (u) => (
        <div className="text-xs text-slate-600">
          <p>Created: {formatDateTime(u.auth_created_at || u.created_at, dateFmt)}</p>
          <p>Last Login: {u.auth_last_sign_in_at ? formatDateTime(u.auth_last_sign_in_at, dateFmt) : 'Never'}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (u) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => openUserLogs(u)}
            aria-label={`View logs for ${u.full_name}`}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setResetTarget(u);
              setNewPassword('');
            }}
            aria-label={`Reset password for ${u.full_name}`}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => openEdit(u)}
            aria-label={`Edit ${u.full_name}`}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
          >
            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {u.id !== user?.id && (
            <>
              <button
                type="button"
                onClick={() => toggleActive(u)}
                aria-label={u.is_active ? `Deactivate ${u.full_name}` : `Activate ${u.full_name}`}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              >
                {u.is_active ? <UserX className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" /> : <UserCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(u)}
                aria-label={`Delete ${u.full_name}`}
                className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">User Management</h1>
          <p className="text-sm text-slate-500">
            Create staff accounts, assign RBAC roles, reset passwords, and manage account access securely via Edge Functions.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Staff User
        </button>
      </div>

      <DataTable caption="Staff Accounts" columns={columns} data={users} rowKey={(u) => u.id} loading={loading} />

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? `Edit User: ${editing.full_name}` : 'Create Staff Account'}>
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Full Name" required>
            {(props) => (
              <input {...props} required value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputBaseClass} />
            )}
          </FormField>

          {!editing && (
            <FormField label="Email Address" required>
              {(props) => (
                <input {...props} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Phone Number">
              {(props) => (
                <input {...props} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
            <FormField label="Role" required>
              {(props) => (
                <select
                  {...props}
                  value={assignedRole}
                  onChange={(e) => setAssignedRole(e.target.value as AppRole)}
                  disabled={editing?.id === user?.id}
                  className={inputBaseClass}
                >
                  {assignableRoles.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          </div>

          {!editing && (
            <FormField label="Initial Password" required hint="Minimum 8 characters.">
              {(props) => (
                <input {...props} type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputBaseClass} />
              )}
            </FormField>
          )}

          {editing && editing.id !== user?.id && (
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
              <span>Account active (can sign in)</span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Password Reset Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password — ${resetTarget?.full_name || ''}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <FormField label="New Password" required hint="Minimum 8 characters.">
            {(props) => (
              <input
                {...props}
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={inputBaseClass}
              />
            )}
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetTarget(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={resetting} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
              {resetting ? 'Updating...' : 'Reset Password'}
            </button>
          </div>
        </form>
      </Modal>

      {/* User Activity Logs Modal */}
      <Modal
        open={Boolean(logsUser)}
        onClose={() => setLogsUser(null)}
        title={`Activity Logs: ${logsUser?.full_name || ''}`}
        maxWidthClass="max-w-3xl"
      >
        {loadingLogs ? (
          <p className="text-sm text-slate-500">Loading activity logs...</p>
        ) : userLogs.length === 0 ? (
          <p className="text-sm text-slate-500">No activity logs recorded for this user yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs">
              <thead className="bg-slate-50">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left">Time</th>
                  <th scope="col" className="px-3 py-2 text-left">Action</th>
                  <th scope="col" className="px-3 py-2 text-left">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {userLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(l.created_at, dateFmt)}</td>
                    <td className="px-3 py-2 font-semibold">{l.action}</td>
                    <td className="px-3 py-2">{l.entity_label || l.entity_type}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteUser}
        loading={deleting}
        title="Delete User Account"
        message={`Permanently delete user "${deleteTarget?.full_name}" (${deleteTarget?.email})?`}
        confirmLabel="Delete User"
      />
    </div>
  );
}
