// Everything is kept in memory and written to the phone's own database on each change.
import * as M from './model.js';
import { clean, combineMeds, renameMeds, alike } from './check.js';
const NAME = 'headache-diary';
export const DEFAULT_MEDS = [
  { id: 'paracetamol', label: 'Paracetamol', role: 'acute', cls: 'simple', usual: 2 },
  { id: 'ibuprofen', label: 'Ibuprofen', role: 'acute', cls: 'simple', usual: 2 },
  { id: 'aspirin', label: 'Aspirin', role: 'acute', cls: 'simple', usual: 2 },
];
const defaults = () => ({ meds: DEFAULT_MEDS.map(m => ({ ...m })), groups: { sleep: true, mood: true, food: true, signs: true }, period: true, theme: 'dim', midasBase: null, limits: null, places: [], useLocation: false });
export const db = { days: new Map(), attacks: new Map(), n1months: [], settings: defaults(), template: null, kept: false, sync: null, dirty: new Set(), lastBackup: null, weather: {}, locChecked: null };
export const hooks = { changed: () => {} };
let idb = null;

const open = () => new Promise((res, rej) => {
  const q = indexedDB.open(NAME, 1);
  q.onupgradeneeded = () => { q.result.createObjectStore('days', { keyPath: 'date' }); q.result.createObjectStore('attacks', { keyPath: 'id' }); q.result.createObjectStore('meta'); };
  q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); q.onblocked = () => rej(new Error('blocked'));
});
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const write = (stores, f) => idb ? new Promise((res, rej) => { const t = idb.transaction(stores, 'readwrite'); f(t); t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error || new Error('The phone refused to save')); }) : Promise.resolve();

// `ids` are the records this change touches. They stay on a waiting list until Google Drive has them.
const run = async (stores, f, ids = []) => {
  if (db.sync) ids.forEach(i => db.dirty.add(i));
  await write([...new Set([...stores, 'meta'])], t => { f(t); if (db.sync && ids.length) t.objectStore('meta').put([...db.dirty], 'dirty'); });
  if (ids.length) hooks.changed();
};
export const setMeta = (k, v) => write(['meta'], t => t.objectStore('meta').put(v, k));
export const setLastBackup = () => { db.lastBackup = Date.now(); return setMeta('lastBackup', db.lastBackup); };

export async function load() {
  try {
    if (globalThis.__PREVIEW__) return;
    idb = await open(); db.kept = true;
    const t = idb.transaction(['days', 'attacks', 'meta']);
    const meta = k => req(t.objectStore('meta').get(k)), [days, attacks, settings, n1, tpl, sync, dirty, lastBackup, weather, locChecked] = await Promise.all([req(t.objectStore('days').getAll()), req(t.objectStore('attacks').getAll()), req(t.objectStore('meta').get('settings')), req(t.objectStore('meta').get('n1months')), req(t.objectStore('meta').get('template')), meta('sync'), meta('dirty'), meta('lastBackup'), meta('weather'), meta('locChecked')]);
    days.forEach(d => db.days.set(d.date, d)); attacks.forEach(a => db.attacks.set(a.id, a));
    if (settings) db.settings = { ...defaults(), ...settings, groups: { ...defaults().groups, ...settings.groups } };
    db.n1months = n1 || []; db.template = tpl || null; db.sync = sync || null; db.dirty = new Set(dirty || []); db.lastBackup = lastBackup || null; db.weather = weather || {}; db.locChecked = locChecked || null;
    navigator.storage?.persist?.().catch(() => {});
  } catch (e) { idb = null; db.kept = false; }
}
export const saveDay = r => { r.updated = Date.now(); db.days.set(r.date, r); return run(['days'], t => t.objectStore('days').put(r), ['d:' + r.date]); };
// An emptied day is kept as a blank, so that the change reaches your other devices too.
export const clearDay = d => saveDay({ date: d, src: 'app', pain: null });
// Something shown beside these days changed (such as their weather), so their line in the Google Sheet needs refreshing.
export const touchDays = ds => run([], () => {}, ds.filter(d => db.days.has(d)).map(d => 'd:' + d));
export const saveAttack = a => {
  const old = db.attacks.get(a.id); a.updated = Date.now(); db.attacks.set(a.id, a);
  const near = [...db.days.keys()].filter(d => [old, a].some(x => x && M.covers(x, d))).map(d => 'd:' + d);
  return run(['attacks'], t => t.objectStore('attacks').put(a), ['a:' + a.id, ...near]);
};
export const saveSettings = () => { db.settings.updated = Date.now(); return run([], t => t.objectStore('meta').put(db.settings, 'settings'), ['s']); };

