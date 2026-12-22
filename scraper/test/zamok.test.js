// Kto môže bežať naraz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mozeZacat, ziskajZamok, sPoradim } from '../src/zamok.js';

const bezi = job => ({ job, stav: 'bezi' });

test('dva rôzne e-shopy áno, tretí a ten istý nie', () => {
  assert.equal(mozeZacat([bezi('alza')], 'notino'), true);
  assert.equal(mozeZacat([bezi('alza'), bezi('notino')], 'teta'), false);
  assert.equal(mozeZacat([bezi('alza')], 'alza'), false);
});

test('kontrola cien beží sama a nedá sa predbiehať', () => {
  assert.equal(mozeZacat([bezi('alza')], 'recheck'), false);
  assert.equal(mozeZacat([bezi('recheck')], 'teta'), false);
  assert.equal(mozeZacat([bezi('alza'), { job: 'recheck', stav: 'caka' }], 'teta'), false);
  assert.equal(mozeZacat([], 'recheck'), true);
});

test('zámok sa uvoľní a spracovanie ide po jednom', async () => {
  const z = await ziskajZamok('test-zamok', () => {}, 1000);
  z.uvolni();
  const poradie = [];
  const uloha = n => sPoradim('test', async () => { poradie.push(`+${n}`); await new Promise(r => setTimeout(r, 50)); poradie.push(`-${n}`); }, () => {});
  await Promise.all([uloha(1), uloha(2)]);
  assert.equal(poradie[0].slice(1), poradie[1].slice(1));
});
