// Pure PII-safe Pre-AccuWage audit filtering and CPA redacted summary builder.
// Zero DOM, zero storage, zero network, zero plaintext SSN / name / EIN / wage leakage.

export const ISSUE_SEVERITY_FILTERS = Object.freeze(['ALL', 'ERROR', 'WARNING']);

const RULE_GUIDANCE = Object.freeze({
  E01_EMPTY_FILE: 'No EFW2 records found; export a valid 512-byte SSA file from payroll.',
  W01_UTF8_BOM: 'UTF-8 BOM detected; re-save as plain 7-bit ASCII without BOM before SSA BSO upload.',
  W02_LEADING_BLANKS: 'Leading blank line(s) detected; RA Submitter record must start on line 1.',
  W04_LINE_ENDING: 'LF-only line ending(s) detected; SSA requires CRLF (\\r\\n) after byte 512.',
  W25_STATE_RECORDS: 'State RS/RV record(s) present; excluded safely from federal RT/RU totals.',
  E02_NON_ASCII: 'Non-ASCII or control character detected; replace with 7-bit printable ASCII.',
  E03_LINE_LENGTH: 'Record byte length is not 512 bytes; pad or re-export fixed-width 512-byte lines.',
  E04_UNKNOWN_RECORD: 'Unrecognized EFW2 record identifier at bytes 1-2; verify record layout.',
  E04_MONEY_FORMAT: 'Non-numeric money field slice; fix malformed currency characters in payroll source.',
  E05_RA_FIRST: 'First federal record must be RA (Submitter).',
  E05_RA_DUPLICATE: 'Multiple RA records found; exactly one RA record is allowed per file.',
  E06_RF_LAST: 'Final federal record must be a single RF (Final) record.',
  E07_RE_REQUIRED: 'Missing RE (Employer) record.',
  E08_RT_MISSING: 'Employer block is missing its mandatory RT (Total) record.',
  E09_RO_ORPHAN: 'Orphan RO record has no immediately preceding RW employee record.',
  E09_RO_DUPLICATE: 'Duplicate RO record on the same employee; SSA allows at most one RO per RW.',
  E09_RO_ALL_ZERO: 'All-zero RO record is forbidden by SSA; omit RO when optional fields are zero.',
  E09_RU_REQUIRED: 'Mandatory RU (Total Optional) record is missing for employer block with RO rows.',
  E09_RU_UNEXPECTED: 'RU record must be omitted when employer block contains zero RO records.',
  E10_TAX_YEAR: 'Invalid or unsupported RE Tax Year (bytes 3-6).',
  W10_YEAR_MISMATCH: 'RE Tax Year differs from selected workbench tax-year specification.',
  E11_EIN_FORMAT: 'Invalid 9-digit IRS EIN prefix or format; confirm EIN in payroll setup.',
  E12_RE_PIN_TY2026_ONLY: 'RE 319-328 Employer Signature PIN is TY2026-only and forbidden in TY2025.',
  E12_RE_PIN_LUHN: 'RE 319-328 Employer Signature PIN failed format or Luhn check-digit validation.',
  E13_SSN_INVALID: 'Invalid employee SSN pattern (000/666/9xx/zero-group/repeated digits); verify SSN in payroll.',
  E13_NAME_MISSING: 'Employee first or last name is missing at RW bytes 12-61.',
  E14_SS_WAGE_CAP: 'Employee Box 3 SS Wages + Box 7 SS Tips exceed annual SSA wage base cap; cap taxable SS earnings.',
  W15_SS_TAX_MATH: 'Employee Box 4 SS Tax deviates from 6.2% of (Box 3 + Box 7); review withholding.',
  W16_MED_TAX_MATH: 'Employee Box 6 Medicare Tax deviates from 1.45% / Additional Medicare formula; review withholding.',
  E17_TTOC_REQUIRED: 'TY2026 RO Code TP Cash Tips require a 3-digit Primary Box 14b TTOC at RW bytes 490-492.',
  E18_TTOC_TY2026_ONLY: 'Box 14b TTOC is TY2026-only (OBBBA) and forbidden in TY2025.',
  E18_TTOC_FORMAT: 'Box 14b TTOC must be a 3-digit numeric occupation code.',
  E19_TY2025_OBBBA_UNSUPPORTED: 'TY2026-only OBBBA optional fields are forbidden in TY2025.',
  E19_TY2026_LEGACY_AB: 'Retired combined RO bytes 23-33 Uncollected Tips used; split into Code A (155-165) and Code B (166-176).',
  E20_RT_COUNT: 'RT employee count does not match actual RW record count for employer block.',
  E21_RT_TOTAL: 'RT summary wage/tax total does not match sum of RW employee records.',
  E22_RU_COUNT: 'RU optional record count does not match actual RO record count.',
  E23_RU_TOTAL: 'RU summary optional total does not match sum of RO records.',
  E24_RF_COUNT: 'RF final total RW count does not match total employees across file.'
});

export function filterIssuesBySeverity(issues = [], severity = 'ALL') {
  const mode = String(severity || 'ALL').toUpperCase();
  if (mode === 'ERROR' || mode === 'FATAL') return issues.filter((i) => i.severity === 'ERROR');
  if (mode === 'WARNING') return issues.filter((i) => i.severity === 'WARNING');
  return [...issues];
}

