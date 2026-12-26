// EFW2Sheet Local v1.0.1 — Main Workbench Controller (100% RAM-Local, Zero Persistence).

import { parseEfw2Text } from './efw2-parser.mjs';
import { validateParsedEfw2 } from './efw2-validator.mjs';
import { generateEfw2File } from './efw2-generator.mjs';
import { parseCsvText, mapCsvRowsToEmployees, exportParsedToSafeCsv, buildBlankCsvTemplate } from './csv-tools.mjs';
import { aggregateW2TotalsFromParsed, reconcileForm941, exportReconcileCsv, exportReconcileJson } from './reconcile-941.mjs';
import { validateEmployerSignaturePin } from './efw2-spec.mjs';
import {
  DEFAULT_SUBMITTER, DEFAULT_EMPLOYER, CLEAN_941_QUARTERS,
  getCleanHospitalitySample, getAuditDefectsSample, getPayrollCsvSample
} from './samples.mjs';
import { el, clearEl, downloadTextFile, maskSsn } from './ui-dom.mjs';
import { formatUsd } from './cents.mjs';
import {
  renderKpis, renderIssuesTable, renderSliceInspector,
  renderEmployeesTable, renderReconcileResults, renderForm941Grid
} from './ui-render.mjs';

const $ = (id) => document.getElementById(id);

const state = {
  activeTab: 'inspect',
  taxYear: 2026,
  revealSsn: false,
  inspectFilename: '',
  inspectText: '',
  parsed: parseEfw2Text(''),
  validation: { passed: true, errorCount: 0, warningCount: 0, issues: [] },
  selectedRecordIdx: 0,
  highlightRange: null,
  genEmployees: [],
  genCsvErrors: [],
  genResult: null,
  genValidation: null,
  quarters941: CLEAN_941_QUARTERS.map((q) => ({ ...q })),
  lastReconcile: null
};

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const on = btn.dataset.tab === tab;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $('panelInspect').hidden = tab !== 'inspect';
  $('panelGenerate').hidden = tab !== 'generate';
  $('panelReconcile').hidden = tab !== 'reconcile';
}

function recomputeInspector() {
  state.parsed = parseEfw2Text(state.inspectText);
  state.validation = validateParsedEfw2(state.parsed, { expectedYear: state.taxYear });
  const totals = aggregateW2TotalsFromParsed(state.parsed);
  renderKpis($('kpiGrid'), state.parsed, state.validation, totals);
  renderIssuesTable($('issuesBody'), state.validation.issues, (iss) => {
    const idx = state.parsed.records.findIndex((r) => r.lineNo === iss.lineNo);
    if (idx >= 0) {
      state.selectedRecordIdx = idx;
      const m = /^(\d+)(?:-(\d+))?$/.exec(iss.pos || '');
      state.highlightRange = m ? { start: parseInt(m[1], 10), end: parseInt(m[2] || m[1], 10) } : null;
      renderSliceInspector($('sliceSelect'), $('rawStrip'), $('sliceBody'), state.parsed, state.selectedRecordIdx, state.highlightRange);
    }
  });
  renderSliceInspector($('sliceSelect'), $('rawStrip'), $('sliceBody'), state.parsed, state.selectedRecordIdx, state.highlightRange);
  renderEmployeesTable($('empBody'), state.parsed, state.revealSsn);
  $('exportCsvBtn').disabled = totals.employeeCount === 0;
  $('inspectStatus').textContent = state.inspectFilename
    ? `Loaded in RAM: ${state.inspectFilename} (${state.parsed.records.length} records)`
    : 'No EFW2 file loaded in RAM.';
  recompute941();
}

