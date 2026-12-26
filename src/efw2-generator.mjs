// Deterministic 512-byte SSA Pub 42-007 EFW2 Generator (TY2026 & TY2025).

import {
  RECORD_LENGTH,
  RECORD_SCHEMAS,
  RW_MONEY_KEYS,
  RO_MONEY_KEYS,
  RO_TY2026_KEYS,
  sanitizeAscii,
  padRight,
  padDigits,
  padCount
} from './efw2-spec.mjs';
import { formatEfw2Money } from './cents.mjs';

function buildRecord(recType, values) {
  const schema = RECORD_SCHEMAS[recType];
  if (!schema) throw new Error(`Unknown EFW2 record type: ${recType}`);
  let out = '';
  for (const fld of schema) {
    if (fld.type === 'const') {
      out += recType;
    } else if (fld.type === 'blank') {
      out += ' '.repeat(fld.len);
    } else if (fld.type === 'money') {
      out += formatEfw2Money(values[fld.key] ?? 0n, fld.len);
    } else if (fld.type === 'count') {
      out += padCount(values[fld.key] ?? 0, fld.len);
    } else if (fld.type === 'digits') {
      out += padDigits(values[fld.key], fld.len);
    } else if (fld.type === 'email') {
      out += padRight(values[fld.key], fld.len, true);
    } else if (fld.type === 'flag') {
      const v = sanitizeAscii(values[fld.key], { allowLower: false }).slice(0, fld.len);
      out += v.padEnd(fld.len, ' ');
    } else {
      out += padRight(values[fld.key], fld.len, false);
    }
  }
  if (out.length !== RECORD_LENGTH) {
    throw new Error(`Internal generator error: ${recType} length ${out.length} !== ${RECORD_LENGTH}`);
  }
  return out;
}

function hasNonZeroRo(emp, taxYear) {
  const yr = Number(taxYear) || 2026;
  for (const key of RO_MONEY_KEYS) {
    if (yr >= 2026 && key === 'legacyUncollectedTipsAB') continue;
    if ((emp[key] ?? 0n) > 0n) return true;
  }
  return false;
}

function groupByEmployer(employees, defaultEmployer) {
  const groups = new Map();
  for (const emp of employees) {
    const ein = (emp.employerEin || defaultEmployer.employerEin || '').replace(/\D/g, '');
    const key = ein || 'DEFAULT';
    if (!groups.has(key)) {
      groups.set(key, {
        employer: {
          ...defaultEmployer,
          employerEin: ein || defaultEmployer.employerEin,
          employerName: emp.employerName || defaultEmployer.employerName
        },
        employees: []
      });
    }
    groups.get(key).employees.push(emp);
  }
  return Array.from(groups.values());
}

function assertTaxYearCompatibility(yr, employerGroups) {
  if (yr >= 2026) return;
  const conflicts = [];
  for (const grp of employerGroups) {
    const pin = String(grp.employer.employerSignaturePin ?? '').trim();
    if (pin !== '') {
      conflicts.push(`RE 319-328 Employer Signature PIN ("${pin}") is supported in TY2026 only`);
    }
    for (let i = 0; i < grp.employees.length; i += 1) {
      const emp = grp.employees[i];
      const who = emp.rowNumber ? `Row ${emp.rowNumber}` : (`${emp.firstName || ''} ${emp.lastName || ''}`.trim() || `Employee #${i + 1}`);
      if (String(emp.ttocPrimary ?? '').trim() !== '' || String(emp.ttocSecondary ?? '').trim() !== '') {
        conflicts.push(`${who}: RW 490-495 Box 14b TTOC is supported in TY2026 only`);
      }
      for (const k of RO_TY2026_KEYS) {
        if ((emp[k] ?? 0n) > 0n) {
          conflicts.push(`${who}: RO OBBBA/TY2026 field "${k}" is supported in TY2026 only`);
        }
      }
    }
  }
  if (conflicts.length > 0) {
    const preview = conflicts.slice(0, 3).join('; ');
    const more = conflicts.length > 3 ? ` (+${conflicts.length - 3} more)` : '';
    throw new Error(`TY${yr} mode blocked: ${preview}${more}. Switch Tax Year to TY2026 or clear TY2026-only OBBBA/TTOC/PIN values.`);
  }
}

/**
 * Generate a complete SSA Pub 42-007 512-byte EFW2 file with CRLF endings.
 * Automatically omits RO/RU records when all optional fields are zero.
 * Supports multi-employer RE..RT blocks when rows contain multiple employer EINs.
 */
