// 20+ Deterministic Pre-AccuWage Validation Rules (SSA Pub 42-007 TY2026 & TY2025).

import {
  RECORD_LENGTH,
  TAX_YEAR_RULES,
  RW_MONEY_KEYS,
  RO_MONEY_KEYS,
  RO_TY2026_KEYS,
  validateEinDigits,
  validateSsnDigits,
  validateEmployerSignaturePin
} from './efw2-spec.mjs';
import { formatUsd, mulBasisPoints, absBigInt } from './cents.mjs';

function makeIssue(severity, code, lineNo, recordType, pos, message) {
  return { severity, code, lineNo, recordType, pos, message };
}

function validateFileStructure(parsed, issues) {
  if (parsed.records.length === 0) {
    issues.push(makeIssue('ERROR', 'E01_EMPTY_FILE', 1, 'FILE', '1-512', 'No EFW2 records detected in file.'));
    return;
  }
  if (parsed.hasBom) {
    issues.push(makeIssue('WARNING', 'W01_UTF8_BOM', 1, 'FILE', '1', 'UTF-8 BOM detected; strip BOM before uploading to SSA BSO.'));
  }
  if (parsed.leadingBlankLines.length > 0) {
    issues.push(makeIssue('WARNING', 'W02_LEADING_BLANKS', parsed.leadingBlankLines[0], 'FILE', '1', `Ignored ${parsed.leadingBlankLines.length} leading blank line(s); SSA requires RA on line 1.`));
  }
  if (parsed.lfOnlyCount > 0) {
    issues.push(makeIssue('WARNING', 'W04_LINE_ENDING', 1, 'FILE', '513-514', `${parsed.lfOnlyCount} line(s) end with LF instead of SSA-required CRLF (\\r\\n).`));
  }
  if (parsed.stateRecords.length > 0) {
    issues.push(makeIssue('WARNING', 'W25_STATE_RECORDS', parsed.stateRecords[0].lineNo, 'RS', '1-2', `Detected ${parsed.stateRecords.length} state record(s) (RS/RV); preserved safely outside federal totals.`));
  }

  for (const rec of parsed.records) {
    if (!rec.asciiOk) {
      issues.push(makeIssue('ERROR', 'E02_NON_ASCII', rec.lineNo, rec.recordType, '1-512', 'Contains non-ASCII or control characters (must be 7-bit printable ASCII).'));
    }
    if (rec.byteLen !== RECORD_LENGTH) {
      issues.push(makeIssue('ERROR', 'E03_LINE_LENGTH', rec.lineNo, rec.recordType, `1-${rec.byteLen}`, `Record length is ${rec.byteLen} bytes; SSA requires exactly 512 bytes.`));
    }
    if (rec.unknown) {
      issues.push(makeIssue('ERROR', 'E04_UNKNOWN_RECORD', rec.lineNo, rec.recordType, '1-2', `Unrecognized EFW2 record identifier "${rec.recordType}".`));
    }
    if (rec.moneyErrors && rec.moneyErrors.length > 0) {
      for (const me of rec.moneyErrors) {
        issues.push(makeIssue('ERROR', 'E04_MONEY_FORMAT', rec.lineNo, rec.recordType, `${me.start}-${me.end}`, `Non-numeric money field ${me.key}: "${me.raw}".`));
      }
    }
  }

  const fed = parsed.records.filter((r) => !r.isStateRecord && !r.unknown);
  if (fed.length === 0) return;
  if (fed[0].recordType !== 'RA') {
    issues.push(makeIssue('ERROR', 'E05_RA_FIRST', fed[0].lineNo, fed[0].recordType, '1-2', `First record must be RA (Submitter), found "${fed[0].recordType}".`));
  }
  const raCount = fed.filter((r) => r.recordType === 'RA').length;
  if (raCount > 1) {
    issues.push(makeIssue('ERROR', 'E05_RA_DUPLICATE', fed[0].lineNo, 'RA', '1-2', `File contains ${raCount} RA records; exactly 1 is allowed.`));
  }
  const rfRecords = fed.filter((r) => r.recordType === 'RF');
  if (rfRecords.length !== 1 || fed[fed.length - 1].recordType !== 'RF') {
    issues.push(makeIssue('ERROR', 'E06_RF_LAST', fed[fed.length - 1].lineNo, fed[fed.length - 1].recordType, '1-2', 'Final record of the file must be a single RF record.'));
  }
  if (parsed.employers.length === 0) {
    issues.push(makeIssue('ERROR', 'E07_RE_REQUIRED', 1, 'RE', '1-2', 'No RE (Employer) record found in file.'));
  }
  if (parsed.ra) {
    const einCheck = validateEinDigits(parsed.ra.data.submitterEin);
    if (!einCheck.valid) {
      issues.push(makeIssue('ERROR', 'E11_EIN_FORMAT', parsed.ra.lineNo, 'RA', '3-11', `Submitter EIN invalid: ${einCheck.reason}`));
    }
  }
  for (const rec of (parsed.orphanRoRecords || [])) {
    issues.push(makeIssue('ERROR', 'E09_RO_ORPHAN', rec.lineNo, 'RO', '1-2', 'Orphan RO record has no immediately preceding RW employee record.'));
  }
  for (const rec of (parsed.duplicateRoRecords || [])) {
    issues.push(makeIssue('ERROR', 'E09_RO_DUPLICATE', rec.lineNo, 'RO', '1-2', 'Duplicate RO record for the same RW employee; SSA allows at most one RO per RW.'));
  }
}