function readGeneratorForm() {
  return {
    submitter: {
      submitterEin: $('genSubEin').value,
      userId: $('genUserId').value,
      companyName: $('genEmpName').value,
      deliveryAddress: $('genAddress').value,
      city: $('genCity').value,
      state: $('genState').value,
      zip: $('genZip').value,
      contactName: $('genContactName').value,
      contactPhone: $('genContactPhone').value,
      contactEmail: $('genContactEmail').value
    },
    employer: {
      employerEin: $('genEmpEin').value,
      employerName: $('genEmpName').value,
      deliveryAddress: $('genAddress').value,
      city: $('genCity').value,
      state: $('genState').value,
      zip: $('genZip').value,
      kindOfEmployer: $('genKindEmp').value,
      employmentCode: $('genEmpCode').value,
      employerSignaturePin: $('genPin').value
    }
  };
}

function recomputeGenerator() {
  const pinRaw = $('genPin').value;
  const pinCheck = validateEmployerSignaturePin(pinRaw);
  const hint = $('pinHint');
  if (pinCheck.blank) {
    hint.textContent = 'Optional TY2026 RE 319-328 PIN (format S-XXXXXX-Y, Luhn checked).';
    hint.className = 'field-hint';
  } else if (pinCheck.valid) {
    hint.textContent = `Valid Luhn checksum (${pinRaw.trim()}).`;
    hint.className = 'field-hint ok';
  } else {
    hint.textContent = pinCheck.reason;
    hint.className = 'field-hint err';
  }

  const tbody = $('genPreviewBody');
  clearEl(tbody);
  for (const emp of state.genEmployees) {
    tbody.appendChild(el('tr', {}, [
      el('td', { className: 'mono', 'data-label': 'SSN', text: maskSsn(emp.ssn, state.revealSsn) }),
      el('td', { 'data-label': 'Employee', text: `${emp.firstName} ${emp.lastName}`.trim() }),
      el('td', { className: 'num', 'data-label': 'Box 1', text: formatUsd(emp.wagesTips) }),
      el('td', { className: 'num', 'data-label': 'Box 3 SS', text: formatUsd(emp.ssWages) }),
      el('td', { className: 'num', 'data-label': 'Box 7 Tips', text: formatUsd(emp.ssTips) }),
      el('td', { className: 'num', 'data-label': 'Code TP / TT', text: `${formatUsd(emp.codeTP_cashTips)} / ${formatUsd(emp.codeTT_qualOvertime)}` }),
      el('td', { className: 'mono', 'data-label': 'TTOC', text: emp.ttocPrimary || '—' })
    ]));
  }
  if (state.genEmployees.length === 0) {
    tbody.appendChild(el('tr', {}, [el('td', { colspan: '7', text: 'Upload a payroll CSV or click "Load 12-Employee TY2026 CSV Sample".' })]));
    state.genResult = null;
    state.genValidation = null;
    $('downloadEfw2Btn').disabled = true;
    $('sendToInspectBtn').disabled = true;
    $('genSummary').textContent = 'Waiting for payroll CSV rows.';
    return;
  }

  const statusEl = $('genFileStatus');
  if (state.genCsvErrors.length > 0) {
    state.genResult = null;
    state.genValidation = null;
    $('downloadEfw2Btn').disabled = true;
    $('sendToInspectBtn').disabled = true;
    const details = state.genCsvErrors.slice(0, 5).join(' | ');
    const more = state.genCsvErrors.length > 5 ? ` (+${state.genCsvErrors.length - 5} more)` : '';
    statusEl.className = 'notice notice-err';
    statusEl.textContent = `CSV parse error(s) — export blocked (never silently zeroed): ${details}${more}`;
    $('genSummary').textContent = `Generation blocked: ${state.genCsvErrors.length} invalid CSV value(s). Fix CSV errors above to enable 512-byte EFW2 export.`;
    return;
  }

  try {
    const { submitter, employer } = readGeneratorForm();
    state.genResult = generateEfw2File({ submitter, employer, employees: state.genEmployees, taxYear: state.taxYear });
    const checkParsed = parseEfw2Text(state.genResult.text);
    state.genValidation = validateParsedEfw2(checkParsed, { expectedYear: state.taxYear });
    $('downloadEfw2Btn').disabled = false;
    $('sendToInspectBtn').disabled = false;
    statusEl.className = 'notice';
    $('genSummary').textContent = `Generated ${state.genResult.lineCount} lines (${state.genResult.employeeCount} employees, 512B CRLF) · Pre-AccuWage: ${state.genValidation.errorCount}E / ${state.genValidation.warningCount}W`;
  } catch (err) {
    state.genResult = null;
    state.genValidation = null;
    $('downloadEfw2Btn').disabled = true;
    $('sendToInspectBtn').disabled = true;
    const msg = err && err.message ? err.message : String(err);
    statusEl.className = 'notice notice-err';
    statusEl.textContent = `Generation blocked — Error: ${msg}`;
    $('genSummary').textContent = `Generation blocked: ${msg}`;
  }
}

