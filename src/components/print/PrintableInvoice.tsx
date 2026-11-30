import { formatCurrency, formatDate } from '@/lib/formatters';
import { RtoPlateBadge } from '@/components/ui/RtoNumberPlateInput';
import type { GarageSettings, Invoice, InvoiceItem } from '@/types/database';

interface PrintableInvoiceProps {
  invoice: Invoice;
  items: InvoiceItem[];
  settings?: GarageSettings | null;
  format: 'a4' | 'thermal';
}

export function PrintableInvoice({ invoice, items, settings, format }: PrintableInvoiceProps) {
  const garageName = invoice.snapshot_garage?.garage_name || settings?.garage_name || 'Two-Wheeler Garage Pro';
  const garageAddress = invoice.snapshot_garage?.address || settings?.address;
  const garagePhone = invoice.snapshot_garage?.contact_number || settings?.contact_number;
  const garageGstin = invoice.snapshot_garage?.gstin || settings?.gstin;
  const logoUrl = invoice.snapshot_garage?.logo_url || settings?.logo_url;
  const footer = invoice.snapshot_garage?.invoice_footer || settings?.invoice_footer;
  const currency = invoice.snapshot_garage?.currency || settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  const custName = invoice.snapshot_customer?.full_name || invoice.customer?.full_name || 'Customer';
  const custPhone = invoice.snapshot_customer?.mobile_number || invoice.customer?.mobile_number || '';
  const custAddr = [
    invoice.snapshot_customer?.address || invoice.customer?.address,
    invoice.snapshot_customer?.city || invoice.customer?.city,
  ]
    .filter(Boolean)
    .join(', ');

  const vehName = [
    invoice.snapshot_vehicle?.brand || invoice.vehicle?.brand,
    invoice.snapshot_vehicle?.model || invoice.vehicle?.model,
  ]
    .filter(Boolean)
    .join(' ');
  const regNo = invoice.snapshot_vehicle?.registration_number || invoice.vehicle?.registration_number || '';

  const partItems = items.filter((i) => i.item_type === 'part');
  const labourItems = items.filter((i) => i.item_type !== 'part');

  if (format === 'thermal') {
    return (
      <div className="print-sheet-thermal mx-auto w-[80mm] rounded-lg border border-slate-200 bg-white p-4 font-mono text-xs text-slate-900">
        <div className="text-center border-b border-dashed border-slate-400 pb-2">
          <p className="text-sm font-bold uppercase">{garageName}</p>
          {garageAddress && <p className="text-[10px]">{garageAddress}</p>}
          {garagePhone && <p className="text-[10px]">Ph: {garagePhone}</p>}
          {garageGstin && <p className="text-[10px]">GSTIN: {garageGstin}</p>}
        </div>

        <div className="py-2 border-b border-dashed border-slate-400 space-y-0.5 text-[11px]">
          <div className="flex justify-between">
            <span className="font-bold">{invoice.invoice_number}</span>
            <span>{formatDate(invoice.invoice_date, dateFmt)}</span>
          </div>
          <p>Cust: {custName}</p>
          {custPhone && <p>Ph: {custPhone}</p>}
          <p>
            Veh: {regNo} ({vehName})
          </p>
        </div>

        <table className="w-full text-[11px] my-2">
          <thead>
            <tr className="border-b border-slate-400">
              <th scope="col" className="text-left py-1">Item</th>
              <th scope="col" className="text-right py-1">Qty</th>
              <th scope="col" className="text-right py-1">Amt</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="border-b border-dotted border-slate-200">
                <td className="py-1 pr-1">{item.item_name}</td>
                <td className="py-1 text-right">{item.quantity}</td>
                <td className="py-1 text-right">{formatCurrency(item.line_total, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="border-t border-dashed border-slate-400 pt-2 space-y-1 text-[11px]">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatCurrency(invoice.subtotal, currency)}</span>
          </div>
          {Number(invoice.discount_amount) > 0 && (
            <div className="flex justify-between">
              <span>Discount</span>
              <span>-{formatCurrency(invoice.discount_amount, currency)}</span>
            </div>
          )}
          {Number(invoice.tax_amount) > 0 && (
            <div className="flex justify-between">
              <span>GST</span>
              <span>{formatCurrency(invoice.tax_amount, currency)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-xs border-t border-slate-400 pt-1">
            <span>GRAND TOTAL</span>
            <span>{formatCurrency(invoice.grand_total, currency)}</span>
          </div>
          <div className="flex justify-between">
            <span>Paid</span>
            <span>{formatCurrency(invoice.amount_paid, currency)}</span>
          </div>
          <div className="flex justify-between font-bold">
            <span>Balance</span>
            <span>{formatCurrency(invoice.balance_due, currency)}</span>
          </div>
        </div>

        {footer && (
          <p className="mt-3 border-t border-dashed border-slate-400 pt-2 text-center text-[10px]">{footer}</p>
        )}
      </div>
    );
  }

  return (
    <div className="print-sheet-a4 mx-auto max-w-4xl rounded-xl border border-slate-200 bg-white p-6 sm:p-8 text-slate-900 shadow-xs">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b-2 border-slate-900 pb-5 sm:flex-row sm:items-start">
        <div className="flex items-start gap-4">
          {logoUrl && (
            <img src={logoUrl} alt={garageName} className="h-14 w-14 rounded-lg object-cover border border-slate-200" />
          )}
          <div>
            <h2 className="text-xl font-bold text-slate-900">{garageName}</h2>
            {garageAddress && <p className="mt-0.5 text-xs text-slate-600 max-w-sm">{garageAddress}</p>}
            <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-slate-600">
              {garagePhone && <span>Phone: {garagePhone}</span>}
              {garageGstin && <span>GSTIN: {garageGstin}</span>}
            </div>
          </div>
        </div>

        <div className="sm:text-right">
          <p className="text-xs font-bold uppercase tracking-widest text-blue-700">Tax Invoice</p>
          <p className="mt-0.5 text-lg font-bold text-slate-900">{invoice.invoice_number}</p>
          <p className="text-xs text-slate-600">Date: {formatDate(invoice.invoice_date, dateFmt)}</p>
          <p className="text-xs font-semibold text-slate-700">Status: {invoice.status}</p>
        </div>
      </div>

      {/* Customer & Vehicle */}
      <div className="grid grid-cols-1 gap-4 py-5 sm:grid-cols-2 border-b border-slate-200">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Billed To</p>
          <p className="mt-1 text-sm font-bold text-slate-900">{custName}</p>
          <p className="text-xs text-slate-600">Mobile: {custPhone}</p>
          {custAddr && <p className="text-xs text-slate-600">{custAddr}</p>}
        </div>
        <div className="sm:text-right">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Vehicle Details</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {vehName} ({invoice.snapshot_vehicle?.vehicle_type || invoice.vehicle?.vehicle_type || 'Two-Wheeler'})
          </p>
          {regNo && (
            <div className="mt-1 flex sm:justify-end">
              <RtoPlateBadge registrationNumber={regNo} fuelType={invoice.vehicle?.fuel_type} />
            </div>
          )}
          {invoice.repair_job?.job_card_number && (
            <p className="text-xs text-slate-600">Job Card: {invoice.repair_job.job_card_number}</p>
          )}
        </div>
      </div>

      {/* Spare Parts Table */}
      {partItems.length > 0 && (
        <div className="mt-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">Spare Parts</h3>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50 text-slate-700">
                <th scope="col" className="py-2 px-2 text-left">Item</th>
                <th scope="col" className="py-2 px-2 text-left">Part No / SKU</th>
                <th scope="col" className="py-2 px-2 text-right">Qty</th>
                <th scope="col" className="py-2 px-2 text-right">Rate</th>
                <th scope="col" className="py-2 px-2 text-right">GST %</th>
                <th scope="col" className="py-2 px-2 text-right">Tax</th>
                <th scope="col" className="py-2 px-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {partItems.map((item) => (
                <tr key={item.id}>
                  <td className="py-2 px-2 font-medium">{item.item_name}</td>
                  <td className="py-2 px-2 font-mono text-slate-500">{item.part_number || item.sku || '—'}</td>
                  <td className="py-2 px-2 text-right">{item.quantity}</td>
                  <td className="py-2 px-2 text-right">{formatCurrency(item.unit_price, currency)}</td>
                  <td className="py-2 px-2 text-right">{item.gst_percentage}%</td>
                  <td className="py-2 px-2 text-right">{formatCurrency(item.tax_amount, currency)}</td>
                  <td className="py-2 px-2 text-right font-semibold">{formatCurrency(item.line_total, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Labour & Additional Table */}
      {labourItems.length > 0 && (
        <div className="mt-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
            Labour Services &amp; Additional Charges
          </h3>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50 text-slate-700">
                <th scope="col" className="py-2 px-2 text-left">Service / Charge</th>
                <th scope="col" className="py-2 px-2 text-left">Type</th>
                <th scope="col" className="py-2 px-2 text-right">Qty</th>
                <th scope="col" className="py-2 px-2 text-right">Charge</th>
                <th scope="col" className="py-2 px-2 text-right">GST %</th>
                <th scope="col" className="py-2 px-2 text-right">Tax</th>
                <th scope="col" className="py-2 px-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {labourItems.map((item) => (
                <tr key={item.id}>
                  <td className="py-2 px-2 font-medium">{item.item_name}</td>
                  <td className="py-2 px-2 capitalize text-slate-500">{item.item_type}</td>
                  <td className="py-2 px-2 text-right">{item.quantity}</td>
                  <td className="py-2 px-2 text-right">{formatCurrency(item.unit_price, currency)}</td>
                  <td className="py-2 px-2 text-right">{item.gst_percentage}%</td>
                  <td className="py-2 px-2 text-right">{formatCurrency(item.tax_amount, currency)}</td>
                  <td className="py-2 px-2 text-right font-semibold">{formatCurrency(item.line_total, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Totals */}
      <div className="mt-6 flex flex-col gap-6 border-t border-slate-200 pt-4 sm:flex-row sm:justify-between">
        <div className="max-w-md space-y-2 text-xs text-slate-600">
          {invoice.terms_and_conditions && (
            <div>
              <p className="font-bold text-slate-800">Terms &amp; Conditions</p>
              <p className="mt-1 whitespace-pre-line">{invoice.terms_and_conditions}</p>
            </div>
          )}
        </div>

        <div className="w-full sm:w-72 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-600">Spare Parts Total</span>
            <span>{formatCurrency(invoice.parts_subtotal, currency)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Labour Charges</span>
            <span>{formatCurrency(invoice.labour_subtotal, currency)}</span>
          </div>
          {Number(invoice.additional_charges) > 0 && (
            <div className="flex justify-between">
              <span className="text-slate-600">Additional Charges</span>
              <span>{formatCurrency(invoice.additional_charges, currency)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-slate-200 pt-1 font-medium">
            <span>Subtotal</span>
            <span>{formatCurrency(invoice.subtotal, currency)}</span>
          </div>
          {Number(invoice.discount_amount) > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>Discount</span>
              <span>-{formatCurrency(invoice.discount_amount, currency)}</span>
            </div>
          )}
          {Number(invoice.tax_amount) > 0 && (
            <>
              <div className="flex justify-between text-slate-600">
                <span>CGST</span>
                <span>{formatCurrency(invoice.cgst_amount, currency)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>SGST</span>
                <span>{formatCurrency(invoice.sgst_amount, currency)}</span>
              </div>
              <div className="flex justify-between font-medium">
                <span>Total GST ({invoice.tax_mode})</span>
                <span>{formatCurrency(invoice.tax_amount, currency)}</span>
              </div>
            </>
          )}
          <div className="flex justify-between border-t-2 border-slate-900 pt-2 text-sm font-bold text-slate-900">
            <span>Grand Total</span>
            <span>{formatCurrency(invoice.grand_total, currency)}</span>
          </div>
          <div className="flex justify-between text-emerald-700">
            <span>Amount Paid</span>
            <span>{formatCurrency(invoice.amount_paid, currency)}</span>
          </div>
          <div className="flex justify-between font-bold text-slate-900">
            <span>Remaining Balance</span>
            <span>{formatCurrency(invoice.balance_due, currency)}</span>
          </div>
        </div>
      </div>

      {footer && <p className="mt-6 border-t border-slate-200 pt-3 text-center text-xs text-slate-500">{footer}</p>}
    </div>
  );
}
