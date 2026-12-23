// Checks a file before it is loaded. Anything the app wouldn't understand is left out and reported, so one bad value can't break a screen.
// Fields this version doesn't know are kept, so a backup never loses anything it doesn't recognise.
import { SYMPTOMS, GROUPS, CLASSES, LIMITS } from './model.js';
import { addDays, today, ukParts, HOUR } from './time.js';

const FIRST = '1980-01-01'; // anything earlier is a typing mistake, and would make every list of days enormous
const IMPACT = { work: ['none', 'fine', 'half', 'missed'], home: ['none', 'fine', 'half', 'missed'], social: ['fine', 'missed'] };
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const show = v => { const s = typeof v === 'string' ? v : JSON.stringify(v) ?? ''; return `“${s.length > 30 ? s.slice(0, 30) + '…' : s}”`; };
const num = v => typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(v) ? +v : null;
export const realDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && +d.slice(5, 7) >= 1 && +d.slice(5, 7) <= 12 && +d.slice(8) >= 1 && addDays(d, 0) === d;
const words = s => String(s ?? '').trim().toLowerCase();
// Compares two records whatever order their fields are in, ignoring when they were changed.
const sorted = v => Array.isArray(v) ? v.map(sorted) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, sorted(v[k])])) : v;
export const alike = (a, b) => JSON.stringify(sorted({ ...a, updated: 0 })) === JSON.stringify(sorted({ ...b, updated: 0 }));

function cleanStamp(r) { const u = num(r.updated); if (u > 0 && u < Date.now() + 24 * HOUR) r.updated = u; else delete r.updated; }

function cleanDay(raw, say) {
  const r = { ...raw }, d = r.date, bad = (what, v) => say(`${what} ${show(v)} wasn’t recognised, so it was left out`, d);
  const drop = (k, what) => { if (r[k] != null) bad(what, r[k]); delete r[k]; };
  const pick = (v, list) => { const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? words(v) : null; return list.includes(s) ? s : null; };
  const many = (v, list, what) => { const out = []; for (const x of Array.isArray(v) ? v : [v]) { const c = pick(x, list); if (c == null) bad(what, x); else if (!out.includes(c)) out.push(c); } return out; };
  if (r.src !== 'n1') r.src = 'app';
  cleanStamp(r);
  if (typeof r.imported !== 'boolean') delete r.imported;
  if (r.pain != null && typeof r.pain !== 'boolean') { say(`Pain ${show(r.pain)} should be true or false, so the day still needs answering`, d); r.pain = null; }
  r.done = r.done === true && r.pain != null; if (!r.done && !('done' in raw)) delete r.done;
  if (r.kind != null) { const k = typeof r.kind === 'string' ? r.kind.trim().toUpperCase() : ''; if (k === 'M' || k === 'H') r.kind = k; else drop('kind', 'Headache type'); }
  for (const [k, what] of [['worst', 'Worst pain'], ['avg', 'Average pain']]) if (r[k] != null) { const n = num(r[k]); if (n != null && n <= 10) r[k] = n; else drop(k, what); }
  if (r.worst != null && r.avg != null && r.avg > r.worst) { say('Average pain was higher than the worst pain, so the average was left out', d); delete r.avg; }
  if (r.sym != null) { const had = [].concat(r.sym).length; r.sym = many(r.sym, SYMPTOMS.map(x => x[0]), 'Symptom'); if (had && !r.sym.length) delete r.sym; } // nothing usable means not answered, rather than none
  for (const [k, what] of [['acute', 'Painkiller'], ['prev', 'Preventive']]) if (r[k] != null) {
    if (!isObj(r[k])) { drop(k, what + ' list'); continue; }
    const had = Object.keys(r[k]).length, out = {};
    for (const [id, v] of Object.entries(r[k])) { const n = num(v); if (id.trim() && n != null) out[id.trim()] = n; else say(`${what} amount ${show(v)} for ${show(id)} isn’t a number, so it was left out`, d); }
    if (had && !Object.keys(out).length) delete r[k]; else r[k] = out;
  }
  if (r.period != null && typeof r.period !== 'boolean') drop('period', 'Period');
  if (r.note != null) { if (typeof r.note === 'string' || typeof r.note === 'number') r.note = String(r.note); else drop('note', 'Note'); }
  if (r.impact != null) {
    if (!isObj(r.impact)) drop('impact', 'Impact');
    else { r.impact = { ...r.impact }; for (const [k, list] of Object.entries(IMPACT)) if (r.impact[k] != null) { const c = pick(r.impact[k], list); if (c == null) { bad(`Impact on ${k}`, r.impact[k]); delete r.impact[k]; } else r.impact[k] = c; } }
  }
  if (r.x != null) {
    if (!isObj(r.x)) drop('x', 'Extra answers');
    else {
      r.x = { ...r.x };
      for (const g of GROUPS) {
        if (r.x[g.id] == null) { delete r.x[g.id]; continue; }
        if (!isObj(r.x[g.id])) { bad(g.name, r.x[g.id]); delete r.x[g.id]; continue; }
        const v = r.x[g.id] = { ...r.x[g.id] };
        for (const i of g.items) {
          if (v[i.id] == null) { delete v[i.id]; continue; }
          const codes = i.opts.map(o => o[0]), what = i.multi ? g.name : i.label;
          if (i.multi) { const had = [].concat(v[i.id]).length; v[i.id] = many(v[i.id], codes, what); if (had && !v[i.id].length) delete v[i.id]; }
          else { const c = pick(v[i.id], codes); if (c == null) { bad(what, v[i.id]); delete v[i.id]; } else v[i.id] = c; }
        }
        if (!Object.keys(v).length) delete r.x[g.id];
      }
    }
  }
  if (r.src === 'n1') for (const [k, max] of [['band', 3], ['hours', 25], ['lost', 2]]) if (r[k] != null) { const n = num(r[k]); if (n != null && n <= max && (k === 'hours' || Number.isInteger(n))) r[k] = n; else drop(k, 'N1 ' + k); }
  if (r.pain === false && r.src !== 'n1') {
    const left = ['worst', 'avg', 'sym', 'kind', 'impact'].filter(k => r[k] != null && !(typeof r[k] === 'object' && !Object.keys(r[k]).length));
    if (left.length) say('A pain-free day had answers about pain, so those were left out', d);
    for (const k of ['worst', 'avg', 'sym', 'kind', 'impact']) delete r[k];
  }
  if (r.loc != null && !isPlace(r.loc)) drop('loc', 'Place');
  return r;
}
const isPlace = p => isObj(p) && typeof p.name === 'string' && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;

