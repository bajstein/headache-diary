import { addDays, diffDays, dayStart, dayEnd, today, HOUR, daysInMonth, addMonths, dow, ukParts } from './time.js';

export const SYMPTOMS = [['oneside', 'On one side'], ['throb', 'Throbbing'], ['worse', 'Worse with movement'], ['nausea', 'Nausea'], ['vomit', 'Vomiting'], ['light', 'Light bothers me'], ['noise', 'Noise bothers me'], ['aura', 'Aura beforehand']];
const LVL = [['0', 'None'], ['1', 'Some'], ['2', 'A lot']];
const YN = [['yes', 'Yes'], ['no', 'No']];
const COUNT = [['0', '0'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4+']];
export const GROUPS = [
  { id: 'sleep', name: 'Sleep and tiredness', title: 'How were your sleep and energy?', items: [
    { id: 'hours', label: 'Hours slept', opts: [['4', '4 or less'], ['5', '5'], ['6', '6'], ['7', '7'], ['8', '8'], ['9', '9+']] },
    { id: 'quality', label: 'Sleep quality', opts: [['poor', 'Poor'], ['ok', 'OK'], ['good', 'Good']] },
    { id: 'refreshed', label: 'Woke refreshed', opts: YN },
    { id: 'exhausted', label: 'Exhausted today', opts: [['0', 'No'], ['1', 'A bit'], ['2', 'Very']] }] },
  { id: 'mood', name: 'Stress and mood', title: 'How were your stress and mood?', items: [
    { id: 'stress', label: 'Stress', opts: LVL }, { id: 'anxious', label: 'Anxiety', opts: LVL }, { id: 'low', label: 'Low mood', opts: LVL }, { id: 'irritable', label: 'Irritability', opts: LVL }] },
  { id: 'food', name: 'Food, caffeine and alcohol', title: 'What about food and drink?', items: [
    { id: 'missed', label: 'Missed a meal', opts: YN }, { id: 'water', label: 'Drank enough water', opts: YN },
    { id: 'caffeine', label: 'Caffeine drinks', opts: COUNT }, { id: 'alcohol', label: 'Alcoholic drinks', opts: COUNT },
    { id: 'foods', label: 'Any of these?', multi: true, opts: [['choc', 'Chocolate'], ['cheese', 'Aged cheese'], ['meat', 'Processed meat'], ['citrus', 'Citrus'], ['nuts', 'Nuts'], ['salty', 'Salty food'], ['sweet', 'Sweeteners'], ['msg', 'MSG']] }] },
  { id: 'signs', name: 'Early warning signs', title: 'Before any pain, or without it, did you notice any of these?', items: [
    { id: 'signs', label: '', multi: true, opts: [['neck', 'Neck pain'], ['yawn', 'Yawning a lot'], ['light', 'Light sensitivity'], ['noise', 'Noise sensitivity'], ['smell', 'Smell sensitivity'], ['focus', 'Poor concentration'], ['crave', 'Food cravings']] }] },
];
export const CLASSES = { triptan: 'Triptan', simple: 'Painkiller, such as paracetamol, aspirin or ibuprofen', opioid: 'Painkiller containing codeine or another opioid', other: 'Something else (not counted)' };
export const bandOf = worst => worst == null ? null : worst >= 7 ? 3 : worst >= 4 ? 2 : worst >= 1 ? 1 : 0;
export const BANDS = ['none', 'mild', 'moderate', 'severe'];
export const MIDAS_GRADES = [[21, 'IV', 'severe disability'], [11, 'III', 'moderate disability'], [6, 'II', 'mild disability'], [0, 'I', 'little or no disability']];
export const midasGrade = n => { const g = MIDAS_GRADES.find(x => n >= x[0]); return { grade: g[1], text: g[2] }; };

// ---- attacks ----
export const liveAttacks = db => [...db.attacks.values()].filter(a => !a.deleted);
export function effEnd(a, now = Date.now()) {
  if (a.end != null) return Math.max(a.end, a.start + 1);
  // An attack with no end only counts up to the last day you confirmed it was still going.
  return Math.max(a.start + 1, Math.min(now, dayEnd(a.through || ukParts(a.start).date)));
}
export const covers = (a, d, now) => a.start < dayEnd(d) && effEnd(a, now) > dayStart(d);
export const attacksOn = (db, d, now) => liveAttacks(db).filter(a => covers(a, d, now)).sort((x, y) => x.start - y.start);
export function hoursOn(db, d, now) {
  const r = db.days.get(d);
  if (r?.src === 'n1') return r.hours ?? null;
  const list = attacksOn(db, d, now);
  return list.length ? list.reduce((s, a) => s + Math.min(effEnd(a, now), dayEnd(d)) - Math.max(a.start, dayStart(d)), 0) / HOUR : null;
}
export const openAttack = db => liveAttacks(db).filter(a => a.end == null).sort((x, y) => y.start - x.start)[0] || null;

// ---- a day's status ----
export function kindOf(db, d, now) {
  const r = db.days.get(d);
  if (r?.pain === false) return 'N';
  if (r?.pain) return r.kind || attacksOn(db, d, now)[0]?.kind || 'H';
  const a = attacksOn(db, d, now)[0];
  return a ? a.kind || 'H' : null;
}
export const needsAnswers = (db, d) => { const r = db.days.get(d); return !r || r.pain == null; };
export function missingDays(db, now = Date.now()) {
  const dates = [...db.days.keys(), ...liveAttacks(db).map(a => ukParts(a.start).date)].sort();
  if (!dates.length) return [];
  const t = today(now), last1 = dates.filter(d => db.days.get(d)?.src === 'n1').pop();
  let d = last1 ? addDays(last1, 1) : dates[0];
  const out = [];
  for (; d < t; d = addDays(d, 1)) if (needsAnswers(db, d)) out.push(d);
  return out;
}
export function lostOf(r) {
  if (!r) return null;
  if (r.src === 'n1') return r.lost ?? null;
  if (r.pain === false) return 0;
  const i = r.impact || {};
  if (i.work == null && i.home == null && i.social == null) return null;
  if (i.work === 'missed' || i.home === 'missed') return 2;
  if (i.work === 'half' || i.home === 'half' || i.social === 'missed') return 1;
  return 0;
}
// The first day of a period: a period day with none in the week before, so gaps and spotting don't count as new periods.
export const isDay1 = (db, d) => !!db.days.get(d)?.period && ![1, 2, 3, 4, 5, 6, 7].some(i => db.days.get(addDays(d, -i))?.period);

// ---- migraine or background headache ----
// Follows the ICHD-3 criteria for migraine without aura (1.1), aura (1.2) and probable migraine (1.5).
export function suggestKind(sym, worst, hours, tookAcute) {
  const s = new Set(sym || []), chars = [], assoc = [];
  if (s.has('oneside')) chars.push('it was on one side');
  if (s.has('throb')) chars.push('it was throbbing');
  if (worst >= 4) chars.push('the pain was moderate or severe');
  if (s.has('worse')) chars.push('movement made it worse');
  if (s.has('nausea') || s.has('vomit')) assoc.push(s.has('vomit') ? 'you were sick' : 'you felt sick');
  if (s.has('light') && s.has('noise')) assoc.push('light and noise bothered you');
  const longEnough = hours == null || hours >= 4 || tookAcute;
  const C = chars.length >= 2, D = assoc.length >= 1, met = [C, D, longEnough].filter(Boolean).length;
  const tension = [!s.has('oneside'), !s.has('throb'), !(worst >= 7), !s.has('worse')].filter(Boolean).length >= 2 && !s.has('nausea') && !s.has('vomit') && !(s.has('light') && s.has('noise'));
  const why = [...chars, ...assoc];
  if (s.has('aura')) return { kind: 'M', level: 'aura', why: ['you had an aura beforehand'] };
  if (met === 3) return { kind: 'M', level: 'full', why };
  if (met === 2 && !tension) return { kind: 'M', level: 'probable', why };
  return { kind: 'H', level: 'none', why };
}

// ---- MIDAS ----
export function midas(db, end = today()) {
  const start = addDays(end, -89), q = [0, 0, 0, 0, 0];
  let painDays = 0, avgSum = 0, avgN = 0, unanswered = 0, tracked = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const r = db.days.get(d), k = kindOf(db, d);
    if (k == null) continue;
    if (r?.src === 'n1') { if (k !== 'N') painDays++; continue; }
    if (r?.pain != null) tracked++;
    if (k === 'N') continue;
    painDays++;
    const i = r?.impact || {};
    if (i.work === 'missed') q[0]++; if (i.work === 'half') q[1]++;
    if (i.home === 'missed') q[2]++; if (i.home === 'half') q[3]++;
    if (i.social === 'missed') q[4]++;
    if (['work', 'home', 'social'].some(x => i[x] == null)) unanswered++;
    if (r?.avg != null) { avgSum += r.avg; avgN++; }
  }
  const score = q.reduce((a, b) => a + b, 0);
  return { start, end, q, score, painDays, avg: avgN ? avgSum / avgN : null, unanswered, tracked, complete: tracked >= 90, ...midasGrade(score) };
}

// ---- months ----
export const medById = (db, id) => db.settings.meds.find(m => m.id === id);
export const baseMed = id => id.replace(/-prev$/, '');
export function takenOn(r) {
  const out = [];
  for (const [role, o] of [['acute', r?.acute], ['preventive', r?.prev]]) for (const [id, n] of Object.entries(o || {})) if (n > 0) out.push({ id, n, role });
  return out;
}
export function monthStats(db, m, now) {
  const n = daysInMonth(m), s = { month: m, days: n, tracked: 0, M: 0, H: 0, N: 0, band: [0, 0, 0, 0], half: 0, full: 0, attacks: 0, meds: new Map(), medDays: new Map(), triptan: 0, painkiller: 0, app: 0 };
  const bump = (id, label, role, days, units) => { const k = baseMed(id) + '|' + role, o = s.meds.get(k) || { id: baseMed(id), label, role, days: 0, units: 0 }; o.days += days; o.units += units || 0; s.meds.set(k, o); };
  for (let i = 1; i <= n; i++) {
    const d = `${m}-${String(i).padStart(2, '0')}`, r = db.days.get(d), k = kindOf(db, d, now);
    if (k == null) continue;
    s.tracked++; s[k]++;
    if (k !== 'N') { const b = r?.src === 'n1' && r.band ? r.band : bandOf(r?.worst); if (b != null) s.band[b]++; }
    const l = lostOf(r); if (l === 1) s.half++; if (l === 2) s.full++;
    if (r && r.src !== 'n1') {
      s.app++;
      const t = takenOn(r), cls = t.map(x => medById(db, x.id)?.cls);
      for (const x of t) bump(x.id, (medById(db, x.id)?.label || x.id).replace(/, as prevention$/, ''), x.role, 1, x.n);
      for (const id of new Set(t.map(x => baseMed(x.id)))) s.medDays.set(id, (s.medDays.get(id) || 0) + 1);
      if (cls.includes('triptan')) s.triptan++;
      if (tookKind(db, r, 'painkiller')) s.painkiller++;
    }
  }
  s.attacks = liveAttacks(db).filter(a => a.kind === 'M' && ukParts(a.start).date.startsWith(m)).length;
  const old = db.n1months.find(x => x.month === m);
  if (old) { s.attacks += old.events; for (const x of old.meds) { bump(x.id, x.label, x.role, x.days, x.units); s.medDays.set(x.id, (s.medDays.get(x.id) || 0) + x.days); } s.n1 = true; }
  return s;
}
export function monthRange(db, count) {
  const last = today().slice(0, 7), dates = [...db.days.keys()].sort(), first = dates[0]?.slice(0, 7) || last;
  const out = [];
  for (let m = last; m >= first && out.length < count; m = addMonths(m, -1)) out.unshift(m);
  return out;
}
// ---- medication limits ----
// Counts days, not doses: any number of doses on one day is one day. Triptans are counted apart from other painkillers.
export const LIMITS = [
  { id: 'triptan7', kind: 'triptan', days: 7, limit: 2, name: 'Triptan days', span: 'last 7 days' },
  { id: 'triptan30', kind: 'triptan', days: 30, limit: 9, name: 'Triptan days', span: 'last 30 days' },
  { id: 'painkiller30', kind: 'painkiller', days: 30, limit: 15, name: 'Painkiller days', span: 'last 30 days' },
];
const KINDS = { triptan: c => c === 'triptan', painkiller: c => c === 'simple' || c === 'opioid' };
export const tookKind = (db, r, kind) => !!r && r.src !== 'n1' && takenOn(r).some(x => KINDS[kind](medById(db, x.id)?.cls));
const medsKnown = r => !!r && r.src !== 'n1' && (r.pain != null || takenOn(r).length > 0);
// The window ends on `end` and includes it. `trial` lets a question ask "what if this were saved?".
export function usage(db, L, end = today(), trial) {
  const rec = d => trial && d === trial.date ? trial : db.days.get(d), limit = db.settings.limits?.[L.id] ?? L.limit, dates = [];
  let recorded = 0, unknown = 0;
  for (let i = L.days - 1; i >= 0; i--) { const d = addDays(end, -i), r = rec(d); if (medsKnown(r)) recorded++; else if (i > 0) unknown++; if (tookKind(db, r, L.kind)) dates.push(d); }
  const count = dates.length, state = count > limit ? 'over' : count === limit ? 'at' : 'ok';
  let freeOn = null; // the first day on which one more would still be within the limit, if none are taken before then
  if (state !== 'ok' && limit > 0) for (let i = 1; i <= L.days; i++) { const x = addDays(end, i), from = addDays(x, 1 - L.days); if (dates.filter(d => d >= from).length < limit) { freeOn = x; break; } }
  return { ...L, limit, count, dates, recorded, unknown, state, left: Math.max(0, limit - count), freeOn, onEnd: dates.includes(end) };
}
export const allUsage = (db, end, trial) => LIMITS.map(L => usage(db, L, end, trial));

// ---- patterns ----
// Share of tracked days with migraine, by day relative to the first day of a period.
export function cyclePattern(db, from = -5, to = 9) {
  const firsts = [...db.days.keys()].filter(d => isDay1(db, d)), rows = [];
  let M = 0, T = 0;
  for (const d of db.days.keys()) { const k = kindOf(db, d); if (k) { T++; if (k === 'M') M++; } }
  for (let o = from; o <= to; o++) {
    let n = 0, m = 0;
    for (const f of firsts) { const k = kindOf(db, addDays(f, o)); if (k) { n++; if (k === 'M') m++; } }
    rows.push({ offset: o, n, m, share: n ? m / n : null });
  }
  return { rows, cycles: firsts.length, baseline: T ? M / T : null, days: T };
}
const lf = [0]; const logFact = n => { for (let i = lf.length; i <= n; i++) lf[i] = lf[i - 1] + Math.log(i); return lf[n]; };
export function fisher(a, b, c, d) {
  const n = a + b + c + d, r = a + b, k = a + c, p = x => Math.exp(logFact(r) + logFact(n - r) + logFact(k) + logFact(n - k) - logFact(n) - logFact(x) - logFact(r - x) - logFact(k - x) - logFact(n - r - k + x));
  const p0 = p(a); let s = 0;
  for (let x = Math.max(0, k - (n - r)); x <= Math.min(r, k); x++) { const q = p(x); if (q <= p0 * (1 + 1e-9)) s += q; }
  return Math.min(1, s);
}
const lvl = (g, id, min) => r => r.x?.[g]?.[id] == null ? null : +r.x[g][id] >= min;
const eq = (g, id, v) => r => r.x?.[g]?.[id] == null ? null : r.x[g][id] === v;
const has = (g, id, v) => r => r.x?.[g]?.[id] == null ? null : r.x[g][id].includes(v);
export const FACTORS = [
  { id: 'exh', label: 'Very exhausted', test: lvl('sleep', 'exhausted', 2) }, { id: 'short', label: 'Under 6 hours of sleep', test: r => r.x?.sleep?.hours == null ? null : +r.x.sleep.hours < 6 },
  { id: 'poor', label: 'Poor sleep', test: eq('sleep', 'quality', 'poor') }, { id: 'unref', label: 'Woke unrefreshed', test: eq('sleep', 'refreshed', 'no') },
  { id: 'stress', label: 'A lot of stress', test: lvl('mood', 'stress', 2) }, { id: 'anx', label: 'A lot of anxiety', test: lvl('mood', 'anxious', 2) }, { id: 'low', label: 'Very low mood', test: lvl('mood', 'low', 2) }, { id: 'irr', label: 'Very irritable', test: lvl('mood', 'irritable', 2) },
  { id: 'meal', label: 'Missed a meal', test: eq('food', 'missed', 'yes') }, { id: 'dry', label: 'Not enough water', test: eq('food', 'water', 'no') }, { id: 'caf', label: '3 or more caffeine drinks', test: lvl('food', 'caffeine', 3) }, { id: 'alc', label: 'Any alcohol', test: lvl('food', 'alcohol', 1) },
  ...GROUPS[2].items[4].opts.map(([v, l]) => ({ id: 'f_' + v, label: l, test: has('food', 'foods', v) })),
  { id: 'period', label: 'Period day', all: true, test: r => r.period ?? null },
  ...GROUPS[3].items[0].opts.map(([v, l]) => ({ id: 's_' + v, label: l, sign: true, test: has('signs', 'signs', v) })),
];
export const MIN_EACH = 10;
// Compares how often a migraine starts on (or the day after) days with and without each factor.
// Days that began in the middle of a migraine are left out, because a new attack could not start.
export function factorTable(db) {
  const all = [...db.days.keys()].sort();
  const onset = d => { const k = kindOf(db, d), p = kindOf(db, addDays(d, -1)); return k == null ? null : k === 'M' && p !== 'M'; };
  const base = all.filter(d => { const p = kindOf(db, addDays(d, -1)); return kindOf(db, d) != null && p != null && p !== 'M' && kindOf(db, addDays(d, 1)) != null; })
    .map(d => ({ d, r: db.days.get(d), hit: !!(onset(d) || onset(addDays(d, 1))) }));
  const rows = FACTORS.map(f => {
    let a = 0, b = 0, c = 0, e = 0;
    for (const { r, hit } of base) {
      if (!r || (!f.all && r.src === 'n1')) continue;
      const t = f.test(r); if (t == null) continue;
      if (t) hit ? a++ : b++; else hit ? c++ : e++;
    }
    const w = a + b, o = c + e, enough = w >= MIN_EACH && o >= MIN_EACH;
    return { ...f, withN: w, withHit: a, withoutN: o, withoutHit: c, enough, p: enough ? fisher(a, b, c, e) : null, diff: enough ? a / w - c / o : null };
  });
  const tested = rows.filter(r => r.enough).sort((x, y) => x.p - y.p);
  let cut = -1; tested.forEach((r, i) => { if (r.p <= 0.05 * (i + 1) / tested.length) cut = i; });
  tested.forEach((r, i) => r.stands = i <= cut);
  return rows;
}
// ---- weather ----
const phi = z => { const t = 1 / (1 + 0.2316419 * z), d = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI); return d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); }; // upper tail
export function rankTest(a, b) { // Mann-Whitney, normal approximation with ties
  const all = [...a.map(x => [x, 1]), ...b.map(x => [x, 0])].sort((x, y) => x[0] - y[0]), n = all.length, n1 = a.length, n2 = b.length; let r = 0, tie = 0;
  for (let i = 0; i < n;) { let j = i; while (j < n && all[j][0] === all[i][0]) j++; const avg = (i + j + 1) / 2, t = j - i; tie += t ** 3 - t; for (let k = i; k < j; k++) if (all[k][1]) r += avg; i = j; }
  const u = r - n1 * (n1 + 1) / 2, sd = Math.sqrt(n1 * n2 / 12 * (n + 1 - tie / (n * (n - 1)))), z = sd ? (u - n1 * n2 / 2) / sd : 0;
  return { z, p: Math.min(1, 2 * phi(Math.abs(z))) };
}
export const MIN_WEATHER = 60;
// For each reading: how often a migraine started that same day when it was low, middling or high.
export function weatherTable(db, metrics) {
  const rows = [];
  for (const d of [...db.days.keys()].sort()) { const p = kindOf(db, addDays(d, -1)), k = kindOf(db, d), w = db.weather[d]; if (k && p && p !== 'M' && w) rows.push([w.v, k === 'M']); }
  const hits = rows.filter(r => r[1]).length; if (rows.length < MIN_WEATHER || hits < 10 || rows.length - hits < 10) return { n: rows.length, hits, items: [] };
  const items = metrics.map(m => {
    const v = rows.map(r => [r[0][m.i], r[1]]).sort((a, b) => a[0] - b[0]), lo = v[Math.floor(v.length / 3)][0], hi = v[Math.floor(v.length * 2 / 3)][0], g = [[0, 0], [0, 0], [0, 0]];
    for (const [x, h] of v) { const i = x < lo ? 0 : x < hi ? 1 : 2; g[i][1]++; if (h) g[i][0]++; }
    return { ...m, lo, hi, groups: g.map(([h, n]) => ({ h, n, share: n ? h / n : 0 })), ...rankTest(v.filter(x => x[1]).map(x => x[0]), v.filter(x => !x[1]).map(x => x[0])) };
  });
  const s = [...items].sort((a, b) => a.p - b.p); let cut = -1; s.forEach((r, i) => { if (r.p <= 0.05 * (i + 1) / s.length) cut = i; }); s.forEach((r, i) => { r.stands = i <= cut; });
  return { n: rows.length, hits, items: s };
}
export function severityFor(r) { return r?.src === 'n1' && r.band ? r.band : bandOf(r?.worst); }
export { dow };

export const rank = r => (r.src === 'n1' || r.imported ? 0 : 1e13) + (r.updated || 1);
