import { load, db } from './store.js';
import * as V from './screens.js';
import { askView, S } from './ask.js';
import { today } from './time.js';
import * as Y from './sync.js';
import { toast } from './ui.js';
import * as Wx from './weather.js';
const app = document.getElementById('app'); let last = '';
function route() {
  const p = location.hash.replace(/^#\//, '').split('/'), okDate = /^\d{4}-\d\d-\d\d$/.test(p[1] || '') && p[1] <= today();
  const v = { today: V.todayView, missing: V.missingView, calendar: () => V.calendarView(/^\d{4}-\d\d$/.test(p[1] || '') ? p[1] : undefined), trends: V.trendsView, more: V.moreView, export: V.exportView, backup: V.backupView, clue: V.clueView, questions: V.questionsView, meds: V.medsView, midas: V.midasView, use: V.useView, weather: V.weatherView, place: okDate && (() => V.placeView(p[1])), limits: V.limitsView, install: V.installView, drive: V.driveView, drivesetup: V.driveSetupView, connect: () => { const m = V.readLink(location.hash); return V.connectView(m?.url, m?.key); }, day: okDate && (() => V.dayView(p[1])), ask: okDate && (() => askView(p[1], p[2])) }[p[0]] || V.todayView;
  const same = last === location.hash, y = same ? app.querySelector('main')?.scrollTop : 0; last = location.hash; if (p[0] !== 'ask') S.live = false;
  app.replaceChildren(v()); const m = app.querySelector('main'); if (m && y) m.scrollTop = y; if (!same) app.querySelector('h1')?.focus({ preventScroll: true });
}
await load(); if (globalThis.__SETUP__ && !db.days.size) { const { merge, readFile } = await import('./store.js'); await merge(readFile(JSON.stringify(globalThis.__SETUP__))); }
V.applyTheme(); matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', V.applyTheme);
addEventListener('hashchange', route); route(); const quiet = () => { if (/^(#\/(today|calendar|trends|day)|$)/.test(location.hash)) route(); };
Y.start(() => { quiet(); Wx.start(quiet); }); Wx.start(quiet); addEventListener('online', () => Wx.start(quiet));
let shown = today(); document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== shown) { shown = today(); if (!location.hash.startsWith('#/ask')) route(); Wx.start(quiet); } });
if (!globalThis.__PREVIEW__ && 'serviceWorker' in navigator) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').catch(() => {}); navigator.serviceWorker.addEventListener('controllerchange', () => had && toast('The app has been updated', () => location.reload(), 'Restart')); }
