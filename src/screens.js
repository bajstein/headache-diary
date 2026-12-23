import { db, saveDay, clearDay, saveAttack, saveSettings, merge, review, readFile, savePeriods, setLastBackup } from './store.js';
import * as M from './model.js';
import * as X from './export.js';
import { h, ic, ribbon, legend, columns, choice, toast, guard, plural, download, share, isIOS, installed } from './ui.js';
import { startDay, editOne, addAttack, editAttack, endAttack, noPain, limitNotes } from './ask.js';
import * as Y from './sync.js';
import * as Wx from './weather.js';
import SCRIPT from '../google-backup/Code.gs';
import { addDays, diffDays, today, fmtDay, fmtMonth, fmtMoment, fmtDuration, relDay, daysInMonth, addMonths, dow, pad, ukParts, HOUR, MONTHS } from './time.js';

const cap = x => x[0].toUpperCase() + x.slice(1);
const go = p => { location.hash = p; };
const nav = on => h('nav', [['today', 'Today', '#/today'], ['calendar', 'Calendar', '#/calendar'], ['trends', 'Trends', '#/trends'], ['more', 'More', '#/more']].map(([k, l, u]) => h('a' + (k === on ? '.on' : ''), { href: u, 'aria-current': k === on ? 'page' : null }, ic(k), h('span', l))));
const page = (on, title, ...body) => h('div.page', h('main', h('h1', { tabindex: -1 }, title), body), nav(on));
const sub = (title, back, ...body) => h('div.page.sub', h('header', h('a.icon', { href: back, 'aria-label': 'Back' }, ic('back')), h('h1', { tabindex: -1 }, title)), h('main', body));
const row = (l, v, f, extra) => h('button.row', { type: 'button', onclick: f }, h('span', l), v != null && h('em', v), extra);
const KIND = { M: 'Migraine', H: 'Background headache', N: 'No pain' };
const kindLegend = () => legend([['kM', 'Migraine'], ['kH', 'Background headache'], ['lost1', 'Half day lost'], ['lost2', 'Full day lost'], ...(db.settings.period ? [['per', 'Period']] : [])]);
const refresh = () => dispatchEvent(new Event('hashchange'));

