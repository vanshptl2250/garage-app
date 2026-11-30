import type { AppRole } from '@/types/database';

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  manager: 'Manager',
  mechanic: 'Mechanic',
  billing_staff: 'Billing Staff',
};

export const ALL_ROLES: AppRole[] = ['super_admin', 'admin', 'manager', 'mechanic', 'billing_staff'];

export function isAdminRole(role: AppRole | null | undefined): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function isSuperAdminRole(role: AppRole | null | undefined): boolean {
  return role === 'super_admin';
}

export function canManageInventory(role: AppRole | null | undefined): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'manager';
}

export function canManageBilling(role: AppRole | null | undefined): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'manager' || role === 'billing_staff';
}

export function canCancelInvoice(role: AppRole | null | undefined): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'manager' || role === 'billing_staff';
}

export function canDeleteOperationalRecord(role: AppRole | null | undefined): boolean {
  return role === 'super_admin' || role === 'admin';
}
