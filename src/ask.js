// The daily questions. One question per screen; every answer is saved as you go.
import { db, saveDay, saveAttack } from './store.js';
import * as M from './model.js';
import { h, ic, choice, toast, guard } from './ui.js';
import { addDays, diffDays, today, hoursOf, dayStart, dayEnd, fmtDay, relDay, fmtMoment, fmtDuration, HOUR, ukParts, pad } from './time.js';

export const S = { date: null, id: null, one: false, atk: null, ans: null };
const day = () => db.days.get(S.date) || { date: S.date, src: 'app' };
const put = o => { const r = { ...day(), ...o }; if (r.src === 'n1' && 'pain' in o) { r.src = 'app'; delete r.band; delete r.hours; delete r.lost; } return guard(() => saveDay(r)); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const cap = s => s[0].toUpperCase() + s.slice(1);

// How an earlier attack affects this day: still open, or already known to have run into it.
function carried(d) {
  const open = M.liveAttacks(db).filter(a => a.end == null && ukParts(a.start).date < d && diffDays(a.through || ukParts(a.start).date, d) <= 7).sort((a, b) => b.start - a.start)[0];
  if (open) return { a: open, open: true };
  const done = M.liveAttacks(db).filter(a => a.end != null && a.start < dayStart(d) && a.end > dayStart(d))[0];
  return done ? { a: done, open: false } : null;
}
export function begin(date) {
  const c = carried(date), own = M.attacksOn(db, date).filter(a => ukParts(a.start).date === date);
  const first = !c && db.days.get(date)?.pain == null && own[0]; // started that day, but recorded from a later one
  Object.assign(S, { live: true, date, one: false, carry: c || (first ? { a: first, open: false, own: true } : null), ans: null, atk: own.at(-1)?.id || null, extra: false });
  return steps()[0];
}
export function steps() {
  const r = day(), s = [], c = S.carry, isNew = S.atk && db.attacks.get(S.atk);
  if (c) {
    s.push(c.open ? 'ongoing' : 'covered');
    if (c.open && S.ans === 'ended') s.push('endcarry');
    const a = db.attacks.get(c.a.id), hits = a && M.covers(a, S.date);
    if (S.ans === 'ended' && !hits) { s.push('pain'); if (r.pain) s.push('start', 'end'); }
    if (S.ans === 'another') s.push('start', 'end');
  } else { s.push('pain'); if (r.pain) s.push('start', 'end'); }
  if (r.pain) s.push('score', 'symptoms', 'kind', 'acute');
  if (db.settings.meds.some(m => m.role === 'preventive')) s.push('prev');
  if (db.settings.period) s.push('period');
  if (r.pain) s.push('impact');
  for (const g of M.GROUPS) if (db.settings.groups[g.id]) s.push('x_' + g.id);
  s.push('note');
  return s;
}
// S.live turns false when you leave the questions, so a save that finishes late is kept but never drags you back.
const go = id => { if (S.live) location.hash = `#/ask/${S.date}/${id}`; };
function next(from = S.id) {
  if (S.one) return finish(true);
  const s = steps(), i = s.indexOf(from);
  i >= 0 && i < s.length - 1 ? go(s[i + 1]) : finish();
}
async function finish(quiet) {
  const r = day(); if (r.pain != null) await put({ done: true });
  if (!S.live) return;
  location.hash = `#/day/${S.date}`; if (!quiet) toast('Saved');
}
export async function noPain(date) { S.date = date; await put({ pain: false, done: true }); }

const attack = () => S.atk && db.attacks.get(S.atk);
function dropOwnAttacks() { for (const a of M.liveAttacks(db)) if (ukParts(a.start).date === S.date) guard(() => saveAttack({ ...a, deleted: true })); S.atk = null; }
// Medicines already logged stay, because they still count towards the limits.
const clearPain = { worst: null, avg: null, sym: null, kind: null, impact: null };

// A day already marked pain-free can't stay that way once an attack is found to have covered it.
async function reopen(a) {
  const hit = []; for (let d = ukParts(a.start).date; d < S.date; d = addDays(d, 1)) { const r = db.days.get(d); if (r?.pain === false && r.src !== 'n1') { await guard(() => saveDay({ ...r, pain: null, done: false })); hit.push(d); } }
  if (hit.length) toast(`${hit.map(d => fmtDay(d, { short: true })).join(' and ')} was marked pain-free, so it's back on your list to fill in.`);
}
const hourGrid = (date, sel, ok, set) => h('div.hours', hoursOf(date).map(x => h('button' + (sel === x.ms ? '.on' : ''), { type: 'button', disabled: !ok(x.ms), 'aria-pressed': String(sel === x.ms), 'aria-label': `${x.label}:00${x.zone ? ' ' + x.zone : ''}`, onclick: () => set(x.ms) }, x.label, x.zone && h('small', x.zone))));
function when({ days, date, ms, ok, unsure, onpick }) {
  const box = h('div');
  const draw = () => box.replaceChildren(
    h('div.opts.days', days.map(d => h('button.opt' + (d === date ? '.on' : ''), { type: 'button', 'aria-pressed': String(d === date), onclick: () => { date = d; draw(); } }, cap(relDay(d)))),
      h('label.opt.other' + (days.includes(date) ? '' : '.on'), days.includes(date) ? 'Other date' : fmtDay(date, { short: true }), h('input', { type: 'date', value: date, max: today(), 'aria-label': 'Choose another date', onchange: e => { if (e.target.value && e.target.value <= today()) { date = e.target.value; draw(); } } }))),
    h('p.note', 'Hour, 24-hour UK time'), hourGrid(date, ms, ok, v => { ms = v; onpick(v, false); draw(); }),
    h('button.link', { type: 'button', onclick: () => onpick(unsure(date), true, date) }, 'Not sure of the hour'));
  draw(); return box;
}

const Q = {
  ongoing: () => { const a = S.carry.a; return { title: `Is ${relDay(ukParts(a.start).date)}’s attack still going?`, sub: `It started ${fmtMoment(a.start)}${a.startApprox ? ', roughly' : ''}.`, body: big([
    ['Still going', async () => { S.ans = 'still'; await guard(() => saveAttack({ ...a, end: null, through: S.date })); await put({ pain: true, kind: day().kind || a.kind }); next(); }],
    ['It has ended', () => { S.ans = 'ended'; next(); }]]), bare: true }; },
  covered: () => { const a = S.carry.a; const own = S.carry.own; return { title: own ? a.startApprox ? 'An attack started that day' : `An attack started at ${pad(ukParts(a.start).hour)}:00 that day` : a.end >= dayEnd(S.date) ? 'An attack covered all of this day' : `An attack ran until ${pad(ukParts(a.end).hour)}:00`, sub: own ? `${a.end == null ? 'It is still going' : `It ended ${fmtMoment(a.end)}`}. Was there a different one too?` : `It started ${fmtMoment(a.start)}. Was there another one after it?`, body: big([
    ['No, just that one', async () => { S.ans = 'just'; await put({ pain: true, kind: day().kind || a.kind }); next(); }],
    ['Yes, another attack', async () => { S.ans = 'another'; S.atk = null; await put({ pain: true, kind: day().kind || a.kind }); next(); }]]), bare: true }; },
  pain: () => ({ title: S.ans === 'ended' ? `Any other head pain ${S.date === today() ? 'today' : 'that day'}?` : `Any head pain ${S.date === today() ? 'today' : `on ${fmtDay(S.date)}`}?`, body: big([
    ['No', async () => { dropOwnAttacks(); await put({ pain: false, ...clearPain }); next('pain'); }, day().pain === false],
    ['Yes', async () => { await put({ pain: true }); next('pain'); }, day().pain === true]]), bare: true }),
  start: () => { const a = attack(), base = a ? ukParts(a.start).date : S.date, now = Date.now(); return { title: 'When did it start?', body: when({ days: [S.date, addDays(S.date, -1), addDays(S.date, -2)], date: base, ms: a && !a.startApprox ? a.start : null, ok: ms => ms <= now && ms < dayEnd(S.date), unsure: d => dayStart(d),
    onpick: async (ms, approx) => { const prev = attack() || { id: uid(), end: null }; const x = { ...prev, start: ms, startApprox: approx, through: prev.through && prev.through > S.date ? prev.through : S.date }; if (x.end != null && x.end < ms) x.end = null; S.atk = x.id; await guard(() => saveAttack(x)); await reopen(x); if (approx) next(); else draw(); } }), ready: !!a, hint: 'Choose an hour first' }; },
  end: () => endStep(attack(), true),
  endcarry: () => endStep(db.attacks.get(S.carry.a.id), false),
  score: () => { const r = day(); let w = r.worst ?? null, v = r.avg ?? null; const box = h('div'); const long = S.date === today() ? 'today' : 'that day';
    const grid = (val, cap, set) => h('div.score', Array.from({ length: 11 }, (_, i) => h('button' + (val === i ? '.on' : ''), { type: 'button', disabled: cap != null && i > cap, 'aria-pressed': String(val === i), onclick: () => { set(i); if (v != null && w != null && v > w) v = null; put({ worst: w, avg: v }); paint(); nextBtn(); } }, String(i))));
    const paint = () => box.replaceChildren(h('h2', 'At its worst'), grid(w, null, i => w = i), h('h2', 'On average'), grid(v, w, i => v = i)); paint();
    return { title: `How bad was the pain ${long}?`, sub: '0 is no pain and 10 is the worst you have ever had.', body: box, ready: () => w != null && v != null, hint: 'Choose both numbers', skip: true }; },
  symptoms: () => { const r = day(); let v = r.sym; if (v == null) { const y = db.days.get(addDays(S.date, -1)); v = (S.ans === 'still' || S.ans === 'just') && y?.sym ? [...y.sym] : []; }
    return { title: 'What was it like?', sub: 'Tick anything that applied. This helps tell a migraine from a background headache.', body: choice(M.SYMPTOMS, v, x => { v = x; relabel(); }, { multi: true, cls: 'two' }), label: () => v.length ? 'Next' : 'None of these', act: () => put({ sym: v }) }; },
  kind: () => { const r = day(), s = M.suggestKind(r.sym, r.worst, attackHours(), Object.values(r.acute || {}).some(n => n > 0)); if (r.suggested !== s.kind) put({ suggested: s.kind });
    const list = s.why.length > 1 ? s.why.slice(0, -1).join(', ') + ' and ' + s.why.at(-1) : s.why[0];
    const sub = s.level === 'none' ? `Your answers fit a background headache better than a migraine${r.worst == null ? ', though the pain score is missing' : ''}.` : `${s.level === 'probable' ? 'Your answers mostly fit the migraine criteria' : 'Your answers fit the migraine criteria'}: ${list}.`;
    const pick = k => async () => { await put({ kind: k }); for (const a of M.attacksOn(db, S.date)) if (!a.kind || ukParts(a.start).date === S.date || k === 'M') await guard(() => saveAttack({ ...a, kind: k })); next(); };
    const row = (k, l) => [l, pick(k), r.kind === k, s.kind === k && 'Suggested'];
    return { title: s.kind === 'M' ? 'This looks like a migraine' : 'This looks like a background headache', sub: sub + ' You know best, so choose either.', body: big(s.kind === 'M' ? [row('M', 'Migraine'), row('H', 'Background headache')] : [row('H', 'Background headache'), row('M', 'Migraine')]), bare: true }; },
  acute: () => medStep('acute', day().pain === false ? 'Which painkillers did you take?' : 'What did you take for the pain?', 'Tap a medicine to add your usual amount.', 'Nothing taken'),
  prev: () => medStep('prev', S.date === today() ? 'Which preventives have you taken?' : 'Which preventives did you take?', 'Your daily ones are already filled in.', 'None taken'),
  period: () => { const r = day(), y = db.days.get(addDays(S.date, -1))?.period, v = r.period ?? (y ? true : null); return { title: S.date === today() ? 'Period today?' : 'Period that day?', sub: r.period == null && y ? 'Filled in because yesterday was a period day.' : r.periodFrom === 'clue' ? 'Filled in from Clue.' : null,
    body: big([['No', async () => { await put({ period: false, periodFrom: 'me' }); next(); }, v === false], ['Yes', async () => { await put({ period: true, periodFrom: 'me' }); next(); }, v === true]]), bare: true, skip: true }; },
  impact: () => { const r = day(), v = { ...(r.impact || {}) }; const set = k => x => { v[k] = x; put({ impact: { ...v } }); };
    return { title: 'What did it stop you doing?', sub: 'These build your MIDAS disability score.', body: h('div', [['work', 'Work or study', [['none', 'Not planned'], ['fine', 'Unaffected'], ['half', 'Half or more lost'], ['missed', 'Missed it all']]], ['home', 'Housework', [['none', 'Not planned'], ['fine', 'Unaffected'], ['half', 'Half or more lost'], ['missed', 'Not done']]], ['social', 'Family, social or leisure plans', [['fine', 'Unaffected'], ['missed', 'Missed']]]].map(([k, l, o]) => [h('h2', l), choice(o, v[k], set(k), { cls: 'two' })])), skip: true }; },
  note: () => { const r = day(); let v = r.note || ''; return { title: 'Anything else to note?', sub: 'Travel, weather, a new treatment, or anything unusual.', body: h('textarea', { rows: 5, value: v, 'aria-label': 'Note', oninput: e => { v = e.target.value; } }), label: () => S.one ? 'Save note' : 'Finish', act: () => put({ note: v.trim() || null }) }; },
};
for (const g of M.GROUPS) Q['x_' + g.id] = () => {
  const r = day(), v = { ...(r.x?.[g.id] || {}) }, single = g.items.length === 1; if (single && !v[g.items[0].id]) v[g.items[0].id] = [];
  const save = () => { const c = { ...v }; for (const i of g.items) if (i.multi && c[i.id] == null) c[i.id] = []; return put({ x: { ...(day().x || {}), [g.id]: c } }); };
  return { title: g.title, body: h('div', g.items.map(i => [i.label && h('h2', i.label), choice(i.opts, v[i.id], x => { v[i.id] = x; relabel(); }, { multi: i.multi, cls: single ? 'two' : i.multi ? 'wrap' : 'row' })])), skip: true, label: single ? () => v[g.items[0].id].length ? 'Next' : 'None of these' : () => 'Next',
    ready: single ? undefined : () => g.items.some(i => v[i.id] != null && (!i.multi || v[i.id].length)), hint: 'Answer at least one, or skip', act: save, skipAct: () => { const x = { ...(day().x || {}) }; delete x[g.id]; return put({ x }); }, skipAll: !S.one };
};
const attackHours = () => { const l = M.attacksOn(db, S.date); return l.length && !l.some(a => a.startApprox || a.endApprox) ? Math.max(...l.map(a => (M.effEnd(a) - a.start) / HOUR)) : null; };
function endStep(a, canGo) {
  if (!a) return { title: 'When did it start?', body: h('p', 'Go back and choose a start time first.'), bare: true };
  const now = Date.now(), t = today(), from = ukParts(a.start).date, days = []; for (let d = S.date < from ? from : S.date; d <= t && days.length < 3; d = addDays(d, 1)) days.push(d);
  if (!canGo) for (let d = addDays(S.date, -1); d >= from && days.length < 4; d = addDays(d, -1)) days.unshift(d);
  const set = async (ms, approx) => { await guard(() => saveAttack({ ...a, end: ms, endApprox: approx })); if (!canGo) { const x = db.attacks.get(a.id); await put(M.covers(x, S.date) ? { pain: true, kind: day().kind || a.kind } : { pain: null }); } };
  return { title: canGo ? 'Has it ended?' : 'When did it end?', sub: a.end != null ? `Lasted ${fmtDuration(a.end - a.start)}.` : `Started ${fmtMoment(a.start)}.`, body: h('div', canGo && big([[S.date === t ? 'Still going' : 'It went on past that day', async () => { await guard(() => saveAttack({ ...a, end: null, endApprox: false, through: S.date, stillAt: S.date })); next(); }, a.end == null && a.stillAt === S.date]]), canGo && h('h2', 'Or when did it end?'),
    when({ days, date: a.end != null ? ukParts(a.end).date : canGo ? days[0] : S.date, ms: a.endApprox ? null : a.end, ok: ms => ms >= a.start && ms <= now, unsure: d => Math.max(a.start, Math.min(now, dayEnd(d) - HOUR)), onpick: async (ms, approx) => { await set(ms, approx); if (approx) next(); else draw(); } })), ready: a.end != null, hint: canGo ? 'Choose an hour, or still going' : 'Choose an hour first' };
}
function medStep(key, title, sub, none) {
  const role = key === 'acute' ? 'acute' : 'preventive', r = day(), meds = db.settings.meds.filter(m => m.role === role && !m.off), v = { ...(r[key] || {}) };
  if (key === 'prev' && r.prev == null) meds.filter(m => m.daily).forEach(m => { v[m.id] = m.usual || 1; });
  for (const id of Object.keys(v)) if (!meds.some(m => m.id === id)) { const m = M.medById(db, id); if (m) meds.push(m); }
  const box = h('div.meds'), warn = h('div.limits', { 'aria-live': 'polite' }), any = () => Object.values(v).some(n => n > 0);
  const paint = () => { warn.replaceChildren(...limitNotes({ ...day(), [key]: v }, v)); box.replaceChildren(...meds.map(m => { const n = v[m.id] || 0, st = m.half ? 0.5 : 1; const set = x => { v[m.id] = Math.max(0, Math.round(x * 2) / 2); paint(); relabel(); };
    return h('div.med' + (n ? '.on' : ''), h('button.name', { type: 'button', 'aria-pressed': String(!!n), onclick: () => set(n ? 0 : m.usual || 1) }, m.label), n > 0 && h('span.step', h('button', { type: 'button', 'aria-label': `Less ${m.label}`, onclick: () => set(n - st) }, '−'), h('b', { 'aria-live': 'polite' }, String(n)), h('button', { type: 'button', 'aria-label': `More ${m.label}`, onclick: () => set(n + st) }, '+'))); }),
    warn, h('a.link', { href: '#/meds' }, 'Add or change medicines')); };
  paint();
  return { title, sub: key === 'prev' && !meds.some(m => m.daily) ? null : sub, body: box, label: () => any() ? 'Next' : none, act: () => put({ [key]: Object.fromEntries(Object.entries(v).filter(e => e[1] > 0)) }) };
}
const nth = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
// Shown as soon as a tap would reach or pass one of the limits.
export function limitNotes(trial, picked) {
  const now = { ...trial, pain: trial.pain ?? null }, kinds = new Set(Object.entries(picked).filter(e => e[1] > 0).map(([id]) => M.medById(db, id)?.cls));
  return M.allUsage(db, trial.date, now).filter(u => u.state !== 'ok' && (u.kind === 'triptan' ? kinds.has('triptan') : kinds.has('simple') || kinds.has('opioid')))
    .map(u => h('p.limit.' + u.state, h('b', u.state === 'over' ? 'Over your limit. ' : 'At your limit. '), u.state === 'over' ? `This makes ${u.count} ${u.kind} days in ${u.days} days, and your limit is ${u.limit}.` : `This is your ${nth(u.count)} of ${u.limit} ${u.kind} days in ${u.days} days.`));
}
const big = list => h('div.big', list.map(([l, f, on, tag]) => h('button.opt' + (on ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!on), onclick: f }, l, tag && h('small', tag))));

