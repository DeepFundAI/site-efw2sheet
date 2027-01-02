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
import {
  resolveAttribution, buildAttributedCheckoutUrl, verifyOfflineLicenseToken,
  loadVerifiedStoredLicense, saveStoredLicenseToken, clearStoredLicenseToken,
  consumeUnlockHashAndVerify
} from './offline-license.mjs';
import {
  isEfw2CheckoutEnabled, getMaxFreeEmployees, evaluateEfw2ExportGate
} from './license-gate.mjs';
import {
  filterIssuesBySeverity, buildRedactedAuditSummary
} from './audit-summary.mjs';

const $ = (id) => document.getElementById(id);

const state = {
  activeTab: 'inspect',
  taxYear: 2026,
  revealSsn: false,
  inspectFilename: '',
  inspectText: '',
  inspectIsSynthetic: true,
  parsed: parseEfw2Text(''),
  validation: { passed: true, errorCount: 0, warningCount: 0, issues: [] },
  selectedRecordIdx: 0,
  highlightRange: null,
  genEmployees: [],
  genCsvErrors: [],
  genIsSynthetic: true,
  genResult: null,
  genValidation: null,
  quarters941: CLEAN_941_QUARTERS.map((q) => ({ ...q })),
  lastReconcile: null,
  attribution: { source: '', campaign: '' },
  license: { active: false, payload: null, reason: 'none' },
  gateNotice: '',
  issueSeverityFilter: 'ALL'
};

function getLicenseOpts() {
  const cfg = window.EFW2SHEET_CHECKOUT_CONFIG || {};
  const lic = cfg.offlineLicense || {};
  return {
    expectedApp: lic.appId || 'efw2',
    storageKey: lic.storageKey || 'efw2sheet_offline_license_v1',
    allowedTiers: lic.allowedTiers || ['single_ein', 'firm_multi_ein'],
    publicKeyJwk: lic.publicKeyJwk || null
  };
}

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

