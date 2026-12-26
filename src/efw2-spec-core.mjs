// SSA Publication No. 42-007 (EFW2) Tax Year 2026 & 2025 Core Record Layouts (RA, RE, RW, RF).
// Every record is strictly 512 bytes (1-indexed inclusive [start, end]).

export const RECORD_LENGTH = 512;

export const TAX_YEAR_RULES = Object.freeze({
  2026: Object.freeze({
    year: 2026,
    ssWageBaseCents: 18450000n,
    ssMaxTaxCents: 1143900n,
    ssRateBps: 620n,
    medRateBps: 145n,
    addMedThresholdCents: 20000000n,
    addMedRateBps: 90n,
    householdThresholdCents: 300000n,
    splitTipsAB: true,
    supportsObbba2026: true
  }),
  2025: Object.freeze({
    year: 2025,
    ssWageBaseCents: 17610000n,
    ssMaxTaxCents: 1091820n,
    ssRateBps: 620n,
    medRateBps: 145n,
    addMedThresholdCents: 20000000n,
    addMedRateBps: 90n,
    householdThresholdCents: 280000n,
    splitTipsAB: false,
    supportsObbba2026: false
  })
});

function f(key, start, end, type, label, box = '') {
  return Object.freeze({ key, start, end, len: end - start + 1, type, label, box });
}

export const RA_FIELDS = Object.freeze([
  f('recordId', 1, 2, 'const', 'Record Identifier (RA)'),
  f('submitterEin', 3, 11, 'digits', 'Submitter EIN'),
  f('userId', 12, 19, 'text', 'BSO User ID'),
  f('softwareVendorCode', 20, 23, 'text', 'Software Vendor Code'),
  f('blank24_28', 24, 28, 'blank', 'Blank'),
  f('resubIndicator', 29, 29, 'flag', 'Resubmission Indicator'),
  f('resubWfid', 30, 35, 'text', 'Resubmission WFID'),
  f('softwareCode', 36, 37, 'text', 'Software Code'),
  f('companyName', 38, 94, 'text', 'Company Name'),
  f('locationAddress', 95, 116, 'text', 'Location Address'),
  f('deliveryAddress', 117, 138, 'text', 'Delivery Address'),
  f('city', 139, 160, 'text', 'City'),
  f('state', 161, 162, 'text', 'State Abbreviation'),
  f('zip', 163, 167, 'text', 'ZIP Code'),
  f('zipExt', 168, 171, 'text', 'ZIP Code Extension'),
  f('blank172_176', 172, 176, 'blank', 'Blank'),
  f('foreignState', 177, 199, 'text', 'Foreign State/Province'),
  f('foreignPostal', 200, 214, 'text', 'Foreign Postal Code'),
  f('countryCode', 215, 216, 'text', 'Country Code'),
  f('submitterName', 217, 273, 'text', 'Submitter Name'),
  f('submitterLocAddr', 274, 295, 'text', 'Submitter Location Address'),
  f('submitterDelAddr', 296, 317, 'text', 'Submitter Delivery Address'),
  f('submitterCity', 318, 339, 'text', 'Submitter City'),
  f('submitterState', 340, 341, 'text', 'Submitter State'),
  f('submitterZip', 342, 346, 'text', 'Submitter ZIP'),
  f('submitterZipExt', 347, 350, 'text', 'Submitter ZIP Ext'),
  f('blank351_355', 351, 355, 'blank', 'Blank'),
  f('submitterForeignState', 356, 378, 'text', 'Submitter Foreign State'),
  f('submitterForeignPostal', 379, 393, 'text', 'Submitter Foreign Postal'),
  f('submitterCountry', 394, 395, 'text', 'Submitter Country'),
  f('contactName', 396, 422, 'text', 'Contact Name'),
  f('contactPhone', 423, 437, 'text', 'Contact Phone'),
  f('contactPhoneExt', 438, 442, 'text', 'Contact Phone Ext'),
  f('blank443_445', 443, 445, 'blank', 'Blank'),
  f('contactEmail', 446, 485, 'email', 'Contact Email'),
  f('blank486_488', 486, 488, 'blank', 'Blank'),
  f('contactFax', 489, 498, 'text', 'Contact Fax'),
  f('blank499_499', 499, 499, 'blank', 'Blank'),
  f('preparerCode', 500, 500, 'flag', 'Preparer Code'),
  f('blank501_512', 501, 512, 'blank', 'Blank')
]);

export const RE_FIELDS = Object.freeze([
  f('recordId', 1, 2, 'const', 'Record Identifier (RE)'),
  f('taxYear', 3, 6, 'digits', 'Tax Year (CCYY)'),
  f('agentIndicator', 7, 7, 'flag', 'Agent Indicator Code'),
  f('employerEin', 8, 16, 'digits', 'Employer/Agent EIN'),
  f('agentForEin', 17, 25, 'text', 'Agent For EIN'),
  f('terminatingIndicator', 26, 26, 'flag', 'Terminating Business Indicator'),
  f('establishmentNumber', 27, 30, 'text', 'Establishment Number'),
  f('otherEin', 31, 39, 'text', 'Other EIN'),
  f('employerName', 40, 96, 'text', 'Employer Name'),
  f('locationAddress', 97, 118, 'text', 'Location Address'),
  f('deliveryAddress', 119, 140, 'text', 'Delivery Address'),
  f('city', 141, 162, 'text', 'City'),
  f('state', 163, 164, 'text', 'State Abbreviation'),
  f('zip', 165, 169, 'text', 'ZIP Code'),
  f('zipExt', 170, 173, 'text', 'ZIP Code Extension'),
  f('kindOfEmployer', 174, 174, 'flag', 'Kind of Employer'),
  f('blank175_178', 175, 178, 'blank', 'Blank'),
  f('foreignState', 179, 201, 'text', 'Foreign State/Province'),
  f('foreignPostal', 202, 216, 'text', 'Foreign Postal Code'),
  f('countryCode', 217, 218, 'text', 'Country Code'),
  f('employmentCode', 219, 219, 'flag', 'Employment Code'),
  f('taxJurisdiction', 220, 220, 'flag', 'Tax Jurisdiction Code'),
  f('thirdPartySickPay', 221, 221, 'flag', 'Third-Party Sick Pay Indicator'),
  f('contactName', 222, 248, 'text', 'Employer Contact Name'),
  f('contactPhone', 249, 263, 'text', 'Employer Contact Phone'),
  f('contactPhoneExt', 264, 268, 'text', 'Employer Contact Phone Ext'),
  f('contactFax', 269, 278, 'text', 'Employer Contact Fax'),
  f('contactEmail', 279, 318, 'email', 'Employer Contact Email'),
  f('employerSignaturePin', 319, 328, 'text', 'Employer Signature PIN (TY2026)', 'RE 319-328'),
  f('blank329_512', 329, 512, 'blank', 'Blank')
]);

export const RF_FIELDS = Object.freeze([
  f('recordId', 1, 2, 'const', 'Record Identifier (RF)'),
  f('blank3_7', 3, 7, 'blank', 'Blank'),
  f('totalRwCount', 8, 16, 'count', 'Total Number of RW Records'),
  f('blank17_512', 17, 512, 'blank', 'Blank')
]);