// ---------- Installing
let installEvent = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; if (/^(#\/today)?$/.test(location.hash)) refresh(); });
addEventListener('appinstalled', () => { installEvent = null; toast('Installed. Open it from your home screen.'); refresh(); });
const phone = () => isIOS || /Android/.test(navigator.userAgent);
function installCard() {
  if (!db.kept || installed() || !phone()) return null;
  if (isIOS) return h('div.warn', h('p', h('b', 'Add this to your Home Screen before you start')), h('p', 'On an iPhone the Home Screen app keeps its own diary. Anything you enter in this browser tab won’t be in it.'), h('a', { href: '#/install' }, 'Show me how'));
  return h('a.row', { href: '#/install' }, h('span', 'Add to your home screen'), ic('next'));
}
export function installView() {
  const ios = [['Tap the Share button', 'In Chrome it’s at the right-hand end of the address bar. In Safari it’s at the bottom of the screen, or inside the “…” menu.'], ['Choose “Add to Home Screen”', 'Scroll down the list if you can’t see it. If it still isn’t there, open this page in Safari and try again.'], ['Tap Add, then open it from the Home Screen', 'Use that icon from now on. Load your setup file there, not in this tab.']];
  const and = [['Open Chrome’s menu', 'It’s the three dots at the top right of Chrome, not in this page.'], ['Choose “Add to Home screen”, then “Install”', 'On some phones it just says “Install app”.'], ['Open it from the home screen', 'Anything you have already entered here will be there too.']];
  const list = x => h('ol.steps', x.map(([a, b]) => h('li', h('b', a), h('p', b))));
  return sub('Add to your home screen', '#/today', installed() && h('p.lead', 'Already done. You’re in the installed app.'), !installed() && installEvent && h('button.primary', { type: 'button', onclick: async () => { const e = installEvent; installEvent = null; await e.prompt(); refresh(); } }, 'Install now'), isIOS ? [h('h2', 'On this iPhone'), list(ios)] : [h('h2', 'On Android'), list(and), h('h2', 'On iPhone'), list(ios)]);
}
// ---------- Today
export function todayView() {
  const t = today(), r = db.days.get(t), miss = M.missingDays(db), open = M.openAttack(db), days = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13)), empty = !db.days.size;
  const answered = r?.pain != null; let m30 = 0, h30 = 0, t30 = 0; for (let i = 0; i < 30; i++) { const k = M.kindOf(db, addDays(t, -i)); if (k) t30++; if (k === 'M') m30++; if (k === 'H') h30++; }
  return page('today', fmtDay(t),
    !db.kept && h('p.warn', 'This is a preview copy. Anything you enter here is lost when you close it.'),
    installCard(), backupNudge(),
    h('div.wide', ribbon(days, { height: 118, pick: d => go(`#/day/${d}`), label: 'Pain over the last 14 days' })),
    open && h('div.open', h('p', h('b', `Attack since ${fmtMoment(open.start)}`), h('br'), `${cap(fmtDuration(Math.max(0, Date.now() - open.start)))} so far`), h('button', { type: 'button', onclick: () => endAttack(open) }, 'It has ended')),
    h('button.primary.huge', { type: 'button', onclick: () => answered && r.done ? go(`#/day/${t}`) : startDay(t) }, answered ? r.done ? 'See today’s answers' : 'Carry on with today' : 'Answer today’s questions'),
    miss.length > 0 && h('a.row', { href: '#/missing' }, h('span', `${plural(miss.length, 'earlier day')} to fill in`), ic('next')),
    db.days.size > 0 && useSummary(true),
    t30 > 0 ? h('section', h('h2', 'Head pain, last 30 days'), h('p', `${plural(m30, 'migraine day')} and ${plural(h30, 'background headache day')}, from ${plural(t30, 'recorded day')}.`))
      : empty && h('section', h('h2', 'Have an earlier diary?'), h('p', 'You can bring in a backup or imported history before you start.'), h('a.row', { href: '#/backup' }, h('span', 'Load a file'), ic('next'))));
}
// ---------- Medication use
const below = u => u.freeOn ? ` Below it again from ${fmtDay(u.freeOn, { short: true })} if you take no more.` : '';
const useText = u => u.state === 'over' ? `${u.count - u.limit} over your limit.${below(u)}` : u.state === 'at' ? `At your limit.${below(u)}` : `${plural(u.left, 'more day')} before your limit.`;
const pips = u => h('div.pips.' + u.state, { role: 'img', 'aria-label': `${u.count} of ${u.limit} days used` }, Array.from({ length: Math.max(u.limit, u.count) }, (_, i) => h('i' + (i < u.count ? i < u.limit ? '.on' : '.extra' : ''))));
const tracker = u => h('div.use', h('p', h('b', u.name), h('span', u.span), h('strong', `${u.count} of ${u.limit}`)), pips(u), h('p.state.' + u.state, useText(u)));
function useSummary(link) {
  const all = M.allUsage(db), gap = all[1].unknown;
  return h('section.uses', h('h2', 'Medication use'), all.map(tracker), gap > 0 && h('p.note', `${plural(gap, 'day')} of the last 30 ${gap === 1 ? 'isn’t' : 'aren’t'} filled in, so these counts may be too low. `, h('a', { href: '#/missing' }, 'Fill them in')), link && h('a.row', { href: '#/use' }, h('span', 'Log a medicine or see more'), ic('next')));
}
let usePick = 'triptan30';
export function useView() {
  const t = today(), box = h('div'), top = h('div'), low = h('div');
  const draw = () => { top.replaceChildren(useSummary(false)); const v = { ...(db.days.get(t)?.acute || {}) }; const set = (id, n) => guard(async () => { v[id] = Math.max(0, n); const r = db.days.get(t) || { date: t, src: 'app' }; await saveDay({ ...r, acute: Object.fromEntries(Object.entries(v).filter(e => e[1] > 0)) }); draw(); });
    box.replaceChildren(...db.settings.meds.filter(m => m.role === 'acute' && (!m.off || v[m.id])).map(m => { const n = v[m.id] || 0, st = m.half ? 0.5 : 1; return h('div.med' + (n ? '.on' : ''), h('button.name', { type: 'button', 'aria-pressed': String(!!n), onclick: () => set(m.id, n ? 0 : m.usual || 1) }, m.label), n > 0 && h('span.step', h('button', { type: 'button', 'aria-label': `Less ${m.label}`, onclick: () => set(m.id, n - st) }, '−'), h('b', String(n)), h('button', { type: 'button', 'aria-label': `More ${m.label}`, onclick: () => set(m.id, n + st) }, '+'))); }), h('div.limits', { 'aria-live': 'polite' }, limitNotes({ ...(db.days.get(t) || { date: t, src: 'app' }) }, v))); low.replaceChildren(...charts()); };
  const charts = () => {
  const days = Array.from({ length: 30 }, (_, i) => addDays(t, i - 29)), W = 340, L = 74, w = (W - L) / 30, mark = kind => days.map((d, i) => { const r = db.days.get(d), on = M.tookKind(db, r, kind), known = r && r.src !== 'n1' && r.pain != null; return h(on ? 'rect.took' : known ? 'rect.free' : 'rect.unk', { x: L + i * w + 0.8, y: kind === 'triptan' ? 6 : 28, width: w - 1.6, height: 15, rx: 2 }, h('title', `${fmtDay(d, { short: true })}: ${on ? 'taken' : known ? 'none' : 'not filled in'}`)); });
  const strip = h('section', h('h2', 'Which days'), h('div.wide', h('svg', { viewBox: `0 0 ${W} 72`, role: 'img', 'aria-label': 'Triptan and painkiller days over the last 30 days' }, h('text.lab', { x: 6, y: 18 }, 'Triptans'), h('text.lab', { x: 6, y: 40 }, 'Painkillers'), mark('triptan'), mark('painkiller'), h('path.brace', { d: `M${L + 23 * w + 1},50v4H${W - 1}v-4` }), h('text.tick', { x: L + 26.5 * w, y: 68, 'text-anchor': 'middle' }, 'last 7 days'), h('text.tick', { x: L, y: 68 }, fmtDay(days[0], { short: true }).slice(4)))), legend([['took', 'Taken'], ['free', 'None'], ['unk', 'Not filled in']]));
  const first = [...db.days.values()].filter(r => r.src !== 'n1' && r.pain != null).map(r => r.date).sort()[0], span = first ? Math.min(90, diffDays(first, t) + 1) : 0, L2 = M.LIMITS.find(x => x.id === usePick);
  const chart = span >= 14 && h('div', choice(M.LIMITS.map(x => [x.id, `${x.kind === 'triptan' ? 'Triptans' : 'Painkillers'}, ${x.days} days`]), usePick, v => { usePick = v || usePick; refresh(); }, { cls: 'row' }), columns({ title: `${L2.name} in any ${L2.days} days`, note: 'Each bar counts back from that day.', data: Array.from({ length: span }, (_, i) => { const d = addDays(t, i - span + 1), u = M.usage(db, L2, d); return { label: fmtDay(d, { short: true }), labelHead: 'Day', short: `${+d.slice(8)}/${+d.slice(5, 7)}`, v: u.count, faint: u.unknown > 0 && d !== t && u.unknown > L2.days * 0.2 }; }), series: [{ key: 'v', name: 'Days', cls: 's1' }], height: 140, ref: { value: M.usage(db, L2).limit, label: `Your limit: ${M.usage(db, L2).limit}` } }));
  return [strip, chart].filter(Boolean); };
  draw();
  return sub('Medication use', '#/today', h('h2.first', 'Taken today'), h('p.note', 'Log it when you take it. Tonight’s questions will already have it filled in.'), box, top, low,
    h('details', h('summary', 'How this is counted'), h('p.note', 'It counts days, not doses, and today is included. Triptans are counted separately from other painkillers, and a triptan taken as prevention still counts. Paracetamol, aspirin, anti-inflammatories and anything with codeine all count as painkillers.'), h('p.note', 'The headache classification ICHD-3 also treats 10 or more days a month as possible overuse when you mix triptans with painkillers, or for anything containing codeine. Ask your clinic if that applies to you.')), h('a.row', { href: '#/limits' }, h('span', 'Change the limits'), ic('next')));
}
export function limitsView() {
  const v = Object.fromEntries(M.LIMITS.map(l => [l.id, db.settings.limits?.[l.id] ?? l.limit]));
  return sub('Medication limits', '#/use', h('p', 'Set these to what your clinic has advised.'), M.LIMITS.map(l => h('label.field', h('span', `${l.name} in any ${l.days} days`), h('input', { type: 'number', inputmode: 'numeric', min: 0, max: l.days, value: v[l.id], oninput: e => { v[l.id] = e.target.value; } }))),
    h('button.primary', { type: 'button', onclick: () => guard(async () => { for (const l of M.LIMITS) { const n = v[l.id] === '' ? NaN : +v[l.id]; if (!(Number.isInteger(n) && n >= 0 && n <= l.days)) throw new Error(`${l.name} in ${l.days} days needs a whole number from 0 to ${l.days}`); v[l.id] = n; } db.settings.limits = { ...v }; await saveSettings(); toast('Limits saved'); go('#/use'); }) }, 'Save limits'));
}
// ---------- Missing days
export function missingView() {
  const list = M.missingDays(db).reverse(), box = h('div');
  const draw = () => { const l = M.missingDays(db).reverse(); box.replaceChildren(...(l.length ? l.slice(0, 60).map(d => { const cov = M.kindOf(db, d); return h('div.gap', h('span', fmtDay(d, { short: true }), cov && h('small', 'During an attack')), !cov && h('button', { type: 'button', onclick: async () => { const was = db.days.get(d); await noPain(d); draw(); toast(`${fmtDay(d, { short: true })}: no pain`, async () => { was ? await saveDay(was) : await clearDay(d); draw(); }); } }, 'No pain'), h('button.strong', { type: 'button', onclick: () => startDay(d) }, 'Answer')); }) : [h('p', 'Nothing to fill in. Every day is answered up to yesterday.')])); };
  draw();
  return sub('Days to fill in', '#/today', list.length > 10 && h('p.note', 'If you download a fresh N1 report, these days can come from that instead.'), box);
}
// ---------- Calendar
let calMode = 'month';
export function calendarView(m) {
  m = m || today().slice(0, 7); const n = daysInMonth(m), dates = Array.from({ length: n }, (_, i) => `${m}-${pad(i + 1)}`), s = M.monthStats(db, m), lead = (dow(dates[0]) + 6) % 7;
  const mode = choice([['month', 'Month'], ['year', 'All years']], calMode, v => { calMode = v || calMode; refresh(); }, { cls: 'seg' });
  if (calMode === 'year') return page('calendar', 'Calendar', mode, kindLegend(), yearGrid());
  const meds = [...s.meds.values()].filter(x => x.role !== 'other').sort((a, b) => (a.role > b.role ? 1 : -1) || b.days - a.days);
  return page('calendar', 'Calendar', mode,
    h('div.monthnav', h('button.icon', { type: 'button', 'aria-label': 'Previous month', onclick: () => go(`#/calendar/${addMonths(m, -1)}`) }, ic('back')), h('h2', fmtMonth(m)), h('button.icon', { type: 'button', 'aria-label': 'Next month', disabled: m >= today().slice(0, 7), onclick: () => go(`#/calendar/${addMonths(m, 1)}`) }, ic('next'))),
    h('div.wide', ribbon(dates, { height: 118, pick: d => d <= today() && go(`#/day/${d}`), label: `Pain in ${fmtMonth(m)}` })), h('p.axisnote', 'Height is severity: mild, moderate, severe. Width is how long it lasted.'),
    h('div.cal', ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(x => h('span', x)), Array(lead).fill(0).map(() => h('span')), dates.map(d => { const k = M.kindOf(db, d), r = db.days.get(d); return h(`button.c${k || '0'}${r?.period ? '.p' : ''}${d === today() ? '.t' : ''}`, { type: 'button', disabled: d > today(), 'aria-label': `${fmtDay(d)}: ${KIND[k] || 'not recorded'}${r?.period ? ', period' : ''}`, onclick: () => go(`#/day/${d}`) }, String(+d.slice(8))); })),
    kindLegend(),
    s.tracked ? h('section', h('h2', 'This month'), h('dl', [['Migraine days', s.M], ['Background headache days', s.H], ['Pain-free days', s.N], ['Migraine attacks', s.attacks], ['Half days lost', s.half], ['Full days lost', s.full], ['Days recorded', `${s.tracked} of ${n}`]].map(([a, b]) => [h('dt', a), h('dd', String(b))])),
      meds.length > 0 && [h('h2', 'Medicines'), h('table.med', h('thead', h('tr', h('th', 'Medicine'), h('th', 'Days'), h('th', 'Units'))), h('tbody', meds.map(x => h('tr', h('td', x.label, x.role === 'preventive' && /triptan$/.test(x.id) ? ' (prevention)' : ''), h('td', String(x.days)), h('td', x.units ? String(x.units) : '')))))]) : h('p.note', 'Nothing recorded this month.'));
}
function yearGrid() {
  const months = M.monthRange(db, 400).filter(m => { const s = [...Array(daysInMonth(m)).keys()].some(i => M.kindOf(db, `${m}-${pad(i + 1)}`)); return s; }).reverse(), out = []; let y = '';
  for (const m of months) {
    if (m.slice(0, 4) !== y) { y = m.slice(0, 4); out.push(h('h2', y)); }
    const cw = 9.3, kids = []; for (let i = 0; i < daysInMonth(m); i++) { const d = `${m}-${pad(i + 1)}`, k = M.kindOf(db, d), r = db.days.get(d); kids.push(h('rect.y' + (k || '0'), { x: 34 + i * cw + 0.5, y: 2, width: cw - 1, height: 14, rx: 1.5 })); if (r?.period) kids.push(h('rect.per', { x: 34 + i * cw, y: 18, width: cw, height: 2.5 })); }
    out.push(h('button.yrow', { type: 'button', 'aria-label': `Open ${fmtMonth(m)}`, onclick: () => { calMode = 'month'; go(`#/calendar/${m}`); if (location.hash === `#/calendar/${m}`) refresh(); } }, h('svg', { viewBox: '0 0 324 22', 'aria-hidden': 'true' }, h('text.tick', { x: 0, y: 14 }, fmtMonth(m, true).slice(0, 3)), kids)));
  }
  return h('div', out);
}
// ---------- One day
const IMP = { none: 'not planned', fine: 'unaffected', half: 'half or more lost', missed: 'missed' };
const meds = o => Object.entries(o || {}).filter(e => e[1] > 0).map(([id, n]) => `${M.medById(db, id)?.label || id} × ${n}`).join(', ');
export function dayView(d) {
  const r = db.days.get(d), k = M.kindOf(db, d), t = today(), edit = id => () => editOne(d, id), body = [], from = history.length > 1 ? `#/calendar/${d.slice(0, 7)}` : '#/today';
const sd = x => fmtDay(x, { short: true }), step = h('div.daynav', h('button.link', { type: 'button', onclick: () => go(`#/day/${addDays(d, -1)}`) }, '‹ ' + sd(addDays(d, -1))), d < t && h('button.link', { type: 'button', onclick: () => go(`#/day/${addDays(d, 1)}`) }, sd(addDays(d, 1)) + ' ›'));
  if (!r || (r.pain == null && !r.done)) body.push(h('p', k ? `An attack covered this day, but the rest of the questions aren’t answered yet.` : 'Not answered yet.'), meds(r?.acute) && h('p', h('b', 'Logged so far: '), meds(r.acute)), h('button.primary', { type: 'button', onclick: () => startDay(d) }, r && Object.keys(r).length > 3 ? 'Carry on' : 'Answer the questions'), !k && h('button.quiet.full', { type: 'button', onclick: async () => { await noPain(d); refresh(); } }, 'No pain that day'));
  else if (r.src === 'n1') {
    body.push(h('p.note', 'This day came from your N1 report.'), h('h2', 'Type'), choice([['M', 'Migraine'], ['H', 'Background'], ['N', 'No pain']], k, v => { if (v) guard(() => saveDay(v === 'N' ? { ...r, pain: false, kind: null, band: null, hours: null, lost: 0 } : { ...r, pain: true, kind: v })); }, { cls: 'row' }),
      h('dl', [k !== 'N' && ['Severity', r.band ? M.BANDS[r.band] : 'not recorded'], k !== 'N' && r.hours && ['Pain lasted', r.hours >= 24 ? 'all day' : plural(r.hours, 'hour')], ['Time lost', ['none', 'half a day', 'a full day'][r.lost || 0]]].filter(Boolean).map(([a, b]) => [h('dt', a), h('dd', b)])),
      row('Period', r.period ? 'Yes' : 'No', edit('period')), row('Note', r.note || 'None', edit('note')), h('button.quiet.full', { type: 'button', onclick: () => startDay(d) }, 'Answer the full questions for this day'));
  } else {
    const at = M.attacksOn(db, d);
    body.push(r.pain && !r.done && h('p.warn', 'Not finished yet.', ' ', h('button.link', { type: 'button', onclick: () => startDay(d) }, 'Carry on')));
    if (r.pain) {
      body.push(at.map(a => h('div.attack', h('p', h('b', KIND[a.kind] || 'Head pain'), h('br'), `${cap(fmtMoment(a.start))}${a.startApprox ? ' (roughly)' : ''} to ${a.end == null ? 'still going' : fmtMoment(a.end) + (a.endApprox ? ' (roughly)' : '')}`, a.end != null && h('small', fmtDuration(a.end - a.start))), h('button', { type: 'button', onclick: () => editAttack(d, a) }, 'Change'), h('button', { type: 'button', onclick: async () => { await guard(() => saveAttack({ ...a, deleted: true })); refresh(); toast('Attack removed', async () => { await saveAttack({ ...a, deleted: false }); refresh(); }); } }, 'Remove'))),
        h('button.link', { type: 'button', onclick: () => addAttack(d) }, at.length ? 'Add another attack' : 'Add the attack’s times'),
        row('Type', KIND[r.kind] || 'Not chosen', edit('kind')), row('Pain', r.worst == null ? 'Not answered' : `${r.worst} at worst, ${r.avg ?? '?'} on average`, edit('score')), row('Symptoms', r.sym == null ? 'Not answered' : [].concat(r.sym).map(s => M.SYMPTOMS.find(x => x[0] === s)?.[1] || s).join(', ') || 'None', edit('symptoms')), row('Taken for pain', r.acute == null ? 'Not answered' : meds(r.acute) || 'Nothing', edit('acute')));
    } else body.push(h('p.lead', 'No pain'), h('button.link', { type: 'button', onclick: () => startDay(d) }, 'Change this'), row('Painkillers', meds(r.acute) || 'None logged', edit('acute')));
    body.push(row('Preventives', r.prev == null ? 'Not answered' : meds(r.prev) || 'None', edit('prev')), db.settings.period && row('Period', r.period == null ? 'Not answered' : r.period ? 'Yes' : 'No', edit('period')));
    if (r.pain) { const i = r.impact || {}, p = [['Work', i.work], ['Housework', i.home], ['Social', i.social]].filter(x => x[1]).map(x => `${x[0]} ${IMP[x[1]]}`).join('; '); body.push(row('What it stopped', p || 'Not answered', edit('impact'))); }
    for (const g of M.GROUPS) if (db.settings.groups[g.id] || r.x?.[g.id]) { const v = r.x?.[g.id], txt = v && g.items.filter(i => v[i.id] != null).map(i => { const o = x => i.opts.find(y => y[0] === x)?.[1].toLowerCase(); return i.multi ? ([].concat(v[i.id]).map(x => o(x) || x).join(', ') || (g.items.length === 1 ? 'none' : '')) : `${i.label.toLowerCase()} ${o(v[i.id])}`; }).filter(Boolean).join('; '); body.push(row(g.name, txt ? txt[0].toUpperCase() + txt.slice(1) : 'Skipped', edit('x_' + g.id))); }
    body.push(row('Note', r.note || 'None', edit('note')));
  }
  if (Wx.places().length && (k || r || db.weather[d])) body.push(row('Weather', wxLine(d) || (Wx.state.busy ? 'Fetching…' : 'Not fetched yet'), () => go(`#/place/${d}`)));
  return sub(fmtDay(d), from, step, body);
}
// ---------- Trends
let range = 12, medPick = null;
export function trendsView() {
  if (![...db.days.keys()].some(d => M.kindOf(db, d))) return page('trends', 'Trends', h('p', 'Your charts will appear here once you have answered a few days.'));
  const months = M.monthRange(db, range), st = months.map(m => M.monthStats(db, m)), yr = m => m.slice(0, 4), many = months.length > 13;
  const lab = (m, i) => many ? (m.endsWith('-01') ? { tick: "'" + m.slice(2, 4) } : { tick: '' }) : { tick: i % 2 === (months.length - 1) % 2 ? fmtMonth(m, true).slice(0, 3) : '' };
  const mk = (f, i) => st.map((s, j) => ({ label: fmtMonth(s.month), ...lab(s.month, j), faint: s.tracked < s.days * 0.8, extra: s.tracked < s.days ? `${s.tracked} of ${s.days} days recorded` : null, ...f(s) }));
  const partial = st.some(s => s.tracked && s.tracked < s.days * 0.8), pn = partial ? 'Paler months have under 80% of days recorded, so they read low.' : null;
  const medIds = new Map(); for (const s of st) for (const x of s.meds.values()) if (x.role !== 'other') medIds.set(x.id, (medIds.get(x.id) || { label: x.label.replace(/ \d.*$/, ''), role: x.role, n: 0 })) && (medIds.get(x.id).n += x.days, x.role === 'acute' && (medIds.get(x.id).role = 'acute'));
  const opts = [...medIds].sort((a, b) => (a[1].role > b[1].role ? 1 : a[1].role < b[1].role ? -1 : b[1].n - a[1].n)); if (!medIds.has(medPick)) medPick = opts[0]?.[0];
  const daysOf = (s, id) => s.medDays.get(id) || 0, cls = db.settings.meds.find(m => M.baseMed(m.id) === medPick)?.cls || (/triptan$/.test(medPick || '') ? 'triptan' : null);
  const box = h('div'); const drawMed = () => box.replaceChildren(columns({ title: `${medIds.get(medPick).label}: days taken`, data: mk(s => ({ v: Math.min(s.days, daysOf(s, medPick)) })), series: [{ key: 'v', name: 'Days', cls: 's1' }], height: 140,
    ref: cls === 'triptan' ? { value: M.usage(db, M.LIMITS[1]).limit, label: `Your limit for all triptans: ${M.usage(db, M.LIMITS[1]).limit} days in any 30` } : cls === 'simple' || cls === 'opioid' ? { value: M.usage(db, M.LIMITS[2]).limit, label: `Your limit for all painkillers together: ${M.usage(db, M.LIMITS[2]).limit} days in any 30` } : null }));
  if (medPick) drawMed();
  const c = M.cyclePattern(db), pct = x => x == null ? null : Math.round(x * 100);
  return page('trends', 'Trends', choice([[12, '1 year'], [36, '3 years'], [400, 'All']], range, v => { range = v || range; refresh(); }, { cls: 'seg' }),
    columns({ title: 'Days with head pain', note: pn, data: mk(s => ({ M: s.M, H: s.H })), series: [{ key: 'M', name: 'Migraine', cls: 'kM' }, { key: 'H', name: 'Background headache', cls: 'kH' }] }), treatments(st, many),
    columns({ title: 'How bad the pain was', data: mk(s => ({ a: s.band[1], b: s.band[2], c: s.band[3] })), series: [{ key: 'c', name: 'Severe', cls: 'b3' }, { key: 'b', name: 'Moderate', cls: 'b2' }, { key: 'a', name: 'Mild', cls: 'b1' }] }),
    columns({ title: 'Time lost', data: mk(s => ({ f: s.full, h: s.half })), series: [{ key: 'f', name: 'Full days', cls: 'l2' }, { key: 'h', name: 'Half days', cls: 'l1' }] }),
    midasSection(),
    h('a.row', { href: '#/use' }, h('span', 'Medication use and limits'), ic('next')),
    medPick && h('div', h('label.select', h('span', 'Medicine'), h('select', { onchange: e => { medPick = e.target.value; refresh(); } }, opts.map(([id, x]) => h('option', { value: id, selected: id === medPick }, x.label)))), box),
    db.settings.period && c.cycles >= 6 && columns({ title: 'Migraine around your period', note: `Share of days with migraine, across ${c.cycles} periods. Day 1 is the first day of bleeding.`, data: c.rows.map(r => ({ label: r.offset < 0 ? `${-r.offset} ${r.offset === -1 ? 'day' : 'days'} before` : `Day ${r.offset + 1}`, labelHead: 'Day', tick: r.offset < 0 ? String(r.offset) : r.offset % 2 === 0 ? String(r.offset + 1) : '', v: pct(r.share), extra: `${r.m} of ${r.n}` })), series: [{ key: 'v', name: 'Days with migraine', cls: 'kM' }], asPct: true, max: 100, ref: { value: pct(c.baseline), label: `${pct(c.baseline)}% of all your recorded days had migraine` }, height: 150 }),
    weatherSection(), factors());
}
function treatments(st, many) {
  const W = 340, L = 26, slot = (W - L) / st.length, rows = new Map();
  st.forEach((s, i) => { for (const x of s.meds.values()) if (x.role === 'preventive') { const r = rows.get(x.id) || { label: x.label.replace(/ (injection|\d.*)$/, ''), at: [] }; r.at.push([i, x.days]); rows.set(x.id, r); } });
  const list = [...rows.values()].filter(r => r.at.length > (many ? 2 : 0)).sort((a, b) => a.at[0][0] - b.at[0][0]); if (!list.length) return null;
  return h('section.treat', h('h3', 'Preventives in use'), h('p.note', 'Lined up with the months above.'), list.map(r => h('div', h('span', r.label), h('svg', { viewBox: `0 0 ${W} 8`, role: 'img', 'aria-label': `${r.label}: used in ${plural(r.at.length, 'month')}, first ${fmtMonth(st[r.at[0][0]].month)}, last ${fmtMonth(st[r.at.at(-1)[0]].month)}` }, h('line.grid', { x1: L, x2: W, y1: 4, y2: 4 }), r.at.map(([i]) => h('rect.tr', { x: L + i * slot, y: 1, width: slot + 0.3, height: 6 }))))));
}
function midasSection() {
  const b = db.settings.midasBase, m = M.midas(db), bs = b && b.q.reduce((x, y) => x + y, 0), bg = b && M.midasGrade(bs);
  const first = [...db.days.values()].filter(r => r.src !== 'n1' && r.pain != null).map(r => r.date).sort()[0], pts = [];
  if (first) { for (let i = 0; i < 12; i++) { const e = addDays(today(), -7 * (11 - i)); if (e >= addDays(first, 6)) { const s = M.midas(db, e); pts.push({ label: `90 days to ${fmtDay(e, { short: true })}`, labelHead: 'Ending', short: `${+e.slice(8)}/${+e.slice(5, 7)}`, v: s.score, faint: !s.complete, extra: `grade ${s.grade}` }); } } }
  return h('section', h('h2', 'MIDAS disability score'),
    b ? h('p', h('b.num', String(bs)), ` Grade ${bg.grade}, ${bg.text}. From your answers on ${fmtDay(b.date, { short: true, year: true })}.`) : h('p', 'Answer the five standard questions once to get a starting score.'),
    h('a.row', { href: '#/midas' }, h('span', b ? 'Change your starting answers' : 'Get your starting score'), ic('next')),
    m.tracked > 0 && [h('h3', m.complete ? 'From your daily answers' : `Building from daily answers: ${m.tracked} of 90 days`), h('p', h('b.num', String(m.score)), m.complete ? ` Grade ${m.grade}, ${m.text}.` : ' so far. This will read low until there are 90 days.'),
      h('dl', [['Work or study missed', m.q[0]], ['Work or study cut by half or more', m.q[1]], ['Housework not done', m.q[2]], ['Housework cut by half or more', m.q[3]], ['Family, social or leisure missed', m.q[4]], ['Days with head pain (not scored)', m.painDays], ['Average pain (not scored)', m.avg == null ? 'none yet' : m.avg.toFixed(1)]].map(([x, y]) => [h('dt', x), h('dd', String(y))])),
      m.unanswered > 0 && h('p.note', `${plural(m.unanswered, 'pain day')} had an answer skipped, so the real score may be higher.`)],
    pts.length > 2 && columns({ title: 'MIDAS score over time', data: pts, series: [{ key: 'v', name: 'Score', cls: 's1' }], unit: 'points', height: 130 }));
}
function factors() {
  const t = M.factorTable(db), app = [...db.days.values()].filter(r => r.src !== 'n1' && r.x && Object.keys(r.x).length).length, ready = t.filter(r => r.enough).sort((a, b) => b.diff - a.diff), wait = t.filter(r => !r.enough && r.withN + r.withoutN > 0);
  const item = r => { const a = r.withHit / r.withN * 100, b = r.withoutHit / r.withoutN * 100; return h('div.factor', h('p', h('b', r.label), h('span' + (r.stands ? '.stand' : ''), r.stands ? r.diff > 0 ? 'More attacks' : 'Fewer attacks' : 'Could be chance')), h('div.cmp', h('i.kM', { style: `width:${a}%` }), h('span', `${Math.round(a)}% with it, ${r.withHit} of ${r.withN}`)), h('div.cmp', h('i.base', { style: `width:${b}%` }), h('span', `${Math.round(b)}% without, ${r.withoutHit} of ${r.withoutN}`))); };
  return h('section', h('h2', 'What goes with your attacks'), h('p.note', 'How often a migraine starts on the day or the day after, with and without each factor. Days that began mid-migraine are left out.'),
    ready.map(item), app < 60 && h('p', `The other factors need at least ${M.MIN_EACH} days with and ${M.MIN_EACH} days without before a comparison means anything. ${app ? `You have answered them on ${plural(app, 'day')}.` : 'They start from your first daily answers.'}`),
    wait.length > 0 && h('details', h('summary', 'Not enough days yet'), h('dl', wait.map(r => [h('dt', r.label), h('dd', `${r.withN} with, ${r.withoutN} without`)]))),
    h('details', h('summary', 'How this is worked out'), h('p.note', 'Each factor is compared with Fisher’s exact test, and the bar for “more” or “fewer attacks” is raised to allow for testing many factors at once. A link isn’t proof of a cause: tiredness, yawning or neck pain can be the first part of an attack.')));
}
// ---------- Weather
const wv = (m, v) => `${m.dp ? v.toFixed(m.dp) : Math.round(v)}${m.unit}`;
const wxLine = d => { const w = db.weather[d]; if (!w) return null; const v = w.v; return `${Math.round(v[0])}°C, humidity ${Math.round(v[2])}%, pressure ${Math.round(v[4])} hPa changing by ${Math.round(v[5])}, gusts ${Math.round(v[8])} mph. ${w.n}`; };
function townSearch(onpick) {
  let q = ''; const out = h('div'), find = () => guard(async () => { if (q.trim().length < 2) throw new Error('Type a town first'); const r = await Wx.search(q.trim()); out.replaceChildren(...(r.length ? r.map(t => row(t.name, t.area, () => onpick(t))) : [h('p.note', 'No town found with that name. Try a larger one nearby.')])); });
  return h('div', h('label.field', h('span', 'Town'), h('input', { type: 'text', autocomplete: 'off', enterkeyhint: 'search', oninput: e => { q = e.target.value; }, onkeydown: e => e.key === 'Enter' && find() })), h('button.quiet.full', { type: 'button', onclick: find }, 'Find it'), out);
}
export function weatherView() {
  const box = h('div'), st = h('div'); let adding = null;
  const total = () => [...db.days.keys()].filter(d => M.kindOf(db, d)).length, have = () => [...db.days.keys()].filter(d => M.kindOf(db, d) && db.weather[d]).length;
  const run = () => guard(async () => { status('Fetching…'); await Wx.update((a, b) => status(`Fetching… ${a.toLocaleString('en-GB')} of ${b.toLocaleString('en-GB')} days`)); status(); });
  const status = msg => st.replaceChildren(h('p' + (Wx.state.error && !msg ? '.warn' : ''), msg || Wx.state.error || (Wx.places().length ? `Weather filled in for ${have().toLocaleString('en-GB')} of ${plural(total(), 'recorded day')}.` : 'Add a town to begin.')), ...(Wx.places().length && !msg ? [h('button.quiet.full', { type: 'button', onclick: run }, 'Update now')] : []));
  const savePlaces = async p => { db.settings.places = p; await saveSettings(); draw(); run(); };
  const draw = () => { const p = Wx.places(); box.replaceChildren(h('h2', 'Where you’ve lived'), ...p.map((x, i) => h('div.gap', h('span', x.name, h('small', i ? `From ${fmtDay(x.from, { short: true, year: true })}` : p[1] ? `Until ${fmtDay(addDays(p[1].from, -1), { short: true, year: true })}` : 'All dates')), h('button', { type: 'button', 'aria-label': `Remove ${x.name}`, onclick: () => { const was = db.settings.places; savePlaces(p.filter(y => y !== x)); toast(`${x.name} removed`, () => savePlaces(was)); } }, 'Remove'))),
      adding ? h('div', p.length > 0 && h('label.field', h('span', 'Living there from'), h('input', { type: 'date', max: today(), value: adding.from, onchange: e => { adding.from = e.target.value || adding.from; } })), townSearch(t => { const from = p.length ? adding.from : '2000-01-01'; adding = null; savePlaces([...p.filter(y => y.from !== from), { name: t.name, lat: t.lat, lon: t.lon, from }]); })) : h('button.link', { type: 'button', onclick: () => { adding = { from: today() }; draw(); } }, p.length ? 'I’ve moved, add a town' : 'Add a town'),
      h('h2', 'When you’re away'), h('label.switch', h('span', 'Use my phone’s location'), h('input', { type: 'checkbox', checked: db.settings.useLocation, onchange: e => { const el = e.target; guard(async () => { if (el.checked) { db.settings.useLocation = true; try { const l = await Wx.noteLocation(true); toast(l ? `Got it: ${l.name}` : 'Location is on'); } catch (x) { db.settings.useLocation = false; el.checked = false; throw x; } } else db.settings.useLocation = false; await saveSettings(); run(); }); } })),
      h('p.note', 'Checked once a day, when you open the app. If you’re more than 20 km from home, that day gets the weather for where you are, to within about 10 km. A web app can’t check in the background, so for a day you didn’t open it, set the town on that day’s page.')); };
  draw(); status(); return sub('Weather', '#/more', h('p', 'Each day’s weather is added automatically, so you can see whether it goes with your attacks.'), st, box, h('p.note.end', 'Weather data by ', h('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener' }, 'Open-Meteo.com'), '. It’s sent a rough position and dates, and nothing about your health.'));
}
export function placeView(d) {
  const r = db.days.get(d) || { date: d, src: 'app' }, home = Wx.homeOn(d), set = loc => guard(async () => { const n = { ...r }; if (loc) n.loc = { ...loc, chosen: true }; else delete n.loc; await saveDay(n); go(`#/day/${d}`); Wx.update(refresh); });
  return sub('Where were you?', `#/day/${d}`, h('p', `${fmtDay(d)} is using the weather for ${Wx.placeOn(d)?.name || 'nowhere yet'}.`), r.loc && home && h('button.quiet.full', { type: 'button', onclick: () => set(null) }, `Use ${home.name} instead`), townSearch(t => set({ name: t.name, lat: t.lat, lon: t.lon })));
}
function weatherSection() {
  if (!Wx.places().length) return h('section', h('h2', 'Weather and your attacks'), h('a.row', { href: '#/weather' }, h('span', 'Add your town to compare the weather'), ic('next')));
  const t = M.weatherTable(db, Wx.METRICS); if (!t.items.length) return h('section', h('h2', 'Weather and your attacks'), h('p', Wx.state.busy ? 'Fetching the weather for your past days…' : `This needs at least ${M.MIN_WEATHER} days with weather. There are ${t.n} so far.`));
  const item = m => { const up = m.z > 0; return h('div.factor', h('p', h('b', m.name), h('span' + (m.stands ? '.stand' : ''), m.stands ? up ? 'More when higher' : 'Fewer when higher' : 'Could be chance')), h('div.thirds', m.groups.map((g, i) => h('div', h('i' + (m.stands ? '.kM' : '.base'), { style: `height:${Math.max(3, g.share * 64)}px` }), h('b', `${Math.round(g.share * 100)}%`), h('small', i === 0 ? `under ${wv(m, m.lo)}` : i === 1 ? `up to ${wv(m, m.hi)}` : `${wv(m, m.hi)} or more`))))); };
  const yes = t.items.filter(m => m.stands), no = t.items.filter(m => !m.stands);
  return h('section', h('h2', 'Weather and your attacks'), h('p.note', `How often a migraine started that day, when each reading was low, middling or high. From ${t.n.toLocaleString('en-GB')} days that didn’t begin mid-migraine.`), yes.length ? yes.map(item) : h('p', 'Nothing in the weather stands out so far.'), no.length > 0 && h('details', h('summary', `${yes.length ? 'The others' : 'See the readings'} (${no.length})`), no.map(item)),
    h('details', h('summary', 'How this is worked out'), h('p.note', 'Days are split into three equal groups by each reading. A rank test (Mann-Whitney) compares days when a migraine started with days when none did, and the bar for calling something a link is raised to allow for testing nine readings. Weather readings move together and with the seasons, so a link doesn’t show which one matters, or that it’s the cause.')));
}
// ---------- Google Drive
function backupNudge() {
  if (!db.kept || Y.trouble()) return db.kept && h('p.warn', Y.trouble(), ' ', h('a', { href: '#/drive' }, 'See why'));
  const mine = [...db.days.values()].filter(r => r.src !== 'n1').length;
  return !db.sync && mine >= 3 && !(db.lastBackup > Date.now() - 7 * 864e5) && h('p.warn', 'Your answers are only on this phone. ', h('a', { href: '#/drive' }, 'Back up to Google Drive'));
}
export function readLink(t) { const m = t.trim().match(/#\/connect\/(.+)\/([0-9a-f]{40,})\/?$/i); if (!m) return null; try { return { url: decodeURIComponent(m[1]), key: m[2] }; } catch { return null; } }
function pasteLink() {
  let v = ''; return h('div', h('label.field', h('span', 'Paste the link from your sheet’s Connect tab'), h('input', { type: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', oninput: e => { v = e.target.value; } })),
    h('button.primary', { type: 'button', onclick: () => { const m = readLink(v); if (!m) return toast('That isn’t the whole link. In the sheet, copy it from the cell that says “Connect this phone”.'); location.hash = `#/connect/${encodeURIComponent(m.url)}/${m.key}`; } }, 'Connect'));
}
const copy = async (text, done) => { try { await navigator.clipboard.writeText(text); toast(done); } catch { throw new Error('Your browser would not copy it. Press and hold the text to copy it instead.'); } };
const scriptText = () => SCRIPT.replace('__APP__', location.origin + location.pathname);
export function driveView() {
  const box = h('div');
  const draw = () => { if (!db.kept) return box.replaceChildren(h('p', 'This isn’t available in the preview. It works in the installed app.')); if (!db.sync) return box.replaceChildren(h('p', 'Every answer is copied to a private Google Sheet in your own Drive. You can open it like any spreadsheet, and use it to restore everything on a new phone.'), h('p.note', 'It takes about ten minutes, once, on a computer. The script can only open the one sheet you create, not the rest of your Drive.'), h('a.row', { href: '#/drivesetup' }, h('span', 'Show me the steps'), ic('next')), h('h2', 'Already have a connect link?'), pasteLink());
    const st = Y.status(); box.replaceChildren(h('p.lead', st.title), h('p' + (st.bad ? '.warn' : '.note'), st.text), h('button.primary', { type: 'button', disabled: Y.busy(), onclick: () => Y.syncNow(true) }, Y.busy() ? 'Syncing…' : 'Sync now'), h('button.quiet.full', { type: 'button', onclick: async () => { const was = db.sync; await Y.disconnect(); draw(); toast('Drive backup turned off on this phone', async () => { await Y.connect(was.url, was.key); }); } }, 'Turn off on this phone'), h('p.note.end', 'Turning it off leaves the sheet and everything in it as it is.')); };
  draw(); Y.watch(draw, box); return sub('Google Drive backup', '#/more', box);
}
export function driveSetupView() {
  const li = (t, ...x) => h('li', h('b', t), x);
  return sub('Set up Drive backup', '#/drive', h('p', 'Do steps 1 to 5 on a computer, with this page open there too.'), h('ol.steps',
    li('Make the sheet', h('p', 'Go to sheets.new, signed in to your own Google account. Name the sheet “Headache diary backup”.')),
    li('Add the script', h('p', 'In the sheet, choose Extensions, then Apps Script. Delete what is there, paste this in, and press the save icon.'), h('button.quiet', { type: 'button', onclick: () => guard(() => copy(scriptText(), 'Script copied')) }, 'Copy the script'), h('details', h('summary', 'See the script'), h('pre', scriptText()))),
    li('Run it once', h('p', 'Next to Run, check that “setup” is chosen, then press Run. Google asks for permission. Because this is your own script and not a published app, it says the app isn’t verified: choose Advanced, then “Go to Untitled project”, then Allow.')),
    li('Give it an address', h('p', 'Choose Deploy, then New deployment. Next to “Select type”, press the cog and choose Web app. Set “Execute as” to Me and “Who has access” to Anyone, then press Deploy and copy the web app URL.'), h('p.note', '“Anyone” lets your phone reach it without signing in. Requests without your secret key are refused.')),
    li('Paste the address', h('p', 'Back in the sheet, open the Connect tab and paste the URL into the yellow cell.')),
    li('Connect your phone', h('p', 'On your phone, open the same sheet in Google Sheets, go to the Connect tab and tap “Connect this phone”.'), h('p.note', 'On an iPhone, the page that opens will give you a link to paste into the Home Screen app.'))), h('p.note', 'One sheet is for one person’s diary. Two people need a sheet each, or their entries will mix.'), h('p.note', 'Keep the sheet private. Anyone who can open its Connect tab can read your diary.'));
}
export function connectView(url, key) {
  const link = location.href, box = h('div', h('p', 'Checking the connection…')); history.replaceState(null, '', '#/connect');
  // On an iPhone the link opens in the browser, which can't reach the Home Screen app's diary.
  if (url && isIOS && !installed()) return sub('Connect', '#/drive', h('p.lead', 'One more step on iPhone'), h('p', 'Links open in the browser, but your diary is in the Home Screen app. Copy the link, then paste it there.'), h('button.primary', { type: 'button', onclick: () => guard(() => copy(link, 'Link copied')) }, 'Copy the link'), h('ol.steps', h('li', h('p', 'Open Headache diary from your Home Screen.')), h('li', h('p', 'Go to More, then Google Drive backup.')), h('li', h('p', 'Paste the link and tap Connect.'))));
  if (!url) return sub('Connect', '#/drive', h('p', 'Open the Connect tab in your Google Sheet and tap the link there.'));
  Y.connect(url, key, n => box.replaceChildren(h('p', n))).then(r => { applyTheme(); box.replaceChildren(h('p.lead', 'Connected'), h('p', `${r.pulled ? `${plural(r.pulled, 'record')} brought in from your sheet. ` : ''}${r.pushed ? `${plural(r.pushed, 'record')} copied to your sheet.` : ''}`), h('p', 'From now on, each answer is copied automatically when you have signal.'), h('a.row', { href: '#/today' }, h('span', 'Go to today'), ic('next'))); }).catch(e => box.replaceChildren(h('p.lead', 'Not connected'), h('p.warn', e.message), h('a.row', { href: '#/drivesetup' }, h('span', 'Check the steps'), ic('next'))));
  return sub('Connect', '#/drive', box);
}
// ---------- More
export const moreView = () => page('more', 'More', h('h2', 'Your data'), [['#/drive', 'Google Drive backup', db.sync ? Y.shortStatus() : 'Not set up'], ['#/export', 'Export', 'Excel, CSV or clinic diary'], ['#/backup', 'Backup file', db.lastBackup ? `Saved ${relDay(ukParts(db.lastBackup).date)}` : ''], ['#/clue', 'Import from Clue', 'Period days']].map(link), h('h2', 'Your questions'), [['#/meds', 'Medicines', `${db.settings.meds.filter(m => !m.off).length} listed`], ['#/use', 'Medication use', ''], ['#/questions', 'What to ask each day', ''], ['#/weather', 'Weather', Wx.places().at(-1)?.name || 'Not set up'], ['#/midas', 'MIDAS starting score', db.settings.midasBase ? 'Done' : 'Not done']].map(link), h('h2', 'Appearance'),
  choice([['dim', 'Dim'], ['day', 'Light'], ['auto', 'Match phone']], db.settings.theme, v => { db.settings.theme = v || 'dim'; saveSettings(); applyTheme(); refresh(); }, { cls: 'row' }), h('p.note', 'Dim is easiest on the eyes during an attack.'), h('p.note.end', 'This diary records and summarises what you enter. It doesn’t diagnose or give medical advice.'));
const link = ([u, l, v]) => h('a.row', { href: u }, h('span', l), v && h('em', v), ic('next'));
export function applyTheme() { const t = db.settings.theme, dark = t === 'dim' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.dataset.theme = dark ? 'dim' : 'day'; document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#2d2429' : '#f3e6e5'); }
const busy = async (b, f) => { const l = b.textContent; b.disabled = true; b.textContent = 'Working…'; await guard(f); b.disabled = false; b.textContent = l; };
export function exportView() {
  const stamp = today(), years = X.diaryYears(); let y = years[0]; const has = db.days.size > 0;
  const pair = (make, name) => h('div.pair', h('button.primary', { type: 'button', disabled: !has, onclick: e => busy(e.currentTarget, async () => { if (await download(await make(), name()) === 'saved') toast(`${name()} saved to your downloads`); }) }, isIOS ? 'Save or share' : 'Download'), !isIOS && navigator.canShare && h('button.quiet', { type: 'button', disabled: !has, onclick: e => busy(e.currentTarget, async () => share(await make(), name())) }, 'Share'));
  return sub('Export', '#/more', !has && h('p', 'There is nothing to export yet.'), h('h2', 'Excel workbook'), h('p.note', 'Daily answers, monthly totals, attacks, medicines and MIDAS, each on its own sheet.'), pair(X.excel, () => `Headache diary ${stamp}.xlsx`), h('h2', 'CSV file'), h('p.note', 'One row for each day.'), pair(async () => X.csv(), () => `Headache diary ${stamp}.csv`),
    h('h2', 'Clinic diary'), db.template && years.length ? [h('p.note', 'Your clinic’s own form, filled in: M or H, the worst pain score, X for painkillers and P for the first day of your period.'), h('label.select', h('span', 'Year'), h('select', { onchange: e => { y = e.target.value; } }, years.map(v => h('option', { value: v }, v)))), pair(() => X.clinicDiary(y), () => `Headache diary for clinic ${y}.docx`)] : h('p.note', 'Load your setup file first. It contains the clinic’s form.'));
}
const pickFile = (accept, f) => h('label.primary.file', h('span', 'Choose a file'), h('input', { type: 'file', accept, onchange: async e => { const x = e.target.files[0]; e.target.value = ''; if (x) await guard(() => f(x)); } }));
export function backupView() {
  const out = h('div'); return sub('Backup file', '#/more', h('h2', 'Save a backup'), h('p.note', 'One file with everything: your days, attacks, medicines and settings. Keep it somewhere other than this phone.'),
    h('div.pair', ...[[isIOS ? 'Save or share' : 'Download', download, 'primary'], !isIOS && navigator.canShare && ['Share', share, 'quiet']].filter(Boolean).map(([l, f, c]) => h('button.' + c, { type: 'button', onclick: e => busy(e.currentTarget, async () => { const r = await f(X.backupBlob(), `headache-diary-backup-${today()}.json`); if (r === 'cancelled') return; await setLastBackup(); if (r !== 'waiting') toast('Backup saved'); }) }, l))),
    h('h2', 'Load a backup or imported history'), h('p.note', 'This adds to what is here, and shows you what it found first. If a day is in both, the version changed most recently is kept, and imported N1 days never replace your own answers.'),
    pickFile('.json,application/json', async f => { const o = readFile(await f.text()); out.replaceChildren(fileSummary(o, out)); }), out);
}
const someDates = l => { const f = x => /^\d{4}-\d\d-\d\d$/.test(x) ? fmtDay(x, { short: true, year: true }) : x; return l.slice(0, 3).map(f).join(', ') + (l.length > 3 ? ` and ${l.length - 3} more` : ''); };
// Says what a file would do before anything is changed.
function fileSummary(o, out) {
  const r = review(o), ds = o.days.map(d => d.date).sort(), line = (n, text) => n > 0 && h('p', text);
  const load = () => guard(async () => { const x = await merge(o); applyTheme(); Wx.update(() => {}).then(() => {}); out.replaceChildren(h('p', `Done. ${plural(x.added, 'day')} added${x.changed ? ` and ${x.changed} updated` : ''}.`), h('a.row', { href: '#/calendar' }, h('span', 'See your calendar'), ic('next'))); });
  return h('div', h('div.open', h('div', h('p', h('b', `${plural(o.days.length, 'day')} found`), ds.length ? `, ${fmtDay(ds[0], { short: true, year: true })} to ${fmtDay(ds.at(-1), { short: true, year: true })}.` : '.'),
      line(r.added, `${plural(r.added, 'new day')} to add.`), line(r.changed, `${plural(r.changed, 'day')} to update with a newer version.`), line(r.already, `${plural(r.already, 'day')} already in your diary, so skipped.`),
      line(r.kept.length, `${plural(r.kept.length, 'day')} with different answers in your diary, which will stay as they are: ${someDates(r.kept)}.`),
      line(r.attacks.length, `${plural(r.attacks.length, 'attack')} to add or update.`), line(r.sameAttacks, `${plural(r.sameAttacks, 'attack')} already in your diary, so skipped.`), line(r.newMeds.length, `Medicines to add: ${r.newMeds.join(', ')}.`),
      r.nothing && h('p', h('b', 'There is nothing new to add.'))), !r.nothing && h('button', { type: 'button', onclick: load }, 'Add them')),
    r.issues.length > 0 && h('div', h('h2', 'Check these first'), h('p.note', 'You can correct the file and choose it again, or carry on without them.'), r.issues.slice(0, 40).map(i => h('p', i.text, i.where.length ? `: ${someDates(i.where)}.` : '.')), r.issues.length > 40 && h('p', `And ${r.issues.length - 40} more like these.`)));
}
export function clueView() {
  const out = h('div'); return sub('Import from Clue', '#/more', h('p', 'Download your data from Clue’s settings, then choose that file here. It can be the .zip or the .json inside it.'), h('p.note', 'Only period days are read. Spotting is ignored, and any day you have answered yourself stays as it is.'),
    pickFile('.zip,.json,application/zip,application/json', async f => { const ds = await X.readClue(f), fresh = ds.filter(d => !db.days.get(d)?.period).length; out.replaceChildren(h('div.open', h('p', h('b', `${plural(ds.length, 'period day')} found`), `, ${fmtDay(ds[0], { short: true, year: true })} to ${fmtDay(ds.at(-1), { short: true, year: true })}. ${fresh} are not in your diary yet.`), h('button', { type: 'button', onclick: () => guard(async () => { const n = await savePeriods(ds); out.replaceChildren(h('p', `Done. ${plural(n, 'period day')} added.`)); }) }, 'Add them'))); }), out);
}
export function questionsView() {
  const sw = (l, on, f) => h('label.switch', h('span', l), h('input', { type: 'checkbox', checked: on, onchange: e => { f(e.target.checked); saveSettings(); } }));
  return sub('What to ask each day', '#/more', h('p.note', 'Head pain, medicines, preventives and what it stopped you doing are always asked. You can skip any of these on the day too.'), sw('Period', db.settings.period, v => db.settings.period = v), M.GROUPS.map(g => sw(g.name, db.settings.groups[g.id], v => db.settings.groups[g.id] = v)));
}
let medEdit = null;
export function medsView() {
  const list = db.settings.meds, sec = (role, title) => [h('h2', title), list.filter(m => m.role === role && !m.off).map(m => row(m.label, m.role === 'preventive' && m.daily ? `Daily, ${m.usual || 1}` : `Usually ${m.usual || 1}`, () => { medEdit = { ...m }; refresh(); })), h('button.link', { type: 'button', onclick: () => { medEdit = { label: '', role, cls: role === 'acute' ? 'simple' : 'other', usual: 1, daily: false, half: false }; refresh(); } }, role === 'acute' ? 'Add a painkiller' : 'Add a preventive')];
  if (!medEdit) return sub('Medicines', '#/more', sec('acute', 'For pain'), sec('preventive', 'Preventives'), h('p.note', 'Stopping a medicine keeps its history.'));
  const e = medEdit, done = () => { medEdit = null; refresh(); };
  return h('div.page.sub', h('header', h('button.icon', { type: 'button', 'aria-label': 'Back', onclick: done }, ic('back')), h('h1', { tabindex: -1 }, e.id ? 'Change medicine' : 'Add medicine')), h('main', h('label.field', h('span', 'Name and strength'), h('input', { value: e.label, oninput: x => { e.label = x.target.value; } })),
    e.role === 'acute' && [h('h2', 'What is it?'), h('p.note', 'This sets how its days are counted.'), choice(Object.entries(M.CLASSES), e.cls, v => { e.cls = v || e.cls; }, { cls: 'one' })], h('h2', 'Usual amount'), choice([[0.5, '½'], [1, '1'], [2, '2'], [3, '3'], [4, '4']], e.usual, v => { e.usual = v || 1; if (v === 0.5) e.half = true; }, { cls: 'row' }), h('label.switch', h('span', 'Allow halves'), h('input', { type: 'checkbox', checked: e.half, onchange: x => { e.half = x.target.checked; } })), e.role === 'preventive' && h('label.switch', h('span', 'I take this every day'), h('input', { type: 'checkbox', checked: e.daily, onchange: x => { e.daily = x.target.checked; } })),
    h('button.primary', { type: 'button', onclick: () => { if (!e.label.trim()) return toast('Give the medicine a name first'); e.label = e.label.trim(); if (e.id) list.splice(list.findIndex(m => m.id === e.id), 1, e); else { let id = e.label.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '') || 'medicine'; if (list.some(m => m.id === id)) id += '-' + Date.now().toString(36); list.push({ ...e, id }); } guard(saveSettings); toast('Medicine saved'); done(); } }, 'Save medicine'),
    e.id && h('button.quiet.full', { type: 'button', onclick: () => { list.find(m => m.id === e.id).off = true; guard(saveSettings); toast(`${e.label} stopped`, () => { list.find(m => m.id === e.id).off = false; guard(saveSettings); refresh(); }); done(); } }, 'I’ve stopped taking this')));
}
export function midasView() {
  const b = db.settings.midasBase || { q: ['', '', '', '', ''], a: '', b: '' }, v = { q: [...b.q], a: b.a ?? '', b: b.b ?? '' }, num = (l, get, set, max) => h('label.field', h('span', l), h('input', { type: 'number', inputmode: 'numeric', min: 0, max, value: get(), oninput: e => set(e.target.value) }));
  const qs = ['Days you missed work or study', 'Days your work or study was cut by half or more. Leave out days you missed.', 'Days you did no housework', 'Days your housework was cut by half or more. Leave out days you did none.', 'Days you missed family, social or leisure activities'];
  return sub('MIDAS starting score', '#/more', h('p', 'Think about the last 3 months, and count only what your headaches caused. Use 0 if it didn’t happen.'), qs.map((l, i) => num(`${i + 1}. ${l}`, () => v.q[i], x => { v.q[i] = x; }, 92)), h('p.note', 'These two are not part of the score.'), num('A. Days you had a headache', () => v.a, x => { v.a = x; }, 92), num('B. Average pain, 0 to 10', () => v.b, x => { v.b = x; }, 10),
    h('button.primary', { type: 'button', onclick: () => guard(async () => { const q = v.q.map(x => x === '' ? NaN : +x), bad = q.findIndex(x => !(x >= 0 && x <= 92 && Number.isInteger(x))); if (bad >= 0) throw new Error(`Question ${bad + 1} needs a whole number from 0 to 92`); const n = (x, m) => x === '' ? null : Math.max(0, Math.min(m, +x)); db.settings.midasBase = { date: today(), q, a: n(v.a, 92), b: n(v.b, 10) }; await saveSettings(); toast('Starting score saved'); go('#/trends'); }) }, 'Save starting score'));
}
