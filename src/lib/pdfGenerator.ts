import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDate } from '@/lib/formatters';
import { formatRtoPlate } from '@/lib/rto';
import type { GarageSettings, Invoice, InvoiceItem } from '@/types/database';

function formatPdfMoney(value: number | string | null | undefined, currency = 'INR'): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `${currency === 'INR' ? 'Rs.' : currency} ${formatted}`;
}

export function buildInvoicePdf(
  invoice: Invoice,
  items: InvoiceItem[],
  settings?: GarageSettings | null,
  format: 'a4' | 'thermal' = 'a4',
): jsPDF {
  const garageName = invoice.snapshot_garage?.garage_name || settings?.garage_name || 'Two-Wheeler Garage Pro';
  const garageAddress = invoice.snapshot_garage?.address || settings?.address || '';
  const garagePhone = invoice.snapshot_garage?.contact_number || settings?.contact_number || '';
  const garageGstin = invoice.snapshot_garage?.gstin || settings?.gstin || '';
  const footerNote = invoice.snapshot_garage?.invoice_footer || settings?.invoice_footer || '';
  const currency = invoice.snapshot_garage?.currency || settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  const customerName = invoice.snapshot_customer?.full_name || invoice.customer?.full_name || 'Customer';
  const customerPhone = invoice.snapshot_customer?.mobile_number || invoice.customer?.mobile_number || '';
  const customerCity = [invoice.snapshot_customer?.address || invoice.customer?.address, invoice.snapshot_customer?.city || invoice.customer?.city]
    .filter(Boolean)
    .join(', ');

  const vehicleName = [
    invoice.snapshot_vehicle?.brand || invoice.vehicle?.brand,
    invoice.snapshot_vehicle?.model || invoice.vehicle?.model,
  ]
    .filter(Boolean)
    .join(' ');
  const rawRegNo = invoice.snapshot_vehicle?.registration_number || invoice.vehicle?.registration_number || '';
  const regNo = rawRegNo ? formatRtoPlate(rawRegNo) : '';

  if (format === 'thermal') {
    const estimatedHeight = Math.max(150, 105 + items.length * 10);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, estimatedHeight] });
    let y = 8;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(garageName, 40, y, { align: 'center' });
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    if (garageAddress) {
      const addrLines = doc.splitTextToSize(garageAddress, 70);
      doc.text(addrLines, 40, y, { align: 'center' });
      y += addrLines.length * 3.2;
    }
    if (garagePhone) {
      doc.text(`Ph: ${garagePhone}`, 40, y, { align: 'center' });
      y += 3.5;
    }
    if (garageGstin) {
      doc.text(`GSTIN: ${garageGstin}`, 40, y, { align: 'center' });
      y += 3.5;
    }

    doc.line(4, y, 76, y);
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.text(`INV: ${invoice.invoice_number}`, 4, y);
    doc.setFont('helvetica', 'normal');
    doc.text(formatDate(invoice.invoice_date, dateFmt), 76, y, { align: 'right' });
    y += 4;
    doc.text(`Cust: ${customerName} (${customerPhone})`, 4, y);
    y += 3.8;
    doc.text(`Veh: ${regNo} ${vehicleName}`, 4, y);
    y += 4;
    doc.line(4, y, 76, y);
    y += 4;

    doc.setFont('helvetica', 'bold');
    doc.text('Item', 4, y);
    doc.text('Qty', 46, y, { align: 'right' });
    doc.text('Total', 76, y, { align: 'right' });
    y += 3;
    doc.line(4, y, 76, y);
    y += 3.5;

    doc.setFont('helvetica', 'normal');
    for (const item of items) {
      const nameLines = doc.splitTextToSize(item.item_name, 38);
      doc.text(nameLines, 4, y);
      doc.text(String(item.quantity), 46, y, { align: 'right' });
      doc.text(formatPdfMoney(item.line_total, currency), 76, y, { align: 'right' });
      y += nameLines.length * 3.5 + 1;
    }

    doc.line(4, y, 76, y);
    y += 4;

    const addRow = (label: string, val: string, bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.text(label, 4, y);
      doc.text(val, 76, y, { align: 'right' });
      y += 4;
    };

    addRow('Subtotal', formatPdfMoney(invoice.subtotal, currency));
    if (Number(invoice.discount_amount) > 0) {
      addRow('Discount', `-${formatPdfMoney(invoice.discount_amount, currency)}`);
    }
    if (Number(invoice.tax_amount) > 0) {
      addRow('GST Tax', formatPdfMoney(invoice.tax_amount, currency));
    }
    addRow('GRAND TOTAL', formatPdfMoney(invoice.grand_total, currency), true);
    addRow('Paid', formatPdfMoney(invoice.amount_paid, currency));
    addRow('Balance Due', formatPdfMoney(invoice.balance_due, currency), true);

    y += 2;
    doc.line(4, y, 76, y);
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    if (footerNote) {
      doc.text(doc.splitTextToSize(footerNote, 72), 40, y, { align: 'center' });
    }
    return doc;
  }

  // A4 Invoice PDF
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Navy Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(garageName, 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (garageAddress) doc.text(garageAddress, 14, 21);
  const contactLine = [garagePhone ? `Phone: ${garagePhone}` : '', garageGstin ? `GSTIN: ${garageGstin}` : '']
    .filter(Boolean)
    .join('  |  ');
  if (contactLine) doc.text(contactLine, 14, 27);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('TAX INVOICE', 196, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(`No: ${invoice.invoice_number}`, 196, 21, { align: 'right' });
  doc.text(`Date: ${formatDate(invoice.invoice_date, dateFmt)}`, 196, 26, { align: 'right' });
  doc.text(`Status: ${invoice.status}`, 196, 31, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  let y = 44;

  // Customer & Vehicle Boxes
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('BILL TO', 14, y);
  doc.text('VEHICLE DETAILS', 112, y);
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(customerName, 14, y);
  doc.text(`${vehicleName || 'Two-Wheeler'} (${invoice.snapshot_vehicle?.vehicle_type || invoice.vehicle?.vehicle_type || ''})`, 112, y);
  y += 5;
  doc.text(`Mobile: ${customerPhone}`, 14, y);
  doc.text(`Reg No: ${regNo}`, 112, y);
  y += 5;
  if (customerCity) {
    doc.text(doc.splitTextToSize(customerCity, 85), 14, y);
  }
  const jobCard = invoice.repair_job?.job_card_number;
  if (jobCard) {
    doc.text(`Job Card: ${jobCard}`, 112, y);
  }
  y += 10;

  const partItems = items.filter((i) => i.item_type === 'part');
  const labourItems = items.filter((i) => i.item_type !== 'part');

  if (partItems.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Spare Parts', 14, y);
    y += 2;

    autoTable(doc, {
      startY: y,
      head: [['Part Name', 'Part No / SKU', 'Qty', 'Rate', 'GST %', 'Tax', 'Total']],
      body: partItems.map((i) => [
        i.item_name,
        i.part_number || i.sku || '-',
        String(i.quantity),
        formatPdfMoney(i.unit_price, currency),
        `${i.gst_percentage}%`,
        formatPdfMoney(i.tax_amount, currency),
        formatPdfMoney(i.line_total, currency),
      ]),
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      headStyles: { fillColor: [30, 41, 59] },
      columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
      margin: { left: 14, right: 14 },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 7;
  }

  if (labourItems.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Labour Services & Additional Charges', 14, y);
    y += 2;

    autoTable(doc, {
      startY: y,
      head: [['Service / Description', 'Type', 'Qty', 'Charge', 'GST %', 'Tax', 'Total']],
      body: labourItems.map((i) => [
        i.item_name,
        i.item_type === 'labour' ? 'Labour' : 'Additional',
        String(i.quantity),
        formatPdfMoney(i.unit_price, currency),
        `${i.gst_percentage}%`,
        formatPdfMoney(i.tax_amount, currency),
        formatPdfMoney(i.line_total, currency),
      ]),
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      headStyles: { fillColor: [37, 99, 235] },
      columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
      margin: { left: 14, right: 14 },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 8;
  }

  // Totals Summary Box
  const summaryRows: Array<[string, string]> = [
    ['Spare Parts Total', formatPdfMoney(invoice.parts_subtotal, currency)],
    ['Labour Charges', formatPdfMoney(invoice.labour_subtotal, currency)],
  ];
  if (Number(invoice.additional_charges) > 0) {
    summaryRows.push(['Additional Charges', formatPdfMoney(invoice.additional_charges, currency)]);
  }
  summaryRows.push(['Subtotal', formatPdfMoney(invoice.subtotal, currency)]);
  if (Number(invoice.discount_amount) > 0) {
    summaryRows.push(['Discount', `-${formatPdfMoney(invoice.discount_amount, currency)}`]);
  }
  if (Number(invoice.tax_amount) > 0) {
    summaryRows.push([`CGST`, formatPdfMoney(invoice.cgst_amount, currency)]);
    summaryRows.push([`SGST`, formatPdfMoney(invoice.sgst_amount, currency)]);
    summaryRows.push([`Total GST (${invoice.tax_mode})`, formatPdfMoney(invoice.tax_amount, currency)]);
  }
  summaryRows.push(['GRAND TOTAL', formatPdfMoney(invoice.grand_total, currency)]);
  summaryRows.push(['Amount Paid', formatPdfMoney(invoice.amount_paid, currency)]);
  summaryRows.push(['Remaining Balance', formatPdfMoney(invoice.balance_due, currency)]);

  autoTable(doc, {
    startY: y,
    body: summaryRows,
    theme: 'plain',
    styles: { fontSize: 9, cellPadding: 1.8 },
    columnStyles: { 0: { fontStyle: 'bold', halign: 'left' }, 1: { halign: 'right' } },
    margin: { left: 115, right: 14 },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 8;

  if (invoice.terms_and_conditions) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Terms & Conditions:', 14, finalY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(doc.splitTextToSize(invoice.terms_and_conditions, 182), 14, finalY + 4.5);
  }

  if (footerNote) {
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(footerNote, 105, 285, { align: 'center' });
  }

  return doc;
}

export function downloadInvoicePdf(
  invoice: Invoice,
  items: InvoiceItem[],
  settings?: GarageSettings | null,
  format: 'a4' | 'thermal' = 'a4',
): void {
  const doc = buildInvoicePdf(invoice, items, settings, format);
  doc.save(`${invoice.invoice_number}-${format}.pdf`);
}

export function exportReportPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  filename: string,
): void {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(title, 14, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(subtitle, 14, 21);

  autoTable(doc, {
    startY: 26,
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c ?? ''))),
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 23, 42] },
    margin: { left: 14, right: 14 },
  });

  doc.save(`${filename}.pdf`);
}