export const backup = () => ({ app: NAME, version: 1, contains: 'backup', savedAt: new Date().toISOString(), days: [...db.days.values()], attacks: [...db.attacks.values()], n1months: db.n1months, settings: db.settings, weather: db.weather, template: db.template });

export function readFile(text) {
  let o; try { o = JSON.parse(text); } catch { throw new Error("That file isn't a diary backup. Choose the .json file you saved from this app."); }
  if (o?.app !== NAME || !Array.isArray(o.days)) throw new Error("That file isn't a diary backup. Choose the .json file you saved from this app.");
  if (o.version > 1) throw new Error('That backup was made by a newer version of the app. Update the app first.');
  return clean(o);
}
// Works out what loading a checked file would do, without changing anything.
export function review(o) {
  const issues = [...(o.issues || [])], known = [...db.settings.meds, ...(o.settings?.meds || [])], extra = new Map(), byName = new Map();
  for (const r of o.days) if (r.src !== 'n1') for (const [k, role] of [['acute', 'acute'], ['prev', 'preventive']]) for (const id of Object.keys(r[k] || {})) {
    if (known.some(m => m.id === id) || extra.has(id) || byName.has(id)) continue;
    const m = known.find(x => [x.id, x.label].some(s => String(s).toLowerCase() === id.toLowerCase()));
    if (m) byName.set(id, m.id); else extra.set(id, { id, label: id[0].toUpperCase() + id.slice(1), role, cls: 'other', usual: 1 });
  }
  if (extra.size) issues.push({ text: `Not in the medicine list, so added without a type: ${[...extra.values()].map(m => m.label).join(', ')}. They won’t count towards your limits until you set one in Medicines`, where: [] });
  const meds = combineMeds(db.settings.meds, [...(o.settings?.meds || []), ...extra.values()], DEFAULT_MEDS), same = new Map([...byName].map(([a, b]) => [a, meds.same.get(b) || b]).concat([...meds.same]));
  meds.notes.forEach(text => issues.push({ text, where: [] }));
  const out = { ...o, issues, days: [], attacks: [], added: 0, changed: 0, already: 0, kept: [], newMeds: meds.list.filter(m => !db.settings.meds.some(x => x.id === m.id)).map(m => m.label) };
  for (const x of o.days) {
    const r = renameMeds(x, same), cur = db.days.get(r.date);
    if (!cur) { out.added++; out.days.push(r); } else if (alike(cur, r)) out.already++; else if (M.rank(r) > M.rank(cur)) { out.changed++; out.days.push(r); } else out.kept.push(r.date);
  }
  // The same attack can arrive under a different id, so the times are compared too.
  const times = a => `${a.start}/${a.end}`, seen = new Map(M.liveAttacks(db).map(a => [times(a), a.id])); out.sameAttacks = 0;
  for (const a of o.attacks || []) {
    const cur = db.attacks.get(a.id), twin = !a.deleted && seen.get(times(a));
    if (cur ? alike(cur, a) || (a.updated || 0) <= (cur.updated || 0) : twin && twin !== a.id) { out.sameAttacks++; continue; }
    out.attacks.push(a); if (!a.deleted) seen.set(times(a), a.id);
  }
  out.settings = { ...db.settings, ...o.settings, groups: { ...db.settings.groups, ...o.settings?.groups }, meds: meds.list }; delete out.settings.lastBackup;
  if (alike(out.settings, db.settings)) delete out.settings;
  const months = new Map(db.n1months.map(m => [m.month, m])); out.n1months = (o.n1months || []).filter(m => !months.has(m.month) || !alike(months.get(m.month), m));
  out.nothing = !out.days.length && !out.attacks.length && !out.settings && !out.n1months.length && !(o.template && o.template !== db.template) && !Object.keys(o.weather || {}).some(d => !db.weather[d]);
  return out;
}
// Merge keeps whichever copy of a day or attack was changed last. Imported history never replaces your own entries.
// From a file, it's compared with the diary first (see review), and everything taken in is also queued for Google Drive. From Google Drive (remote), neither happens.
export async function merge(o, remote) {
  if (!remote) o = review(o);
  let added = 0, changed = 0; const now = Date.now(), days = [], attacks = [], ids = [];
  for (const r of o.days || []) { const cur = db.days.get(r.date); if (!cur) { added++; days.push(r); } else if (M.rank(r) > M.rank(cur)) { changed++; days.push(r); } }
  for (const a of o.attacks || []) { const cur = db.attacks.get(a.id); if (!cur || (a.updated || 0) > (cur.updated || 0)) attacks.push(a); }
  days.forEach(r => { db.days.set(r.date, r); ids.push('d:' + r.date); }); attacks.forEach(a => { db.attacks.set(a.id, a); ids.push('a:' + a.id); });
  const months = new Map(db.n1months.map(m => [m.month, m])), plain = m => m && JSON.stringify({ ...m, updated: 0 });
  for (const m of o.n1months || []) { const cur = months.get(m.month); if (remote ? !cur || (m.updated || 1) > (cur.updated || 1) : plain(cur) !== plain(m)) { months.set(m.month, remote || !cur ? m : { ...m, updated: now }); ids.push('n:' + m.month); } }
  db.n1months = [...months.values()].sort((a, b) => a.month < b.month ? -1 : 1);
  if (o.settings && (!remote || (o.settings.updated || 0) > (db.settings.updated || 0))) { const theme = db.settings.theme; db.settings = { ...db.settings, ...o.settings, groups: { ...db.settings.groups, ...o.settings.groups }, updated: remote ? o.settings.updated : now }; if (remote && db.sync?.joined) db.settings.theme = theme; delete db.settings.lastBackup; ids.push('s'); }
  if (o.weather && !remote) { db.weather = { ...o.weather, ...db.weather }; }
  if (o.template && o.template !== db.template) { db.template = o.template; ids.push('t'); }
  await run(['days', 'attacks'], t => {
    days.forEach(r => t.objectStore('days').put(r)); attacks.forEach(a => t.objectStore('attacks').put(a));
    const m = t.objectStore('meta'); m.put(db.settings, 'settings'); m.put(db.n1months, 'n1months'); m.put(db.weather, 'weather'); if (db.template) m.put(db.template, 'template');
  }, remote ? [] : ids);
  return { added, changed, attacks: attacks.length, total: ids.length };
}
export async function savePeriods(dates) {
  const put = [];
  for (const d of dates) {
    const r = db.days.get(d);
    if (r && r.period != null && r.src !== 'n1' && r.periodFrom !== 'clue') continue; // never overwrite your own answer
    if (r?.period === true) continue;
    put.push({ ...(r || { date: d, src: 'app' }), period: true, periodFrom: 'clue', updated: Date.now() });
  }
  put.forEach(r => db.days.set(r.date, r));
  await run(['days'], t => put.forEach(r => t.objectStore('days').put(r)), put.map(r => 'd:' + r.date));
  return put.length;
}
