import { db, backup } from './store.js';
import * as M from './model.js';
import { METRICS } from './weather.js';
import { utcOf, DOW, dow, ukParts, pad, addMonths, today, HOUR, daysInMonth, fmtMonth, MONTHS } from './time.js';

const KIND = { M: 'Migraine', H: 'Background headache', N: 'No pain' };
const optLabel = (item, v) => v == null ? '' : Array.isArray(v) ? (v.length ? v.map(x => item.opts.find(o => o[0] === x)?.[1] || x).join(', ') : 'None') : (l => /^\d+$/.test(l) ? +l : l)(item.opts.find(o => o[0] === v)?.[1] ?? v);
const IMPACT = { none: 'Not planned', fine: 'Unaffected', half: 'Half or more lost', missed: 'Missed' };
const medText = o => Object.entries(o || {}).filter(e => e[1] > 0).map(([id, n]) => `${M.medById(db, id)?.label || id} x${n}`).join(', ');
const LOST = ['None', 'Half day', 'Full day'];
const moment = ms => { const p = ukParts(ms); return `${p.date} ${pad(p.hour)}:00`; };

export function dailyColumns() {
  const c = [
    ['Date', 11, (d) => new Date(utcOf(d))], ['Day', 6, d => DOW[dow(d)].slice(0, 3)], ['Type', 20, d => KIND[M.kindOf(db, d)] || ''],
    ['Worst pain (0-10)', 11, (d, r) => r.worst ?? ''], ['Average pain (0-10)', 12, (d, r) => r.avg ?? ''], ['Severity', 11, (d, r) => { const b = M.severityFor(r); return b ? M.BANDS[b] : ''; }],
    ['Hours of pain', 10, d => { const h = M.hoursOn(db, d); return h == null ? '' : Math.round(h * 10) / 10; }], ['Symptoms', 30, (d, r) => (r.sym || []).map(s => M.SYMPTOMS.find(x => x[0] === s)?.[1] || s).join(', ')],
    ['Painkillers taken', 34, (d, r) => medText(r.acute)], ['Triptan day', 9, (d, r) => r.src === 'n1' ? '' : +M.tookKind(db, r, 'triptan')], ['Painkiller day', 11, (d, r) => r.src === 'n1' ? '' : +M.tookKind(db, r, 'painkiller')],
    ['Preventives taken', 34, (d, r) => medText(r.prev)], ['Period', 8, (d, r) => r.period == null ? '' : r.period ? 'Yes' : 'No'],
    ['Work or study', 16, (d, r) => IMPACT[r.impact?.work] || ''], ['Housework', 16, (d, r) => IMPACT[r.impact?.home] || ''], ['Family, social, leisure', 16, (d, r) => IMPACT[r.impact?.social] || ''], ['Time lost', 10, (d, r) => LOST[M.lostOf(r)] ?? ''],
  ];
  for (const g of M.GROUPS) for (const i of g.items) c.push([i.label && g.id !== 'signs' ? (i.id === 'foods' ? 'Foods noted' : i.label) : 'Early warning signs', i.multi ? 26 : 12, (d, r) => optLabel(i, r.x?.[g.id]?.[i.id])]);
  c.push(['Note', 40, (d, r) => r.note || ''], ['Source', 10, (d, r) => r.src === 'n1' ? 'N1 report' : 'This app']);
  // Weather stays at the end, so that adding it never shifts the columns already in a Google Sheet.
  if (db.settings.places?.length) { for (const m of METRICS) c.push([`${m.name} (${m.unit.trim()})`, 13, d => db.weather[d]?.v[m.i] ?? '']); c.push(['Weather for', 16, d => db.weather[d]?.n || '']); }
  return c;
}
const dailyDates = () => { const s = new Set([...db.days.keys()].filter(d => M.kindOf(db, d) != null || db.days.get(d).period != null)); for (const a of M.liveAttacks(db)) for (let ms = a.start; ms < M.effEnd(a); ms += 24 * HOUR) s.add(ukParts(ms).date); return [...s].sort(); };

export function csv() {
  const cols = dailyColumns(), q = v => { let s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v); if (/^[=+\-@]/.test(s) && isNaN(+s)) s = "'" + s; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [cols.map(c => q(c[0])).join(','), ...dailyDates().map(d => cols.map(c => q(c[2](d, db.days.get(d) || {}))).join(','))];
  return new Blob(['\ufeff' + lines.join('\r\n') + '\r\n'], { type: 'text/csv' });
}

