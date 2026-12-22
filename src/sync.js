// Copies changes to your own Google Sheet, and brings in changes made on another device.
import { db, hooks, merge, setMeta } from './store.js';
import * as M from './model.js';
import { dailyColumns } from './export.js';
import { fmtMoment, ukParts, pad, today } from './time.js';

let running = null, timer = null, watcher = null, onData = () => {};
const PART = 40000; // a sheet cell holds at most 50,000 characters
const allowed = u => /^https:\/\/script\.google\.com\/.+\/exec$/.test(u) || (location.hostname === 'localhost' && u.startsWith('http://localhost:'));
export const busy = () => !!running;
export const watch = (f, el) => { watcher = () => el.isConnected && f(); };
const tell = () => watcher?.();
const saveSync = () => db.sync && setMeta('sync', db.sync);

async function call(body, sync = db.sync) {
  let r;
  try { r = await fetch(sync.url, { method: 'POST', body: JSON.stringify({ key: sync.key, ...body }), redirect: 'follow', signal: AbortSignal.timeout(90000) }); } // a plain text body, which is all Google's scripts accept from a web page
  catch (e) { throw new Error(navigator.onLine ? 'Google didn’t answer. If this keeps happening, check that the web app’s access is set to “Anyone”.' : 'No signal at the moment.'); }
  let o; try { o = await r.json(); } catch { throw new Error('Google answered with something unexpected. Check that the web app’s access is set to “Anyone”.'); }
  if (!o.ok) throw new Error(o.error === 'key' ? 'The secret key was refused. Open the Connect tab in your sheet and tap the link again.' : `Your sheet’s script reported a problem: ${o.error}`);
  return o;
}
const allIds = () => [...[...db.days.keys()].map(d => 'd:' + d), ...[...db.attacks.keys()].map(a => 'a:' + a), ...db.n1months.map(m => 'n:' + m.month), 's', ...(db.template ? ['t'] : [])];
function toRecords(id, cols) {
  const k = id.slice(2);
  if (id[0] === 'd') { const v = db.days.get(k); if (!v) return []; const row = M.kindOf(db, k) != null || v.period != null ? cols.map(c => { const x = c[2](k, v); return x instanceof Date ? x.toISOString().slice(0, 10) : x; }) : null; return [{ id, u: M.rank(v), v, row }]; }
  if (id[0] === 'a') { const v = db.attacks.get(k); return v ? [{ id, u: v.updated || 1, v }] : []; }
  if (id[0] === 'n') { const v = db.n1months.find(m => m.month === k); return v ? [{ id, u: v.updated || 1, v }] : []; }
  if (id === 's') return [{ id, u: db.settings.updated || 1, v: db.settings }];
  if (id === 't') { const n = Math.ceil(db.template.length / PART); return Array.from({ length: n }, (_, i) => ({ id: `t:${i}`, u: 1, v: { i, n, s: db.template.slice(i * PART, (i + 1) * PART) } })); }
  return [];
}
async function pull(say) {
  let got = 0, more = true; const parts = [];
  while (more) {
    const o = await call({ op: 'pull', cursor: db.sync.cursor || 0 }), g = p => o.records.filter(r => r.id.startsWith(p)).map(r => r.v);
    parts.push(...g('t:'));
    if (o.records.length) { const r = await merge({ days: g('d:'), attacks: g('a:'), n1months: g('n:'), settings: o.records.find(x => x.id === 's')?.v }, true); got += r.total; }
    db.sync.cursor = o.cursor; more = o.more; await saveSync(); if (got) say?.(`${got.toLocaleString('en-GB')} records brought in…`);
  }
  if (parts.length && parts.length === parts[0].n) await merge({ template: parts.sort((a, b) => a.i - b.i).map(p => p.s).join('') }, true);
  return got;
}
async function push(say) {
  const cols = dailyColumns(), headers = cols.map(c => c[0]), ids = [...db.dirty]; let sent = 0;
  for (let i = 0; i < ids.length; i += 400) {
    const batch = ids.slice(i, i + 400), records = batch.flatMap(id => toRecords(id, cols)), seen = new Map(records.map(r => [r.id, r.u]));
    if (records.length) { const o = await call({ op: 'push', headers, records }); if (o.from === (db.sync.cursor || 0)) db.sync.cursor = o.cursor; } // nobody else wrote in between, so there is nothing to fetch back
    // Anything changed again while it was being sent stays on the waiting list.
    for (const id of batch) { const now = id === 't' ? [] : toRecords(id, cols); if (!now.length || now[0].u === seen.get(id)) db.dirty.delete(id); }
    sent += batch.length; await setMeta('dirty', [...db.dirty]); await saveSync(); say?.(`${sent.toLocaleString('en-GB')} of ${ids.length.toLocaleString('en-GB')} records copied…`);
  }
  return sent;
}
export function syncNow(byHand, say) {
  if (!db.sync) return Promise.resolve();
  if (running) return running;
  clearTimeout(timer);
  running = (async () => {
    tell();
    try { const pulled = await pull(say), pushed = db.dirty.size ? await push(say) : 0; Object.assign(db.sync, { lastOk: Date.now(), error: null, joined: true }); await saveSync(); if (pulled) onData(); return { pulled, pushed }; }
    catch (e) { if (db.sync) { db.sync.error = e.message; await saveSync(); } throw e; }
  })().finally(() => { running = null; tell(); if (db.sync && !db.sync.error && db.dirty.size) later(); });
  const p = running; p.catch(() => {}); return byHand === 'connect' ? p : p.catch(() => {});
}
const later = (ms = 2500) => { if (!db.sync) return; clearTimeout(timer); timer = setTimeout(() => navigator.onLine !== false && syncNow(), ms); };
export async function connect(url, key, say) {
  if (!allowed(url) || !/^[0-9a-f]{40,}$/i.test(key || '')) throw new Error('That link isn’t complete. Open the Connect tab in your sheet and tap the link there.');
  await call({ op: 'pull', cursor: 9e15 }, { url, key }); // proves the address and key work before anything is stored
  if (db.sync && running) await running.catch(() => {});
  db.sync = { url, key, cursor: 0 }; await saveSync(); allIds().forEach(i => db.dirty.add(i)); await setMeta('dirty', [...db.dirty]);
  return syncNow('connect', say);
}
export async function disconnect() { if (running) await running.catch(() => {}); db.sync = null; db.dirty.clear(); await setMeta('sync', null); await setMeta('dirty', []); }

