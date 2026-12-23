// Tests for loading a file: what is checked, skipped, merged and reported. Run with: npm test
// The diary is held in memory here, because Node has no phone database.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { db, readFile, review, merge, saveDay, backup, DEFAULT_MEDS } from '../src/store.js';
import * as M from '../src/model.js';

// The complete example in the README, so that the instructions and the app can't drift apart.
const example = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8').match(/```json\r?\n([\s\S]*?)```/)[1];

function reset() {
  db.days.clear(); db.attacks.clear(); db.n1months = []; db.weather = {}; db.template = null;
  db.settings = { meds: DEFAULT_MEDS.map(m => ({ ...m })), groups: { sleep: true, mood: true, food: true, signs: true }, period: true, theme: 'dim', midasBase: null, limits: null, places: [], useLocation: false };
}
beforeEach(reset);

const file = (days, more = {}) => readFile(JSON.stringify({ app: 'headache-diary', version: 1, days: days.map(d => ({ src: 'app', imported: true, updated: 1, done: true, pain: true, ...d })), ...more }));
const medIds = () => db.settings.meds.map(m => m.id);
const plain = o => JSON.parse(JSON.stringify(o));

test('the README example loads cleanly, and loading it again does nothing', async () => {
  const o = readFile(example);
  assert.deepEqual(o.issues, []);
  assert.equal((await merge(o)).added, 2);
  assert.deepEqual(medIds(), ['paracetamol', 'ibuprofen', 'aspirin', 'sumatriptan', 'propranolol']);
  assert.equal(db.settings.meds[0].label, 'Paracetamol 500mg');
  const again = review(readFile(example));
  assert.ok(again.nothing);
  assert.equal(again.already, 2);
  assert.equal(again.sameAttacks, 1);
});

test('restoring a backup keeps everything', async () => {
  await merge(readFile(example));
  await saveDay({ date: '2025-03-06', src: 'app', pain: true, done: true, future: { a: 1 } }); // a field this version doesn't know
  db.attacks.set('open', { id: 'open', start: Date.now() - 36e5, end: null, through: '2025-03-06', updated: 5 });
  db.n1months = [{ month: '2020-01', events: 2, meds: [{ id: 'x', label: 'X', role: 'acute', days: 3, units: 4 }] }];
  db.weather = { '2025-03-04': { v: [1, 2, 3, 4, 5, 6, 7, 8, 9], p: '1,1', n: 'Leeds', at: 1, f: 1 } };
  db.settings.places = [{ name: 'Leeds', lat: 53.8, lon: -1.5, from: '2000-01-01' }];
  db.settings.midasBase = { date: '2025-01-01', q: [1, 2, 3, 4, 5], a: 9, b: 4 };
  const before = plain(backup()), o = readFile(JSON.stringify(before));
  assert.deepEqual(o.issues, []);
  assert.ok(review(o).nothing);
  reset();
  await merge(o);
  const after = plain(backup());
  for (const k of ['days', 'attacks', 'n1months', 'weather']) assert.deepEqual(after[k], before[k]);
  assert.deepEqual(after.settings.meds.map(m => m.id).sort(), before.settings.meds.map(m => m.id).sort());
  assert.deepEqual(after.settings.midasBase, before.settings.midasBase);
});

test('unexpected values are left out and reported', () => {
  const o = file([
    { date: '2025-01-01', sym: ['nausia', 'throb'], worst: 12, kind: 'Z', period: 'maybe', impact: { work: 'lots' }, x: { sleep: { hours: 3, quality: 'Good' }, food: { foods: 'choc' } }, acute: { ibuprofen: 'two' } },
    { date: '2025-02-30' }, { date: '2999-01-01' }, { date: '0205-01-01' },
  ]);
  assert.equal(o.days.length, 1);
  const d = o.days[0];
  assert.deepEqual(d.sym, ['throb']);
  for (const k of ['worst', 'kind', 'period', 'acute']) assert.ok(!(k in d), k);
  assert.deepEqual(d.x, { sleep: { quality: 'good' }, food: { foods: ['choc'] } });
  const said = o.issues.map(i => i.text).join('\n');
  for (const w of ['nausia', '12', 'Z', 'maybe', 'lots', '“3”', 'two', '2025-02-30', 'future', '0205']) assert.ok(said.includes(w), w);
});

