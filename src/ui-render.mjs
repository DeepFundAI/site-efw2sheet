// Workbench UI Renderers for Inspect/Reverse, Byte Slicer, Generator Preview, Form 941 & Pricing.

import { el, clearEl, maskSsn, formatEin } from './ui-dom.mjs';
import { formatUsd } from './cents.mjs';
import { sliceRecordFields } from './efw2-parser.mjs';
import { RECONCILE_LINES } from './reconcile-941.mjs';

export function renderKpis(container, parsed, validation, totals) {
  clearEl(container);
  const hasRecords = parsed.records.length > 0;
  const gateVal = !hasRecords
    ? 'IDLE (NO FILE)'
    : (validation.passed ? `PASS (${validation.warningCount}W)` : `${validation.errorCount}E / ${validation.warningCount}W`);
  const strict512Val = !hasRecords
    ? 'NO FILE'
    : (parsed.records.every((r) => r.byteLen === 512 && r.asciiOk) && parsed.lfOnlyCount === 0 ? 'STRICT 512B' : 'DEFECT FOUND');
  const items = [
    { label: 'Records / Employers', val: `${parsed.records.length} / ${parsed.employers.length}` },
    { label: 'Employees (RW)', val: String(totals.employeeCount) },
    { label: 'Total Box 1 Wages', val: formatUsd(totals.wagesTips) },
    { label: 'Pre-AccuWage Gate', val: gateVal },
    { label: '512-Byte CRLF', val: strict512Val }
  ];
  for (const it of items) {
    container.appendChild(el('div', { className: 'kpi' }, [
      el('div', { className: 'kpi-label', text: it.label }),
      el('div', { className: 'kpi-val', text: it.val })
    ]));
  }
}

export function renderIssuesTable(tbody, issues, onSelectIssue, emptyText = '') {
  clearEl(tbody);
  if (issues.length === 0) {
    tbody.appendChild(el('tr', {}, [
      el('td', {
        colspan: '5',
        className: 'status-ok',
        'data-label': 'Status',
        text: emptyText || '0 errors, 0 warnings — Ready for official SSA AccuWage Online verification.'
      })
    ]));
    return;
  }
  for (const iss of issues) {
    const tr = el('tr', { className: 'issue-row', onClick: () => onSelectIssue(iss) }, [
      el('td', { className: iss.severity === 'ERROR' ? 'sev-err' : 'sev-warn', 'data-label': 'Severity', text: iss.severity }),
      el('td', { className: 'mono', 'data-label': 'Code', text: iss.code }),
      el('td', { className: 'mono', 'data-label': 'Line / Rec', text: `L${iss.lineNo} (${iss.recordType})` }),
      el('td', { className: 'mono', 'data-label': 'Bytes', text: iss.pos }),
      el('td', { 'data-label': 'Detail', text: iss.message })
    ]);
    tbody.appendChild(tr);
  }
}

export function renderSliceInspector(selectEl, rawEl, tbody, parsed, selectedIndex, highlightRange) {
  clearEl(selectEl);
  clearEl(rawEl);
  clearEl(tbody);
  if (parsed.records.length === 0) {
    rawEl.textContent = 'Load an EFW2 file or sample to inspect exact 1-512 byte positions.';
    return;
  }
  const safeIdx = Math.min(Math.max(0, selectedIndex), parsed.records.length - 1);
  parsed.records.forEach((r, i) => {
    const label = `Line ${r.lineNo} · ${r.recordType} · ${r.byteLen}B${r.data?.lastName ? ` · ${r.data.firstName} ${r.data.lastName}` : ''}`;
    const opt = el('option', { value: String(i), text: label });
    if (i === safeIdx) opt.selected = true;
    selectEl.appendChild(opt);
  });

  const rec = parsed.records[safeIdx];
  if (highlightRange && highlightRange.start >= 1 && highlightRange.end <= rec.raw.length) {
    const a = rec.raw.slice(0, highlightRange.start - 1);
    const b = rec.raw.slice(highlightRange.start - 1, highlightRange.end);
    const c = rec.raw.slice(highlightRange.end);
    rawEl.appendChild(document.createTextNode(a));
    rawEl.appendChild(el('span', { className: 'slice-highlight', text: b }));
    rawEl.appendChild(document.createTextNode(c));
  } else {
    rawEl.textContent = rec.raw;
  }

  const slices = sliceRecordFields(rec.raw, rec.recordType);
  if (slices.length === 0) {
    tbody.appendChild(el('tr', {}, [
      el('td', { colspan: '4', text: `${rec.recordType} record (${rec.byteLen} bytes) — non-federal or unrecognized record layout.` })
    ]));
    return;
  }
  for (const s of slices) {
    if (s.type === 'blank' && s.raw.trim() === '') continue;
    const isMoney = s.type === 'money';
    const displayVal = isMoney && s.moneyOk ? formatUsd(s.moneyCents) : s.parsed;
    const tr = el('tr', {}, [
      el('td', { className: 'mono', 'data-label': 'Bytes', text: `${s.start}-${s.end} (${s.len})` }),
      el('td', { 'data-label': 'Field', text: s.box ? `${s.label} [${s.box}]` : s.label }),
      el('td', { className: 'mono', 'data-label': 'Raw Slice', text: s.raw }),
      el('td', { className: isMoney ? 'num' : 'mono', 'data-label': 'Decoded', text: displayVal })
    ]);
    tbody.appendChild(tr);
  }
}

