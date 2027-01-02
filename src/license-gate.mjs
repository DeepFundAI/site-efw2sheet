// EFW2Sheet Local free-tier threshold evaluator (pure logic, zero DOM/network dependencies).
// Enforces <= 5 live employees on CSV->EFW2, Form 941, and reverse Excel CSV / batch repair report exports
// when checkoutEnabled === true and no valid offline ECDSA P-256 license is active.
// Synthetic samples and on-screen Pre-AccuWage full error lists remain unlimited free.

export const DEFAULT_MAX_FREE_EMPLOYEES = 5;

export function isEfw2CheckoutEnabled(cfg) {
  return Boolean(cfg && cfg.checkoutEnabled === true);
}

export function getMaxFreeEmployees(cfg) {
  const raw = cfg?.freeTier?.maxEmployeesForExport;
  return Number.isInteger(raw) && raw > 0 ? raw : DEFAULT_MAX_FREE_EMPLOYEES;
}

export function evaluateEfw2ExportGate({
  checkoutEnabled = false,
  licenseActive = false,
  isSyntheticSample = false,
  employeeCount = 0,
  maxFreeEmployees = DEFAULT_MAX_FREE_EMPLOYEES,
  action = 'efw2_export'
} = {}) {
  const limit = Number.isInteger(maxFreeEmployees) && maxFreeEmployees > 0 ? maxFreeEmployees : DEFAULT_MAX_FREE_EMPLOYEES;
  if (action === 'accuwage_validate') {
    return { allowed: true, truncated: false, maxExportRows: null, reason: 'free_feature', employeeCount, maxFreeEmployees: limit };
  }
  if (!checkoutEnabled) {
    return { allowed: true, truncated: false, maxExportRows: null, reason: 'free_preview', employeeCount, maxFreeEmployees: limit };
  }
  if (licenseActive) {
    return { allowed: true, truncated: false, maxExportRows: null, reason: 'licensed', employeeCount, maxFreeEmployees: limit };
  }
  if (isSyntheticSample) {
    return { allowed: true, truncated: false, maxExportRows: null, reason: 'synthetic_sample', employeeCount, maxFreeEmployees: limit };
  }
  if (employeeCount <= limit) {
    return { allowed: true, truncated: false, maxExportRows: null, reason: 'within_free_limit', employeeCount, maxFreeEmployees: limit };
  }
  if (action === 'reverse_csv' || action === 'audit_summary_export') {
    const remainingEmployees = employeeCount - limit;
    const label = action === 'audit_summary_export' ? 'batch repair report' : 'reverse Excel CSV';
    return {
      allowed: true,
      truncated: true,
      maxExportRows: limit,
      remainingEmployees,
      reason: 'reverse_export_truncated',
      employeeCount,
      maxFreeEmployees: limit,
      message: `Free tier exports the first ${limit} live employees for ${label} (${remainingEmployees} more hidden). Unlock full Excel CSV & unlimited live employees — $24.90 once.`
    };
  }
  const label = action === 'form941_export' ? 'Form 941 audit export' : '512-byte EFW2 export';
  return {
    allowed: false,
    truncated: false,
    maxExportRows: null,
    reason: 'employee_limit_exceeded',
    employeeCount,
    maxFreeEmployees: limit,
    message: `Free tier includes up to ${limit} live employees for ${label} (loaded: ${employeeCount}). Unlock a one-time offline license to export unlimited employees.`
  };
}
