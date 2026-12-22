import { db } from './store.js';
import * as M from './model.js';
import { hoursOf, dayStart, dayEnd, dow, DOW, fmtDay, today, fmtMonth } from './time.js';

export function h(sel, ...kids) {
  const [tag, ...cls] = sel.split('.'), svg = NS.has(tag), e = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag || 'div');
  if (cls.length) e.setAttribute('class', cls.join(' '));
  for (const k of kids.flat(3)) {
    if (k == null || k === false) continue;
    if (typeof k === 'object' && !(k instanceof Node)) for (const [a, v] of Object.entries(k)) { if (v == null || v === false) continue; if (a.startsWith('on')) e.addEventListener(a.slice(2), v); else if (a === 'value') e.value = v; else e.setAttribute(a, v === true ? '' : v); }
    else e.append(k instanceof Node ? k : String(k));
  }
  return e;
}
const NS = new Set(['svg', 'rect', 'path', 'g', 'text', 'line', 'circle', 'title']);
const icon = d => h('svg.ic', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d }));
export const ICONS = { today: 'M3 17h4l2-7 3 10 3-14 2 11h4', calendar: 'M4 6h16v14H4zM4 11h16M9 3v5M15 3v5', trends: 'M4 20V11M10 20V5M16 20v-6M21 20H3', more: 'M5 7h14M5 12h14M5 17h14', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7' };
export const ic = k => icon(ICONS[k]);
export const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

let toastTimer;
export function toast(msg, undo, label = 'Undo') {
  document.querySelector('.toast')?.remove(); clearTimeout(toastTimer);
  const t = h('div.toast', { role: 'status' }, h('span', msg), undo && h('button', { onclick: () => { t.remove(); undo(); } }, label));
  document.body.append(t); toastTimer = setTimeout(() => t.remove(), undo ? 7000 : 4000);
}
export async function guard(f) { try { return await f(); } catch (e) { console.error(e); toast(e.message || 'That did not work. Nothing was changed.'); } }

// The attack ribbon: a continuous timeline where pain rises from the baseline, as wide as it lasted and as tall as it was bad.
const LEVEL = { 1: 0.34, 2: 0.67, 3: 1 };
export function ribbon(dates, { height = 96, pick, label } = {}) {
  const n = dates.length, W = 340, pad = 2, w = (W - pad * 2) / n, top = 6, base = height - 26, H = base - top, now = Date.now(), kids = [];
  [1, 2, 3].forEach(b => kids.push(h('line.grid', { x1: 0, x2: W, y1: base - H * LEVEL[b], y2: base - H * LEVEL[b] })));
  dates.forEach((d, i) => {
    const x = pad + i * w, r = db.days.get(d), k = M.kindOf(db, d, now), sev = M.severityFor(r), hgt = H * (r?.worst != null && r.src !== 'n1' ? Math.max(0.12, r.worst / 10) : LEVEL[sev] || 0.2);
    if (d === today()) kids.push(h('rect.now', { x, y: top, width: w, height: base - top }));
    const bar = (f, t) => kids.push(h(`rect.k${k}`, { x: x + w * f, y: base - hgt, width: Math.max(1.5, w * (t - f)) + (t === 1 ? 0.3 : 0), height: hgt }));
    if (k === 'M' || k === 'H') {
      if (r?.src === 'n1') bar(0, (r.hours || 24) / 24);
      else { const list = M.attacksOn(db, d, now), s = dayStart(d), L = dayEnd(d) - s; if (!list.length) bar(0, 1); for (const a of list) bar(Math.max(0, (a.start - s) / L), Math.min(1, (M.effEnd(a, now) - s) / L)); }
    }
    const l = M.lostOf(r);
    if (l) kids.push(h('rect.lost' + l, { x: x + 0.8, y: base + 3, width: w - 1.6, height: l === 2 ? 6 : 3 }));
    if (r?.period) kids.push(h('rect.per', { x, y: base + 11, width: w + 0.3, height: 2.5 }));
    if (n <= 16 || (i + 1) % 5 === 0 || i === 0) kids.push(h('text.tick', { x: x + w / 2, y: height - 2, 'text-anchor': 'middle' }, String(+d.slice(8))));
    if (pick) kids.push(h('rect.hit', { x, y: 0, width: w, height, onclick: () => pick(d) }, h('title', fmtDay(d, { short: true }))));
  });
  kids.push(h('line.axis', { x1: 0, x2: W, y1: base + 0.5, y2: base + 0.5 }));
  return h('svg.ribbon', { viewBox: `0 0 ${W} ${height}`, role: 'img', 'aria-label': label || 'Pain timeline' }, kids);
}
export const legend = items => h('ul.legend', items.map(([cls, t]) => h('li', h('i.' + cls), t)));

// Stacked columns with a readout that follows your finger, and a table underneath.
export function columns({ title, note, data, series, unit = 'days', ref, height = 150, max, tickEvery, table = true, asPct, dim }) {
  const W = 340, L = 26, T = 10, B = 20, H = height - T - B, n = data.length, slot = (W - L) / n, bw = Math.min(24, Math.max(1.5, slot * (n > 40 ? 0.82 : 0.7))), gap = n > 40 ? 0.6 : 2;
  const total = d => series.reduce((s, x) => s + (d[x.key] || 0), 0), peak = Math.max(max || 0, ref?.value || 0, ...data.map(total), 1), step = [1, 2, 5, 10, 20, 25, 50].find(s => peak / s <= 4) || 100, top = max || Math.ceil(peak / step) * step, y = v => T + H - H * v / top;
  const fv = v => asPct ? `${Math.round(v)}%` : String(v), kids = [];
  for (let v = 0; v <= top; v += step) kids.push(h(v ? 'line.grid' : 'line.axis', { x1: L, x2: W, y1: y(v), y2: y(v) }), h('text.tick', { x: L - 5, y: y(v) + 4, 'text-anchor': 'end' }, fv(v)));
  const cols = data.map((d, i) => {
    const x = L + i * slot + (slot - bw) / 2, g = h('g' + (d.faint ? '.faint' : '')); let acc = 0; const parts = series.filter(s => d[s.key] > 0);
    parts.forEach((s, j) => { const v = d[s.key], y0 = y(acc), y1 = y(acc + v), last = j === parts.length - 1, r = last ? Math.min(3, bw / 3, y0 - y1) : 0, bot = y0 - (j ? gap : 0); acc += v; if (bot - y1 > 0.2) g.append(h('path.' + (d.cls || s.cls), { d: `M${x},${bot}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 + r}V${bot}Z` })); });
    return g;
  });
  kids.push(cols);
  const every = tickEvery || Math.ceil(n / 6);
  data.forEach((d, i) => { if (d.tick != null ? d.tick : i % every === 0) kids.push(h('text.tick', { x: L + i * slot + slot / 2, y: height - 4, 'text-anchor': 'middle' }, d.tick ?? d.short)); });
  if (ref) kids.push(h('line.ref', { x1: L, x2: W, y1: y(ref.value), y2: y(ref.value) }));
  const out = h('p.readout', { 'aria-live': 'polite' });
  const show = i => { const d = data[i]; cols.forEach((c, j) => c.classList.toggle('sel', j === i)); out.replaceChildren(...[h('b', d.label), ...series.map(s => h('span', series.length > 1 && h('i.' + s.cls), `${d[s.key] == null ? 'no data' : fv(d[s.key])}${series.length > 1 ? ` ${s.name.toLowerCase()}` : asPct || d[s.key] == null ? '' : ` ${d[s.key] === 1 ? unit.replace(/s$/, '') : unit}`}`)), d.extra && h('span', d.extra)].filter(Boolean)); };
  const svg = h('svg.chart', { viewBox: `0 0 ${W} ${height}`, role: 'img', 'aria-label': title, tabindex: 0 }, kids);
  let cur = n - 1; const at = e => { const b = svg.getBoundingClientRect(); cur = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - b.left) / b.width * W - L) / slot))); show(cur); };
  svg.addEventListener('pointerdown', at); svg.addEventListener('pointermove', e => (e.pointerType === 'mouse' || e.buttons) && at(e));
  svg.addEventListener('keydown', e => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); cur = Math.max(0, Math.min(n - 1, cur + s)); show(cur); } });
  show(cur);
  return h('section.fig', h('h2', title), note && h('p.note', note), series.length > 1 && legend(series.map(s => [s.cls, s.name])), ref && h('p.note.refnote', h('i.refkey'), ref.label), out, svg,
    table && h('details', h('summary', 'Show as a table'), h('div.scroll', h('table', h('thead', h('tr', h('th', data[0].labelHead || 'Month'), series.map(s => h('th', s.name)))), h('tbody', [...data].reverse().map(d => h('tr', h('th', d.label), series.map(s => h('td', d[s.key] == null ? '' : fv(d[s.key]))))))))));
}
export const choice = (opts, val, set, { multi, cls = '' } = {}) => {
  const box = h('div.opts' + (cls ? '.' + cls : ''), { role: 'group' });
  const draw = () => box.replaceChildren(...opts.map(([v, l, dis]) => { const on = multi ? (val || []).includes(v) : val === v; return h('button.opt' + (on ? '.on' : ''), { type: 'button', 'aria-pressed': String(on), disabled: dis, onclick: () => { val = multi ? (on ? val.filter(x => x !== v) : [...(val || []), v]) : (on && !multi ? null : v); set(val); draw(); } }, l); }));
  draw(); return box;
};
// What kind of phone this is, and whether we are running as an installed app or in a browser tab.
export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const saveAs = (blob, name) => { const url = URL.createObjectURL(blob), a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
export const share = async (blob, name) => {
  const file = new File([blob], name, { type: blob.type });
  if (!navigator.canShare?.({ files: [file] })) return saveAs(blob, name), 'saved';
  try { await navigator.share({ files: [file] }); return 'shared'; }
  catch (e) {
    if (e.name === 'AbortError') return 'cancelled';
    // Making the file took longer than the phone allows after a tap, so ask for one more tap.
    if (e.name === 'NotAllowedError') { toast(`${name} is ready`, () => navigator.share({ files: [file] }).catch(() => {}), 'Save it'); return 'waiting'; }
    throw new Error('Your phone would not share that file. Use Download instead.');
  }
};
// iPhones save files through the share sheet ("Save to Files"), because an installed web app has no downloads folder.
export const download = async (blob, name) => isIOS ? share(blob, name) : (saveAs(blob, name), 'saved');
export { hoursOf, dow, DOW, fmtMonth };
