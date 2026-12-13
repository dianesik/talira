import test from 'node:test';
import assert from 'node:assert/strict';
import { vyberStare } from '../src/archivuj-stare.js';

test('vyberStare: nevidené 10+ dní ide do archívu, čerstvé a ručné nie', () => {
  const teraz = Date.parse('2026-12-13T10:00:00Z');
  const d = n => new Date(teraz - n * 86400000).toISOString();
  const videne = new Map([
    ['A3 Sport|u1', d(1)], ['A3 Sport|u2', d(11)], ['Vivantis|u3', d(30)], ['A3 Sport|u4', d(20)],
  ]);
  const zlavy = [
    { id: 1, eshop: 'A3 Sport', odkaz_url: 'u1', created_at: d(40) },   // videná včera
    { id: 2, eshop: 'A3 Sport', odkaz_url: 'u2', created_at: d(40) },   // 11 dní → archív
    { id: 3, eshop: 'Vivantis', odkaz_url: 'u3', created_at: d(40) },   // 30 dní → archív
    { id: 4, eshop: 'A3 Sport', odkaz_url: 'u4', created_at: d(2) },    // čerstvo zverejnená
    { id: 5, eshop: 'Notino', odkaz_url: 'u5', created_at: d(40) },     // bez záznamu v skeneri (ručná)
    { id: 6, eshop: 'Alza', odkaz_url: 'u2', created_at: d(40) },       // rovnaká URL, iný e-shop
  ];
  assert.deepEqual(vyberStare(zlavy, videne, { teraz }).map(z => z.id), [2, 3]);
  assert.deepEqual(vyberStare(zlavy, videne, { teraz, dni: 25 }).map(z => z.id), [3]);
});
