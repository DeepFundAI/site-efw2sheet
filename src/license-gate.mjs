// EFW2Sheet Local free-tier threshold evaluator (pure logic, zero DOM/network dependencies).
// Enforces <= 5 employees on live CSV->EFW2 & Form 941 exports ONLY when checkoutEnabled === true
// and no valid offline ECDSA P-256 license is active.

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
  if (action === 'reverse_csv' || action === 'accuwage_validate') {
    return { allowed: true, reason: 'free_feature', employeeCount, maxFreeEmployees };
  }
  if (!checkoutEnabled) {
    return { allowed: true, reason: 'free_preview', employeeCount, maxFreeEmployees };
  }
  if (licenseActive) {
    return { allowed: true, reason: 'licensed', employeeCount, maxFreeEmployees };
  }
  if (isSyntheticSample) {
    return { allowed: true, reason: 'synthetic_sample', employeeCount, maxFreeEmployees };
  }
  const limit = Number.isInteger(maxFreeEmployees) && maxFreeEmployees > 0 ? maxFreeEmployees : DEFAULT_MAX_FREE_EMPLOYEES;
  if (employeeCount <= limit) {
    return { allowed: true, reason: 'within_free_limit', employeeCount, maxFreeEmployees: limit };
  }
  const label = action === 'form941_export' ? 'Form 941 audit export' : '512-byte EFW2 export';
  return {
    allowed: false,
    reason: 'employee_limit_exceeded',
    employeeCount,
    maxFreeEmployees: limit,
    message: `Free tier includes up to ${limit} live employees for ${label} (loaded: ${employeeCount}). Unlock a one-time offline license to export unlimited employees.`
  };
}
