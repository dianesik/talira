import test from 'node:test';
import assert from 'node:assert/strict';
import { pripojKZverejnenym } from '../src/zluc-staging.js';

const karta = (id, produkt, urls, nova = 2.99, eshop = 'Teta Drogéria') =>
  ({ id, eshop, produkt, nova_cena: nova, povodna_cena: 5.19, varianty: urls.map(u => ({ nazov: u, url: u })) });

test('nová príchuť sa pripojí k zverejnenej karte', () => {
  const [z] = pripojKZverejnenym([karta(2, 'Listerine ústna voda 500 ml', ['a', 'c'])], [karta(1, 'Listerine - ústna voda 500 ml', ['a', 'b'])]);
  assert.equal(z.host.id, 1);
  assert.deepEqual(z.varianty.map(v => v.url), ['a', 'b', 'c']);
  assert.deepEqual(z.noveIds, [2]);
});

test('karta s už známymi variantmi je duplicita aj pri inom názve', () => {
  const [z] = pripojKZverejnenym([karta(2, 'Voda Taste 500 ml', ['b'])], [karta(1, 'Voda 500 ml', ['a', 'b'])]);
  assert.equal(z.host.id, 1);
  assert.equal(z.varianty.length, 2);
});

test('iná cena alebo iný e-shop sa nepripája', () => {
  const host = karta(1, 'Voda 500 ml', ['a']);
  assert.equal(pripojKZverejnenym([karta(2, 'Voda 500 ml', ['b'], 3.49)], [host]).length, 0);
  assert.equal(pripojKZverejnenym([karta(3, 'Voda 500 ml', ['b'], 2.99, 'A3 Sport')], [{ ...host, eshop: 'A3 Sport' }]).length, 0);
});
