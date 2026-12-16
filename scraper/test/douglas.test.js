import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrahujStav, extrahujVypis, nazovProduktu, pohlavieZAltu, spracujProdukt } from '../src/adapters/douglas.js';

const parfum = {
  code: '1293767', url: '/sk/p/5012096098', name: '30 ml', baseProductName: 'Eau de Parfum',
  brand: { name: 'Armani' }, brandLine: { name: 'I Will' },
  price: { value: 52.95, originalValue: 99, lowestValue: 50 },
  availability: { code: 'AVAILABLE' }, classifications: [{ name: 'Parfumová voda' }],
  images: [{ url: 'https://media.douglas.sk/x.png' }],
  imagesAltText: 'Parfumová voda pre Pre mužov Armani I Will Eau de Parfum 30 ml',
};

test('stav zo stránky: zložené zátvorky v reťazcoch nevadia', () => {
  const stav = { search: { result: { products: [{ ...parfum, name: 'text s } a { a \\" úvodzovkou' }], pagination: { totalPages: 43, totalResults: 2056 } } } };
  const html = `<html><script id="state-body">window.__INITIAL_STATE__ = ${JSON.stringify(stav)};window.__X__ = {"a":1};</script></html>`;
  assert.equal(extrahujStav(html).search.result.products[0].code, '1293767');
  const v = extrahujVypis(html);
  assert.deepEqual([v.produkty.length, v.strany, v.celkom], [1, 43, 2056]);
  assert.equal(extrahujVypis('<html>bez dát</html>'), null);
});

test('názov: značka oddelená, bez opakovania a bez „onesize“', () => {
  assert.equal(nazovProduktu(parfum), 'Armani - I Will Eau de Parfum 30 ml');
  assert.equal(nazovProduktu({ brand: { name: 'REVOLUTION' }, baseProductName: 'High Gloss Lingerie', name: 'Lingerie' }), 'REVOLUTION - High Gloss Lingerie');
  assert.equal(nazovProduktu({ brand: { name: 'REVOX B77' }, brandLine: { name: 'B77' }, baseProductName: 'B77 Just Daily Routine Set', name: '1 ks' }), 'REVOX B77 - B77 Just Daily Routine Set 1 ks');
  assert.equal(nazovProduktu({ brand: { name: 'Ailoria' }, baseProductName: 'SHINA Náhrdelník', name: 'onesize' }), 'Ailoria - SHINA Náhrdelník');
  assert.equal(nazovProduktu({ brand: { name: 'Angel Schlesser' }, name: '100 ml', classifications: [{ name: 'Parfumová voda' }] }), 'Angel Schlesser - Parfumová voda 100 ml');
});

test('pohlavie z textu obrázka', () => {
  assert.equal(pohlavieZAltu('Parfumová voda pre Pre ženy Guess …'), 'dámske');
  assert.equal(pohlavieZAltu(parfum.imagesAltText), 'pánske');
  assert.equal(pohlavieZAltu('Mydlo na ruky pre Unisex Douglas Collection'), 'unisex');
  assert.equal(pohlavieZAltu(''), null);
});

test('parfum: zľava voči pôvodnej aj najnižšej cene, kategória, typ, pohlavie', () => {
  const p = spracujProdukt(parfum);
  assert.equal(p.url, 'https://www.douglas.sk/sk/p/5012096098');
  assert.equal(p.zlavnene_percento, 47);
  assert.equal(p.najnizsia_30d, 50);
  assert.equal(p.zlava_voci_najnizsej, 0);          // aktuálna cena je nad najnižšou za 30 dní
  assert.deepEqual([p.kategoria, p.podkategoria, p.typ_parfumu], ['parfémy', 'pánske', 'EDP']);
  assert.equal(p.dostupny, true);
});

test('vypredané, bez zľavy a iný sortiment', () => {
  assert.equal(spracujProdukt({ ...parfum, availability: { code: 'AVAILABLE_IN_FUTURE' } }).dostupny, false);
  assert.equal(spracujProdukt({ ...parfum, availability: { code: 'SOLD_OUT' } }).dostupny, false);
  assert.equal(spracujProdukt({ ...parfum, stock: { stockLevelStatus: 'outOfStock' } }).dostupny, false);
  assert.equal(spracujProdukt({ ...parfum, stock: { stockLevelStatus: 'lowStock' } }).dostupny, true);
  const bez = spracujProdukt({ ...parfum, price: { value: 99, originalValue: 99 } });
  assert.deepEqual([bez.zlavnene_percento, bez.povodna_cena], [0, null]);
  const krem = spracujProdukt({ ...parfum, classifications: [{ name: 'Krém na ruky' }] });
  assert.deepEqual([krem.kategoria, krem.podkategoria, krem.typ_parfumu], [null, null, null]);
  assert.equal(spracujProdukt({ ...parfum, classifications: [{ name: 'Toaletná voda' }] }).typ_parfumu, 'EDT');
  assert.equal(spracujProdukt({ ...parfum, price: {} }), null);
});
