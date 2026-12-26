// Integer-cent BigInt money arithmetic for zero floating-point drift.

export const ZERO = 0n;

/**
 * Parse a dollar string or number (e.g. "$1,234.56", "184500", "-12.50") to integer cents (BigInt).
 * Returns { ok: true, cents: BigInt } or { ok: false, error: string }.
 */
export function parseDollarsToCents(raw, { allowNegative = false } = {}) {
  if (raw === null || raw === undefined) return { ok: true, cents: 0n };
  const s = String(raw).trim();
  if (s === '') return { ok: true, cents: 0n };
  const cleaned = s.replace(/[$,\s]/g, '');
  const m = /^([+-]?)(\d+)(?:\.(\d*))?$/.exec(cleaned);
  if (!m) return { ok: false, error: `Invalid currency amount: "${s}"` };
  const sign = m[1] === '-' ? -1n : 1n;
  if (sign < 0n && !allowNegative) {
    return { ok: false, error: `Negative amount not permitted in EFW2: "${s}"` };
  }
  const dollars = BigInt(m[2]);
  const fracRaw = m[3] || '';
  if (fracRaw.length > 2) {
    // Allow trailing zeros like 10.500 -> reject non-zero sub-cent precision
    if (!/^0+$/.test(fracRaw.slice(2))) {
      return { ok: false, error: `Sub-cent precision not allowed: "${s}"` };
    }
  }
  const centsPart = BigInt((fracRaw + '00').slice(0, 2));
  return { ok: true, cents: sign * (dollars * 100n + centsPart) };
}

/**
 * Parse an EFW2 fixed-width unsigned money slice (11 or 15 bytes, blanks or digits).
 */
export function parseEfw2MoneyField(slice) {
  const raw = String(slice ?? '');
  if (raw.trim() === '') return { ok: true, cents: 0n, blank: true };
  if (!/^\d+$/.test(raw)) {
    return { ok: false, cents: 0n, blank: false, error: `Non-numeric money field: "${raw}"` };
  }
  return { ok: true, cents: BigInt(raw), blank: false };
}

/**
 * Format integer cents as EFW2 fixed-width right-justified zero-filled digits (11 or 15 chars).
 */
export function formatEfw2Money(cents, width) {
  const val = typeof cents === 'bigint' ? cents : BigInt(cents || 0);
  if (val < 0n) throw new RangeError(`EFW2 money field cannot be negative: ${val}`);
  const digits = val.toString();
  if (digits.length > width) {
    throw new RangeError(`EFW2 money field overflow (${digits.length} > ${width}): ${digits}`);
  }
  return digits.padStart(width, '0');
}

/**
 * Format integer cents as human-readable USD string (e.g. "$184,500.00" or "-$12.50").
 */
export function formatUsd(cents) {
  const val = typeof cents === 'bigint' ? cents : BigInt(cents || 0);
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const dollars = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const rem = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}$${dollars}.${rem}`;
}

/**
 * Format integer cents as plain decimal string for CSV export (e.g. "184500.00").
 */
export function formatDecimalCents(cents) {
  const val = typeof cents === 'bigint' ? cents : BigInt(cents || 0);
  const neg = val < 0n;
  const abs = neg ? -val : val;
  const dollars = (abs / 100n).toString();
  const rem = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${dollars}.${rem}`;
}

/**
 * Multiply cents by basis points (10000 = 100%, 620 = 6.2%, 145 = 1.45%, 90 = 0.9%) with half-up rounding.
 */
export function mulBasisPoints(cents, bps) {
  const num = cents * bps;
  return (num + 5000n) / 10000n;
}

export function absBigInt(v) {
  return v < 0n ? -v : v;
}
