// EFW2 Reverse Parser (SSA Pub 42-007 512-byte fixed-width reader with 1-based line & slice tracking).

import { RECORD_LENGTH, RECORD_SCHEMAS, isPrintableAscii } from './efw2-spec.mjs';
import { parseEfw2MoneyField } from './cents.mjs';

export function sliceRecordFields(rawLine, recordType) {
  const schema = RECORD_SCHEMAS[recordType];
  if (!schema) return [];
  const line = String(rawLine ?? '');
  return schema.map((fld) => {
    const raw = line.slice(fld.start - 1, fld.end);
    let parsed = raw.trim();
    let moneyCents = null;
    let moneyOk = true;
    if (fld.type === 'money') {
      const m = parseEfw2MoneyField(raw);
      moneyCents = m.cents;
      moneyOk = m.ok;
      parsed = m.cents.toString();
    } else if (fld.type === 'count') {
      parsed = /^\d+$/.test(raw) ? String(parseInt(raw, 10)) : raw.trim();
    }
    return {
      key: fld.key,
      label: fld.label,
      box: fld.box,
      type: fld.type,
      start: fld.start,
      end: fld.end,
      len: fld.len,
      raw,
      parsed,
      moneyCents,
      moneyOk
    };
  });
}

function fieldsToObject(slices) {
  const data = {};
  const moneyErrors = [];
  for (const s of slices) {
    if (s.type === 'blank') continue;
    if (s.type === 'money') {
      data[s.key] = s.moneyCents;
      if (!s.moneyOk) moneyErrors.push({ key: s.key, start: s.start, end: s.end, raw: s.raw });
    } else if (s.type === 'count') {
      data[s.key] = /^\d+$/.test(s.raw) ? parseInt(s.raw, 10) : NaN;
    } else {
      data[s.key] = s.raw.trim();
    }
  }
  return { data, moneyErrors };
}

/**
 * Split raw EFW2 text while preserving 1-based line numbers, BOM detection, and CRLF vs LF tracking.
 */
function splitLinesWithEndings(text) {
  let src = String(text ?? '');
  const hasBom = src.charCodeAt(0) === 0xfeff;
  if (hasBom) src = src.slice(1);
  const lines = [];
  let lineNo = 1;
  let pos = 0;
  let crlfCount = 0;
  let lfOnlyCount = 0;
  while (pos < src.length) {
    const lf = src.indexOf('\n', pos);
    if (lf === -1) {
      lines.push({ lineNo, raw: src.slice(pos), ending: 'NONE' });
      break;
    }
    const isCrlf = lf > pos && src.charCodeAt(lf - 1) === 0x0d;
    const raw = isCrlf ? src.slice(pos, lf - 1) : src.slice(pos, lf);
    if (isCrlf) crlfCount += 1;
    else lfOnlyCount += 1;
    lines.push({ lineNo, raw, ending: isCrlf ? 'CRLF' : 'LF' });
    pos = lf + 1;
    lineNo += 1;
  }
  return { hasBom, lines, crlfCount, lfOnlyCount };
}

export function parseEfw2Text(rawText) {
  const { hasBom, lines, crlfCount, lfOnlyCount } = splitLinesWithEndings(rawText);
  const records = [];
  const leadingBlankLines = [];
  const trailingBlankLines = [];
  const stateRecords = [];
  const unknownRecords = [];
  const orphanRoRecords = [];
  const duplicateRoRecords = [];
  const employers = [];

  let seenContent = false;
  let pendingBlanks = [];
  let currentEmployer = null;
  let lastEmployee = null;
  let raRecord = null;
  let rfRecord = null;

  for (const item of lines) {
    if (item.raw.trim() === '') {
      if (!seenContent) {
        leadingBlankLines.push(item.lineNo);
      } else {
        pendingBlanks.push(item.lineNo);
      }
      continue;
    }
    seenContent = true;
    if (pendingBlanks.length > 0) {
      pendingBlanks = [];
    }
    const recType = item.raw.slice(0, 2);
    const asciiOk = isPrintableAscii(item.raw);
    const byteLen = item.raw.length;
    const known = Object.prototype.hasOwnProperty.call(RECORD_SCHEMAS, recType);

    if (recType === 'RS' || recType === 'RV') {
      const rec = {
        lineNo: item.lineNo,
        recordType: recType,
        raw: item.raw,
        byteLen,
        ending: item.ending,
        asciiOk,
        isStateRecord: true,
        stateCode: item.raw.slice(2, 4).trim(),
        data: {}
      };
      stateRecords.push(rec);
      records.push(rec);
      continue;
    }

    if (!known) {
      const rec = {
        lineNo: item.lineNo,
        recordType: recType || '??',
        raw: item.raw,
        byteLen,
        ending: item.ending,
        asciiOk,
        unknown: true,
        data: {}
      };
      unknownRecords.push(rec);
      records.push(rec);
      continue;
    }

    const slices = sliceRecordFields(item.raw, recType);
    const { data, moneyErrors } = fieldsToObject(slices);
    const rec = {
      lineNo: item.lineNo,
      recordType: recType,
      raw: item.raw,
      byteLen,
      ending: item.ending,
      asciiOk,
      data,
      moneyErrors
    };
    records.push(rec);

    if (recType === 'RA' && !raRecord) {
      raRecord = rec;
    } else if (recType === 'RE') {
      currentEmployer = {
        re: rec,
        employees: [],
        roRecords: [],
        rt: null,
        ru: null
      };
      employers.push(currentEmployer);
      lastEmployee = null;
    } else if (recType === 'RW') {
      const empEntry = { rw: rec, ro: null };
      if (currentEmployer) currentEmployer.employees.push(empEntry);
      lastEmployee = empEntry;
    } else if (recType === 'RO') {
      if (currentEmployer) currentEmployer.roRecords.push(rec);
      if (!currentEmployer || !lastEmployee) {
        orphanRoRecords.push(rec);
      } else if (lastEmployee.ro) {
        duplicateRoRecords.push(rec);
      } else {
        lastEmployee.ro = rec;
      }
    } else if (recType === 'RT') {
      if (currentEmployer && !currentEmployer.rt) currentEmployer.rt = rec;
      lastEmployee = null;
    } else if (recType === 'RU') {
      if (currentEmployer && !currentEmployer.ru) currentEmployer.ru = rec;
      lastEmployee = null;
    } else if (recType === 'RF' && !rfRecord) {
      rfRecord = rec;
      lastEmployee = null;
    }
  }

  if (pendingBlanks.length > 0) {
    trailingBlankLines.push(...pendingBlanks);
  }

  return {
    hasBom,
    crlfCount,
    lfOnlyCount,
    totalLines: lines.length,
    leadingBlankLines,
    trailingBlankLines,
    records,
    ra: raRecord,
    rf: rfRecord,
    employers,
    stateRecords,
    unknownRecords,
    orphanRoRecords,
    duplicateRoRecords,
    expectedLength: RECORD_LENGTH
  };
}
