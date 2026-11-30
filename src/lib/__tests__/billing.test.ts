import { describe, expect, it } from 'vitest';
import { calculateInvoiceTotals } from '@/lib/billing';

describe('calculateInvoiceTotals', () => {
  it('computes the prompt example with exclusive 18% GST and fixed discount', () => {
    // Example from Section 11:
    // Engine Oil ₹350, Brake Shoe ₹180, Spark Plug ₹120 => ₹650 parts
    // General Servicing ₹300, Brake Repair ₹150 => ₹450 labour
    // Additional Washing ₹50 => Subtotal ₹1,150; Discount ₹50 => Taxable ₹1,100
    const res = calculateInvoiceTotals(
      [
        { itemType: 'part', quantity: 1, unitPrice: 350, gstPercentage: 18 },
        { itemType: 'part', quantity: 1, unitPrice: 180, gstPercentage: 18 },
        { itemType: 'part', quantity: 1, unitPrice: 120, gstPercentage: 18 },
        { itemType: 'labour', quantity: 1, unitPrice: 300, gstPercentage: 18 },
        { itemType: 'labour', quantity: 1, unitPrice: 150, gstPercentage: 18 },
        { itemType: 'additional', quantity: 1, unitPrice: 50, gstPercentage: 0 },
      ],
      'fixed',
      50,
      'exclusive',
    );

    expect(res.partsSubtotal).toBe(650);
    expect(res.labourSubtotal).toBe(450);
    expect(res.additionalCharges).toBe(50);
    expect(res.subtotal).toBe(1150);
    expect(res.discountAmount).toBe(50);
    expect(res.taxableAmount).toBe(1100);
    expect(res.taxAmount).toBeGreaterThan(0);
    expect(res.cgstAmount + res.sgstAmount).toBeCloseTo(res.taxAmount, 2);
    expect(res.grandTotal).toBeCloseTo(res.taxableAmount + res.taxAmount, 2);
  });

  it('computes inclusive GST without increasing grand total above discounted subtotal', () => {
    const res = calculateInvoiceTotals(
      [{ itemType: 'part', quantity: 2, unitPrice: 590, gstPercentage: 18 }],
      'percentage',
      10,
      'inclusive',
    );

    expect(res.subtotal).toBe(1180);
    expect(res.discountAmount).toBe(118);
    expect(res.grandTotal).toBe(1062);
    expect(res.taxableAmount).toBe(900);
    expect(res.taxAmount).toBe(162);
    expect(res.cgstAmount).toBe(81);
    expect(res.sgstAmount).toBe(81);
  });

  it('computes zero tax when taxMode is none', () => {
    const res = calculateInvoiceTotals(
      [
        { itemType: 'part', quantity: 1, unitPrice: 400, gstPercentage: 18 },
        { itemType: 'labour', quantity: 1, unitPrice: 200, gstPercentage: 18 },
      ],
      'fixed',
      100,
      'none',
    );

    expect(res.subtotal).toBe(600);
    expect(res.discountAmount).toBe(100);
    expect(res.taxAmount).toBe(0);
    expect(res.grandTotal).toBe(500);
  });
});
