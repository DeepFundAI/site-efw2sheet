// EFW2Sheet Local v1.0.2 Live & Plan A2 Offline License configuration.
// Zero external network calls enforced via CSP connect-src 'none'; offline ECDSA P-256 verification.
window.EFW2SHEET_CHECKOUT_CONFIG = Object.freeze({
  launchPhase: 'live',
  productName: 'EFW2Sheet Local',
  tagline: 'Client-Side SSA Pub 42-007 (TY2026/TY2025) 512-Byte EFW2 Converter, Pre-AccuWage Validator & Form 941 Reconciler',
  domain: 'https://efw2.deepfundai.com',
  supportEmail: 'support@deepfundai.com',
  checkoutEnabled: true,
  freeTier: {
    name: 'Free Tier (Up to 5 Live Employees)',
    priceUsd: 0,
    maxEmployeesForExport: 5,
    allowSyntheticSamplesUnlimited: true,
    allowReverseInspection: true,
    allowCsvToEfw2Export: true,
    allowPreAccuWageChecks: true,
    allowForm941Reconciliation: true
  },
  offlineLicense: {
    appId: 'efw2',
    storageKey: 'efw2sheet_offline_license_v1',
    activationPortalUrl: 'https://activate.deepfundai.com/?app=efw2',
    allowedTiers: ['single_ein', 'firm_multi_ein'],
    publicKeyJwk: {'kty': 'EC', 'crv': 'P-256', 'x': 'QainosOhWY0-C6ykAXYL5Fa6M4jjTGDImuq1W4ZQPfQ', 'y': 'UQRqr0aWhjx1SHDRprtNvep7C2G9tpAijxnp6jDQu-4'}
  },
  plannedPricing: {
    singleEinLifetime: {
      tier: 'single_ein',
      name: 'Single EIN Lifetime License',
      priceUsd: 24.9,
      billing: 'one_time_lifetime',
      checkoutUrl: 'https://www.creem.io/product/prod_5hvHDQLJdfIMcg8CXMJHQg',
      includes: [
        'Unlimited employees in browser-local CSV to 512-byte EFW2 generation',
        'Full SSA Pub 42-007 TY2026 (OBBBA Box 12 TA/TP/TT, Box 14b TTOC, RE PIN) & TY2025 support',
        'Reverse EFW2-to-Excel CSV export with formula-injection neutralization',
        'Form 941 Q1-Q4 penny-exact reconciliation and audit report downloads',
        'One-time purchase — no $99-$399 annual tax-season renewal lock-in'
      ]
    },
    firmMultiEinLifetime: {
      tier: 'firm_multi_ein',
      name: 'CPA & Payroll Firm License',
      priceUsd: 49.0,
      billing: 'one_time_lifetime',
      checkoutUrl: 'https://www.creem.io/product/prod_5xsy15cTGLr9EUhgpvhaJV',
      includes: [
        'Everything in Single EIN Lifetime License',
        'Unlimited client EINs and multi-employer RE..RT batch files',
        'Multi-seat offline desktop browser workflow for accounting teams'
      ]
    },
    competitorAnchorNote:
      'One-time $24.90 single EIN ($49.00 firm) license vs. $99-$399/year recurring EFW2 filing utilities.'
  },
  legalDisclaimer:
    '100% browser-local processing enforced via CSP connect-src none. SSNs and payroll files stay in RAM and never leave your device. EFW2Sheet Local is an independent formatting and pre-check utility, not an IRS/SSA-authorized transmitter and not tax or legal advice. Always validate your final file in official SSA AccuWage Online via Business Services Online (BSO) before filing.'
});
