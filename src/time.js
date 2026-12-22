// UK clock handling. Every attack time is stored as an absolute moment (ms), always on the hour,
// so durations stay right when the clocks change.
const TZ = 'Europe/London';
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
export const HOUR = 3600e3;
export const pad = n => String(n).padStart(2, '0');

export function ukParts(ms) {
  const p = {};
  for (const x of fmt.formatToParts(ms)) p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
}
export const utcOf = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const addDays = (d, n) => new Date(utcOf(d) + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((utcOf(b) - utcOf(a)) / 864e5);
export const today = (now = Date.now()) => ukParts(now).date;

const cache = new Map();
// The real hours of a UK day: 23 in late March, 25 in late October, otherwise 24.
export function hoursOf(date) {
  if (cache.has(date)) return cache.get(date);
  const out = [];
  for (let ms = utcOf(date) - 2 * HOUR; ms < utcOf(date) + 27 * HOUR; ms += HOUR) {
    const p = ukParts(ms);
    if (p.date === date) out.push({ ms, hour: p.hour, label: pad(p.hour) });
  }
  out.forEach((h, i) => {
    if (out[i + 1]?.hour === h.hour) h.zone = 'BST';
    if (out[i - 1]?.hour === h.hour) h.zone = 'GMT';
  });
  cache.set(date, out);
  return out;
}
export const dayStart = d => hoursOf(d)[0].ms;
export const dayEnd = d => dayStart(addDays(d, 1));

export const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dow = d => new Date(utcOf(d)).getUTCDay();
export const fmtDay = (d, o = {}) => `${o.short ? DOW[dow(d)].slice(0, 3) : DOW[dow(d)]} ${+d.slice(8)} ${o.short ? MONTHS[+d.slice(5, 7) - 1].slice(0, 3) : MONTHS[+d.slice(5, 7) - 1]}${o.year ? ' ' + d.slice(0, 4) : ''}`;
export const fmtMonth = (m, short) => `${short ? MONTHS[+m.slice(5, 7) - 1].slice(0, 3) : MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
export const daysInMonth = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
export const addMonths = (m, n) => { const i = +m.slice(0, 4) * 12 + (+m.slice(5, 7) - 1) + n; return `${Math.floor(i / 12)}-${pad(i % 12 + 1)}`; };
export function relDay(d, ref = today()) {
  const n = diffDays(d, ref);
  return n === 0 ? 'today' : n === 1 ? 'yesterday' : n > 1 && n < 7 ? DOW[dow(d)] : fmtDay(d, { short: true });
}
export function fmtMoment(ms, ref) { const p = ukParts(ms); return `${relDay(p.date, ref)} ${pad(p.hour)}:00`; }
export function fmtDuration(ms) {
  const h = Math.round(ms / HOUR);
  if (h < 1) return 'under an hour';
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'}`;
  const d = Math.floor(h / 24), r = h % 24;
  return `${d} days${r ? ` ${r} hour${r === 1 ? '' : 's'}` : ''}`;
}