function cleanAttack(raw, isBackup, say) {
  if (!isObj(raw)) { say('An attack wasn’t readable, so it was left out'); return null; }
  const a = { ...raw }, now = Date.now(), start = num(a.start);
  const lost = why => { say(`An attack ${why}, so it was left out`, start >= Date.UTC(1980) && start < 8e15 ? ukParts(start).date : a.id == null ? null : String(a.id)); return null; };
  if (start == null || start < Date.UTC(1980)) return lost('has no readable start time');
  if (start > now + HOUR) return lost('starts in the future');
  a.start = start;
  if (a.end == null) { if (!isBackup && !a.deleted) return lost('has no end time'); a.end = null; }
  else { const end = num(a.end); if (end == null || end < start || end > now + HOUR) return lost('has an end time that isn’t possible'); a.end = end; }
  a.id = (typeof a.id === 'string' && a.id.trim()) || (typeof a.id === 'number' ? String(a.id) : `import-${start}`);
  cleanStamp(a);
  if (a.kind != null && a.kind !== 'M' && a.kind !== 'H') { say(`Attack type ${show(a.kind)} wasn’t recognised, so it was left out`, ukParts(start).date); delete a.kind; }
  for (const k of ['through', 'stillAt']) if (a[k] != null && !realDate(a[k])) delete a[k];
  return a;
}

function cleanMeds(list, say) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const text = v => typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null;
    const id = isObj(raw) && (text(raw.id) || text(raw.label)?.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
    if (!id) { say('A medicine had no name, so it was left out'); continue; }
    if (out.some(m => m.id === id)) { say(`Medicine ${show(id)} is listed more than once, so only the first was used`); continue; }
    const m = { ...raw, id, label: text(raw.label) || id };
    if (m.role !== 'acute' && m.role !== 'preventive') { say(`${m.label} has no valid role, so it was listed as taken for pain`); m.role = 'acute'; }
    if (!Object.hasOwn(CLASSES, m.cls)) { if (m.role === 'acute') say(`${m.label} has no valid type, so it won’t count towards your limits until you set one in Medicines`); m.cls = 'other'; }
    m.usual = num(m.usual) || 1;
    for (const k of ['daily', 'half', 'off']) if (k in m && typeof m[k] !== 'boolean') delete m[k];
    out.push(m);
  }
  return out;
}

function cleanSettings(raw, say) {
  if (!isObj(raw)) { say('The settings weren’t readable, so they were left out'); return null; }
  const s = { ...raw }, bad = (k, what) => { if (s[k] != null) say(`${what} weren’t readable, so they were left out`); delete s[k]; };
  if ('meds' in s) { if (Array.isArray(s.meds)) s.meds = cleanMeds(s.meds, say); else bad('meds', 'The medicines'); }
  if ('groups' in s) { if (isObj(s.groups)) s.groups = Object.fromEntries(Object.entries(s.groups).filter(e => typeof e[1] === 'boolean')); else bad('groups', 'The question settings'); }
  for (const k of ['period', 'useLocation']) if (k in s && typeof s[k] !== 'boolean') delete s[k];
  if ('theme' in s && !['dim', 'day', 'auto'].includes(s.theme)) delete s.theme;
  if (s.limits != null) { if (isObj(s.limits)) s.limits = Object.fromEntries(LIMITS.map(l => [l.id, num(s.limits[l.id])]).filter(([id, n]) => Number.isInteger(n) && n <= LIMITS.find(l => l.id === id).days)); else bad('limits', 'The medication limits'); }
  if (s.midasBase != null) { const b = s.midasBase; if (!(isObj(b) && realDate(b.date) && Array.isArray(b.q) && b.q.length === 5 && b.q.every(n => Number.isInteger(n) && n >= 0 && n <= 92))) bad('midasBase', 'The MIDAS starting answers'); }
  if ('places' in s) { if (Array.isArray(s.places)) { const ok = s.places.filter(p => isPlace(p) && realDate(p.from)); if (ok.length < s.places.length) say('A town for the weather wasn’t readable, so it was left out'); s.places = ok; } else bad('places', 'The towns for the weather'); }
  return s;
}

