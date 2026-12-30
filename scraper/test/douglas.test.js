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

test('parfum: zľava len voči najnižšej cene za 30 dní, kategória, typ, pohlavie', () => {
  const p = spracujProdukt(parfum);
  assert.equal(p.url, 'https://www.douglas.sk/sk/p/5012096098');
  assert.deepEqual([p.zlavnene_percento, p.povodna_cena], [0, null]);   // 52,95 € je nad najnižšou za 30 dní (50 €), 99 € je len odporúčaná cena
  const zlava = spracujProdukt({ ...parfum, price: { value: 29.95, originalValue: 99, lowestValue: 50 } });
  assert.deepEqual([zlava.zlavnene_percento, zlava.povodna_cena], [40, 50]);
  // chybná „najnižšia cena“ Douglasu: vyššia než odporúčaná cena → zľava sa neuzná
  assert.equal(spracujProdukt({ ...parfum, price: { value: 47.94, originalValue: 47.95, lowestValue: 205 } }).zlavnene_percento, 0);
  assert.equal(spracujProdukt({ ...parfum, price: { value: 120, originalValue: 300, lowestValue: 199 } }).zlavnene_percento, 39);
  assert.deepEqual([p.kategoria, p.podkategoria, p.typ_parfumu], ['parfémy', 'pánske', 'EDP']);
  assert.equal(p.dostupny, true);
});

test('nezmyselná pôvodná cena od Douglasu sa neberie ako zľava', () => {
  const p = spracujProdukt({ ...parfum, price: { value: 48.94, originalValue: 210, lowestValue: 210 } });
  assert.deepEqual([p.zlavnene_percento, p.povodna_cena], [0, null]);
  assert.equal(spracujProdukt({ ...parfum, price: { value: 30, originalValue: 100, lowestValue: 100 } }).zlavnene_percento, 70);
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