test('harmless differences are accepted without a report', () => {
  const o = file([{ date: '2025-01-01', worst: '7', kind: 'm', x: { sleep: { hours: 6 }, mood: { stress: 2 } } }]);
  assert.deepEqual(o.issues, []);
  assert.equal(o.days[0].worst, 7);
  assert.equal(o.days[0].kind, 'M');
  assert.equal(o.days[0].x.sleep.hours, '6');
});

test('a repeated date is used once, and reported only if the answers differ', () => {
  const o = file([{ date: '2025-01-01', worst: 3 }, { date: '2025-01-01', worst: 3 }, { date: '2025-01-02', worst: 3 }, { date: '2025-01-02', worst: 5 }]);
  assert.equal(o.days.length, 2);
  assert.equal(o.issues.length, 1);
  assert.deepEqual(o.issues[0].where, ['2025-01-02']);
  assert.equal(o.days[1].worst, 3);
});

test('an attack repeated under another id is skipped, and unusable times are left out', async () => {
  const start = 1741096800000, attack = (id, more = {}) => ({ id, start, end: start + 36e5, kind: 'M', updated: 1, ...more });
  await merge(file([], { attacks: [attack('a'), attack('b')] }));
  assert.equal(db.attacks.size, 1);
  assert.ok(review(file([], { attacks: [attack('c')] })).nothing);
  const o = file([], { attacks: [attack('no-end', { end: null }), attack('in-seconds', { start: start / 1000 })] });
  assert.equal(o.attacks.length, 0);
  assert.equal(o.issues.length, 2);
});

test('a corrected file updates imported days but never your own answers', async () => {
  await merge(file([{ date: '2025-01-01', worst: 3 }, { date: '2025-01-02', worst: 3 }]));
  await saveDay({ ...db.days.get('2025-01-01'), worst: 9 });
  const r = await merge(file([{ date: '2025-01-01', worst: 4, updated: 2 }, { date: '2025-01-02', worst: 4, updated: 2 }]));
  assert.equal(r.changed, 1);
  assert.equal(db.days.get('2025-01-01').worst, 9);
  assert.equal(db.days.get('2025-01-02').worst, 4);
});

test('medicines are merged into the list instead of replacing it', async () => {
  db.settings.meds.push({ id: 'sumatriptan-mg', label: 'Sumatriptan 50mg', role: 'acute', cls: 'triptan', usual: 1 });
  db.settings.meds[1].usual = 3; // ibuprofen has been changed in the app, so the app's version wins
  const o = file([{ date: '2025-01-01', acute: { 'suma-50': 1, Ibuprofen: 2, mystery: 1 } }], { settings: { meds: [
    { id: 'suma-50', label: 'sumatriptan 50mg', role: 'acute', cls: 'triptan', usual: 1 },
    { id: 'ibuprofen', label: 'Ibu', role: 'acute', cls: 'opioid', usual: 1 }] } });
  await merge(o);
  assert.deepEqual(medIds(), ['paracetamol', 'ibuprofen', 'aspirin', 'sumatriptan-mg', 'mystery']);
  assert.equal(db.settings.meds[1].usual, 3);
  const d = db.days.get('2025-01-01');
  assert.deepEqual(d.acute, { 'sumatriptan-mg': 1, ibuprofen: 2, mystery: 1 });
  assert.ok(M.tookKind(db, d, 'triptan'));
  assert.ok(review(o).nothing);
});

test('records from Google Drive still replace the settings as a whole', async () => {
  const r = await merge({ days: [{ date: '2025-01-01', src: 'app', pain: true, updated: 9 }], attacks: [], n1months: [], settings: { updated: 5, meds: [{ id: 'z', label: 'Z', role: 'acute', cls: 'simple', usual: 1 }] } }, true);
  assert.equal(r.added, 1);
  assert.deepEqual(medIds(), ['z']);
});