function collectSensitiveTokens(parsed) {
  const tokens = new Set();
  if (!parsed) return tokens;
  const add = (val) => {
    const s = String(val || '').trim();
    if (s.length >= 2) tokens.add(s);
    for (const part of s.split(/[\s,./-]+/)) {
      if (part.length >= 3) tokens.add(part);
    }
  };
  if (parsed.ra?.data) {
    add(parsed.ra.data.submitterEin);
    add(parsed.ra.data.companyName);
    add(parsed.ra.data.contactName);
    add(parsed.ra.data.contactEmail);
  }
  for (const blk of parsed.employers || []) {
    if (blk.re?.data) {
      add(blk.re.data.employerEin);
      add(blk.re.data.employerName);
      add(blk.re.data.employerSignaturePin);
    }
    for (const emp of blk.employees || []) {
      const d = emp.rw?.data;
      if (!d) continue;
      add(d.ssn);
      add(d.firstName);
      add(d.lastName);
    }
  }
  return tokens;
}

export function redactPiiText(text, parsed = null) {
  let out = String(text || '');
  out = out.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED-SSN]');
  out = out.replace(/\b\d{2}-\d{7}\b/g, '[REDACTED-EIN]');
  out = out.replace(/\b\d{9}\b/g, '[REDACTED-ID]');
  out = out.replace(/\$\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})?|\$\s?\d+(?:\.\d{2})?/g, '[REDACTED-AMT]');
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED-EMAIL]');
  const tokens = [...collectSensitiveTokens(parsed)].sort((a, b) => b.length - a.length);
  for (const tok of tokens) {
    const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '[REDACTED]');
  }
  return out;
}

export function buildRedactedAuditSummary(parsed, validation, { taxYear = 2026, severityFilter = 'ALL', maxEmployees = null } = {}) {
  const safeParsed = parsed || { records: [], employers: [] };
  const safeVal = validation || { passed: true, errorCount: 0, warningCount: 0, issues: [] };
  const filtered = filterIssuesBySeverity(safeVal.issues || [], severityFilter);
  const totalEmployees = (safeParsed.employers || []).reduce((acc, b) => acc + (b.employees?.length || 0), 0);
  const cap = Number.isInteger(maxEmployees) && maxEmployees > 0 && totalEmployees > maxEmployees ? maxEmployees : null;
  const lockedLineNos = new Set();
  if (cap !== null) {
    let seen = 0;
    for (const blk of safeParsed.employers || []) {
      for (const emp of blk.employees || []) {
        seen += 1;
        if (seen > cap) {
          if (emp.rw?.lineNo) lockedLineNos.add(emp.rw.lineNo);
          if (emp.ro?.lineNo) lockedLineNos.add(emp.ro.lineNo);
        }
      }
    }
  }
  const visibleIssues = cap !== null ? filtered.filter((i) => !lockedLineNos.has(i.lineNo)) : filtered;
  const omittedIssueCount = filtered.length - visibleIssues.length;
  const filterLabel = severityFilter === 'ERROR' ? 'Fatal Only' : (severityFilter === 'WARNING' ? 'Warnings Only' : 'All Findings');

  const lines = [
    `EFW2Sheet Local — Redacted Pre-AccuWage Audit Summary (TY${taxYear})`,
    `Scope: ${safeParsed.records.length} records | ${safeParsed.employers.length} employer block(s) | ${totalEmployees} employee RW row(s)`,
    `Gate: ${safeVal.passed ? 'PASS (0 Fatal)' : 'ACTION REQUIRED'} | Fatal: ${safeVal.errorCount} | Warning: ${safeVal.warningCount} | View: ${filterLabel}`,
    'Privacy Notice: Strictly redacted — 0 SSNs, 0 EINs, 0 employee/employer names, and 0 wage dollar figures included.',
    ''
  ];

  if (visibleIssues.length === 0 && cap === null) {
    lines.push('No findings in current severity filter. Ready for official SSA AccuWage Online verification.');
    return lines.join('\n');
  }

  const byRule = new Map();
  for (const iss of visibleIssues) {
    const key = `${iss.severity}|${iss.code}`;
    if (!byRule.has(key)) byRule.set(key, { severity: iss.severity, code: iss.code, items: [] });
    byRule.get(key).items.push(iss);
  }

  if (visibleIssues.length > 0) {
    lines.push('Findings by SSA Rule (fix in source payroll before re-exporting):');
    for (const grp of byRule.values()) {
      const sevTag = grp.severity === 'ERROR' ? 'FATAL' : 'WARNING';
      const guide = RULE_GUIDANCE[grp.code] || 'SSA Pub 42-007 validation discrepancy — inspect record at indicated byte range.';
      const locs = grp.items.map((i) => `L${i.lineNo} ${i.recordType} bytes ${i.pos}`).join(', ');
      lines.push(`- [${sevTag}] ${grp.code} (${grp.items.length}x): ${guide}`);
      lines.push(`  Locations: ${locs}`);
    }
  } else {
    lines.push(`0 findings in first ${cap} live employees under current filter.`);
  }
  lines.push('', 'Generated 100% locally in browser RAM via https://efw2.deepfundai.com/ (CSP connect-src none).');

  let result = redactPiiText(lines.join('\n'), safeParsed);
  if (cap !== null) {
    const omittedEmployees = totalEmployees - cap;
    result += `\n\n[Free Tier Limit — Employee #${cap + 1}+ Omitted (${omittedEmployees} more live employees, ${omittedIssueCount} extra row finding(s))] Unlock full Excel CSV & unlimited live employees — $24.90 once at https://efw2.deepfundai.com/`;
  }
  return result;
}
