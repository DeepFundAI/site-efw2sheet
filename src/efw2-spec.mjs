// SSA Pub 42-007 EFW2 Specification Aggregator, Formatting Helpers & Luhn PIN Validator.

import { RECORD_LENGTH, TAX_YEAR_RULES, RA_FIELDS, RE_FIELDS, RF_FIELDS } from './efw2-spec-core.mjs';
import { RW_FIELDS, RO_FIELDS, RT_FIELDS, RU_FIELDS } from './efw2-spec-employee.mjs';

export { RECORD_LENGTH, TAX_YEAR_RULES, RA_FIELDS, RE_FIELDS, RW_FIELDS, RO_FIELDS, RT_FIELDS, RU_FIELDS, RF_FIELDS };

export const RECORD_SCHEMAS = Object.freeze({
  RA: RA_FIELDS,
  RE: RE_FIELDS,
  RW: RW_FIELDS,
  RO: RO_FIELDS,
  RT: RT_FIELDS,
  RU: RU_FIELDS,
  RF: RF_FIELDS
});

export const RW_MONEY_KEYS = Object.freeze(
  RW_FIELDS.filter((fld) => fld.type === 'money').map((fld) => fld.key)
);

export const RO_MONEY_KEYS = Object.freeze(
  RO_FIELDS.filter((fld) => fld.type === 'money').map((fld) => fld.key)
);

export const RO_TY2026_KEYS = Object.freeze([
  'codeA_uncolSsTips',
  'codeB_uncolMedTips',
  'codeJ_sickPay',
  'codeK_goldenParachute',
  'codeL_empExpense',
  'codeP_movingMilitary',
  'codeTA_trumpAcct',
  'codeTP_cashTips',
  'codeTT_qualOvertime'
]);

export const INVALID_EIN_PREFIXES = new Set([
  '00', '07', '08', '09', '17', '18', '19', '28', '29',
  '49', '69', '70', '78', '79', '89', '96', '97'
]);

/**
 * Verify every schema covers 1..512 seamlessly with zero gaps, zero overlaps, and exact length 512.
 */
export function assertSpecIntegrity() {
  const issues = [];
  for (const [recId, fields] of Object.entries(RECORD_SCHEMAS)) {
    let cursor = 1;
    const seen = new Set();
    for (const fld of fields) {
      if (seen.has(fld.key)) issues.push(`${recId}: duplicate key ${fld.key}`);
      seen.add(fld.key);
      if (fld.start !== cursor) {
        issues.push(`${recId}.${fld.key}: expected start ${cursor}, got ${fld.start}`);
      }
      if (fld.end < fld.start || fld.len !== fld.end - fld.start + 1) {
        issues.push(`${recId}.${fld.key}: invalid range ${fld.start}-${fld.end}`);
      }
      cursor = fld.end + 1;
    }
    if (cursor - 1 !== RECORD_LENGTH) {
      issues.push(`${recId}: total length ${cursor - 1} !== ${RECORD_LENGTH}`);
    }
  }
  const rtKeys = new Set(RT_FIELDS.map((x) => x.key));
  for (const k of RW_MONEY_KEYS) {
    if (!rtKeys.has(k)) issues.push(`RT missing RW money total key: ${k}`);
  }
  const ruKeys = new Set(RU_FIELDS.map((x) => x.key));
  for (const k of RO_MONEY_KEYS) {
    if (!ruKeys.has(k)) issues.push(`RU missing RO money total key: ${k}`);
  }
  return { ok: issues.length === 0, issues };
}

/**
 * Sanitize string to printable 7-bit ASCII (0x20-0x7E); uppercase unless allowLower (emails).
 */
export function sanitizeAscii(value, { allowLower = false } = {}) {
  const raw = String(value ?? '').replace(/[\r\n\t]+/g, ' ');
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) {
      out += raw[i];
    } else {
      out += ' ';
    }
  }
  const trimmed = out.trim();
  return allowLower ? trimmed : trimmed.toUpperCase();
}

export function isPrintableAscii(str) {
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    if (c < 0x20 || c > 0x7e) return false;
  }
  return true;
}

export function padRight(val, width, allowLower = false) {
  const s = sanitizeAscii(val, { allowLower });
  return s.length >= width ? s.slice(0, width) : s.padEnd(width, ' ');
}

export function padDigits(val, width) {
  const d = String(val ?? '').replace(/\D/g, '');
  if (d === '') return ' '.repeat(width);
  return d.length >= width ? d.slice(0, width) : d.padStart(width, '0');
}

export function padCount(num, width) {
  const n = Math.max(0, Math.trunc(Number(num) || 0));
  const s = String(n);
  if (s.length > width) throw new RangeError(`Count overflow: ${s} > width ${width}`);
  return s.padStart(width, '0');
}

/**
 * Validate SSA TY2026 RE 319-328 Employer Signature PIN: "S-XXXXXX-Y" with Luhn checksum on 7 digits.
 */
export function validateEmployerSignaturePin(pinRaw) {
  const raw = String(pinRaw ?? '').trim();
  if (raw === '') return { valid: true, blank: true };
  if (!/^S-\d{6}-\d$/.test(raw)) {
    return {
      valid: false,
      blank: false,
      reason: 'Format must be uppercase S-XXXXXX-Y (e.g. S-123456-6).'
    };
  }
  const digits = raw.slice(2, 8) + raw.slice(9, 10);
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let d = digits.charCodeAt(digits.length - 1 - i) - 48;
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  if (sum % 10 !== 0) {
    return {
      valid: false,
      blank: false,
      reason: `Luhn checksum failed for PIN "${raw}".`
    };
  }
  return { valid: true, blank: false };
}

export function validateEinDigits(einRaw) {
  const digits = String(einRaw ?? '').replace(/\D/g, '');
  if (!/^\d{9}$/.test(digits)) {
    return { valid: false, reason: 'EIN must contain exactly 9 digits.' };
  }
  const prefix = digits.slice(0, 2);
  if (INVALID_EIN_PREFIXES.has(prefix)) {
    return { valid: false, reason: `EIN prefix "${prefix}" is not an IRS-issued campus prefix.` };
  }
  if (/^(\d)\1{8}$/.test(digits)) {
    return { valid: false, reason: 'EIN cannot consist of all identical digits.' };
  }
  return { valid: true, digits };
}

export function validateSsnDigits(ssnRaw) {
  const digits = String(ssnRaw ?? '').replace(/\D/g, '');
  if (!/^\d{9}$/.test(digits)) {
    return { valid: false, reason: 'SSN must contain exactly 9 digits.' };
  }
  const area = digits.slice(0, 3);
  const group = digits.slice(3, 5);
  const serial = digits.slice(5, 9);
  if (area === '000' || area === '666' || area.startsWith('9')) {
    return { valid: false, reason: `Invalid SSA area number "${area}" (000, 666, and 900-999 are disallowed).` };
  }
  if (group === '00' || serial === '0000') {
    return { valid: false, reason: 'SSN group (00) or serial (0000) cannot be all zeros.' };
  }
  if (/^(\d)\1{8}$/.test(digits)) {
    return { valid: false, reason: 'SSN cannot consist of all identical digits.' };
  }
  return { valid: true, digits };
}