function recompute941() {
  const totals = aggregateW2TotalsFromParsed(state.parsed);
  state.lastReconcile = reconcileForm941(state.quarters941, totals);
  renderReconcileResults($('reconcileBody'), state.lastReconcile);
  const badge = $('reconcileBadge');
  const notice = $('reconcileNotice');
  if (state.lastReconcile.parseErrors.length > 0) {
    badge.textContent = `INPUT PARSE ERROR (${state.lastReconcile.parseErrors.length})`;
    badge.className = 'pill pill-err';
    if (notice) {
      notice.hidden = false;
      notice.className = 'notice notice-err';
      notice.textContent = `Form 941 parse error(s): ${state.lastReconcile.parseErrors.slice(0, 5).join(' | ')}`;
    }
  } else if (totals.employeeCount === 0) {
    badge.textContent = 'AWAITING EFW2 FILE';
    badge.className = 'pill';
    if (notice) {
      notice.hidden = false;
      notice.className = 'notice';
      notice.textContent = 'No EFW2 file loaded in RAM. Load or generate an EFW2 file before reconciling Form 941 totals.';
    }
  } else {
    badge.textContent = state.lastReconcile.balanced ? 'ALL 5 LINES BALANCED ($0.00)' : 'VARIANCE DETECTED';
    badge.className = `pill ${state.lastReconcile.balanced ? 'pill-ok' : 'pill-err'}`;
    if (notice) {
      notice.hidden = true;
      notice.textContent = '';
    }
  }
}

function loadCsvString(csvText, label) {
  const { records } = parseCsvText(csvText);
  const { employees, parseErrors } = mapCsvRowsToEmployees(records);
  state.genEmployees = employees;
  state.genCsvErrors = parseErrors;
  $('genFileStatus').textContent = `Loaded ${employees.length} rows from ${label} in RAM.`;
  recomputeGenerator();
}

function clearRam() {
  state.inspectFilename = '';
  state.inspectText = '';
  state.selectedRecordIdx = 0;
  state.highlightRange = null;
  state.genEmployees = [];
  state.genCsvErrors = [];
  state.genResult = null;
  state.genValidation = null;
  state.quarters941 = Array.from({ length: 4 }, () => ({ box1: '0.00', box2: '0.00', box3: '0.00', box7: '0.00', box5: '0.00' }));
  $('efw2FileInput').value = '';
  $('csvFileInput').value = '';
  $('genFileStatus').className = 'notice';
  $('genFileStatus').textContent = 'RAM cleared — 0 SSNs retained.';
  renderForm941Grid($('q941GridBody'), state.quarters941, onQuarterChange);
  recomputeInspector();
  recomputeGenerator();
}

function onQuarterChange(qIdx, key, val) {
  state.quarters941[qIdx][key] = val;
  recompute941();
}

function populatePricingModal() {
  const cfg = window.EFW2SHEET_CHECKOUT_CONFIG;
  if (!cfg) return;
  const grid = $('pricingTiers');
  clearEl(grid);
  for (const plan of [cfg.plannedPricing.singleEinLifetime, cfg.plannedPricing.firmMultiEinLifetime]) {
    grid.appendChild(el('div', { className: 'price-tier' }, [
      el('h4', { text: plan.name }),
      el('div', { className: 'price-num', text: `$${plan.priceUsd.toFixed(2)} once` }),
      el('ul', {}, plan.includes.map((inc) => el('li', { text: inc })))
    ]));
  }
  $('pricingAnchorNote').textContent = cfg.plannedPricing.competitorAnchorNote;
  $('pricingLegalNote').textContent = cfg.legalDisclaimer;
}