let cur, nextEl;
const ready = () => cur.ready == null ? true : typeof cur.ready === 'function' ? cur.ready() : cur.ready;
function nextBtn() { if (nextEl) { nextEl.disabled = !ready(); nextEl.textContent = ready() ? S.one ? 'Save' : (cur.label ? cur.label() : 'Next') : cur.hint; } }
const relabel = () => nextBtn();
let host;
function draw() { const keep = host.querySelector('main')?.scrollTop; host.replaceWith(host = view()); const m = host.querySelector('main'); if (m && keep) m.scrollTop = keep; }
function view() {
  cur = Q[S.id](); const s = steps(), i = s.indexOf(S.id);
  nextEl = cur.bare ? null : h('button.primary', { type: 'button', onclick: async () => { await cur.act?.(); next(); } });
  const skipTo = async () => { await cur.skipAct?.(); next(); };
  const el = h('div.ask', h('header', h('button.icon', { type: 'button', 'aria-label': 'Back', onclick: () => i > 0 && !S.one ? go(s[i - 1]) : location.hash = S.one ? `#/day/${S.date}` : '#/today' }, ic('back')), h('span', fmtDay(S.date, { short: true })), h('button.link', { type: 'button', onclick: () => { location.hash = '#/today'; toast('Your answers so far are saved'); } }, 'Close')),
    !S.one && h('div.bar', { role: 'progressbar', 'aria-valuenow': i + 1, 'aria-valuemax': s.length, 'aria-label': 'Progress' }, h('i', { style: `width:${(i + 1) / s.length * 100}%` })),
    h('main', h('h1', { tabindex: -1 }, cur.title), cur.sub && h('p.sub', cur.sub), cur.body),
    (nextEl || cur.skip) && h('footer', cur.skip && h('button.quiet', { type: 'button', onclick: skipTo }, S.one ? 'Clear this' : 'Skip'), nextEl, cur.skipAll && h('button.link.wide', { type: 'button', onclick: async () => { await cur.skipAct?.(); go('note'); } }, 'Skip the rest')));
  nextBtn(); return el;
}
export function askView(date, id) {
  if (S.date !== date || !S.live) begin(date);
  if (!S.one && !steps().includes(id)) id = steps()[0];
  S.id = id; host = view(); host.classList.add('arm'); // a double tap must not answer the next question too
  queueMicrotask(() => host.querySelector('h1')?.focus({ preventScroll: true }));
  return host;
}
export function editOne(date, id) { begin(date); S.one = true; location.hash = `#/ask/${date}/${id}`; }
export function addAttack(date) { begin(date); S.carry = null; S.atk = null; location.hash = `#/ask/${date}/start`; }
export function editAttack(date, a) { begin(date); S.atk = a.id; S.carry = null; location.hash = `#/ask/${date}/start`; }
export function startDay(date) { const id = begin(date); S.one = false; go(id); }
export function endAttack(a) { const t = today(), own = ukParts(a.start).date === t; begin(t); S.one = true; if (own) S.atk = a.id; else { S.carry = { a, open: true }; S.ans = 'ended'; } location.hash = `#/ask/${t}/${own ? 'end' : 'endcarry'}`; }