const when = ms => { const d = ukParts(ms).date, t = new Date(ms); return d === today() ? `today at ${pad(ukParts(ms).hour)}:${pad(t.getUTCMinutes())}` : fmtMoment(ms).replace(/ (\d\d):00$/, ' at $1:00'); };
export function status() {
  const s = db.sync, n = db.dirty.size;
  if (s.error) return { bad: true, title: 'Not backing up', text: `${s.error}${s.lastOk ? ` Last copied ${when(s.lastOk)}.` : ''} Your answers are safe on this phone in the meantime.` };
  return { title: n ? 'Changes waiting' : 'Backed up', text: `${s.lastOk ? `Last copied ${when(s.lastOk)}.` : ''}${n ? ' The newest answers will be copied when you have signal.' : ''}` };
}
export const shortStatus = () => db.sync.error ? 'Needs attention' : db.dirty.size ? 'Changes waiting' : 'Backed up';
// Only speak up on the home screen once it has been failing for two days, or never worked.
export const trouble = () => db.sync?.error && !(db.sync.lastOk > Date.now() - 2 * 864e5) ? 'Your Google Drive backup has stopped.' : null;
export function start(f) {
  onData = f; hooks.changed = () => { later(); tell(); };
  addEventListener('online', () => later(500)); document.addEventListener('visibilitychange', () => { if (db.sync) document.hidden ? db.dirty.size && syncNow() : later(400); });
  if (db.sync) later(800);
}
