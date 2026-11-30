import { formatCurrency, formatDate, formatDateTime } from '@/lib/formatters';
import { RtoPlateBadge } from '@/components/ui/RtoNumberPlateInput';
import type { GarageSettings, RepairJob, RepairJobPart, RepairJobService } from '@/types/database';

export function PrintableJobCard({
  job,
  parts,
  services,
  settings,
}: {
  job: RepairJob;
  parts: RepairJobPart[];
  services: RepairJobService[];
  settings?: GarageSettings | null;
}) {
  const currency = settings?.currency || 'INR';
  const dateFmt = settings?.date_format || 'DD/MM/YYYY';

  return (
    <div className="print-sheet-a4 mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 text-slate-900">
      <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
        <div>
          <h2 className="text-xl font-bold">{settings?.garage_name || 'Two-Wheeler Garage Pro'}</h2>
          {settings?.address && <p className="text-xs text-slate-600">{settings.address}</p>}
          {settings?.contact_number && <p className="text-xs text-slate-600">Ph: {settings.contact_number}</p>}
        </div>
        <div className="text-right">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">Workshop Job Card</p>
          <p className="text-lg font-bold">{job.job_card_number}</p>
          <p className="text-xs text-slate-600">Received: {formatDateTime(job.received_date, dateFmt)}</p>
          <p className="text-xs font-semibold">Status: {job.status}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 border-b border-slate-200 py-4 text-xs">
        <div>
          <p className="font-bold uppercase text-slate-500">Customer</p>
          <p className="text-sm font-semibold">{job.customer?.full_name}</p>
          <p>Mobile: {job.customer?.mobile_number}</p>
          {job.customer?.address && <p>{job.customer.address}</p>}
        </div>
        <div>
          <p className="font-bold uppercase text-slate-500">Vehicle</p>
          <p className="text-sm font-semibold">
            {job.vehicle?.brand} {job.vehicle?.model} ({job.vehicle?.vehicle_type})
          </p>
          {job.vehicle?.registration_number && (
            <div className="my-1">
              <RtoPlateBadge registrationNumber={job.vehicle.registration_number} fuelType={job.vehicle.fuel_type} />
            </div>
          )}
          <p>Odometer: {job.odometer_reading.toLocaleString('en-IN')} km</p>
        </div>
      </div>

      <div className="border-b border-slate-200 py-3 text-xs space-y-1.5">
        <p>
          <span className="font-bold">Assigned Mechanic:</span> {job.mechanic?.full_name || 'Unassigned'}
        </p>
        <p>
          <span className="font-bold">Expected Delivery:</span>{' '}
          {job.expected_delivery_date ? formatDate(job.expected_delivery_date, dateFmt) : 'TBD'}
        </p>
        <p>
          <span className="font-bold">Customer Complaint:</span> {job.complaint}
        </p>
        {job.inspection_notes && (
          <p>
            <span className="font-bold">Inspection Notes:</span> {job.inspection_notes}
          </p>
        )}
      </div>

      {parts.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-bold uppercase text-slate-700 mb-1.5">Spare Parts</h3>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50">
                <th scope="col" className="py-1.5 px-2 text-left">Part</th>
                <th scope="col" className="py-1.5 px-2 text-right">Qty</th>
                <th scope="col" className="py-1.5 px-2 text-right">Rate</th>
                <th scope="col" className="py-1.5 px-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {parts.map((p) => (
                <tr key={p.id}>
                  <td className="py-1.5 px-2">{p.product?.name || 'Spare Part'}</td>
                  <td className="py-1.5 px-2 text-right">{p.quantity}</td>
                  <td className="py-1.5 px-2 text-right">{formatCurrency(p.unit_price, currency)}</td>
                  <td className="py-1.5 px-2 text-right">{formatCurrency(p.line_total, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {services.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-bold uppercase text-slate-700 mb-1.5">Labour Services</h3>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-50">
                <th scope="col" className="py-1.5 px-2 text-left">Service</th>
                <th scope="col" className="py-1.5 px-2 text-left">Mechanic</th>
                <th scope="col" className="py-1.5 px-2 text-right">Charge</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {services.map((s) => (
                <tr key={s.id}>
                  <td className="py-1.5 px-2">{s.service_name}</td>
                  <td className="py-1.5 px-2">{s.mechanic?.full_name || job.mechanic?.full_name || '—'}</td>
                  <td className="py-1.5 px-2 text-right">{formatCurrency(s.charge, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 flex justify-between border-t border-slate-200 pt-3 text-xs font-bold">
        <span>Estimated Total</span>
        <span className="text-sm">{formatCurrency(job.estimated_total, currency)}</span>
      </div>

      <div className="mt-10 grid grid-cols-2 gap-8 pt-6 text-xs text-slate-600">
        <div className="border-t border-slate-400 pt-1 text-center">Customer Signature</div>
        <div className="border-t border-slate-400 pt-1 text-center">Supervisor / Mechanic Signature</div>
      </div>
    </div>
  );
}
