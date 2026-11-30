import { describe, expect, it } from 'vitest';
import {
  canCancelInvoice,
  canDeleteOperationalRecord,
  canManageBilling,
  canManageInventory,
  canManageStaff,
  isAdminRole,
  isGarageOwnerOrManager,
  isGarageStaff,
  isPlatformAdmin,
  isStaffOrAdminRole,
  isSuperAdminRole,
} from '@/lib/permissions';

describe('Role-based permission guards', () => {
  it('grants platform admin privileges only to super_admin and admin', () => {
    expect(isSuperAdminRole('super_admin')).toBe(true);
    expect(isSuperAdminRole('admin')).toBe(false);
    expect(isAdminRole('super_admin')).toBe(true);
    expect(isAdminRole('admin')).toBe(true);
    expect(isAdminRole('garage_owner')).toBe(false);
    expect(isAdminRole('manager')).toBe(false);
    expect(isAdminRole('mechanic')).toBe(false);
    expect(isAdminRole('billing_staff')).toBe(false);
    expect(isPlatformAdmin('super_admin')).toBe(true);
    expect(isPlatformAdmin('admin')).toBe(true);
    expect(isPlatformAdmin('garage_owner')).toBe(false);
  });

  it('identifies garage staff roles correctly', () => {
    expect(isGarageStaff('garage_owner')).toBe(true);
    expect(isGarageStaff('manager')).toBe(true);
    expect(isGarageStaff('mechanic')).toBe(true);
    expect(isGarageStaff('billing_staff')).toBe(true);
    expect(isGarageStaff('super_admin')).toBe(false);
    expect(isGarageStaff('admin')).toBe(false);
  });

  it('identifies garage owner and manager correctly', () => {
    expect(isGarageOwnerOrManager('garage_owner')).toBe(true);
    expect(isGarageOwnerOrManager('manager')).toBe(true);
    expect(isGarageOwnerOrManager('mechanic')).toBe(false);
    expect(isGarageOwnerOrManager('billing_staff')).toBe(false);
  });

  it('scopes inventory, billing, and destructive actions properly across all roles', () => {
    expect(canManageInventory('garage_owner')).toBe(true);
    expect(canManageInventory('manager')).toBe(true);
    expect(canManageInventory('billing_staff')).toBe(false);
    expect(canManageInventory('mechanic')).toBe(false);

    expect(canManageBilling('garage_owner')).toBe(true);
    expect(canManageBilling('billing_staff')).toBe(true);
    expect(canManageBilling('mechanic')).toBe(false);

    expect(canCancelInvoice('garage_owner')).toBe(true);
    expect(canCancelInvoice('billing_staff')).toBe(true);
    expect(canCancelInvoice('mechanic')).toBe(false);

    expect(canDeleteOperationalRecord('garage_owner')).toBe(true);
    expect(canDeleteOperationalRecord('manager')).toBe(false);
    expect(canDeleteOperationalRecord('mechanic')).toBe(false);

    expect(canManageStaff('garage_owner')).toBe(true);
    expect(canManageStaff('manager')).toBe(true);
    expect(canManageStaff('mechanic')).toBe(false);
    expect(canManageStaff('billing_staff')).toBe(false);
  });

  it('isStaffOrAdminRole returns true for all roles', () => {
    expect(isStaffOrAdminRole('super_admin')).toBe(true);
    expect(isStaffOrAdminRole('admin')).toBe(true);
    expect(isStaffOrAdminRole('garage_owner')).toBe(true);
    expect(isStaffOrAdminRole('manager')).toBe(true);
    expect(isStaffOrAdminRole('mechanic')).toBe(true);
    expect(isStaffOrAdminRole('billing_staff')).toBe(true);
    expect(isStaffOrAdminRole(null)).toBe(false);
    expect(isStaffOrAdminRole(undefined)).toBe(false);
  });
});
