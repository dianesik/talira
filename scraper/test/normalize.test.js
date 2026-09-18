import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePrice, parseKupon, cenaPoKupone, zlavnenePercento, mapKategorie } from '../src/normalize.js';
import { parsiPocetKusov } from '../src/adapters/alza.js';

test('parsePrice: format SK "7,92"', () => {
  assert.equal(parsePrice('7,92'), 7.92);
  assert.equal(parsePrice('1 234,56'), 1234.56);
  assert.equal(parsePrice('Super cena 52,90 EUR'), 52.9);
  assert.equal(parsePrice(undefined), null);
});

test('parsePrice: nbsp ako oddeľovač tisícov', () => {
  assert.equal(parsePrice('40\u00a0041,41\u00a0€'), 40041.41);
});

test('parseKupon: ALZADNI50 s percentom', () => {
  const out = parseKupon('Zľavový kód ... Získajte zľavu 50 % s kódom ALZADNI50.');
  assert.deepEqual(out, { kod: 'ALZADNI50', perc: 50 });
});

test('parseKupon: prejde diakritiku aj bez nej', () => {
  assert.equal(parseKupon('Kúpiť s kódom ALZADNI50 zlavu 50 %').perc, 50);
  assert.equal(parseKupon('Ziadasny text').kod, null);
});

test('cenaPoKupone: ALZADNI50 = polovica', () => {
  assert.equal(cenaPoKupone(44.9, 50), 22.45);
  assert.equal(cenaPoKupone(9.9, 10), 8.91);
  assert.equal(cenaPoKupone(9.9), 9.9);
});

test('zlavnenePercento', () => {
  assert.equal(zlavnenePercento(44.9, 22.45), 50);
  assert.equal(zlavnenePercento(0, 5), 0);
});

test('mapKategorie: mapovane a nezaradene', () => {
  const m = { 'parfuméria': { kategoria: 'Parfémy' } };
  const mapovany = mapKategorie('Parfuméria', null, m);
  assert.equal(mapovany.kategoria, 'Parfémy');
  assert.equal(mapovany.potrebuje_kategoriu, false);

  const neznamy = mapKategorie('Vytvarne potreby', null, m);
  assert.equal(neznamy.potrebuje_kategoriu, true);
  assert.equal(neznamy.kategoria, null);
});

test('parsiPocetKusov: skladove stavy Alza', () => {
  assert.equal(parsiPocetKusov('Na sklade > 5 ks'), 5);
  assert.equal(parsiPocetKusov('Na sklade > 100 ks'), 100);
  assert.equal(parsiPocetKusov('Posledné 3 kusy'), 3);
  assert.equal(parsiPocetKusov('Posledný kus'), 1);
  assert.equal(parsiPocetKusov('Vypredané'), 0);
  assert.equal(parsiPocetKusov('Na objednávku'), 0);
  assert.equal(parsiPocetKusov('neznamy text'), null);
});