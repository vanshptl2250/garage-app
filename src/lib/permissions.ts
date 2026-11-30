import type { AppRole } from '@/types/database';

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin:   'Super Admin',
  admin:         'Platform Admin',
  garage_owner:  'Garage Owner',
  manager:       'Manager',
  mechanic:      'Mechanic',
  billing_staff: 'Billing Staff',
};

/** All garage-level roles */
export const GARAGE_ROLES: AppRole[] = ['garage_owner', 'manager', 'mechanic', 'billing_staff'];

/** All platform-level roles */
export const PLATFORM_ROLES: AppRole[] = ['super_admin', 'admin'];

/** All roles */
export const ALL_ROLES: AppRole[] = [...PLATFORM_ROLES, ...GARAGE_ROLES];

/** STAFF_ROLES kept for backwards compatibility — same as garage roles */
export const STAFF_ROLES: AppRole[] = GARAGE_ROLES;

// ─── Platform admin checks ────────────────────────────────────

export function isPlatformAdmin(role: AppRole | null | undefined): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function isSuperAdminRole(role: AppRole | null | undefined): boolean {
  return role === 'super_admin';
}

/** Alias for isPlatformAdmin — backwards compat */
export function isAdminRole(role: AppRole | null | undefined): boolean {
  return isPlatformAdmin(role);
}

// ─── Garage staff checks ─────────────────────────────────────

export function isGarageStaff(role: AppRole | null | undefined): boolean {
  return (
    role === 'garage_owner' ||
    role === 'manager' ||
    role === 'mechanic' ||
    role === 'billing_staff'
  );
}

export function isGarageOwnerOrManager(role: AppRole | null | undefined): boolean {
  return role === 'garage_owner' || role === 'manager';
}

/** Alias kept for backwards compatibility */
export function isStaffOrAdminRole(role: AppRole | null | undefined): boolean {
  return isGarageStaff(role) || isPlatformAdmin(role);
}

// ─── Capability checks ───────────────────────────────────────

export function canManageInventory(role: AppRole | null | undefined): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'garage_owner' || role === 'manager';
}

export function canManageBilling(role: AppRole | null | undefined): boolean {
  return (
    role === 'super_admin' ||
    role === 'admin' ||
    role === 'garage_owner' ||
    role === 'manager' ||
    role === 'billing_staff'
  );
}

export function canCancelInvoice(role: AppRole | null | undefined): boolean {
  return (
    role === 'super_admin' ||
    role === 'admin' ||
    role === 'garage_owner' ||
    role === 'manager' ||
    role === 'billing_staff'
  );
}

export function canDeleteOperationalRecord(role: AppRole | null | undefined): boolean {
  return role === 'super_admin' || role === 'admin' || role === 'garage_owner';
}

export function canManageStaff(role: AppRole | null | undefined): boolean {
  return role === 'garage_owner' || role === 'manager';
}
