// Daily weather from Open-Meteo, for wherever you were living or staying on each day.
// Only a rough position and dates are sent. Nothing about your health ever is.
import { db, setMeta, saveDay, touchDays } from './store.js';
import { addDays, diffDays, today } from './time.js';

export const METRICS = [
  { k: 'tm', i: 0, name: 'Average temperature', unit: '°C', dp: 0 }, { k: 'tr', i: 1, name: 'Temperature change in the day', unit: '°C', dp: 0 },
  { k: 'hm', i: 2, name: 'Average humidity', unit: '%', dp: 0 }, { k: 'hr', i: 3, name: 'Humidity change in the day', unit: '%', dp: 0 },
  { k: 'pm', i: 4, name: 'Average pressure', unit: ' hPa', dp: 0 }, { k: 'pr', i: 5, name: 'Pressure change in the day', unit: ' hPa', dp: 1 },
  { k: 'wm', i: 6, name: 'Average wind', unit: ' mph', dp: 0 }, { k: 'wr', i: 7, name: 'Wind change in the day', unit: ' mph', dp: 0 }, { k: 'gx', i: 8, name: 'Strongest gust', unit: ' mph', dp: 0 },
];
const VARS = ['temperature_2m', 'relative_humidity_2m', 'pressure_msl', 'wind_speed_10m', 'wind_gusts_10m'];
const round = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100;

// ---- where you were ----
export const places = () => [...(db.settings.places || [])].sort((a, b) => a.from < b.from ? -1 : 1);
export const homeOn = d => places().filter(p => p.from <= d).pop() || places()[0] || null;
export const placeOn = d => db.days.get(d)?.loc || homeOn(d);
const keyOf = p => `${r2(p.lat)},${r2(p.lon)}`;
export const kmBetween = (a, b) => { const R = Math.PI / 180, x = (b.lon - a.lon) * R * Math.cos((a.lat + b.lat) / 2 * R), y = (b.lat - a.lat) * R; return Math.hypot(x, y) * 6371; };

// ---- hourly readings to one line per day ----
export function daily(hourly) {
  const by = new Map(), out = {};
  hourly.time.forEach((t, i) => { const d = t.slice(0, 10); (by.get(d) || by.set(d, []).get(d)).push(i); });
  for (const [d, idx] of by) {
    const col = v => idx.map(i => hourly[v][i]).filter(x => x != null), c = VARS.map(col);
    if (c.some(x => x.length < 18)) continue; // too little of the day to describe it
    const mean = x => x.reduce((a, b) => a + b, 0) / x.length, range = x => Math.max(...x) - Math.min(...x);
    out[d] = [mean(c[0]), range(c[0]), mean(c[1]), range(c[1]), mean(c[2]), range(c[2]), mean(c[3]), range(c[3]), Math.max(...c[4])].map(round);
  }
  return out;
}

// ---- what still needs fetching ----
const SETTLED = 7; // days after which readings are treated as final
export function needed(now = Date.now()) {
  const t = today(now), dates = [...db.days.keys()].filter(d => d <= t).sort(); if (!places().length || !dates.length) return [];
  const out = [];
  for (let d = dates[0]; d <= t; d = addDays(d, 1)) { const p = placeOn(d), w = db.weather[d]; if (!p) continue; if (!w || w.p !== keyOf(p) || (!w.f && now - w.at > 6 * 3600e3)) out.push([d, p]); }
  return out;
}
export function batches(list, now = Date.now()) {
  const t = today(now), out = [];
  for (const [d, p] of list) { const old = diffDays(d, t) >= SETTLED, b = out.at(-1); if (b && b.old === old && b.key === keyOf(p) && diffDays(b.to, d) <= 14 && diffDays(b.from, d) < 366) { b.to = d; b.days.add(d); } else out.push({ from: d, to: d, key: keyOf(p), p, old, days: new Set([d]) }); }
  return out;
}
export const urlFor = b => `https://${b.old ? 'archive-api.open-meteo.com/v1/archive' : 'api.open-meteo.com/v1/forecast'}?latitude=${r2(b.p.lat)}&longitude=${r2(b.p.lon)}&start_date=${b.from}&end_date=${b.to}&hourly=${VARS.join(',')}&timezone=Europe%2FLondon&wind_speed_unit=mph`;

let running = null; export const state = { busy: false, error: null };
export function update(say) {
  if (running) return running;
  running = (async () => {
    state.busy = true; state.error = null; let got = 0; const list = needed(), changed = [];
    try {
      for (const b of batches(list)) {
        let r; try { r = await fetch(urlFor(b), { signal: AbortSignal.timeout(40000) }); } catch { throw new Error(navigator.onLine === false ? 'No signal, so the weather will catch up later.' : 'The weather service didn’t answer. It will try again later.'); }
        if (r.status === 429) throw new Error('The weather service asked for a pause. The rest will be filled in later.');
        const j = await r.json().catch(() => ({})); if (!r.ok || !j.hourly) throw new Error('The weather service had a problem. It will try again later.');
        const days = daily(j.hourly), at = Date.now();
        for (const d of b.days) if (days[d]) { const was = db.weather[d]; db.weather[d] = { v: days[d], p: b.key, n: b.p.name, at, ...(b.old && { f: 1 }) }; got++; if (!was || was.v.join() !== days[d].join()) changed.push(d); }
        await setMeta('weather', db.weather); say?.(got, list.length);
      }
    } catch (e) { state.error = e.message; } finally { state.busy = false; }
    if (changed.length) await touchDays(changed);
    return got;
  })().finally(() => { running = null; });
  return running;
}
export async function search(name) {
  let j; try { j = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=8&language=en&format=json`, { signal: AbortSignal.timeout(15000) })).json(); } catch { throw new Error('The town search didn’t answer. Check your signal and try again.'); }
  return (j.results || []).map(r => ({ name: r.name, area: [...new Set([r.admin2, r.admin1, r.country])].filter(Boolean).join(', '), lat: r2(r.latitude), lon: r2(r.longitude) }));
}

// ---- the phone's location, if you've allowed it ----
export const locate = () => new Promise((res, rej) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => res({ lat: Math.round(p.coords.latitude * 10) / 10, lon: Math.round(p.coords.longitude * 10) / 10 }), e => rej(new Error(e.code === 1 ? 'Your phone didn’t allow it. You can change that in your phone’s settings for this app or browser.' : 'Your phone couldn’t find its location just now.')), { maximumAge: 36e5, timeout: 15000, enableHighAccuracy: false }) : rej(new Error('This phone doesn’t share its location with web apps.')));
const NEAR = 20; // within this many km of home counts as home
export async function noteLocation(force) {
  const t = today(); if (!db.settings.useLocation || (!force && db.locChecked === t)) return null;
  const here = await locate(); db.locChecked = t; await setMeta('locChecked', t);
  const home = homeOn(t), r = db.days.get(t) || { date: t, src: 'app' };
  if (r.loc?.chosen) return r.loc; // a town you picked yourself wins
  const known = places().find(p => kmBetween(p, here) <= NEAR), loc = home && kmBetween(home, here) <= NEAR ? null : known ? { name: known.name, lat: known.lat, lon: known.lon } : { name: 'Away from home', ...here };
  if (loc ? !r.loc || keyOf(r.loc) !== keyOf(loc) : r.loc) { const n = { ...r, loc }; if (!loc) delete n.loc; await saveDay(n); }
  return loc || home;
}
export async function start(done) {
  if (!db.kept && !globalThis.__PREVIEW__) return;
  try { await noteLocation(); } catch { /* try again next time the app opens */ }
  if (await update()) done?.();
}
