export function formatCurrency(amount: number | string | null | undefined, currency = 'INR'): string {
  const num = Number(amount ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  if (currency === 'INR') {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency || 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatDate(value: string | Date | null | undefined, formatPattern = 'DD/MM/YYYY'): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';

  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());

  if (formatPattern === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
  if (formatPattern === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTime(value: string | Date | null | undefined, formatPattern = 'DD/MM/YYYY'): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';

  const datePart = formatDate(date, formatPattern);
  const timePart = date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart}, ${timePart}`;
}

/**
 * Normalizes a phone/WhatsApp number to digits suitable for wa.me links.
 * Defaults 10-digit Indian mobile numbers to +91 prefix.
 */
export function normalizeWhatsAppDigits(rawPhone: string | null | undefined): string {
  if (!rawPhone) return '';
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function extractErrorMessage(err: unknown, fallback = 'Operation failed. Please try again.'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  if (typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string') {
    const msg = (err as { message: string }).message;
    if (msg.includes('23503') || msg.toLowerCase().includes('foreign key constraint')) {
      return 'This record cannot be deleted because linked vehicles, repair jobs, invoices, or transactions exist.';
    }
    if (msg.includes('23505') || msg.toLowerCase().includes('duplicate key')) {
      return 'A record with this unique identifier (SKU, barcode, registration number, or invoice number) already exists.';
    }
    return msg;
  }
  return fallback;
}
