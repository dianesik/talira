import test from 'node:test';
import assert from 'node:assert/strict';
import { vyberNaDeaktivaciu } from '../src/deaktivuj-nevidene.js';

const akt = n => Array.from({ length: n }, (_, i) => ({ id: i, odkaz_url: `u${i}` }));

test('nevidené sa deaktivujú', () => {
  const v = vyberNaDeaktivaciu(akt(20), new Set(Array.from({ length: 15 }, (_, i) => `u${i}`)));
  assert.equal(v.bezpecne, true);
  assert.deepEqual(v.naDeaktivaciu.map(z => z.id), [15, 16, 17, 18, 19]);
});
test('poistka: videných < 50 % aktívnych → nič', () => {
  const v = vyberNaDeaktivaciu(akt(20), new Set(['u0', 'u1']));
  assert.equal(v.bezpecne, false);
  assert.equal(v.naDeaktivaciu.length, 0);
});
test('poistka: nič nenájdené → nič', () => {
  assert.equal(vyberNaDeaktivaciu(akt(20), new Set()).bezpecne, false);
});
test('málo aktívnych (<10): poistka % sa neuplatní', () => {
  const v = vyberNaDeaktivaciu(akt(4), new Set(['u0']));
  assert.equal(v.bezpecne, true);
  assert.equal(v.naDeaktivaciu.length, 3);
});
