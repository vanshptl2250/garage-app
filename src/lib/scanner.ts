import { supabase } from '@/lib/supabase';
import type { Product } from '@/types/database';

export function normalizeScannedCode(raw: string): string {
  return raw.trim();
}

export function generateProductSku(prefix = 'SKU'): string {
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  const time = Date.now().toString().slice(-5);
  return `${prefix}-${time}-${rand}`;
}

export function generateBarcodeValue(): string {
  // 13-digit numeric EAN-style garage barcode starting with 890
  const randomDigits = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10)).join('');
  const base12 = `890${randomDigits}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(base12[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${base12}${checkDigit}`;
}

export function generateQrCodeValue(sku: string): string {
  return `TGP:${sku.trim().toUpperCase()}`;
}

/**
 * Looks up a spare part in Supabase by stored QR code, barcode, SKU, part number, or product code.
 */
export async function findProductByScannedCode(rawCode: string, garageId?: string | null): Promise<Product | null> {
  const code = normalizeScannedCode(rawCode);
  if (!code) return null;

  // Support QR payloads that may encode JSON or TGP:<SKU>
  let lookupToken = code;
  if (code.startsWith('{') && code.endsWith('}')) {
    try {
      const parsed = JSON.parse(code) as { sku?: string; barcode?: string; qr_code?: string };
      lookupToken = parsed.qr_code || parsed.barcode || parsed.sku || code;
    } catch {
      lookupToken = code;
    }
  }

  const escaped = lookupToken.replace(/[,()]/g, '');
  let query = supabase
    .from('products')
    .select('*, category:product_categories(id, name), supplier:suppliers(id, name, mobile_number)')
    .or(
      `qr_code.eq.${escaped},barcode.eq.${escaped},sku.eq.${escaped.toUpperCase()},part_number.eq.${escaped},product_code.eq.${escaped.toUpperCase()}`,
    );

  if (garageId) {
    query = query.eq('garage_id', garageId);
  }

  const { data, error } = await query.limit(1).maybeSingle();

  if (error) throw error;
  return data as Product | null;
}
