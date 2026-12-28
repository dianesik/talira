import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { vyhodnot, terminy } = require('../../netlify/lib/strazca.js');

// 16. 12. 2026 je streda (3), zimný čas: Bratislava = UTC+1
const recheck = { uloha: 'recheck', nazov: 'Recheck zliav', zapnute: true, dni: [1, 2, 3, 4, 5, 6, 7], cas: '07:00', upravene: '2026-12-01T00:00:00Z' };

test('termín v zimnom aj letnom čase', () => {
  const zima = terminy(recheck, new Date('2026-12-16T09:00:00Z'));
  assert.equal(zima[0].toISOString(), '2026-12-16T06:00:00.000Z');
  const leto = terminy(recheck, new Date('2026-07-16T09:00:00Z'));
  assert.equal(leto[0].toISOString(), '2026-07-16T05:00:00.000Z');
});

test('zmeškaná úloha: e-mail len v okne 1–2 h po termíne', () => {
  const stav = { ping: '2026-12-15T22:00:00Z', plan: [recheck], behy: [] };
  assert.equal(vyhodnot(stav, new Date('2026-12-16T06:30:00Z')).text, null);   // ešte len 30 min
  const v = vyhodnot(stav, new Date('2026-12-16T07:10:00Z'));                    // 1 h 10 min
  assert.deepEqual(v.zmeskane.map(z => z.uloha), ['recheck']);
  assert.match(v.text, /Recheck zliav \(mala bežať o 07:00\)/);
  assert.match(v.text, /asi je vypnutý/);
  assert.equal(vyhodnot(stav, new Date('2026-12-16T08:10:00Z')).text, null);    // ďalšia hodina: už nie
});

test('úloha, ktorá odštartovala (aj len čaká vo fronte), nie je zmeškaná', () => {
  const stav = { ping: '2026-12-16T07:00:00Z', plan: [recheck], behy: [{ uloha: 'recheck', zaciatok: '2026-12-16T06:05:00Z' }] };
  assert.equal(vyhodnot(stav, new Date('2026-12-16T07:10:00Z')).text, null);
});

test('vypnutá úloha, iný deň a zmena plánu po termíne sa ignorujú', () => {
  const t = new Date('2026-12-16T07:10:00Z');
  assert.equal(vyhodnot({ plan: [{ ...recheck, zapnute: false }], behy: [] }, t).text, null);
  assert.equal(vyhodnot({ plan: [{ ...recheck, dni: [4] }], behy: [] }, t).text, null);
  assert.equal(vyhodnot({ plan: [{ ...recheck, upravene: '2026-12-16T06:30:00Z' }], behy: [] }, t).text, null);
});

test('počítač sa ozýva, ale úloha nebeží → iný text', () => {
  const v = vyhodnot({ ping: '2026-12-16T07:05:00Z', plan: [recheck], behy: [] }, new Date('2026-12-16T07:10:00Z'));
  assert.match(v.text, /Počítač sa ozýva/);
});

test('strážca posiela do ntfy; bez kanála ani pri chybe nespadne', async () => {
  const { posliPush } = require('../../netlify/lib/push.js');
  let telo;
  const posli = async (_, o) => { telo = JSON.parse(o.body); return { ok: true }; };
  assert.equal((await posliPush({ nazov: 'N', text: 'T', problem: true, env: { NTFY_TOPIC: 'k' }, posli })).odoslane, true);
  assert.deepEqual(telo, { topic: 'k', title: 'N', message: 'T', priority: 4 });
  assert.equal((await posliPush({ nazov: 'N', text: 'T', env: {}, posli })).odoslane, false);
  assert.equal((await posliPush({ nazov: 'N', text: 'T', env: { NTFY_TOPIC: 'k' }, posli: async () => { throw new Error('x'); } })).odoslane, false);
});
