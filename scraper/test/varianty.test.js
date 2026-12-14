import test from 'node:test';
import assert from 'node:assert/strict';
import { lenZlavneneVarianty } from '../src/varianty.js';

test('lenZlavneneVarianty: Smashbox – ostane len odtieň vo veľkej zľave', () => {
  const v = [
    { url: 'u/fair', nazov: 'Fair', nova: 41.5, stara: null },
    { url: 'u/light-neutral', nazov: 'Light Neutral', nova: 33.5, stara: null },
    { url: 'u/dark', nazov: 'Dark', nova: 10.6, stara: 34.6 },
  ];
  assert.deepEqual(lenZlavneneVarianty(v, { povodna_cena: 34.6, odkaz_url: 'u/' }).map(x => x.nazov), ['Dark']);
});

test('lenZlavneneVarianty: všetky zľavnené ostanú, jediný = odkaz produktu → bez variantov', () => {
  const v = [{ url: 'a', nova: 2.69, stara: 4.49 }, { url: 'b', nova: 8.94, stara: 14.9 }];
  assert.equal(lenZlavneneVarianty(v, { povodna_cena: 14.9, odkaz_url: 'b' }).length, 2);
  assert.equal(lenZlavneneVarianty([{ url: 'b', nova: 8.94, stara: 14.9 }, { url: 'a', nova: 4.4, stara: 4.49 }], { odkaz_url: 'b' }), null);
});

test('lenZlavneneVarianty: varianty bez cien (veľkosti) sa nechajú', () => {
  const v = [{ nazov: 'S' }, { nazov: 'M' }];
  assert.equal(lenZlavneneVarianty(v, { povodna_cena: 50 }), v);
});
