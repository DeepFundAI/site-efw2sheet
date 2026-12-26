// 100% Synthetic Zero-PII Tax Year 2026 Samples (Clean Hospitality, Audit Defects, 12-Employee CSV).

import { generateEfw2File } from './efw2-generator.mjs';
import { buildSafeCsv, EMPLOYEE_CSV_COLUMNS } from './csv-tools.mjs';

export const DEFAULT_SUBMITTER = Object.freeze({
  submitterEin: '123456789',
  userId: 'TESTBSO1',
  softwareCode: '98',
  companyName: 'PACIFIC HARBOR BISTRO LLC (SYNTHETIC)',
  deliveryAddress: '410 PIER AVE',
  city: 'SEATTLE',
  state: 'WA',
  zip: '98101',
  contactName: 'MORGAN CASEY',
  contactPhone: '2065550199',
  contactEmail: 'payroll-demo@example.com',
  preparerCode: 'S'
});

export const DEFAULT_EMPLOYER = Object.freeze({
  employerEin: '123456789',
  employerName: 'PACIFIC HARBOR BISTRO LLC (SYNTHETIC)',
  deliveryAddress: '410 PIER AVE',
  city: 'SEATTLE',
  state: 'WA',
  zip: '98101',
  kindOfEmployer: 'N',
  employmentCode: 'R',
  employerSignaturePin: 'S-123456-6'
});

const CLEAN_EMPLOYEES = [
  {
    ssn: '123456781', firstName: 'ELENA', middleName: 'M', lastName: 'VANCE', suffix: '',
    deliveryAddress: '101 PINE ST', city: 'SEATTLE', state: 'WA', zip: '98101',
    wagesTips: 5420000n, fedTaxWithheld: 518000n, ssWages: 4600000n, ssTaxWithheld: 336040n,
    medicareWages: 5420000n, medicareTaxWithheld: 78590n, ssTips: 820000n,
    dependentCare: 0n, codeD_401k: 240000n, codeW_hsa: 50000n, codeDD_healthCov: 420000n,
    codeTA_trumpAcct: 100000n, codeTP_cashTips: 820000n, codeTT_qualOvertime: 315000n,
    retirementPlan: '1', ttocPrimary: '101', ttocSecondary: ''
  },
  {
    ssn: '234567892', firstName: 'MARCUS', middleName: 'R', lastName: 'CHEN', suffix: '',
    deliveryAddress: '208 CEDAR AVE', city: 'SEATTLE', state: 'WA', zip: '98104',
    wagesTips: 6850000n, fedTaxWithheld: 742000n, ssWages: 6200000n, ssTaxWithheld: 424700n,
    medicareWages: 6850000n, medicareTaxWithheld: 99325n, ssTips: 650000n,
    dependentCare: 120000n, codeD_401k: 360000n, codeDD_healthCov: 510000n,
    codeTP_cashTips: 650000n, codeTT_qualOvertime: 480000n,
    retirementPlan: '1', ttocPrimary: '202', ttocSecondary: '101'
  },
  {
    ssn: '345678913', firstName: 'PRIYA', middleName: '', lastName: 'NAIR', suffix: '',
    deliveryAddress: '77 MERCER ST', city: 'BELLEVUE', state: 'WA', zip: '98004',
    wagesTips: 18450000n, fedTaxWithheld: 3120000n, ssWages: 18450000n, ssTaxWithheld: 1143900n,
    medicareWages: 18450000n, medicareTaxWithheld: 267525n, ssTips: 0n,
    codeD_401k: 1250000n, codeW_hsa: 150000n, codeDD_healthCov: 840000n,
    codeTA_trumpAcct: 250000n, codeL_empExpense: 64000n,
    retirementPlan: '1', ttocPrimary: '', ttocSecondary: ''
  },
  {
    ssn: '456789124', firstName: 'DEVON', middleName: 'K', lastName: 'BROOKS', suffix: 'JR',
    deliveryAddress: '890 RAINIER AVE', city: 'SEATTLE', state: 'WA', zip: '98144',
    wagesTips: 4100000n, fedTaxWithheld: 315000n, ssWages: 3650000n, ssTaxWithheld: 254200n,
    medicareWages: 4100000n, medicareTaxWithheld: 59450n, ssTips: 450000n,
    codeTP_cashTips: 450000n, codeTT_qualOvertime: 210000n,
    retirementPlan: '', ttocPrimary: '104', ttocSecondary: ''
  },
  {
    ssn: '567891235', firstName: 'HANNAH', middleName: 'L', lastName: 'ORTIZ', suffix: '',
    deliveryAddress: '512 BALLARD WAY', city: 'SEATTLE', state: 'WA', zip: '98107',
    wagesTips: 7900000n, fedTaxWithheld: 985000n, ssWages: 7900000n, ssTaxWithheld: 489800n,
    medicareWages: 7900000n, medicareTaxWithheld: 114550n, ssTips: 0n,
    codeAA_roth401k: 450000n, codeDD_healthCov: 620000n,
    codeJ_sickPay: 90000n,
    retirementPlan: '1', ttocPrimary: '', ttocSecondary: ''
  },
  {
    ssn: '612345676', firstName: 'CALEB', middleName: '', lastName: 'WHITMAN', suffix: '',
    deliveryAddress: '33 FREMONT PL', city: 'SEATTLE', state: 'WA', zip: '98103',
    wagesTips: 9280000n, fedTaxWithheld: 1210000n, ssWages: 9280000n, ssTaxWithheld: 575360n,
    medicareWages: 9280000n, medicareTaxWithheld: 134560n, ssTips: 0n,
    codeD_401k: 550000n, codeDD_healthCov: 540000n,
    retirementPlan: '1', ttocPrimary: '', ttocSecondary: ''
  }
];

