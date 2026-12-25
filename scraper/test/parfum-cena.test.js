import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jeParfum, objemMl, parfumDrahy, ohranicParfum } from '../src/parfum-cena.js';
import { objemZNotina } from '../src/adapters/notino.js';
import { dovodNepublikovania } from '../src/publikuj-auto.js';

test('objem z názvu', () => {
  assert.equal(objemMl('Guess - Seductive EdT 75 ml'), 75);
  assert.equal(objemMl('Lattafa - Bayaan EdP 100ml'), 100);
  assert.equal(objemMl('Sada 3 × 30 ml'), 90);
  assert.equal(objemMl('EdP 7,5 ml'), 7.5);
  assert.equal(objemMl('EdT 100 ml + deodorant 150 ml'), 100);
  assert.equal(objemMl('Honey - EDP'), null);
});

test('čo je parfum', () => {
  assert.ok(jeParfum({ produkt: 'KARL LAGERFELD Men EdT 100 ml' }));
  assert.ok(jeParfum({ produkt: 'Dermacol - dámska parfumovaná voda 50ml' }));
  assert.ok(jeParfum({ produkt: 'Honey', kategoria: 'Parfémy' }));
  assert.ok(!jeParfum({ produkt: 'Avene - Krém na obnovu buniek 50 ml', kategoria: 'Pleť' }));
  assert.ok(!jeParfum({ produkt: 'Hugo Boss Eau de Toilette sprchový gél 200 ml' }));
});

test('príklad Guerlain: prejde len 100 ml za 68 €', () => {
  const g = (ml, nova_cena) => ({ produkt: `Guerlain - La Petite Robe Noire Intense EDP ${ml} ml`, kategoria: 'Parfémy', nova_cena });
  assert.equal(parfumDrahy(g(100, 68)), false);
  assert.equal(parfumDrahy(g(50, 80.8)), true);
  assert.equal(parfumDrahy(g(30, 31.6)), true);
  assert.equal(parfumDrahy(g(50, 50)), true);   // presne 1 €/ml už nie
});

test('ukladanie: cena s kódom, neznámy objem, varianty, iný tovar', () => {
  assert.ok(ohranicParfum({ produkt: 'X EdP 50 ml', nova_cena: 80, cena_po_kupone: 40, kupon_kod: 'VYPREDAJ50SK' }).riadok);
  assert.match(ohranicParfum({ produkt: 'Honey - EDP', nova_cena: 20 }).dovod, /objem/);
  assert.ok(ohranicParfum({ produkt: 'Honey - EDP', nova_cena: 20, objem_ml: 30 }).riadok);
  const v = ohranicParfum({ produkt: 'Honey - EDP', nova_cena: 20, varianty: [{ nazov: '30 ml', nova: 20 }, { nazov: '10 ml', nova: 15 }] });
  assert.deepEqual(v.riadok.varianty.map(x => x.nazov), ['30 ml']);
  assert.ok(ohranicParfum({ produkt: 'Krém 50 ml', nova_cena: 90 }).riadok);
});

test('drahý parfum sa nezverejní ani po zaradení', () => {
  const r = { produkt: 'X EdP 30 ml', odkaz_url: 'u', kategoria: 'Parfémy', nova_cena: 35, povodna_cena: 70, zlavnene_percento: 50 };
  assert.equal(dovodNepublikovania(r), 'parfum_drahy');
  assert.equal(dovodNepublikovania({ ...r, nova_cena: 25 }), null);
});

test('Notino: objem balenia, ku ktorému patrí cena', () => {
  const p = (ml, c) => `"parameters":{"__typename":"Parameters","amount":${ml},"package":"${ml}","unit":"ml"},"price":{"__typename":"Price","value":${c},"currency":"EUR"}`;
  const html = p(100, 38) + p(50, 47.5);
  assert.equal(objemZNotina(html, 38), 100);
  assert.equal(objemZNotina(html, 47.5), 50);
  assert.equal(objemZNotina(html, 12), null);
});
