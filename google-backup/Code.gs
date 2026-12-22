/**
 * Headache diary backup, for your own Google Sheet.
 * The next line limits this script to the one sheet it lives in.
 * @OnlyCurrentDoc
 */
const APP = '__APP__';
const DATA = 'Data', DIARY = 'Diary', CONNECT = 'Connect';

/** Run this once. It is safe to run again: nothing already saved is removed. */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), props = PropertiesService.getScriptProperties();
  if (!props.getProperty('KEY')) props.setProperty('KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  const c = ss.getSheetByName(CONNECT) || ss.insertSheet(CONNECT);
  ss.getSheetByName(DIARY) || ss.insertSheet(DIARY);
  data_();
  c.setColumnWidth(1, 620);
  c.getRange(1, 1, 5, 1).setValues([['Headache diary backup'], ['1. Deploy the script as a web app, then paste its web app URL in the yellow cell.'], [c.getRange(3, 1).getValue() || ''], ['2. On your phone, open this sheet and tap the link below. Keep it private: it contains your key.'], ['']]);
  c.getRange(3, 1).setBackground('#fff2a8');
  c.getRange(5, 1).setFormula('=IF(REGEXMATCH(A3&"","^https://script\\.google\\.com/.+/exec$"),HYPERLINK("' + APP + '#/connect/"&ENCODEURL(A3)&"/' + props.getProperty('KEY') + '","Connect this phone"),"The link appears here once the URL is in the yellow cell")');
  c.getRange(1, 1).setFontSize(16).setFontWeight('bold');
  c.getRange(5, 1).setFontSize(14);
}

function doGet() {
  return ContentService.createTextOutput('This address belongs to a private headache diary backup. It only answers the diary app.');
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let out;
  try {
    const q = JSON.parse(e.postData.contents), key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key || q.key !== key) throw new Error('key');
    lock.waitLock(25000);
    out = q.op === 'push' ? push_(q) : pull_(q);
    out.ok = true;
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  } finally {
    if (lock.hasLock()) { SpreadsheetApp.flush(); lock.releaseLock(); }
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function data_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(DATA);
  if (!s) {
    s = ss.insertSheet(DATA);
    s.getRange(1, 1, s.getMaxRows(), 5).setNumberFormat('@');
    s.getRange(1, 1, 1, 5).setValues([['id', 'rank', 'seq', 'record', 'row']]);
    s.hideSheet();
  }
  return s;
}
function rows_(s) { const n = s.getLastRow() - 1; return n > 0 ? s.getRange(2, 1, n, 5).getValues() : []; }

/** Everything saved since `cursor`, oldest first, in pages. */
function pull_(q) {
  const from = Number(q.cursor) || 0, max = 1200;
  const all = rows_(data_()).filter(r => Number(r[2]) > from).sort((a, b) => Number(a[2]) - Number(b[2])), page = all.slice(0, max);
  return { records: page.map(r => ({ id: r[0], u: Number(r[1]), v: JSON.parse(r[3]) })), cursor: page.length ? Number(page[page.length - 1][2]) : from, more: all.length > max };
}

/** Saves records. A record only replaces the saved one if it ranks higher, which means it is newer. */
function push_(q) {
  const s = data_(), props = PropertiesService.getScriptProperties(), rows = rows_(s), at = {}, before = Number(props.getProperty('SEQ')) || 0;
  let seq = before, edits = [];
  const added = [], days = [];
  rows.forEach((r, i) => { at[r[0]] = i; });
  q.records.forEach(x => {
    const i = at[x.id], old = i === undefined ? null : i < rows.length ? rows[i] : added[i - rows.length], row = x.row ? JSON.stringify(x.row) : '';
    if (old && Number(old[1]) > x.u) return;
    if (old && Number(old[1]) === x.u && old[4] === row) return;
    const rec = [x.id, String(x.u), String(++seq), JSON.stringify(x.v), row];
    if (!old) { at[x.id] = rows.length + added.length; added.push(rec); } else if (i < rows.length) { rows[i] = rec; edits.push(i); } else added[i - rows.length] = rec;
    if (x.id.indexOf('d:') === 0) days.push([x.id.slice(2), x.row || null]);
  });
  if (edits.length > 40) s.getRange(2, 1, rows.length, 5).setValues(rows); else edits.forEach(i => s.getRange(i + 2, 1, 1, 5).setValues([rows[i]]));
  if (added.length) {
    const start = rows.length + 2, need = start + added.length - 1 - s.getMaxRows();
    if (need > 0) s.insertRowsAfter(s.getMaxRows(), need);
    s.getRange(start, 1, added.length, 5).setNumberFormat('@').setValues(added);
  }
  if (days.length) diary_(q.headers, days);
  props.setProperty('SEQ', String(seq));
  return { from: before, cursor: seq, saved: seq - before };
}

/** Keeps the readable Diary tab up to date, newest day first. */
function diary_(headers, days) {
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(DIARY) || SpreadsheetApp.getActiveSpreadsheet().insertSheet(DIARY), w = headers.length;
  if (s.getMaxColumns() < w) s.insertColumnsAfter(s.getMaxColumns(), w - s.getMaxColumns());
  const n = s.getLastRow() - 1, have = n > 0 ? s.getRange(2, 1, n, w).getValues() : [], dates = n > 0 ? s.getRange(2, 1, n, 1).getDisplayValues() : [], by = {};
  have.forEach((r, i) => { by[dates[i][0]] = [dates[i][0]].concat(r.slice(1)); });
  const safe = v => typeof v === 'string' && /^[=+\-@']/.test(v) ? "'" + v : v;
  days.forEach(d => { if (d[1]) by[d[0]] = d[1]; else delete by[d[0]]; });
  const out = Object.keys(by).sort().reverse().map(k => { const r = by[k].slice(0, w).map(safe); while (r.length < w) r.push(''); return r; });
  s.getRange(1, 1, 1, w).setValues([headers]).setFontWeight('bold').setWrap(true);
  s.setFrozenRows(1); s.setFrozenColumns(1);
  if (out.length + 1 > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), out.length + 1 - s.getMaxRows());
  if (n > out.length) s.getRange(out.length + 2, 1, n - out.length, w).clearContent();
  if (out.length) { s.getRange(2, 1, out.length, 1).setNumberFormat('yyyy-mm-dd'); s.getRange(2, 1, out.length, w).setValues(out); }
}