export async function excel() {
  const { default: ExcelJS } = await import('exceljs/dist/exceljs.min.js');
  const wb = new ExcelJS.Workbook(); wb.creator = 'Headache diary'; wb.created = new Date();
  const sheet = (name, cols, rows, dateCols = []) => {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] });
    ws.columns = cols.map(([header, width]) => ({ header, width }));
    rows.forEach(r => ws.addRow(r));
    const h = ws.getRow(1); h.height = 32; h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.alignment = { wrapText: true, vertical: 'middle' };
    h.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5A3A48' } }; });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    dateCols.forEach(i => { ws.getColumn(i).numFmt = 'dd/mm/yyyy'; ws.getColumn(i).alignment = { horizontal: 'left' }; h.getCell(i).alignment = { wrapText: true, vertical: 'middle' }; });
    return ws;
  };
  const cols = dailyColumns(), dates = dailyDates();
  sheet('Daily', cols, dates.map(d => cols.map(c => { const v = c[2](d, db.days.get(d) || {}); return v === '' ? null : v; })), [1]);
  // Monthly
  const first = dates[0]?.slice(0, 7), last = dates.at(-1)?.slice(0, 7), months = []; if (first) for (let m = first; m <= last; m = addMonths(m, 1)) months.push(M.monthStats(db, m));
  const seen = months.filter(s => s.tracked);
  const N = v => v || 0;
  sheet('Monthly', [['Month', 11], ['Days recorded', 10], ['Migraine days', 10], ['Background headache days', 12], ['Pain-free days', 10], ['Migraine attacks', 10], ['Mild pain days', 9], ['Moderate pain days', 10], ['Severe pain days', 9], ['Half days lost', 9], ['Full days lost', 9], ['Triptan days (this app)', 12], ['Painkiller days (this app)', 13]],
    seen.map(s => [new Date(utcOf(s.month + '-01')), s.tracked, s.M, s.H, s.N, s.attacks, s.band[1], s.band[2], s.band[3], s.half, s.full, s.app ? s.triptan : null, s.app ? s.painkiller : null]), [1]).getColumn(1).numFmt = 'mmm yyyy';
  // Attacks
  const at = M.liveAttacks(db).sort((a, b) => a.start - b.start);
  sheet('Attacks', [['Start (UK time)', 17], ['End (UK time)', 17], ['Hours', 8], ['Type', 20], ['Worst pain', 9], ['Times estimated', 12]], at.map(a => {
    let w = null; for (const [d, r] of db.days) if (r.worst != null && M.covers(a, d)) w = Math.max(w ?? 0, r.worst);
    return [moment(a.start), a.end == null ? 'Not ended' : moment(a.end), a.end == null ? null : Math.round((a.end - a.start) / HOUR), KIND[a.kind] || '', w, a.startApprox || a.endApprox ? 'Yes' : 'No'];
  }));
  // Medicines
  const log = []; for (const d of dates) for (const x of M.takenOn(db.days.get(d))) log.push([new Date(utcOf(d)), M.medById(db, x.id)?.label || x.id, x.n, x.role === 'acute' ? 'Painkiller' : 'Preventive']);
  sheet('Medicine log', [['Date', 11], ['Medicine', 36], ['Amount', 9], ['Use', 12]], log, [1]);
  const own = dates.filter(d => { const r = db.days.get(d); return r && r.src !== 'n1' && (r.pain != null || M.takenOn(r).length); }), lim = Object.fromEntries(M.allUsage(db).map(u => [u.id, u.limit]));
  sheet('Medication use', [['Date', 11], ['Triptan day', 9], ['Painkiller day', 10], [`Triptan days in last 7 (limit ${lim.triptan7})`, 15], [`Triptan days in last 30 (limit ${lim.triptan30})`, 15], [`Painkiller days in last 30 (limit ${lim.painkiller30})`, 16], ['Over a limit', 9], ['Days filled in, of the last 30', 13]], own.map(d => { const u = M.allUsage(db, d), r = db.days.get(d); return [new Date(utcOf(d)), +M.tookKind(db, r, 'triptan'), +M.tookKind(db, r, 'painkiller'), ...u.map(x => x.count), u.some(x => x.state === 'over') ? 'Yes' : 'No', u[1].recorded]; }), [1]);
  const mm = []; for (const s of seen) for (const x of [...s.meds.values()].sort((a, b) => b.days - a.days)) mm.push([new Date(utcOf(s.month + '-01')), x.label, { acute: 'Painkiller', preventive: 'Preventive', other: 'Other' }[x.role], x.days, N(x.units) || null, s.n1 ? 'N1 report' : 'This app']);
  sheet('Medicines by month', [['Month', 11], ['Medicine', 30], ['Use', 12], ['Days taken', 9], ['Units', 9], ['Source', 11]], mm, [1]).getColumn(1).numFmt = 'mmm yyyy';
  // MIDAS
  const rows = []; const b = db.settings.midasBase;
  if (b) { const s = b.q.reduce((x, y) => x + y, 0), g = M.midasGrade(s); rows.push([new Date(utcOf(b.date)), 'Your starting answers', ...b.q, s, g.grade, b.a ?? null, b.b ?? null, null, null]); }
  const appDays = dates.filter(d => { const r = db.days.get(d); return r && r.src !== 'n1' && r.pain != null; });
  if (appDays.length) { const ends = new Set([today()]); for (let m = appDays[0].slice(0, 7); m < today().slice(0, 7); m = addMonths(m, 1)) ends.add(`${m}-${pad(daysInMonth(m))}`); for (const e of [...ends].sort()) { const s = M.midas(db, e); rows.push([new Date(utcOf(e)), 'Worked out from daily answers', ...s.q, s.score, s.grade, s.painDays, s.avg == null ? null : Math.round(s.avg * 10) / 10, s.tracked, s.unanswered]); } }
  sheet('MIDAS', [['90 days ending', 12], ['From', 28], ['1 Work missed', 9], ['2 Work halved', 9], ['3 Housework missed', 11], ['4 Housework halved', 11], ['5 Social missed', 9], ['Score', 8], ['Grade', 8], ['A Headache days', 10], ['B Average pain', 9], ['Days recorded in the app', 11], ['Pain days with an answer skipped', 13]], rows, [1]);
  const k = wb.addWorksheet('Notes'); k.getColumn(1).width = 100;
  ['Blank cells mean not answered. They never mean "no" or zero.', 'Times are UK time (GMT or BST), to the hour.', 'Severity: mild is 1-3, moderate is 4-6, severe is 7-10. Days from the N1 report only have the severity, not a 0-10 score.', 'Medicine for days from the N1 report is only known by month, so it appears on "Medicines by month" and not on "Daily".', 'Triptan day and painkiller day are 1 if any was taken that day, for any reason. Triptans are not included in painkiller days.', '"Medication use" counts days, not doses, over the 7 or 30 days ending on that date. Counts are too low if some of those days are not filled in.', 'Time lost: a full day if work or housework was missed, half a day if either was cut by half or more or a social event was missed.', 'Weather is from Open-Meteo.com (CC BY 4.0), as daily figures worked out from hourly ones for the town shown.', 'MIDAS adds the five scored answers over the 90 days ending on that date. A total built from fewer than 90 recorded days will read low.'].forEach(t => { const r = k.addRow([t]); r.alignment = { wrapText: true, vertical: 'top' }; });
  return new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const diaryYears = () => [...new Set([...db.days.keys()].filter(d => M.kindOf(db, d)).map(d => d.slice(0, 4)))].sort().reverse();
