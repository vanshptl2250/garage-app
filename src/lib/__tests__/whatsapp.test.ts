import { describe, expect, it } from 'vitest';
import { buildWhatsAppBillSummary, buildWhatsAppShareUrl } from '@/lib/whatsapp';
import { normalizeWhatsAppDigits } from '@/lib/formatters';
import type { Invoice } from '@/types/database';

describe('WhatsApp bill sharing helpers', () => {
  it('normalizes 10-digit Indian mobile numbers to +91 format', () => {
    expect(normalizeWhatsAppDigits('98765 43210')).toBe('919876543210');
    expect(normalizeWhatsAppDigits('09876543210')).toBe('919876543210');
    expect(normalizeWhatsAppDigits('+91-9876543210')).toBe('919876543210');
  });

  it('includes all required summary details and builds encoded click-to-chat URL', () => {
    const mockInvoice = {
      id: 'inv-1',
      invoice_number: 'INV-1001',
      invoice_date: '2026-11-30T10:00:00Z',
      status: 'Partially Paid',
      parts_subtotal: 650,
      labour_subtotal: 450,
      additional_charges: 50,
      discount_amount: 50,
      tax_amount: 189.39,
      grand_total: 1289.39,
      amount_paid: 1000,
      balance_due: 289.39,
      snapshot_garage: { garage_name: 'Apex Two-Wheeler Garage', currency: 'INR' },
      snapshot_customer: { full_name: 'Rahul Sharma', mobile_number: '9876543210', whatsapp_number: '9876543210' },
      snapshot_vehicle: { brand: 'Honda', model: 'Activa 6G', registration_number: 'MH12AB1234' },
    } as unknown as Invoice;

    const summary = buildWhatsAppBillSummary({ invoice: mockInvoice });
    expect(summary).toContain('Rahul Sharma');
    expect(summary).toContain('MH12AB1234');
    expect(summary).toContain('INV-1001');
    expect(summary).toContain('Spare Parts Total:');
    expect(summary).toContain('Labour Charges:');
    expect(summary).toContain('Grand Total:');
    expect(summary).toContain('Remaining Balance:');

    const url = buildWhatsAppShareUrl('9876543210', summary);
    expect(url.startsWith('https://wa.me/919876543210?text=')).toBe(true);
    expect(decodeURIComponent(url.split('?text=')[1])).toContain('INV-1001');
  });
});