export function renderEmployeesTable(tbody, parsed, revealSsn) {
  clearEl(tbody);
  let count = 0;
  for (const blk of parsed.employers) {
    const ein = formatEin(blk.re?.data?.employerEin || '');
    for (const item of blk.employees) {
      count += 1;
      const rw = item.rw.data;
      const ro = item.ro ? item.ro.data : {};
      const box12Obbba = [
        ro.codeTP_cashTips > 0n ? `TP:${formatUsd(ro.codeTP_cashTips)}` : '',
        ro.codeTT_qualOvertime > 0n ? `TT:${formatUsd(ro.codeTT_qualOvertime)}` : '',
        ro.codeTA_trumpAcct > 0n ? `TA:${formatUsd(ro.codeTA_trumpAcct)}` : ''
      ].filter(Boolean).join(' ') || '—';
      const ttoc = [rw.ttocPrimary, rw.ttocSecondary].filter(Boolean).join('/') || '—';
      tbody.appendChild(el('tr', {}, [
        el('td', { className: 'mono', 'data-label': 'EIN', text: ein }),
        el('td', { className: 'mono', 'data-label': 'SSN', text: maskSsn(rw.ssn, revealSsn) }),
        el('td', { 'data-label': 'Employee', text: `${rw.firstName} ${rw.lastName}`.trim() }),
        el('td', { className: 'num', 'data-label': 'Box 1 Wages', text: formatUsd(rw.wagesTips) }),
        el('td', { className: 'num', 'data-label': 'Box 2 Fed Tax', text: formatUsd(rw.fedTaxWithheld) }),
        el('td', { className: 'num', 'data-label': 'Box 3 SS Wages', text: formatUsd(rw.ssWages) }),
        el('td', { className: 'num', 'data-label': 'Box 7 SS Tips', text: formatUsd(rw.ssTips) }),
        el('td', { className: 'mono', 'data-label': 'TY2026 RO (TP/TT/TA)', text: box12Obbba }),
        el('td', { className: 'mono', 'data-label': 'Box 14b TTOC', text: ttoc })
      ]));
    }
  }
  if (count === 0) {
    tbody.appendChild(el('tr', {}, [
      el('td', { colspan: '9', text: 'No employee RW records loaded.' })
    ]));
  }
}

export function renderReconcileResults(tbody, result) {
  clearEl(tbody);
  const hasErrors = (result.parseErrors || []).length > 0;
  const hasW2 = result.hasW2Data !== false;
  for (const r of result.rows) {
    let statusText = r.matched ? 'BALANCED' : 'MISMATCH';
    let statusClass = r.matched ? 'status-ok' : 'status-err';
    if (hasErrors) {
      statusText = 'PARSE ERROR';
      statusClass = 'status-err';
    } else if (!hasW2) {
      statusText = 'NO EFW2';
      statusClass = 'sev-warn';
    }
    tbody.appendChild(el('tr', {}, [
      el('td', { 'data-label': 'Form 941 Line', text: r.form941Label }),
      el('td', { className: 'mono', 'data-label': 'EFW2 Ref', text: r.w2Label }),
      el('td', { className: 'num', 'data-label': 'Sum Q1-Q4', text: formatUsd(r.sum941Cents) }),
      el('td', { className: 'num', 'data-label': 'EFW2 Total', text: formatUsd(r.w2Cents) }),
      el('td', { className: `num ${statusClass}`, 'data-label': 'Variance', text: formatUsd(r.diffCents) }),
      el('td', { className: statusClass, 'data-label': 'Status', text: statusText })
    ]));
  }
}

export function renderForm941Grid(tbody, quarters, onQuarterChange) {
  clearEl(tbody);
  for (const line of RECONCILE_LINES) {
    const tr = el('tr', {}, [el('td', { 'data-label': 'Line', text: line.form941Label })]);
    for (let q = 0; q < 4; q += 1) {
      const inp = el('input', {
        type: 'text',
        inputmode: 'decimal',
        className: 'q941-input',
        value: quarters[q][line.key] || '0.00',
        'aria-label': `Q${q + 1} ${line.form941Label}`
      });
      inp.addEventListener('input', (ev) => onQuarterChange(q, line.key, ev.target.value));
      inp.addEventListener('change', (ev) => onQuarterChange(q, line.key, ev.target.value));
      tr.appendChild(el('td', { 'data-label': `Q${q + 1}` }, [inp]));
    }
    tbody.appendChild(tr);
  }
}