function init() {
  $('genSubEin').value = DEFAULT_SUBMITTER.submitterEin;
  $('genUserId').value = DEFAULT_SUBMITTER.userId;
  $('genEmpEin').value = DEFAULT_EMPLOYER.employerEin;
  $('genEmpName').value = DEFAULT_EMPLOYER.employerName;
  $('genAddress').value = DEFAULT_EMPLOYER.deliveryAddress;
  $('genCity').value = DEFAULT_EMPLOYER.city;
  $('genState').value = DEFAULT_EMPLOYER.state;
  $('genZip').value = DEFAULT_EMPLOYER.zip;
  $('genContactName').value = DEFAULT_SUBMITTER.contactName;
  $('genContactPhone').value = DEFAULT_SUBMITTER.contactPhone;
  $('genContactEmail').value = DEFAULT_SUBMITTER.contactEmail;
  $('genPin').value = DEFAULT_EMPLOYER.employerSignaturePin;

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  $('taxYearSelect').addEventListener('change', (e) => {
    state.taxYear = parseInt(e.target.value, 10) || 2026;
    recomputeInspector();
    recomputeGenerator();
  });
  $('revealSsnBtn').addEventListener('click', () => {
    state.revealSsn = !state.revealSsn;
    $('revealSsnBtn').textContent = state.revealSsn ? 'Mask SSNs' : 'Reveal SSNs';
    renderEmployeesTable($('empBody'), state.parsed, state.revealSsn);
    recomputeGenerator();
  });
  $('clearRamBtn').addEventListener('click', clearRam);

  $('efw2FileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    state.inspectFilename = file.name;
    state.inspectText = await file.text();
    state.selectedRecordIdx = 0;
    state.highlightRange = null;
    recomputeInspector();
  });
  $('loadCleanBtn').addEventListener('click', () => {
    const s = getCleanHospitalitySample();
    state.inspectFilename = s.filename;
    state.inspectText = s.text;
    state.selectedRecordIdx = 0;
    state.highlightRange = null;
    state.quarters941 = s.quarters941.map((q) => ({ ...q }));
    renderForm941Grid($('q941GridBody'), state.quarters941, onQuarterChange);
    recomputeInspector();
  });
  $('loadDefectBtn').addEventListener('click', () => {
    const s = getAuditDefectsSample();
    state.inspectFilename = s.filename;
    state.inspectText = s.text;
    state.selectedRecordIdx = 0;
    state.highlightRange = null;
    recomputeInspector();
  });
  $('sliceSelect').addEventListener('change', (e) => {
    state.selectedRecordIdx = parseInt(e.target.value, 10) || 0;
    state.highlightRange = null;
    renderSliceInspector($('sliceSelect'), $('rawStrip'), $('sliceBody'), state.parsed, state.selectedRecordIdx, null);
  });
  $('exportCsvBtn').addEventListener('click', () => {
    const csv = exportParsedToSafeCsv(state.parsed);
    downloadTextFile(`efw2-reversed-ty${state.taxYear}.csv`, csv, 'text/csv;charset=utf-8');
  });

  $('csvFileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    loadCsvString(await file.text(), file.name);
  });
  $('loadCsvSampleBtn').addEventListener('click', () => {
    const s = getPayrollCsvSample();
    loadCsvString(s.text, s.filename);
  });
  $('downloadTemplateBtn').addEventListener('click', () => {
    downloadTextFile('efw2sheet-ty2026-template.csv', buildBlankCsvTemplate(), 'text/csv;charset=utf-8');
  });
  ['genSubEin', 'genUserId', 'genEmpEin', 'genEmpName', 'genAddress', 'genCity', 'genState', 'genZip', 'genContactName', 'genContactPhone', 'genContactEmail', 'genKindEmp', 'genEmpCode', 'genPin'].forEach((id) => {
    $(id).addEventListener('input', recomputeGenerator);
    $(id).addEventListener('change', recomputeGenerator);
  });
  $('downloadEfw2Btn').addEventListener('click', () => {
    recomputeGenerator();
    if (!state.genResult || state.genCsvErrors.length > 0) return;
    downloadTextFile(`W2REPORT-TY${state.taxYear}.txt`, state.genResult.text, 'text/plain;charset=ascii');
  });
  $('sendToInspectBtn').addEventListener('click', () => {
    recomputeGenerator();
    if (!state.genResult || state.genCsvErrors.length > 0) return;
    state.inspectFilename = `generated-TY${state.taxYear}.efw2`;
    state.inspectText = state.genResult.text;
    state.selectedRecordIdx = 0;
    state.highlightRange = null;
    switchTab('inspect');
    recomputeInspector();
  });

  $('fill941MatchBtn').addEventListener('click', () => {
    const t = aggregateW2TotalsFromParsed(state.parsed);
    const split = (cents) => {
      const q = cents / 4n;
      const r = cents - q * 3n;
      const fmt = (c) => `${(c / 100n)}.${(c % 100n).toString().padStart(2, '0')}`;
      return [fmt(q), fmt(q), fmt(q), fmt(r)];
    };
    const b1 = split(t.wagesTips), b2 = split(t.fedTaxWithheld), b3 = split(t.ssWages), b7 = split(t.ssTips), b5 = split(t.medicareWages);
    state.quarters941 = [0, 1, 2, 3].map((i) => ({ box1: b1[i], box2: b2[i], box3: b3[i], box7: b7[i], box5: b5[i] }));
    renderForm941Grid($('q941GridBody'), state.quarters941, onQuarterChange);
    recompute941();
  });
  $('export941CsvBtn').addEventListener('click', () => {
    if (!state.lastReconcile) return;
    downloadTextFile(`form941-reconciliation-ty${state.taxYear}.csv`, exportReconcileCsv(state.lastReconcile), 'text/csv;charset=utf-8');
  });
  $('export941JsonBtn').addEventListener('click', () => {
    if (!state.lastReconcile) return;
    downloadTextFile(`form941-reconciliation-ty${state.taxYear}.json`, exportReconcileJson(state.lastReconcile, { taxYear: state.taxYear }), 'application/json');
  });

  populatePricingModal();
  $('openPricingBtn').addEventListener('click', () => { $('pricingModal').hidden = false; });
  $('closePricingBtn').addEventListener('click', () => { $('pricingModal').hidden = true; });
  $('pricingModal').addEventListener('click', (e) => { if (e.target === $('pricingModal')) $('pricingModal').hidden = true; });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('pricingModal').hidden) $('pricingModal').hidden = true;
  });

  // Deep-link handling with instant URL clean-up (zero cookies, zero query leak)
  const params = new URLSearchParams(window.location.search);
  const qTab = params.get('tab');
  const qSample = params.get('sample');
  if (qTab || qSample) {
    window.history.replaceState({}, '', window.location.pathname);
  }
  const clean = getCleanHospitalitySample();
  state.inspectFilename = clean.filename;
  state.inspectText = clean.text;
  state.quarters941 = clean.quarters941.map((q) => ({ ...q }));
  renderForm941Grid($('q941GridBody'), state.quarters941, onQuarterChange);
  if (qSample === 'defects') {
    const def = getAuditDefectsSample();
    state.inspectFilename = def.filename;
    state.inspectText = def.text;
  } else if (qSample === 'csv') {
    const csvS = getPayrollCsvSample();
    loadCsvString(csvS.text, csvS.filename);
  }
  recomputeInspector();
  recomputeGenerator();
  if (qTab && ['inspect', 'generate', 'reconcile'].includes(qTab)) switchTab(qTab);
}

init();
