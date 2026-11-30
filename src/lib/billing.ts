import type { DiscountType, TaxMode } from '@/types/database';

export interface BillableLineInput {
  itemType: 'part' | 'labour' | 'additional';
  quantity: number;
  unitPrice: number;
  gstPercentage: number;
}

export interface CalculatedLineResult extends BillableLineInput {
  grossAmount: number;
  discountedAmount: number;
  taxableAmount: number;
  taxAmount: number;
  lineTotal: number;
}

export interface InvoiceCalculationResult {
  partsSubtotal: number;
  labourSubtotal: number;
  additionalCharges: number;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  taxAmount: number;
  grandTotal: number;
  lines: CalculatedLineResult[];
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Computes invoice & job totals identically to PostgreSQL `recalculate_invoice_totals`.
 * Supports tax-exclusive, tax-inclusive, and tax-free modes with proportional discount distribution.
 */
export function calculateInvoiceTotals(
  items: BillableLineInput[],
  discountType: DiscountType,
  discountValue: number,
  taxMode: TaxMode,
): InvoiceCalculationResult {
  let partsSubtotal = 0;
  let labourSubtotal = 0;
  let additionalCharges = 0;

  for (const item of items) {
    const gross = round2(Math.max(item.quantity, 0) * Math.max(item.unitPrice, 0));
    if (item.itemType === 'part') partsSubtotal += gross;
    else if (item.itemType === 'labour') labourSubtotal += gross;
    else additionalCharges += gross;
  }

  partsSubtotal = round2(partsSubtotal);
  labourSubtotal = round2(labourSubtotal);
  additionalCharges = round2(additionalCharges);

  const subtotal = round2(partsSubtotal + labourSubtotal + additionalCharges);
  const safeDiscountVal = Math.max(discountValue || 0, 0);

  const discountAmount =
    discountType === 'percentage'
      ? round2((subtotal * Math.min(safeDiscountVal, 100)) / 100)
      : round2(Math.min(safeDiscountVal, subtotal));

  const factor = subtotal > 0 ? (subtotal - discountAmount) / subtotal : 0;

  let taxableAmount = 0;
  let taxAmount = 0;
  let grandTotal = 0;

  const lines: CalculatedLineResult[] = items.map((item) => {
    const grossAmount = round2(Math.max(item.quantity, 0) * Math.max(item.unitPrice, 0));
    const discountedAmount = round2(grossAmount * factor);
    const gst = Math.min(Math.max(item.gstPercentage || 0, 0), 100);

    let itemTaxable = discountedAmount;
    let itemTax = 0;
    let lineTotal = discountedAmount;

    if (taxMode === 'none' || gst === 0) {
      itemTaxable = discountedAmount;
      itemTax = 0;
      lineTotal = discountedAmount;
    } else if (taxMode === 'inclusive') {
      itemTaxable = round2(discountedAmount / (1 + gst / 100));
      itemTax = round2(discountedAmount - itemTaxable);
      lineTotal = discountedAmount;
    } else {
      itemTaxable = discountedAmount;
      itemTax = round2(discountedAmount * (gst / 100));
      lineTotal = round2(itemTaxable + itemTax);
    }

    taxableAmount += itemTaxable;
    taxAmount += itemTax;
    grandTotal += lineTotal;

    return {
      ...item,
      grossAmount,
      discountedAmount,
      taxableAmount: itemTaxable,
      taxAmount: itemTax,
      lineTotal,
    };
  });

  taxableAmount = round2(taxableAmount);
  taxAmount = round2(taxAmount);
  grandTotal = round2(grandTotal);
  const cgstAmount = round2(taxAmount / 2);
  const sgstAmount = round2(taxAmount - cgstAmount);

  return {
    partsSubtotal,
    labourSubtotal,
    additionalCharges,
    subtotal,
    discountAmount,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    taxAmount,
    grandTotal,
    lines,
  };
}
