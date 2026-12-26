// Form 941 (Q1-Q4) vs W-2 / EFW2 RT Penny-Exact BigInt Reconciliation Engine.

import { parseDollarsToCents, formatUsd, formatDecimalCents } from './cents.mjs';
import { buildSafeCsv } from './csv-tools.mjs';

export const RECONCILE_LINES = Object.freeze([
  {
    key: 'box1',
    form941Label: 'Line 2 — Wages, tips, and other compensation',
    w2Label: 'W-2 Box 1 / RT 10-24',
    rtKey: 'wagesTips'
  },
  {
    key: 'box2',
    form941Label: 'Line 3 — Federal income tax withheld',
    w2Label: 'W-2 Box 2 / RT 25-39',
    rtKey: 'fedTaxWithheld'
  },
  {
    key: 'box3',
    form941Label: 'Line 5a Col 1 — Taxable Social Security wages',
    w2Label: 'W-2 Box 3 / RT 40-54',
    rtKey: 'ssWages'
  },
  {
    key: 'box7',
    form941Label: 'Line 5b Col 1 — Taxable Social Security tips',
    w2Label: 'W-2 Box 7 / RT 100-114',
    rtKey: 'ssTips'
  },
  {
    key: 'box5',
    form941Label: 'Line 5c Col 1 — Taxable Medicare wages & tips',
    w2Label: 'W-2 Box 5 / RT 70-84',
    rtKey: 'medicareWages'
  }
]);

export function aggregateW2TotalsFromParsed(parsed) {
  const totals = {
    wagesTips: 0n,
    fedTaxWithheld: 0n,
    ssWages: 0n,
    ssTips: 0n,
    medicareWages: 0n,
    ssTaxWithheld: 0n,
    medicareTaxWithheld: 0n,
    employeeCount: 0
  };
  if (!parsed || !parsed.employers) return totals;
  for (const blk of parsed.employers) {
    for (const item of blk.employees) {
      const rw = item.rw.data;
      totals.wagesTips += rw.wagesTips;
      totals.fedTaxWithheld += rw.fedTaxWithheld;
      totals.ssWages += rw.ssWages;
      totals.ssTips += rw.ssTips;
      totals.medicareWages += rw.medicareWages;
      totals.ssTaxWithheld += rw.ssTaxWithheld;
      totals.medicareTaxWithheld += rw.medicareTaxWithheld;
      totals.employeeCount += 1;
    }
  }
  return totals;
}

/**
 * Reconcile Q1-Q4 Form 941 dollar inputs against W-2/RT BigInt cent totals.
 * quarters: [{ box1, box2, box3, box7, box5 }, ...] (4 objects)
 */
export function reconcileForm941(quarters, w2Totals) {
  const parseErrors = [];
  const rows = [];
  let balanced = true;

  for (const line of RECONCILE_LINES) {
    let qSum = 0n;
    const qValues = [];
    for (let q = 0; q < 4; q += 1) {
      const raw = quarters[q]?.[line.key] ?? '0';
      const parsed = parseDollarsToCents(raw, { allowNegative: true });
      if (!parsed.ok) {
        parseErrors.push(`Q${q + 1} ${line.key}: ${parsed.error}`);
        qValues.push(0n);
      } else {
        qValues.push(parsed.cents);
        qSum += parsed.cents;
      }
    }
    const w2Cents = w2Totals[line.rtKey] ?? 0n;
    const diffCents = qSum - w2Cents;
    const matched = diffCents === 0n;
    if (!matched) balanced = false;

    rows.push({
      key: line.key,
      form941Label: line.form941Label,
      w2Label: line.w2Label,
      q1: qValues[0],
      q2: qValues[1],
      q3: qValues[2],
      q4: qValues[3],
      sum941Cents: qSum,
      w2Cents,
      diffCents,
      matched
    });
  }

  const hasW2Data = (w2Totals?.employeeCount ?? 1) > 0;
  return {
    balanced: hasW2Data && balanced && parseErrors.length === 0,
    hasW2Data,
    parseErrors,
    rows
  };
}

export function exportReconcileCsv(result) {
  const headers = [
    'Form 941 Line', 'W-2 / EFW2 Reference', 'Q1', 'Q2', 'Q3', 'Q4',
    'Form 941 Annual Sum', 'EFW2 W-2 Total', 'Variance (941 - W2)', 'Status'
  ];
  const rows = result.rows.map((r) => [
    r.form941Label,
    r.w2Label,
    formatDecimalCents(r.q1),
    formatDecimalCents(r.q2),
    formatDecimalCents(r.q3),
    formatDecimalCents(r.q4),
    formatDecimalCents(r.sum941Cents),
    formatDecimalCents(r.w2Cents),
    formatDecimalCents(r.diffCents),
    r.matched ? 'BALANCED' : 'VARIANCE'
  ]);
  return buildSafeCsv(headers, rows);
}

export function exportReconcileJson(result, meta = {}) {
  return JSON.stringify({
    tool: 'EFW2Sheet Local v1.0.1',
    generatedAt: new Date().toISOString(),
    balanced: result.balanced,
    ...meta,
    lines: result.rows.map((r) => ({
      key: r.key,
      form941Label: r.form941Label,
      w2Label: r.w2Label,
      q1: formatUsd(r.q1),
      q2: formatUsd(r.q2),
      q3: formatUsd(r.q3),
      q4: formatUsd(r.q4),
      sum941: formatUsd(r.sum941Cents),
      w2Total: formatUsd(r.w2Cents),
      variance: formatUsd(r.diffCents),
      matched: r.matched
    }))
  }, null, 2);
}