function syncSeverityFilterUi() {
  const errs = state.validation.errorCount || 0;
  const warns = state.validation.warningCount || 0;
  const total = (state.validation.issues || []).length;
  const btnAll = $('sevFilterAll');
  const btnFatal = $('sevFilterFatal');
  const btnWarn = $('sevFilterWarning');
  if (btnAll) btnAll.textContent = `All (${total})`;
  if (btnFatal) btnFatal.textContent = `Fatal (${errs})`;
  if (btnWarn) btnWarn.textContent = `Warning (${warns})`;
  document.querySelectorAll('.sev-filter-btn').forEach((btn) => {
    const on = btn.dataset.sev === state.issueSeverityFilter;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function renderIssuesView() {
  syncSeverityFilterUi();
  const filtered = filterIssuesBySeverity(state.validation.issues || [], state.issueSeverityFilter);
  const emptyText = state.validation.issues.length > 0
    ? `0 ${state.issueSeverityFilter === 'ERROR' ? 'fatal errors' : 'warnings'} in current filter (${state.validation.issues.length} total findings).`
    : '0 errors, 0 warnings — Ready for official SSA AccuWage Online verification.';
  renderIssuesTable($('issuesBody'), filtered, (iss) => {
    const idx = state.parsed.records.findIndex((r) => r.lineNo === iss.lineNo);
    if (idx >= 0) {
      state.selectedRecordIdx = idx;
      const m = /^(\d+)(?:-(\d+))?$/.exec(iss.pos || '');
      state.highlightRange = m ? { start: parseInt(m[1], 10), end: parseInt(m[2] || m[1], 10) } : null;
      renderSliceInspector($('sliceSelect'), $('rawStrip'), $('sliceBody'), state.parsed, state.selectedRecordIdx, state.highlightRange);
    }
  }, emptyText);
}

function renderValueBarNode(node, headline, detail) {
  if (!node) return;
  const cfg = window.EFW2SHEET_CHECKOUT_CONFIG;
  if (!cfg || !isEfw2CheckoutEnabled(cfg) || state.license.active) {
    node.hidden = true;
    clearEl(node);
    return;
  }
  const single = cfg.plannedPricing?.singleEinLifetime;
  const firm = cfg.plannedPricing?.firmMultiEinLifetime;
  const singleHref = buildAttributedCheckoutUrl(single?.checkoutUrl, state.attribution);
  const firmHref = buildAttributedCheckoutUrl(firm?.checkoutUrl, state.attribution);
  if (!singleHref && !firmHref) {
    node.hidden = true;
    clearEl(node);
    return;
  }
  clearEl(node);
  node.hidden = false;
  const actions = [];
  if (singleHref) {
    actions.push(el('a', {
      className: 'btn btn-primary',
      href: singleHref,
      target: '_blank',
      rel: 'noopener noreferrer',
      text: `Unlock Single EIN · $${single.priceUsd.toFixed(2)} once`
    }));
  }
  if (firmHref) {
    actions.push(el('a', {
      className: 'btn',
      href: firmHref,
      target: '_blank',
      rel: 'noopener noreferrer',
      text: `CPA Firm · $${firm.priceUsd.toFixed(2)} once`
    }));
  }
  node.appendChild(el('div', { className: 'value-bar-copy' }, [
    el('strong', { text: headline }),
    el('span', { text: detail })
  ]));
  node.appendChild(el('div', { className: 'value-bar-actions' }, actions));
}

function renderValueBars() {
  const cfg = window.EFW2SHEET_CHECKOUT_CONFIG;
  const freeMax = getMaxFreeEmployees(cfg);
  const errs = state.validation.errorCount || 0;
  const warns = state.validation.warningCount || 0;
  const empCount = aggregateW2TotalsFromParsed(state.parsed).employeeCount;
  const inspectHeadline = (errs + warns) > 0
    ? `Caught ${errs} fatal & ${warns} warning Pre-AccuWage issue(s) locally — unlock unlimited live W-2 & Form 941 exports (free tier caps live exports at ${freeMax} employees).`
    : `Checked ${empCount} W-2 employee record(s) in RAM with 0 fatal errors — unlock unlimited live EFW2 & Form 941 exports (free tier caps live exports at ${freeMax} employees).`;
  const trustLine = 'One-time license (vs. $399/yr software) · 14-day full refund · 3-step offline unlock via activate.deepfundai.com (Buy -> Exchange Key -> Paste V1 code).';
  renderValueBarNode($('efw2ValueBarInspect'), inspectHeadline, trustLine);

  const genCount = state.genEmployees.length;
  const genHeadline = genCount > freeMax
    ? `Loaded ${genCount} payroll rows (exceeds ${freeMax}-employee free live export limit) — unlock unlimited 512-byte TY2026 EFW2 exports once.`
    : `Free tier exports up to ${freeMax} live employees — need unlimited W-2s or multi-EIN firm batches before the Jan 31 SSA deadline?`;
  renderValueBarNode($('efw2ValueBarGenerate'), genHeadline, trustLine);
}

async function copyTextSafe(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const ta = el('textarea', { className: 'sr-only', readonly: 'readonly', text });
  document.body.appendChild(ta);
  ta.select();
  const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
  ta.remove();
  return Boolean(ok);
}

function recomputeInspector() {
  state.parsed = parseEfw2Text(state.inspectText);
  state.validation = validateParsedEfw2(state.parsed, { expectedYear: state.taxYear });
  const totals = aggregateW2TotalsFromParsed(state.parsed);
  renderKpis($('kpiGrid'), state.parsed, state.validation, totals);
  renderIssuesView();
  renderSliceInspector($('sliceSelect'), $('rawStrip'), $('sliceBody'), state.parsed, state.selectedRecordIdx, state.highlightRange);
  renderEmployeesTable($('empBody'), state.parsed, state.revealSsn);
  $('exportCsvBtn').disabled = totals.employeeCount === 0;
  if ($('copyAuditSummaryBtn')) $('copyAuditSummaryBtn').disabled = state.parsed.records.length === 0;
  if ($('copyAuditStatus')) $('copyAuditStatus').textContent = '';
  $('inspectStatus').className = 'notice';
  $('inspectStatus').textContent = state.inspectFilename
    ? `Loaded in RAM: ${state.inspectFilename} (${state.parsed.records.length} records)`
    : 'No EFW2 file loaded in RAM.';
  renderValueBars();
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
    renderValueBars();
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
  const inlineSingle = $('inlineBuySingleBtn');
  if (inlineSingle && cfg.plannedPricing?.singleEinLifetime?.checkoutUrl) {
    const href = buildAttributedCheckoutUrl(cfg.plannedPricing.singleEinLifetime.checkoutUrl, state.attribution);
    if (href) inlineSingle.setAttribute('href', href);
  }
  const inlineFirm = $('inlineBuyFirmBtn');
  if (inlineFirm && cfg.plannedPricing?.firmMultiEinLifetime?.checkoutUrl) {
    const href = buildAttributedCheckoutUrl(cfg.plannedPricing.firmMultiEinLifetime.checkoutUrl, state.attribution);
    if (href) inlineFirm.setAttribute('href', href);
  }
  renderValueBars();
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

function loadCsvString(csvText, label, isSynthetic = false) {
  const { records } = parseCsvText(csvText);
  const { employees, parseErrors } = mapCsvRowsToEmployees(records);
  state.genEmployees = employees;
  state.genCsvErrors = parseErrors;
  state.genIsSynthetic = Boolean(isSynthetic);
  $('genFileStatus').textContent = `Loaded ${employees.length} rows from ${label} in RAM.`;
  recomputeGenerator();
}

function clearRam() {
  state.inspectFilename = '';
  state.inspectText = '';
  state.inspectIsSynthetic = true;
  state.selectedRecordIdx = 0;
  state.highlightRange = null;
  state.genEmployees = [];
  state.genCsvErrors = [];
  state.genIsSynthetic = true;
  state.genResult = null;
  state.genValidation = null;
  state.gateNotice = '';
  state.issueSeverityFilter = 'ALL';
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

function openPricingWithNotice(message) {
  state.gateNotice = message || '';
  populatePricingModal();
  $('pricingModal').hidden = false;
}

function renderOfflineUnlockSection(cfg, checkoutOn) {
  const modalCard = $('pricingModal')?.querySelector('.modal-card');
  const anchorNote = $('pricingAnchorNote');
  if (!modalCard || !anchorNote) return;
  let section = $('offlineUnlockSection');
  if (!section) {
    section = el('div', { id: 'offlineUnlockSection', className: 'card mt-14' });
    modalCard.insertBefore(section, anchorNote);
  }
  clearEl(section);
  if (!checkoutOn && !state.license.active) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  const statusEl = el('p', {
    id: 'offlineLicenseStatus',
    className: state.license.active ? 'field-hint ok' : 'field-hint',
    text: state.license.active
      ? `Active offline license: ${state.license.payload.tier} (${state.license.payload.ord}) — verified locally via ECDSA P-256.`
      : 'Paste your signed offline code (V1....) to unlock unlimited live employees with Wi-Fi off.'
  });
  const codeInput = el('input', {
    id: 'offlineLicenseInput',
    type: 'text',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: 'V1.<payload>.<signature>'
  });
  const unlockBtn = el('button', { type: 'button', className: 'btn-primary', id: 'unlockOfflineBtn', text: 'Unlock Offline' });
  unlockBtn.addEventListener('click', async () => {
    const raw = codeInput.value.trim();
    if (!raw) {
      statusEl.className = 'field-hint err';
      statusEl.textContent = 'Paste your V1 offline license code first.';
      return;
    }
    const opts = getLicenseOpts();
    const res = await verifyOfflineLicenseToken(raw, opts);
    if (!res.ok) {
      statusEl.className = 'field-hint err';
      statusEl.textContent = `Offline license verification failed (${res.reason}).`;
      return;
    }
    saveStoredLicenseToken(opts.storageKey, res.token);
    state.license = { active: true, payload: res.payload, reason: 'ok' };
    state.gateNotice = '';
    populatePricingModal();
  });
  const toolbarChildren = [unlockBtn];
  const portalUrl = cfg.offlineLicense?.activationPortalUrl;
  if (portalUrl && checkoutOn) {
    toolbarChildren.push(el('a', {
      className: 'btn',
      href: portalUrl,
      target: '_blank',
      rel: 'noopener noreferrer',
      text: 'Exchange Creem Key'
    }));
  }
  if (state.license.active) {
    const clearBtn = el('button', { type: 'button', className: 'btn-ghost', id: 'clearOfflineLicenseBtn', text: 'Remove License' });
    clearBtn.addEventListener('click', () => {
      clearStoredLicenseToken(getLicenseOpts().storageKey);
      state.license = { active: false, payload: null, reason: 'cleared' };
      populatePricingModal();
    });
    toolbarChildren.push(clearBtn);
  }
  section.appendChild(el('div', { className: 'field' }, [
    el('label', { for: 'offlineLicenseInput', text: 'Offline License Code (Zero Network · ECDSA P-256)' }),
    codeInput
  ]));
  section.appendChild(el('div', { className: 'toolbar mt-14' }, toolbarChildren));
  section.appendChild(statusEl);
}

function populatePricingModal() {
  const cfg = window.EFW2SHEET_CHECKOUT_CONFIG;
  if (!cfg) return;
  const checkoutOn = isEfw2CheckoutEnabled(cfg);
  const modalNotice = $('pricingModal')?.querySelector('.notice');
  if (modalNotice) {
    if (state.gateNotice) {
      modalNotice.className = 'notice notice-err';
      modalNotice.textContent = state.gateNotice;
    } else if (state.license.active) {
      modalNotice.className = 'notice';
      modalNotice.textContent = `Offline License Active (${state.license.payload.tier}): unlimited live reverse Excel CSV, 512-byte EFW2 & Form 941 exports unlocked locally.`;
    } else if (checkoutOn) {
      modalNotice.className = 'notice';
      modalNotice.textContent = `Free tier includes up to ${getMaxFreeEmployees(cfg)} live employees for reverse Excel CSV, batch repair reports, CSV->EFW2, and Form 941 exports. Synthetic samples and full on-screen Pre-AccuWage error lists remain unlimited free.`;
    }
  }
  const grid = $('pricingTiers');
  clearEl(grid);
  for (const plan of [cfg.plannedPricing.singleEinLifetime, cfg.plannedPricing.firmMultiEinLifetime]) {
    const children = [
      el('h4', { text: plan.name }),
      el('div', { className: 'price-num', text: `$${plan.priceUsd.toFixed(2)} once` }),
      el('ul', {}, plan.includes.map((inc) => el('li', { text: inc })))
    ];
    if (checkoutOn && plan.checkoutUrl) {
      const buyHref = buildAttributedCheckoutUrl(plan.checkoutUrl, state.attribution);
      if (buyHref) {
        children.push(el('a', {
          className: 'btn btn-primary mt-14',
          href: buyHref,
          target: '_blank',
          rel: 'noopener noreferrer',
          text: `Buy ${plan.name}`
        }));
      }
    }
    grid.appendChild(el('div', { className: 'price-tier' }, children));
  }
  renderOfflineUnlockSection(cfg, checkoutOn);
  $('pricingAnchorNote').textContent = cfg.plannedPricing.competitorAnchorNote;
  $('pricingLegalNote').textContent = cfg.legalDisclaimer;
  const pricingBtn = $('openPricingBtn');
  if (pricingBtn) {
    if (state.license.active) {
      pricingBtn.textContent = 'Licensed (Offline)';
    } else {
      clearEl(pricingBtn);
      pricingBtn.append('Pricing', el('span', { className: 'hide-sm', text: ' · From $24.90' }));
    }
  }
  const inlineSingle = $('inlineBuySingleBtn');
  if (inlineSingle && cfg.plannedPricing?.singleEinLifetime?.checkoutUrl) {
    const href = buildAttributedCheckoutUrl(cfg.plannedPricing.singleEinLifetime.checkoutUrl, state.attribution);
    if (href) inlineSingle.setAttribute('href', href);
  }
  const inlineFirm = $('inlineBuyFirmBtn');
  if (inlineFirm && cfg.plannedPricing?.firmMultiEinLifetime?.checkoutUrl) {
    const href = buildAttributedCheckoutUrl(cfg.plannedPricing.firmMultiEinLifetime.checkoutUrl, state.attribution);
    if (href) inlineFirm.setAttribute('href', href);
  }
  renderValueBars();
}

async function initOfflineLicense() {
  const opts = getLicenseOpts();
  const fromHash = await consumeUnlockHashAndVerify(opts);
  if (fromHash.attempted) {
    if (fromHash.ok) {
      state.license = { active: true, payload: fromHash.payload, reason: 'ok' };
      state.gateNotice = '';
      populatePricingModal();
      return;
    }
    state.gateNotice = `Offline unlock link was rejected (${fromHash.reason}).`;
    populatePricingModal();
    $('pricingModal').hidden = false;
  }
  const stored = await loadVerifiedStoredLicense(opts);
  state.license = stored;
  populatePricingModal();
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
    state.inspectIsSynthetic = false;
    state.selectedRecordIdx = 0;
    state.highlightRange = null;
    recomputeInspector();
  });
  $('loadCleanBtn').addEventListener('click', () => {
    const s = getCleanHospitalitySample();
    state.inspectFilename = s.filename;
    state.inspectText = s.text;
    state.inspectIsSynthetic = true;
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
    state.inspectIsSynthetic = true;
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
    const cfg = window.EFW2SHEET_CHECKOUT_CONFIG;
    const empCount = aggregateW2TotalsFromParsed(state.parsed).employeeCount;
    const gate = evaluateEfw2ExportGate({
      checkoutEnabled: isEfw2CheckoutEnabled(cfg),
      licenseActive: state.license.active,
      isSyntheticSample: state.inspectIsSynthetic,
      employeeCount: empCount,
      maxFreeEmployees: getMaxFreeEmployees(cfg),
      action: 'reverse_csv'
    });
    const csv = exportParsedToSafeCsv(state.parsed, {
      maxEmployees: gate.truncated ? gate.maxExportRows : null
    });
    downloadTextFile(`efw2-reversed-ty${state.taxYear}.csv`, csv, 'text/csv;charset=utf-8');
    if (gate.truncated) {
      const statusEl = $('inspectStatus');
      if (statusEl) {
        statusEl.className = 'notice notice-err';
        statusEl.textContent = gate.message;
      }
      openPricingWithNotice(gate.message);
    }
  });
  document.querySelectorAll('.sev-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.issueSeverityFilter = btn.dataset.sev || 'ALL';
      renderIssuesView();
    });
  });
  const copyAuditBtn = $('copyAuditSummaryBtn');
  if (copyAuditBtn) {
    copyAuditBtn.addEventListener('click', async () => {
      const cfg = window.EFW2SHEET_CHECKOUT_CONFIG;
      const empCount = aggregateW2TotalsFromParsed(state.parsed).employeeCount;
      const gate = evaluateEfw2ExportGate({
        checkoutEnabled: isEfw2CheckoutEnabled(cfg),
        licenseActive: state.license.active,
        isSyntheticSample: state.inspectIsSynthetic,
        employeeCount: empCount,
        maxFreeEmployees: getMaxFreeEmployees(cfg),
        action: 'audit_summary_export'
      });
      const summary = buildRedactedAuditSummary(state.parsed, state.validation, {
        taxYear: state.taxYear,
        severityFilter: state.issueSeverityFilter,
        maxEmployees: gate.truncated ? gate.maxExportRows : null
      });
      const status = $('copyAuditStatus');
      try {
        await copyTextSafe(summary);
        if (status) {
          status.className = gate.truncated ? 'field-hint err' : 'field-hint ok';
          status.textContent = gate.truncated
            ? `Copied redacted report for first ${gate.maxExportRows} live employees (0 SSNs / 0 names). Unlock full Excel CSV & unlimited live employees — $24.90 once.`
            : 'Copied redacted audit summary (0 SSNs / 0 names / 0 wage figures).';
        }
      } catch {
        if (status) {
          status.className = 'field-hint err';
          status.textContent = 'Clipboard permission blocked by browser; retry after focusing the page.';
        }
      }
    });
  }

  $('csvFileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    loadCsvString(await file.text(), file.name, false);
  });
  $('loadCsvSampleBtn').addEventListener('click', () => {
    const s = getPayrollCsvSample();
    loadCsvString(s.text, s.filename, true);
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
    const cfg = window.EFW2SHEET_CHECKOUT_CONFIG;
    const gate = evaluateEfw2ExportGate({
      checkoutEnabled: isEfw2CheckoutEnabled(cfg),
      licenseActive: state.license.active,
      isSyntheticSample: state.genIsSynthetic,
      employeeCount: state.genResult.employeeCount,
      maxFreeEmployees: getMaxFreeEmployees(cfg),
      action: 'efw2_export'
    });
    if (!gate.allowed) {
      $('genFileStatus').className = 'notice notice-err';
      $('genFileStatus').textContent = gate.message;
      openPricingWithNotice(gate.message);
      return;
    }
    downloadTextFile(`W2REPORT-TY${state.taxYear}.txt`, state.genResult.text, 'text/plain;charset=ascii');
  });
  $('sendToInspectBtn').addEventListener('click', () => {
    recomputeGenerator();
    if (!state.genResult || state.genCsvErrors.length > 0) return;
    state.inspectFilename = `generated-TY${state.taxYear}.efw2`;
    state.inspectText = state.genResult.text;
    state.inspectIsSynthetic = state.genIsSynthetic;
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
  const check941Gate = () => {
    const cfg = window.EFW2SHEET_CHECKOUT_CONFIG;
    const empCount = aggregateW2TotalsFromParsed(state.parsed).employeeCount;
    const gate = evaluateEfw2ExportGate({
      checkoutEnabled: isEfw2CheckoutEnabled(cfg),
      licenseActive: state.license.active,
      isSyntheticSample: state.inspectIsSynthetic,
      employeeCount: empCount,
      maxFreeEmployees: getMaxFreeEmployees(cfg),
      action: 'form941_export'
    });
    if (!gate.allowed) {
      const notice = $('reconcileNotice');
      if (notice) {
        notice.hidden = false;
        notice.className = 'notice notice-err';
        notice.textContent = gate.message;
      }
      openPricingWithNotice(gate.message);
      return false;
    }
    return true;
  };
  $('export941CsvBtn').addEventListener('click', () => {
    if (!state.lastReconcile || !check941Gate()) return;
    downloadTextFile(`form941-reconciliation-ty${state.taxYear}.csv`, exportReconcileCsv(state.lastReconcile), 'text/csv;charset=utf-8');
  });
  $('export941JsonBtn').addEventListener('click', () => {
    if (!state.lastReconcile || !check941Gate()) return;
    downloadTextFile(`form941-reconciliation-ty${state.taxYear}.json`, exportReconcileJson(state.lastReconcile, { taxYear: state.taxYear }), 'application/json');
  });

  state.attribution = resolveAttribution(window.location.search, { storageKey: 'efw2sheet_attr_v1' });
  populatePricingModal();
  $('openPricingBtn').addEventListener('click', () => {
    state.gateNotice = '';
    populatePricingModal();
    $('pricingModal').hidden = false;
  });
  const inlineUnlockBtn = $('inlineUnlockModalBtn');
  if (inlineUnlockBtn) {
    inlineUnlockBtn.addEventListener('click', () => {
      state.gateNotice = '';
      populatePricingModal();
      $('pricingModal').hidden = false;
    });
  }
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
    window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash || ''}`);
  }
  const clean = getCleanHospitalitySample();
  state.inspectFilename = clean.filename;
  state.inspectText = clean.text;
  state.inspectIsSynthetic = true;
  state.quarters941 = clean.quarters941.map((q) => ({ ...q }));
  renderForm941Grid($('q941GridBody'), state.quarters941, onQuarterChange);
  if (qSample === 'defects') {
    const def = getAuditDefectsSample();
    state.inspectFilename = def.filename;
    state.inspectText = def.text;
    state.inspectIsSynthetic = true;
  } else if (qSample === 'csv') {
    const csvS = getPayrollCsvSample();
    loadCsvString(csvS.text, csvS.filename, true);
  }
  recomputeInspector();
  recomputeGenerator();
  if (qTab && ['inspect', 'generate', 'reconcile'].includes(qTab)) switchTab(qTab);
  void initOfflineLicense();
}

init();