// Returns a safe copy of the file, with `issues`: what was left out or changed, and on which dates.
export function clean(o) {
  const found = new Map(), say = (text, where) => { const l = found.get(text) || []; if (where && !l.includes(where)) l.push(where); found.set(text, l); };
  const isBackup = o.contains === 'backup', t = today(), days = new Map(), attacks = new Map(), out = { ...o };
  const newer = (a, b) => (a.updated || 0) > (b.updated || 0);
  o.days.forEach((raw, i) => {
    if (!isObj(raw)) return say('An entry in “days” wasn’t readable, so it was left out', `entry ${i + 1}`);
    if (!realDate(raw.date) || raw.date < FIRST) return say(`The date ${show(raw.date ?? '')} isn’t readable, so that day was left out`, `entry ${i + 1}`);
    if (raw.date > t) return say('A day in the future was left out', raw.date);
    const r = cleanDay(raw, say), was = days.get(r.date);
    if (was && !alike(was, r)) say(`A date is in the file more than once with different answers, so only the ${newer(r, was) ? 'newest' : 'first'} was used`, r.date);
    if (!was || newer(r, was)) days.set(r.date, r);
  });
  if (o.attacks != null && !Array.isArray(o.attacks)) say('The attacks weren’t readable, so they were left out');
  for (const raw of Array.isArray(o.attacks) ? o.attacks : []) {
    const a = cleanAttack(raw, isBackup, say); if (!a) continue;
    const was = attacks.get(a.id);
    if (was && !alike(was, a)) say(`Two different attacks have the same id ${show(a.id)}, so only one was used`, ukParts(a.start).date);
    if (!was || newer(a, was)) attacks.set(a.id, a);
  }
  out.days = [...days.values()]; out.attacks = [...attacks.values()];
  if (o.settings != null) { const s = cleanSettings(o.settings, say); if (s) out.settings = s; else delete out.settings; }
  const okMed = m => isObj(m) && typeof m.id === 'string' && typeof m.label === 'string' && ['acute', 'preventive', 'other'].includes(m.role) && Number.isFinite(m.days), okMonth = m => isObj(m) && typeof m.month === 'string' && realDate(m.month + '-01') && Number.isFinite(m.events) && Array.isArray(m.meds) && m.meds.every(okMed);
  const months = Array.isArray(o.n1months) ? o.n1months : []; out.n1months = months.filter(okMonth);
  if (out.n1months.length < months.length || (o.n1months != null && !Array.isArray(o.n1months))) say('Some monthly totals weren’t readable, so they were left out');
  const w = isObj(o.weather) ? Object.entries(o.weather) : [], okW = w.filter(([d, x]) => realDate(d) && isObj(x) && Array.isArray(x.v) && x.v.length >= 9 && x.v.every(Number.isFinite));
  if (okW.length < w.length) say('Some of the weather wasn’t readable, so it was left out');
  if (o.weather != null) out.weather = Object.fromEntries(okW);
  if (o.template != null && typeof o.template !== 'string') { say('The clinic’s form wasn’t readable, so it was left out'); delete out.template; }
  out.issues = [...found].map(([text, where]) => ({ text, where }));
  return out;
}

// ---- medicines ----
// Adds the file's medicines to the app's list. Anything already set up in the app stays as it is, unless it's still the untouched starting entry.
// `same` says which of the file's ids are really a medicine the app already has under another id.
export function combineMeds(mine, theirs, defaults) {
  const list = mine.map(m => ({ ...m })), same = new Map(), notes = [];
  for (const t of theirs) {
    const i = list.findIndex(m => m.id === t.id), at = i >= 0 ? i : list.findIndex((m, j) => j < mine.length && m.role === t.role && (words(m.id) === words(t.id) || words(m.label) === words(t.label)) && !theirs.some(x => x.id === m.id));
    if (at < 0) { list.push({ ...t }); continue; }
    const m = list[at]; if (m.id !== t.id) same.set(t.id, m.id);
    if (defaults.some(d => alike(d, m))) list[at] = { ...t, id: m.id };
    else if (m.cls !== t.cls) notes.push(`${m.label} has a different type in the file, so your own setting was kept`);
  }
  return { list, same, notes };
}
export function renameMeds(r, same) {
  if (!same.size) return r;
  const out = { ...r };
  for (const k of ['acute', 'prev']) if (isObj(r[k])) { out[k] = {}; for (const [id, n] of Object.entries(r[k])) { const to = same.get(id) || id; out[k][to] = (out[k][to] || 0) + n; } }
  return out;
}
