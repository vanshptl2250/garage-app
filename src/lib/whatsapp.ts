import { formatCurrency, formatDate, normalizeWhatsAppDigits } from '@/lib/formatters';
import type { GarageSettings, Invoice } from '@/types/database';

export interface WhatsAppShareOptions {
  invoice: Invoice;
  settings?: GarageSettings | null;
  pdfLink?: string | null;
}

export function buildWhatsAppBillSummary({ invoice, settings, pdfLink }: WhatsAppShareOptions): string {
  const garageName = invoice.snapshot_garage?.garage_name || settings?.garage_name || 'Two-Wheeler Garage Pro';
  const garagePhone = invoice.snapshot_garage?.contact_number || settings?.contact_number || '';
  const customerName = invoice.snapshot_customer?.full_name || invoice.customer?.full_name || 'Valued Customer';
  const regNo =
    invoice.snapshot_vehicle?.registration_number || invoice.vehicle?.registration_number || 'N/A';
  const vehicleName = [
    invoice.snapshot_vehicle?.brand || invoice.vehicle?.brand,
    invoice.snapshot_vehicle?.model || invoice.vehicle?.model,
  ]
    .filter(Boolean)
    .join(' ');
  const currency = invoice.snapshot_garage?.currency || settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  const lines: string[] = [
    `*${garageName}*`,
    `Service Invoice Summary`,
    `------------------------`,
    `Customer: ${customerName}`,
    `Vehicle: ${vehicleName ? `${vehicleName} (${regNo})` : regNo}`,
    `Invoice No: *${invoice.invoice_number}*`,
    `Date: ${formatDate(invoice.invoice_date, dateFmt)}`,
    `Status: ${invoice.status}`,
    `------------------------`,
    `Spare Parts Total: ${formatCurrency(invoice.parts_subtotal, currency)}`,
    `Labour Charges: ${formatCurrency(invoice.labour_subtotal, currency)}`,
  ];

  if (Number(invoice.additional_charges) > 0) {
    lines.push(`Additional Charges: ${formatCurrency(invoice.additional_charges, currency)}`);
  }
  if (Number(invoice.discount_amount) > 0) {
    lines.push(`Discount: -${formatCurrency(invoice.discount_amount, currency)}`);
  }
  if (Number(invoice.tax_amount) > 0) {
    lines.push(`GST Tax: ${formatCurrency(invoice.tax_amount, currency)}`);
  }

  lines.push(
    `------------------------`,
    `*Grand Total: ${formatCurrency(invoice.grand_total, currency)}*`,
    `Amount Paid: ${formatCurrency(invoice.amount_paid, currency)}`,
    `*Remaining Balance: ${formatCurrency(invoice.balance_due, currency)}*`,
  );

  if (pdfLink) {
    lines.push('', `Invoice PDF Link (expires in 7 days):`, pdfLink);
  }

  if (garagePhone) {
    lines.push('', `For support, call ${garagePhone}.`);
  }

  lines.push('', `Thank you for choosing ${garageName}!`);
  return lines.join('\n');
}

export function buildWhatsAppShareUrl(phone: string | null | undefined, message: string): string {
  const digits = normalizeWhatsAppDigits(phone);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