export async function clinicDiary(year) {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(db.template, { base64: true }), path = 'word/document.xml';
  const doc = new DOMParser().parseFromString(await zip.file(path).async('string'), 'application/xml');
  const kids = (n, name) => [...n.childNodes].filter(c => c.namespaceURI === W && c.localName === name);
  const text = n => [...n.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join('');
  const el = (name, attrs = {}) => { const e = doc.createElementNS(W, 'w:' + name); for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(W, 'w:' + k, v); return e; };
  const run = (t, size, bold) => { const r = el('r'), p = el('rPr'); if (bold) p.append(el('b')); p.append(el('sz', { val: size }), el('szCs', { val: size })); const x = el('t'); x.textContent = t; x.setAttribute('xml:space', 'preserve'); r.append(p, x); return r; };
  const para = (t, size, bold) => { const p = el('p'), pp = el('pPr'); pp.append(el('spacing', { before: 0, after: 0, line: 220, lineRule: 'exact' }), el('ind', { left: -70, right: -70 }), el('jc', { val: 'center' })); p.append(pp); if (t) p.append(run(t, size, bold)); return p; };
  let bands = false; const used = new Map(); let n1 = false;
  const tables = [...doc.getElementsByTagNameNS(W, 'tbl')], order = MONTHS.map(m => m.slice(0, 3).toUpperCase());
  const grids = tables.filter(t => kids(t, 'tr').length > 10);
  if (grids.length < 2) throw new Error("The clinic's diary layout isn't the one this app knows, so it wasn't filled in.");
  for (const t of grids) for (const tr of kids(t, 'tr')) {
    const tcs = kids(tr, 'tc'), mi = order.indexOf(text(tcs[0]).trim().slice(0, 3).toUpperCase());
    if (mi < 0 || tcs.length !== 32 || /^MON/i.test(text(tcs[0]).trim())) continue;
    for (let day = 1; day <= daysInMonth(`${year}-${pad(mi + 1)}`); day++) {
      const d = `${year}-${pad(mi + 1)}-${pad(day)}`, r = db.days.get(d), k = M.kindOf(db, d); if (!k && !M.isDay1(db, d)) continue;
      const pain = k === 'M' || k === 'H'; let score = '';
      if (pain) { if (r?.worst != null) score = String(r.worst); else if (r?.band) { score = ['', '1\u20133', '4\u20136', '7\u201310'][r.band]; bands = true; } }
      if (r?.src === 'n1') n1 = true;
      const took = Object.entries(r?.acute || {}).filter(e => e[1] > 0); took.forEach(e => used.set(M.baseMed(e[0]), M.medById(db, e[0])?.label || e[0]));
      const cell = tcs[day]; kids(cell, 'p').forEach(p => p.remove());
      cell.append(para(pain ? k : '', 18, true), para(score, score.length > 2 ? 12 : 16), para(took.length ? 'X' : '', 18), para(M.isDay1(db, d) ? 'P' : '', 18, true));
    }
  }
  for (const s of db.n1months) if (s.month.startsWith(year)) for (const m of s.meds) if (m.role === 'acute' && !used.has(m.id)) used.set(m.id, M.medById(db, m.id)?.label || m.label);
  const extra = [];
  if (bands) extra.push('Scores shown as 1\u20133, 4\u20136 and 7\u201310 are days recorded in N1-Headache as mild, moderate and severe.');
  if (n1) extra.push('N1-Headache reported painkillers by month only, so those days have no X.');
  for (const p of [...doc.getElementsByTagNameNS(W, 'p')]) {
    const t = text(p); if (p.parentNode.localName !== 'body') continue;
    if (/^X = Painkiller/.test(t) && used.size) { p.after(...[`Medicines taken in ${year}: ${[...used.values()].join(', ')}.`, ...extra].map(x => { const q = el('p'); q.append(run(x, 18)); return q; })); }
    if (/^NAME:/.test(t)) p.append(run(' ' + year, 24, true));
  }
  zip.file(path, new XMLSerializer().serializeToString(doc));
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

export const backupBlob = () => new Blob([JSON.stringify(backup())], { type: 'application/json' });

// Clue's download is a zip or a .json file. This looks for period entries without relying on one exact layout.
export async function readClue(file) {
  const texts = []; const buf = await file.arrayBuffer(), sig = new Uint8Array(buf.slice(0, 2));
  if (sig[0] === 0x50 && sig[1] === 0x4b) {
    const { default: JSZip } = await import('jszip'); const zip = await JSZip.loadAsync(buf);
    for (const f of Object.values(zip.files)) if (!f.dir && /\.json$/i.test(f.name)) texts.push(await f.async('string'));
  } else texts.push(new TextDecoder().decode(buf));
  const found = new Set();
  const date = o => { const v = o.date ?? o.day ?? o.localDate; return typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v) ? v.slice(0, 10) : null; };
  const isPeriod = o => { const s = v => JSON.stringify(v ?? '').toLowerCase(); if (/spotting/.test(s(o))) return false; if (/^(period|bleeding|menstruation)$/i.test(o.type ?? o.category ?? '')) return !/none|"no"|false/.test(s(o.value ?? o.option ?? '')); return typeof o.period === 'string' || (o.period && typeof o.period === 'object') || o.period === true; };
  const walk = o => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { const d = date(o); if (d && isPeriod(o)) found.add(d); Object.values(o).forEach(walk); } };
  for (const t of texts) { try { walk(JSON.parse(t)); } catch { /* not this file */ } }
  if (!found.size) throw new Error("No period days were found in that file. Choose the file you downloaded from Clue's settings, either the .zip or the .json inside it.");
  return [...found].sort();
}
export { fmtMonth };