export const CLEAN_941_QUARTERS = Object.freeze([
  { box1: '130000.00', box2: '17225.00', box3: '125200.00', box7: '4800.00', box5: '130000.00' },
  { box1: '130000.00', box2: '17225.00', box3: '125200.00', box7: '4800.00', box5: '130000.00' },
  { box1: '130000.00', box2: '17225.00', box3: '125200.00', box7: '4800.00', box5: '130000.00' },
  { box1: '130000.00', box2: '17225.00', box3: '125200.00', box7: '4800.00', box5: '130000.00' }
]);

export function getCleanHospitalitySample() {
  const gen = generateEfw2File({
    submitter: DEFAULT_SUBMITTER,
    employer: DEFAULT_EMPLOYER,
    employees: CLEAN_EMPLOYEES,
    taxYear: 2026
  });
  return {
    id: 'ty2026-hospitality-clean',
    filename: 'ty2026-hospitality-clean.efw2',
    text: gen.text,
    quarters941: CLEAN_941_QUARTERS
  };
}

export function getAuditDefectsSample() {
  const brokenEmployees = [
    {
      ssn: '900112233', firstName: 'JORDAN', middleName: '', lastName: 'REED', suffix: '',
      deliveryAddress: '10 ERROR LN', city: 'AUSTIN', state: 'TX', zip: '78701',
      wagesTips: 19200000n, fedTaxWithheld: 3500000n, ssWages: 19200000n, ssTaxWithheld: 1190400n,
      medicareWages: 19200000n, medicareTaxWithheld: 278400n, ssTips: 0n,
      codeTP_cashTips: 410000n, codeTT_qualOvertime: 120000n,
      ttocPrimary: '', ttocSecondary: ''
    },
    {
      ssn: '234567892', firstName: 'SOPHIA', middleName: '', lastName: 'COLE', suffix: '',
      deliveryAddress: '20 AUDIT WAY', city: 'AUSTIN', state: 'TX', zip: '78702',
      wagesTips: 4800000n, fedTaxWithheld: 480000n, ssWages: 4800000n, ssTaxWithheld: 297600n,
      medicareWages: 4800000n, medicareTaxWithheld: 69600n, ssTips: 0n,
      ttocPrimary: 'AB9', ttocSecondary: ''
    }
  ];
  const gen = generateEfw2File({
    submitter: DEFAULT_SUBMITTER,
    employer: { ...DEFAULT_EMPLOYER, employerSignaturePin: 'S-123456-7' },
    employees: brokenEmployees,
    taxYear: 2026
  });
  const lines = gen.text.split('\r\n').filter((l) => l.length > 0);
  // Deliberately shorten second RW to 511 bytes & alter RT Box 1 total by +$125.50
  const rw2Idx = lines.findIndex((l) => l.startsWith('RW234567892'));
  if (rw2Idx >= 0) lines[rw2Idx] = lines[rw2Idx].slice(0, 511);
  const rtIdx = lines.findIndex((l) => l.startsWith('RT'));
  if (rtIdx >= 0) {
    const fakeBox1 = '000000024012550';
    lines[rtIdx] = lines[rtIdx].slice(0, 9) + fakeBox1 + lines[rtIdx].slice(24);
  }
  return {
    id: 'ty2026-audit-defects',
    filename: 'ty2026-audit-defects.efw2',
    text: `${lines.join('\r\n')}\r\n`
  };
}

