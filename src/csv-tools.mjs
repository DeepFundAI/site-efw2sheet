// RFC 4180 CSV Parser + Safe Excel CSV Exporter (UTF-8 BOM + Formula-Injection Neutralization).

import { formatDecimalCents, parseDollarsToCents } from './cents.mjs';

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const PURE_NUMBER_RE = /^-?\d+(?:\.\d+)?$/;

export function neutralizeCsvCell(value) {
  const s = String(value ?? '');
  const safe = FORMULA_PREFIX_RE.test(s) && !PURE_NUMBER_RE.test(s) ? `'${s}` : s;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildSafeCsv(headers, rows) {
  const lines = [headers.map(neutralizeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(neutralizeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function parseCsvText(rawText) {
  let text = String(rawText ?? '');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length === 0) return { headers: [], records: [] };
  const headers = nonEmpty[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  const records = nonEmpty.slice(1).map((r, idx) => {
    const obj = { _rowNumber: idx + 2 };
    for (let c = 0; c < headers.length; c += 1) {
      obj[headers[c]] = (r[c] ?? '').trim();
    }
    return obj;
  });
  return { headers, records };
}

export const EMPLOYEE_CSV_COLUMNS = Object.freeze([
  'employer_ein', 'employer_name', 'ssn', 'first_name', 'middle_name', 'last_name', 'suffix',
  'delivery_address', 'city', 'state', 'zip',
  'box1_wages', 'box2_fed_tax', 'box3_ss_wages', 'box4_ss_tax', 'box5_medicare_wages', 'box6_medicare_tax',
  'box7_ss_tips', 'box8_allocated_tips', 'box10_dependent_care',
  'box12_d_401k', 'box12_w_hsa', 'box12_dd_health', 'box12_aa_roth401k',
  'box12_a_uncol_ss_tips', 'box12_b_uncol_med_tips', 'box12_j_sick_pay', 'box12_k_parachute',
  'box12_l_expense', 'box12_p_moving', 'box12_ta_trump_acct', 'box12_tp_cash_tips', 'box12_tt_overtime',
  'box13_statutory', 'box13_retirement', 'box13_sick_pay',
  'box14b_ttoc_primary', 'box14b_ttoc_secondary'
]);

const MONEY_ALIASES = Object.freeze({
  wagesTips: ['box1_wages', 'wages_tips', 'box1', 'wages'],
  fedTaxWithheld: ['box2_fed_tax', 'box2_fit', 'fed_tax', 'box2', 'federal_tax_withheld'],
  ssWages: ['box3_ss_wages', 'ss_wages', 'box3'],
  ssTaxWithheld: ['box4_ss_tax', 'ss_tax', 'box4'],
  medicareWages: ['box5_medicare_wages', 'box5_med_wages', 'medicare_wages', 'box5'],
  medicareTaxWithheld: ['box6_medicare_tax', 'box6_med_tax', 'medicare_tax', 'box6'],
  ssTips: ['box7_ss_tips', 'ss_tips', 'box7'],
  dependentCare: ['box10_dependent_care', 'dependent_care', 'box10'],
  codeD_401k: ['box12_d_401k', 'code_d', '401k'],
  codeW_hsa: ['box12_w_hsa', 'code_w', 'hsa'],
  codeDD_healthCov: ['box12_dd_health', 'code_dd', 'health_coverage'],
  codeAA_roth401k: ['box12_aa_roth401k', 'code_aa', 'roth_401k'],
  allocatedTips: ['box8_allocated_tips', 'allocated_tips', 'box8'],
  codeA_uncolSsTips: ['box12_a_uncol_ss_tips', 'code_a'],
  codeB_uncolMedTips: ['box12_b_uncol_med_tips', 'code_b'],
  codeJ_sickPay: ['box12_j_sick_pay', 'code_j'],
  codeK_goldenParachute: ['box12_k_parachute', 'code_k'],
  codeL_empExpense: ['box12_l_expense', 'code_l'],
  codeP_movingMilitary: ['box12_p_moving', 'code_p'],
  codeTA_trumpAcct: ['box12_ta_trump_acct', 'code_ta', 'trump_account'],
  codeTP_cashTips: ['box12_tp_cash_tips', 'code_tp', 'cash_tips'],
  codeTT_qualOvertime: ['box12_tt_overtime', 'code_tt', 'qualified_overtime']
});

function pickField(rec, keys) {
  for (const k of keys) {
    if (rec[k] !== undefined && rec[k] !== '') return rec[k];
  }
  return '';
}

export function mapCsvRowsToEmployees(records) {
  const employees = [];
  const parseErrors = [];
  for (const rec of records) {
    const emp = {
      rowNumber: rec._rowNumber,
      employerEin: (pickField(rec, ['employer_ein', 'ein']) || '').replace(/\D/g, ''),
      employerName: pickField(rec, ['employer_name', 'company_name']),
      ssn: (pickField(rec, ['ssn', 'employee_ssn', 'social_security_number']) || '').replace(/\D/g, ''),
      firstName: pickField(rec, ['first_name', 'employee_first_name']),
      middleName: pickField(rec, ['middle_name', 'middle_initial']),
      lastName: pickField(rec, ['last_name', 'employee_last_name']),
      suffix: pickField(rec, ['suffix']),
      locationAddress: pickField(rec, ['location_address', 'address_2']),
      deliveryAddress: pickField(rec, ['delivery_address', 'address', 'street']),
      city: pickField(rec, ['city']),
      state: pickField(rec, ['state']),
      zip: (pickField(rec, ['zip', 'zip_code']) || '').replace(/\D/g, '').slice(0, 5),
      statutoryEmployee: pickField(rec, ['box13_statutory', 'statutory_employee']) === '1' ? '1' : '',
      retirementPlan: pickField(rec, ['box13_retirement', 'retirement_plan']) === '1' ? '1' : '',
      thirdPartySickPay: pickField(rec, ['box13_sick_pay', 'third_party_sick_pay']) === '1' ? '1' : '',
      ttocPrimary: pickField(rec, ['box14b_ttoc_primary', 'ttoc_primary', 'ttoc1']),
      ttocSecondary: pickField(rec, ['box14b_ttoc_secondary', 'ttoc_secondary', 'ttoc2'])
    };
    for (const [key, aliases] of Object.entries(MONEY_ALIASES)) {
      const raw = pickField(rec, aliases);
      const parsed = parseDollarsToCents(raw);
      if (!parsed.ok) {
        parseErrors.push(`Row ${rec._rowNumber} (${key}): ${parsed.error}`);
        emp[key] = 0n;
      } else {
        emp[key] = parsed.cents;
      }
    }
    employees.push(emp);
  }
  return { employees, parseErrors };
}

export function exportParsedToSafeCsv(parsed, { maxEmployees = null } = {}) {
  const rows = [];
  const cap = Number.isInteger(maxEmployees) && maxEmployees > 0 ? maxEmployees : null;
  let totalEmployees = 0;
  for (const empBlock of parsed.employers) {
    const ein = empBlock.re?.data?.employerEin || '';
    const empName = empBlock.re?.data?.employerName || '';
    for (const item of empBlock.employees) {
      totalEmployees += 1;
      if (cap !== null && rows.length >= cap) continue;
      const rw = item.rw.data;
      const ro = item.ro ? item.ro.data : {};
      rows.push([
        ein, empName, rw.ssn || '', rw.firstName || '', rw.middleName || '', rw.lastName || '', rw.suffix || '',
        rw.deliveryAddress || '', rw.city || '', rw.state || '', rw.zip || '',
        formatDecimalCents(rw.wagesTips), formatDecimalCents(rw.fedTaxWithheld),
        formatDecimalCents(rw.ssWages), formatDecimalCents(rw.ssTaxWithheld),
        formatDecimalCents(rw.medicareWages), formatDecimalCents(rw.medicareTaxWithheld),
        formatDecimalCents(rw.ssTips), formatDecimalCents(ro.allocatedTips || 0n),
        formatDecimalCents(rw.dependentCare),
        formatDecimalCents(rw.codeD_401k), formatDecimalCents(rw.codeW_hsa),
        formatDecimalCents(rw.codeDD_healthCov), formatDecimalCents(rw.codeAA_roth401k),
        formatDecimalCents(ro.codeA_uncolSsTips || 0n), formatDecimalCents(ro.codeB_uncolMedTips || 0n),
        formatDecimalCents(ro.codeJ_sickPay || 0n), formatDecimalCents(ro.codeK_goldenParachute || 0n),
        formatDecimalCents(ro.codeL_empExpense || 0n), formatDecimalCents(ro.codeP_movingMilitary || 0n),
        formatDecimalCents(ro.codeTA_trumpAcct || 0n), formatDecimalCents(ro.codeTP_cashTips || 0n),
        formatDecimalCents(ro.codeTT_qualOvertime || 0n),
        rw.statutoryEmployee || '', rw.retirementPlan || '', rw.thirdPartySickPay || '',
        rw.ttocPrimary || '', rw.ttocSecondary || ''
      ]);
    }
  }
  if (cap !== null && totalEmployees > cap) {
    const omitted = totalEmployees - cap;
    const noticeRow = new Array(EMPLOYEE_CSV_COLUMNS.length).fill('');
    noticeRow[0] = 'FREE_TIER_LIMIT';
    noticeRow[1] = `Row ${cap + 1}+ locked (${omitted} more live employee(s) omitted): Unlock full Excel CSV & unlimited live employees — $24.90 once at https://efw2.deepfundai.com/`;
    rows.push(noticeRow);
  }
  return buildSafeCsv(EMPLOYEE_CSV_COLUMNS, rows);
}

export function buildBlankCsvTemplate() {
  return buildSafeCsv(EMPLOYEE_CSV_COLUMNS, [[
    '123456789', 'HARBOR BISTRO LLC', '123456789', 'ELENA', 'M', 'VANCE', '',
    '410 PIER AVE', 'SEATTLE', 'WA', '98101',
    '54200.00', '5180.00', '46000.00', '2852.00', '54200.00', '785.90',
    '8200.00', '0.00', '0.00',
    '2400.00', '500.00', '4200.00', '0.00',
    '0.00', '0.00', '0.00', '0.00',
    '0.00', '0.00', '1000.00', '8200.00', '3150.00',
    '', '1', '', '101', ''
  ]]);
}
