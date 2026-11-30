import { describe, expect, it } from 'vitest';
import {
  generateBarcodeValue,
  generateProductSku,
  generateQrCodeValue,
  normalizeScannedCode,
} from '@/lib/scanner';
import { extractErrorMessage, formatDate } from '@/lib/formatters';

describe('Scanner code generation & normalization', () => {
  it('generates valid 13-digit EAN-style barcode with check digit', () => {
    const code = generateBarcodeValue();
    expect(code).toMatch(/^890\d{10}$/);

    // Verify EAN-13 check digit
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      sum += Number(code[i]) * (i % 2 === 0 ? 1 : 3);
    }
    const expectedCheck = (10 - (sum % 10)) % 10;
    expect(Number(code[12])).toBe(expectedCheck);
  });

  it('generates uppercase SKU and TGP QR values', () => {
    const sku = generateProductSku('OIL');
    expect(sku.startsWith('OIL-')).toBe(true);
    expect(generateQrCodeValue(sku)).toBe(`TGP:${sku}`);
    expect(normalizeScannedCode('  TGP:OIL-123  ')).toBe('TGP:OIL-123');
  });
});

describe('Formatters & Error Extraction', () => {
  it('formats dates cleanly according to garage preference', () => {
    expect(formatDate('2026-11-30T10:00:00Z', 'DD/MM/YYYY')).toMatch(/30\/11\/2026/);
    expect(formatDate('2026-11-30T10:00:00Z', 'YYYY-MM-DD')).toBe('2026-11-30');
  });

  it('translates foreign key and unique constraint errors clearly', () => {
    expect(extractErrorMessage({ message: 'violates foreign key constraint 23503' })).toContain('linked vehicles');
    expect(extractErrorMessage({ message: 'duplicate key value violates unique constraint 23505' })).toContain('already exists');
  });
});