export function generateEfw2File({ submitter, employer, employees, taxYear = 2026 }) {
  const yr = Number(taxYear) || 2026;
  const employerGroups = groupByEmployer(employees, employer);
  assertTaxYearCompatibility(yr, employerGroups);
  const lines = [];

  const raValues = {
    submitterEin: submitter.submitterEin || employer.employerEin,
    userId: submitter.userId || 'BSOUSER1',
    softwareVendorCode: submitter.softwareVendorCode || '',
    resubIndicator: submitter.resubIndicator || '0',
    resubWfid: submitter.resubWfid || '',
    softwareCode: submitter.softwareCode || '98',
    companyName: submitter.companyName || employer.employerName,
    locationAddress: submitter.locationAddress || '',
    deliveryAddress: submitter.deliveryAddress || employer.deliveryAddress,
    city: submitter.city || employer.city,
    state: submitter.state || employer.state,
    zip: submitter.zip || employer.zip,
    zipExt: submitter.zipExt || '',
    submitterName: submitter.submitterName || submitter.companyName || employer.employerName,
    submitterLocAddr: submitter.locationAddress || '',
    submitterDelAddr: submitter.deliveryAddress || employer.deliveryAddress,
    submitterCity: submitter.city || employer.city,
    submitterState: submitter.state || employer.state,
    submitterZip: submitter.zip || employer.zip,
    contactName: submitter.contactName || 'PAYROLL ADMIN',
    contactPhone: submitter.contactPhone || '2065550199',
    contactEmail: submitter.contactEmail || 'payroll@example.com',
    preparerCode: submitter.preparerCode || 'S'
  };
  lines.push(buildRecord('RA', raValues));

  let totalRwFileCount = 0;

  for (const grp of employerGroups) {
    const empMeta = grp.employer;
    lines.push(buildRecord('RE', {
      taxYear: String(yr),
      agentIndicator: empMeta.agentIndicator || '',
      employerEin: empMeta.employerEin,
      agentForEin: empMeta.agentForEin || '',
      terminatingIndicator: empMeta.terminatingIndicator || '',
      establishmentNumber: empMeta.establishmentNumber || '',
      employerName: empMeta.employerName,
      locationAddress: empMeta.locationAddress || '',
      deliveryAddress: empMeta.deliveryAddress || '',
      city: empMeta.city || '',
      state: empMeta.state || '',
      zip: empMeta.zip || '',
      zipExt: empMeta.zipExt || '',
      kindOfEmployer: empMeta.kindOfEmployer || 'N',
      employmentCode: empMeta.employmentCode || 'R',
      taxJurisdiction: empMeta.taxJurisdiction || '',
      thirdPartySickPay: empMeta.thirdPartySickPay || '0',
      contactName: empMeta.contactName || submitter.contactName || 'PAYROLL ADMIN',
      contactPhone: empMeta.contactPhone || submitter.contactPhone || '2065550199',
      contactEmail: empMeta.contactEmail || submitter.contactEmail || 'payroll@example.com',
      employerSignaturePin: yr >= 2026 ? (empMeta.employerSignaturePin || '') : ''
    }));

    const rtTotals = { rwCount: grp.employees.length };
    for (const k of RW_MONEY_KEYS) rtTotals[k] = 0n;
    const ruTotals = { roCount: 0 };
    for (const k of RO_MONEY_KEYS) ruTotals[k] = 0n;

    for (const emp of grp.employees) {
      const rwValues = {
        ...emp,
        ttocPrimary: yr >= 2026 ? (emp.ttocPrimary || '') : '',
        ttocSecondary: yr >= 2026 ? (emp.ttocSecondary || '') : ''
      };
      lines.push(buildRecord('RW', rwValues));
      totalRwFileCount += 1;
      for (const k of RW_MONEY_KEYS) {
        rtTotals[k] += (emp[k] ?? 0n);
      }

      if (hasNonZeroRo(emp, yr)) {
        const roValues = {};
        for (const k of RO_MONEY_KEYS) {
          if (yr >= 2026 && k === 'legacyUncollectedTipsAB') {
            roValues[k] = 0n;
          } else {
            const val = emp[k] ?? 0n;
            roValues[k] = val;
            ruTotals[k] += val;
          }
        }
        // In TY2026, legacyUncollectedTipsAB (23-33) is blank (spaces), not zeros
        let roLine = buildRecord('RO', roValues);
        if (yr >= 2026) {
          roLine = roLine.slice(0, 22) + ' '.repeat(11) + roLine.slice(33);
        }
        lines.push(roLine);
        ruTotals.roCount += 1;
      }
    }

    lines.push(buildRecord('RT', rtTotals));
    if (ruTotals.roCount > 0) {
      let ruLine = buildRecord('RU', ruTotals);
      if (yr >= 2026) {
        ruLine = ruLine.slice(0, 24) + ' '.repeat(15) + ruLine.slice(39);
      }
      lines.push(ruLine);
    }
  }

  lines.push(buildRecord('RF', { totalRwCount: totalRwFileCount }));

  return {
    text: `${lines.join('\r\n')}\r\n`,
    lineCount: lines.length,
    employerCount: employerGroups.length,
    employeeCount: totalRwFileCount
  };
}