function validateEmployerBlock(block, expectedYear, issues) {
  const re = block.re;
  const yrNum = parseInt(re.data.taxYear, 10);
  const rules = TAX_YEAR_RULES[yrNum] || TAX_YEAR_RULES[expectedYear] || TAX_YEAR_RULES[2026];

  if (!TAX_YEAR_RULES[yrNum]) {
    issues.push(makeIssue('ERROR', 'E10_TAX_YEAR', re.lineNo, 'RE', '3-6', `Unsupported or invalid RE Tax Year "${re.data.taxYear}".`));
  } else if (expectedYear && yrNum !== Number(expectedYear)) {
    issues.push(makeIssue('WARNING', 'W10_YEAR_MISMATCH', re.lineNo, 'RE', '3-6', `RE Tax Year is ${yrNum}, while workbench is set to TY${expectedYear}.`));
  }

  const einCheck = validateEinDigits(re.data.employerEin);
  if (!einCheck.valid) {
    issues.push(makeIssue('ERROR', 'E11_EIN_FORMAT', re.lineNo, 'RE', '8-16', `Employer EIN invalid: ${einCheck.reason}`));
  }

  const disallowTy2026Fields = yrNum < 2026 || (Boolean(expectedYear) && Number(expectedYear) < 2026);
  const activeTyLabel = Number(expectedYear) < 2026 ? `TY${Number(expectedYear)}` : `TY${yrNum}`;

  if (re.data.employerSignaturePin) {
    if (disallowTy2026Fields) {
      issues.push(makeIssue('ERROR', 'E12_RE_PIN_TY2026_ONLY', re.lineNo, 'RE', '319-328', `RE 319-328 Employer Signature PIN ("${re.data.employerSignaturePin}") is TY2026-only and forbidden in ${activeTyLabel}.`));
    } else if (yrNum >= 2026) {
      const pinCheck = validateEmployerSignaturePin(re.data.employerSignaturePin);
      if (!pinCheck.valid) {
        issues.push(makeIssue('ERROR', 'E12_RE_PIN_LUHN', re.lineNo, 'RE', '319-328', `Employer Signature PIN invalid: ${pinCheck.reason}`));
      }
    }
  }

  const rwSums = {};
  for (const k of RW_MONEY_KEYS) rwSums[k] = 0n;
  const roSums = {};
  for (const k of RO_MONEY_KEYS) roSums[k] = 0n;

  for (const entry of block.employees) {
    const rw = entry.rw;
    const d = rw.data;
    const ssnCheck = validateSsnDigits(d.ssn);
    if (!ssnCheck.valid) {
      issues.push(makeIssue('ERROR', 'E13_SSN_INVALID', rw.lineNo, 'RW', '3-11', `${d.firstName} ${d.lastName}: ${ssnCheck.reason}`));
    }
    if (!d.firstName || !d.lastName) {
      issues.push(makeIssue('ERROR', 'E13_NAME_MISSING', rw.lineNo, 'RW', '12-61', 'Employee first name and last name are both required.'));
    }

    const totalSsBase = d.ssWages + d.ssTips;
    if (totalSsBase > rules.ssWageBaseCents) {
      issues.push(makeIssue('ERROR', 'E14_SS_WAGE_CAP', rw.lineNo, 'RW', '210-220', `SS Wages + SS Tips (${formatUsd(totalSsBase)}) exceeds TY${rules.year} cap of ${formatUsd(rules.ssWageBaseCents)}.`));
    }
    const expectedSsTax = mulBasisPoints(totalSsBase, rules.ssRateBps);
    if (absBigInt(d.ssTaxWithheld - expectedSsTax) > 50n) {
      issues.push(makeIssue('WARNING', 'W15_SS_TAX_MATH', rw.lineNo, 'RW', '221-231', `Box 4 SS Tax (${formatUsd(d.ssTaxWithheld)}) differs from 6.2% expected (${formatUsd(expectedSsTax)}).`));
    }

    let expectedMedTax = mulBasisPoints(d.medicareWages, rules.medRateBps);
    if (d.medicareWages > rules.addMedThresholdCents) {
      expectedMedTax += mulBasisPoints(d.medicareWages - rules.addMedThresholdCents, rules.addMedRateBps);
    }
    if (absBigInt(d.medicareTaxWithheld - expectedMedTax) > 50n) {
      issues.push(makeIssue('WARNING', 'W16_MED_TAX_MATH', rw.lineNo, 'RW', '243-253', `Box 6 Medicare Tax (${formatUsd(d.medicareTaxWithheld)}) differs from expected (${formatUsd(expectedMedTax)}).`));
    }

    if (d.ttocPrimary) {
      if (disallowTy2026Fields) {
        issues.push(makeIssue('ERROR', 'E18_TTOC_TY2026_ONLY', rw.lineNo, 'RW', '490-492', `Primary Box 14b TTOC ("${d.ttocPrimary}") is TY2026-only (OBBBA) and forbidden in ${activeTyLabel}.`));
      } else if (!/^\d{3}$/.test(d.ttocPrimary)) {
        issues.push(makeIssue('ERROR', 'E18_TTOC_FORMAT', rw.lineNo, 'RW', '490-492', `Primary Box 14b TTOC "${d.ttocPrimary}" must be a 3-digit numeric code.`));
      }
    }
    if (d.ttocSecondary) {
      if (disallowTy2026Fields) {
        issues.push(makeIssue('ERROR', 'E18_TTOC_TY2026_ONLY', rw.lineNo, 'RW', '493-495', `Secondary Box 14b TTOC ("${d.ttocSecondary}") is TY2026-only (OBBBA) and forbidden in ${activeTyLabel}.`));
      } else if (!/^\d{3}$/.test(d.ttocSecondary)) {
        issues.push(makeIssue('ERROR', 'E18_TTOC_FORMAT', rw.lineNo, 'RW', '493-495', `Secondary Box 14b TTOC "${d.ttocSecondary}" must be a 3-digit numeric code.`));
      }
    }

    for (const k of RW_MONEY_KEYS) rwSums[k] += d[k];

    if (entry.ro) {
      const ro = entry.ro;
      const rd = ro.data;
      let anyNonZero = false;
      for (const k of RO_MONEY_KEYS) {
        roSums[k] += rd[k];
        if (rd[k] > 0n) anyNonZero = true;
      }
      if (!anyNonZero) {
        issues.push(makeIssue('ERROR', 'E09_RO_ALL_ZERO', ro.lineNo, 'RO', '12-253', 'All-zero RO record is forbidden by SSA; omit RO when no optional values apply.'));
      }
      if (disallowTy2026Fields) {
        const presentTy26 = RO_TY2026_KEYS.filter((k) => (rd[k] ?? 0n) > 0n);
        if (presentTy26.length > 0) {
          issues.push(makeIssue('ERROR', 'E19_TY2025_OBBBA_UNSUPPORTED', ro.lineNo, 'RO', '155-253', `TY2026-only OBBBA/RO fields (${presentTy26.join(', ')}) are forbidden in ${activeTyLabel}.`));
        }
      }
      if (!disallowTy2026Fields && rules.supportsObbba2026 && rd.codeTP_cashTips > 0n && !/^\d{3}$/.test(d.ttocPrimary || '')) {
        issues.push(makeIssue('ERROR', 'E17_TTOC_REQUIRED', rw.lineNo, 'RW', '490-492', `TY2026 RO Code TP Cash Tips (${formatUsd(rd.codeTP_cashTips)}) requires a 3-digit Primary Box 14b TTOC at RW 490-492.`));
      }
      if (rules.splitTipsAB && rd.legacyUncollectedTipsAB > 0n) {
        issues.push(makeIssue('ERROR', 'E19_TY2026_LEGACY_AB', ro.lineNo, 'RO', '23-33', 'TY2026 retired combined RO 23-33 Uncollected Tips; split into Code A (155-165) and Code B (166-176).'));
      }
    }
  }

  if (!block.rt) {
    issues.push(makeIssue('ERROR', 'E08_RT_MISSING', re.lineNo, 'RT', '1-2', `Employer ${re.data.employerName} is missing its RT Total record.`));
  } else {
    const rt = block.rt;
    if (rt.data.rwCount !== block.employees.length) {
      issues.push(makeIssue('ERROR', 'E20_RT_COUNT', rt.lineNo, 'RT', '3-9', `RT RW count (${rt.data.rwCount}) !== actual RW records (${block.employees.length}).`));
    }
    for (const k of RW_MONEY_KEYS) {
      if (rt.data[k] !== rwSums[k]) {
        issues.push(makeIssue('ERROR', 'E21_RT_TOTAL', rt.lineNo, 'RT', '10-414', `RT ${k} (${formatUsd(rt.data[k])}) !== Sum(RW) (${formatUsd(rwSums[k])}).`));
      }
    }
  }

  if (block.roRecords.length > 0 && !block.ru) {
    issues.push(makeIssue('ERROR', 'E09_RU_REQUIRED', re.lineNo, 'RU', '1-2', `Employer has ${block.roRecords.length} RO record(s) but is missing mandatory RU Total Optional record.`));
  } else if (block.roRecords.length === 0 && block.ru) {
    issues.push(makeIssue('ERROR', 'E09_RU_UNEXPECTED', block.ru.lineNo, 'RU', '1-2', 'RU record must not be submitted when zero RO records exist.'));
  } else if (block.ru) {
    const ru = block.ru;
    if (ru.data.roCount !== block.roRecords.length) {
      issues.push(makeIssue('ERROR', 'E22_RU_COUNT', ru.lineNo, 'RU', '3-9', `RU RO count (${ru.data.roCount}) !== actual RO records (${block.roRecords.length}).`));
    }
    for (const k of RO_MONEY_KEYS) {
      if (ru.data[k] !== roSums[k]) {
        issues.push(makeIssue('ERROR', 'E23_RU_TOTAL', ru.lineNo, 'RU', '10-339', `RU ${k} (${formatUsd(ru.data[k])}) !== Sum(RO) (${formatUsd(roSums[k])}).`));
      }
    }
  }
}

export function validateParsedEfw2(parsed, { expectedYear = 2026 } = {}) {
  const issues = [];
  validateFileStructure(parsed, issues);

  let totalRw = 0;
  for (const block of parsed.employers) {
    totalRw += block.employees.length;
    validateEmployerBlock(block, expectedYear, issues);
  }

  if (parsed.rf && parsed.rf.data.totalRwCount !== totalRw) {
    issues.push(makeIssue('ERROR', 'E24_RF_COUNT', parsed.rf.lineNo, 'RF', '8-16', `RF total RW count (${parsed.rf.data.totalRwCount}) !== actual RW count (${totalRw}).`));
  }

  const errors = issues.filter((i) => i.severity === 'ERROR');
  const warnings = issues.filter((i) => i.severity === 'WARNING');
  return {
    passed: errors.length === 0,
    errorCount: errors.length,
    warningCount: warnings.length,
    issues
  };
}
