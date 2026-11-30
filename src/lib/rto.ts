export const INDIAN_RTO_STATES: Record<string, string> = {
  AN: 'Andaman & Nicobar',
  AP: 'Andhra Pradesh',
  AR: 'Arunachal Pradesh',
  AS: 'Assam',
  BR: 'Bihar',
  CG: 'Chhattisgarh',
  CH: 'Chandigarh',
  DD: 'Dadra & Nagar Haveli and Daman & Diu',
  DL: 'Delhi',
  GA: 'Goa',
  GJ: 'Gujarat',
  HP: 'Himachal Pradesh',
  HR: 'Haryana',
  JH: 'Jharkhand',
  JK: 'Jammu & Kashmir',
  KA: 'Karnataka',
  KL: 'Kerala',
  LA: 'Ladakh',
  LD: 'Lakshadweep',
  MH: 'Maharashtra',
  ML: 'Meghalaya',
  MN: 'Manipur',
  MP: 'Madhya Pradesh',
  MZ: 'Mizoram',
  NL: 'Nagaland',
  OD: 'Odisha',
  OR: 'Odisha',
  PB: 'Punjab',
  PY: 'Puducherry',
  RJ: 'Rajasthan',
  SK: 'Sikkim',
  TN: 'Tamil Nadu',
  TR: 'Tripura',
  TS: 'Telangana',
  TG: 'Telangana',
  UA: 'Uttarakhand',
  UK: 'Uttarakhand',
  UP: 'Uttar Pradesh',
  WB: 'West Bengal',
};

const STANDARD_RTO_REGEX = /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/;
const BH_SERIES_REGEX = /^(\d{2})(BH)(\d{1,4})([A-Z]{1,2})$/;
const BH_STRICT_REGEX = /^\d{2}BH\d{4}[A-Z]{1,2}$/;

/** Strips spaces/punctuation and uppercases an Indian vehicle number plate. */
export function normalizeRtoPlate(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

/** Formats an Indian RTO registration plate with canonical segment spacing (e.g. "MH 12 AB 1234", "22 BH 1234 AB"). */
export function formatRtoPlate(raw: string): string {
  const clean = normalizeRtoPlate(raw);
  if (!clean) return '';

  const bhMatch = clean.match(BH_SERIES_REGEX);
  if (bhMatch) {
    const [, yy, bh, num, series] = bhMatch;
    return [yy, bh, num, series].filter(Boolean).join(' ');
  }

  const stdMatch = clean.match(STANDARD_RTO_REGEX);
  if (stdMatch) {
    const [, state, district, series, num] = stdMatch;
    return [state, district, series, num].filter(Boolean).join(' ');
  }

  // Progressive partial formatting while typing
  if (/^\d{2}BH/.test(clean)) {
    return clean.replace(/^(\d{2})(BH)(\d{0,4})([A-Z]{0,2})$/, (_, a, b, c, d) =>
      [a, b, c, d].filter(Boolean).join(' '),
    );
  }
  if (/^[A-Z]{2}\d/.test(clean)) {
    return clean.replace(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{0,4})$/, (_, a, b, c, d) =>
      [a, b, c, d].filter(Boolean).join(' '),
    );
  }

  return clean;
}

export interface RtoValidationResult {
  valid: boolean;
  error: string | null;
  normalized: string;
  formatted: string;
  isBharatSeries: boolean;
  stateName: string | null;
}

export function validateRtoPlate(raw: string): RtoValidationResult {
  const normalized = normalizeRtoPlate(raw);
  const formatted = formatRtoPlate(normalized);

  if (!normalized) {
    return {
      valid: false,
      error: 'Vehicle registration number plate is required (e.g. MH 12 AB 1234).',
      normalized,
      formatted,
      isBharatSeries: false,
      stateName: null,
    };
  }

  if (BH_STRICT_REGEX.test(normalized)) {
    return {
      valid: true,
      error: null,
      normalized,
      formatted,
      isBharatSeries: true,
      stateName: 'Bharat Series (National)',
    };
  }

  const stdMatch = normalized.match(STANDARD_RTO_REGEX);
  if (stdMatch) {
    const stateCode = stdMatch[1];
    return {
      valid: true,
      error: null,
      normalized,
      formatted,
      isBharatSeries: false,
      stateName: INDIAN_RTO_STATES[stateCode] ?? null,
    };
  }

  return {
    valid: false,
    error: 'Enter a valid vehicle number plate like MH 12 AB 1234, DL 3C AA 1234, or 22 BH 1234 AB.',
    normalized,
    formatted,
    isBharatSeries: false,
    stateName: null,
  };
}