export function getPayrollCsvSample() {
  const names = [
    ['123456781', 'ELENA', 'VANCE', '54200.00', '5180.00', '46000.00', '3360.40', '54200.00', '785.90', '8200.00', '2400.00', '500.00', '4200.00', '1000.00', '8200.00', '3150.00', '101'],
    ['234567892', 'MARCUS', 'CHEN', '68500.00', '7420.00', '62000.00', '4247.00', '68500.00', '993.25', '6500.00', '3600.00', '0.00', '5100.00', '0.00', '6500.00', '4800.00', '202'],
    ['345678913', 'PRIYA', 'NAIR', '184500.00', '31200.00', '184500.00', '11439.00', '184500.00', '2675.25', '0.00', '12500.00', '1500.00', '8400.00', '2500.00', '0.00', '0.00', ''],
    ['456789124', 'DEVON', 'BROOKS', '41000.00', '3150.00', '36500.00', '2542.00', '41000.00', '594.50', '4500.00', '0.00', '0.00', '0.00', '0.00', '4500.00', '2100.00', '104'],
    ['567891235', 'HANNAH', 'ORTIZ', '79000.00', '9850.00', '79000.00', '4898.00', '79000.00', '1145.50', '0.00', '0.00', '0.00', '6200.00', '0.00', '0.00', '0.00', ''],
    ['612345676', 'CALEB', 'WHITMAN', '92800.00', '12100.00', '92800.00', '5753.60', '92800.00', '1345.60', '0.00', '5500.00', '0.00', '5400.00', '0.00', '0.00', '0.00', ''],
    ['623456787', 'AMARA', 'OKAFOR', '58400.00', '5920.00', '52400.00', '3620.80', '58400.00', '846.80', '6000.00', '1800.00', '400.00', '3900.00', '500.00', '6000.00', '2650.00', '101'],
    ['634567898', 'LUCAS', 'MEYER', '61200.00', '6410.00', '61200.00', '3794.40', '61200.00', '887.40', '0.00', '3000.00', '0.00', '4800.00', '0.00', '0.00', '1950.00', ''],
    ['645678919', 'SOFIA', 'ALVAREZ', '47600.00', '4020.00', '42600.00', '2951.20', '47600.00', '690.20', '5000.00', '1200.00', '0.00', '3600.00', '0.00', '5000.00', '1800.00', '103'],
    ['656789121', 'NOAH', 'PATEL', '118000.00', '18600.00', '118000.00', '7316.00', '118000.00', '1711.00', '0.00', '8000.00', '1000.00', '6900.00', '1500.00', '0.00', '0.00', ''],
    ['678912342', 'CLAIRE', 'BENNETT', '52300.00', '4890.00', '48300.00', '3242.60', '52300.00', '758.35', '4000.00', '2000.00', '0.00', '4100.00', '0.00', '4000.00', '1450.00', '102'],
    ['689123453', 'OWEN', 'KOWALSKI', '74500.00', '8910.00', '74500.00', '4619.00', '74500.00', '1080.25', '0.00', '4100.00', '600.00', '5300.00', '0.00', '0.00', '2800.00', '']
  ];
  const rows = names.map((n, idx) => [
    '123456789', 'PACIFIC HARBOR BISTRO LLC', n[0], n[1], '', n[2], '',
    `${100 + idx} PIER AVE`, 'SEATTLE', 'WA', '98101',
    n[3], n[4], n[5], n[6], n[7], n[8],
    n[9], '0.00', '0.00',
    n[10], n[11], n[12], '0.00',
    '0.00', '0.00', '0.00', '0.00',
    '0.00', '0.00', n[13], n[14], n[15],
    '', '1', '', n[16], ''
  ]);
  return {
    id: 'ty2026-payroll-import',
    filename: 'ty2026-payroll-import.csv',
    text: buildSafeCsv(EMPLOYEE_CSV_COLUMNS, rows)
  };
}
