import { CheckCircle2, Clock, AlertTriangle, XCircle, Wrench } from 'lucide-react';
import type { InvoiceStatus, MechanicStatus, RepairJobStatus } from '@/types/database';

export function JobStatusBadge({ status }: { status: RepairJobStatus }) {
  const styles: Record<RepairJobStatus, { cls: string; icon: 'clock' | 'wrench' | 'warn' | 'ok' | 'err' }> = {
    Received: { cls: 'bg-slate-100 text-slate-700 border-slate-200', icon: 'clock' },
    'Inspection Pending': { cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: 'clock' },
    'Waiting for Approval': { cls: 'bg-orange-50 text-orange-800 border-orange-200', icon: 'warn' },
    'In Progress': { cls: 'bg-blue-50 text-blue-700 border-blue-200', icon: 'wrench' },
    'Waiting for Spare Parts': { cls: 'bg-amber-100 text-amber-900 border-amber-300', icon: 'warn' },
    Completed: { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: 'ok' },
    Delivered: { cls: 'bg-emerald-100 text-emerald-800 border-emerald-300', icon: 'ok' },
    Cancelled: { cls: 'bg-red-50 text-red-700 border-red-200', icon: 'err' },
  };

  const cfg = styles[status] ?? styles.Received;

  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.cls}`}>
      {cfg.icon === 'ok' && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
      {cfg.icon === 'warn' && <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
      {cfg.icon === 'err' && <XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
      {cfg.icon === 'wrench' && <Wrench className="h-3.5 w-3.5" aria-hidden="true" />}
      {cfg.icon === 'clock' && <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
      <span>{status}</span>
    </span>
  );
}

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const styles: Record<InvoiceStatus, string> = {
    Draft: 'bg-slate-100 text-slate-700 border-slate-200',
    Finalized: 'bg-blue-50 text-blue-700 border-blue-200',
    'Partially Paid': 'bg-amber-50 text-amber-800 border-amber-200',
    Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Cancelled: 'bg-red-50 text-red-700 border-red-200',
  };

  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}>
      <span>{status}</span>
    </span>
  );
}

export function StockStatusBadge({ available, minimum }: { available: number; minimum: number }) {
  if (available <= 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
        Out of Stock (0)
      </span>
    );
  }
  if (available <= minimum) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
        Low Stock ({available})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
      In Stock ({available})
    </span>
  );
}

export function MechanicStatusBadge({ status }: { status: MechanicStatus }) {
  const cls =
    status === 'Active'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : status === 'On Leave'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-slate-100 text-slate-600 border-slate-200';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {status}
    </span>
  );
}
