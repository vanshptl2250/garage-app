import { describe, expect, it } from 'vitest';
import { formatRtoPlate, normalizeRtoPlate, validateRtoPlate } from '@/lib/rto';

describe('Indian RTO number plate utilities', () => {
  it('normalizes spaces and hyphens to canonical uppercase storage value', () => {
    expect(normalizeRtoPlate('mh-12 ab 1234')).toBe('MH12AB1234');
    expect(normalizeRtoPlate('gj 01 cd 0009')).toBe('GJ01CD0009');
    expect(normalizeRtoPlate('22 bh 1234 ab')).toBe('22BH1234AB');
  });

  it('formats standard and Bharat series plates into RTO display segments', () => {
    expect(formatRtoPlate('MH12AB1234')).toBe('MH 12 AB 1234');
    expect(formatRtoPlate('DL3CAA1234')).toBe('DL 3 CAA 1234');
    expect(formatRtoPlate('KA05M999')).toBe('KA 05 M 999');
    expect(formatRtoPlate('22BH1234AB')).toBe('22 BH 1234 AB');
  });

  it('validates Indian state RTO and BH series formats accurately', () => {
    const mh = validateRtoPlate('mh 14 dx 4321');
    expect(mh.valid).toBe(true);
    expect(mh.normalized).toBe('MH14DX4321');
    expect(mh.formatted).toBe('MH 14 DX 4321');
    expect(mh.stateName).toBe('Maharashtra');

    const bh = validateRtoPlate('23BH4567CD');
    expect(bh.valid).toBe(true);
    expect(bh.isBharatSeries).toBe(true);

    const invalid = validateRtoPlate('ABC');
    expect(invalid.valid).toBe(false);
    expect(invalid.error).toBeTruthy();
  });
});
