import { describe, expect, it } from 'vitest';
import {
  canCancelInvoice,
  canDeleteOperationalRecord,
  canManageBilling,
  canManageInventory,
  isAdminRole,
  isSuperAdminRole,
} from '@/lib/permissions';

describe('Role-based permission guards', () => {
  it('grants admin privileges only to super_admin and admin', () => {
    expect(isSuperAdminRole('super_admin')).toBe(true);
    expect(isSuperAdminRole('admin')).toBe(false);
    expect(isAdminRole('super_admin')).toBe(true);
    expect(isAdminRole('admin')).toBe(true);
    expect(isAdminRole('manager')).toBe(false);
    expect(isAdminRole('mechanic')).toBe(false);
    expect(isAdminRole('billing_staff')).toBe(false);
  });

  it('scopes inventory, billing, and destructive actions properly', () => {
    expect(canManageInventory('manager')).toBe(true);
    expect(canManageInventory('billing_staff')).toBe(false);
    expect(canManageBilling('billing_staff')).toBe(true);
    expect(canManageBilling('mechanic')).toBe(false);
    expect(canCancelInvoice('billing_staff')).toBe(true);
    expect(canDeleteOperationalRecord('manager')).toBe(false);
    expect(canDeleteOperationalRecord('admin')).toBe(true);
  });
});
