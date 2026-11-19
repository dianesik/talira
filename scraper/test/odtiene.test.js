import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  zostavVarianty, cistyNazovOdtiena, nazovBezOdtiena, normalizujHex,
  odtieneZNotina, zostavVariantyVivantis, percentoZlavy,
} from '../src/odtiene.js';
import { kuponoveCenyZJsonLd } from '../src/adapters/vivantis.js';

test('cistyNazovOdtiena: odstráni slovo "odtieň"', () => {
  assert.equal(cistyNazovOdtiena('odtieň 732 Grenadine'), '732 Grenadine');
  assert.equal(cistyNazovOdtiena('  odtieň  Blushin’ Pride  '), 'Blushin’ Pride');
  assert.equal(cistyNazovOdtiena('17 Creamy Honey'), '17 Creamy Honey');
});

test('normalizujHex', () => {
  assert.equal(normalizujHex('#ad655f'), '#AD655F');
  assert.equal(normalizujHex('abc'), '#AABBCC');
  assert.equal(normalizujHex('červená'), null);
});

test('zostavVarianty: najlacnejší odtieň, farba len ak je platná, duplicity preč', () => {
  const r = zostavVarianty([
    { nazov: 'odtieň 705 Soft Berry', stara: 39.6, nova: 23, url: 'u1', farba: '#9e6665' },
    { nazov: '732 Grenadine', stara: 39.6, nova: 17.3, url: 'u2' },
    { nazov: '732 Grenadine', stara: 39.6, nova: 17.3, url: 'u2' },
    { nazov: '752 Rosewood', stara: null, nova: 26.9, url: 'u3', farba: 'x' },
  ]);
  assert.equal(r.varianty.length, 3);
  assert.deepEqual(r.varianty[0], { nazov: '705 Soft Berry', stara: 39.6, nova: 23, url: 'u1', farba: '#9E6665' });
  assert.equal('farba' in r.varianty[1], false);
  assert.equal(r.najlacnejsi.nazov, '732 Grenadine');
  assert.equal(percentoZlavy(r.najlacnejsi.stara, r.najlacnejsi.nova), 56);
});

test('zostavVarianty: najlacnejší sa berie zo zľavnených odtieňov', () => {
  const r = zostavVarianty([
    { nazov: 'Bez zľavy', stara: null, nova: 1.6 },
    { nazov: 'Zľavnený', stara: 4, nova: 2 },
  ]);
  assert.equal(r.najlacnejsi.nazov, 'Zľavnený');
});

test('zostavVarianty: rovnaká farba dvoch odtieňov sa nepatrne odlíši', () => {
  const r = zostavVarianty([
    { nazov: 'A', nova: 5, farba: '#DCB397' },
    { nazov: 'B', nova: 5, farba: '#DCB397' },
  ]);
  assert.equal(r.varianty[0].farba, '#DCB397');
  assert.equal(r.varianty[1].farba, '#DBB296');
});

test('zostavVarianty: jeden odtieň → null (nie je čo zlučovať)', () => {
  assert.equal(zostavVarianty([{ nazov: 'A', nova: 5 }]), null);
});

test('nazovBezOdtiena', () => {
  assert.equal(nazovBezOdtiena('Clarins - Rúž (Joli Rouge) 3,5 g (732 Grenadine)', ['732 Grenadine']), 'Clarins - Rúž (Joli Rouge) 3,5 g');
  assert.equal(nazovBezOdtiena('Clarins - Rúž (Joli Rouge)', ['732 Grenadine']), 'Clarins - Rúž (Joli Rouge)');
});

function notinoHtml(varianty) {
  const apollo = {
    'CatalogProduct:1': { __typename: 'CatalogProduct', url: '/opi/lak/', variants: varianty.map(v => ({ __ref: 'CatalogVariant:' + v.id })) },
  };
  for (const v of varianty) apollo['CatalogVariant:' + v.id] = { __typename: 'CatalogVariant', ...v };
  return `<html><script>${JSON.stringify(apollo)}</script></html>`;
}

test('odtieneZNotina: odtiene s hex farbou, nedostupné vynechá', () => {
  const html = notinoHtml([
    { id: 1, variantType: 'odtieň IndiGO off', url: '/opi/lak/p-1/', price: { value: 9.4 }, originalPrice: { value: 16 }, colors: ['#073A74'], availability: { state: 'CanBeBought' } },
    { id: 2, variantType: 'odtieň Pose-in-Ivy', url: '/opi/lak/p-2/', price: { value: 8.9 }, originalPrice: { value: 16 }, colors: ['#4D8074'], availability: { state: 'CanBeBought' } },
    { id: 3, variantType: 'odtieň Vypredaný', url: '/opi/lak/p-3/', price: { value: 1 }, originalPrice: { value: 16 }, colors: ['#000000'], availability: { state: 'CannotBeBought' } },
  ]);
  const r = odtieneZNotina(html, 'https://www.notino.sk', '/opi/lak/');
  assert.equal(r.varianty.length, 2);
  assert.deepEqual(r.najlacnejsi, { nazov: 'Pose-in-Ivy', stara: 16, nova: 8.9, url: 'https://www.notino.sk/opi/lak/p-2/', farba: '#4D8074' });
});

test('odtieneZNotina: veľkosti parfumu nie sú odtiene', () => {
  const html = notinoHtml([
    { id: 1, variantType: '50 ml', url: '/x/p-1/', price: { value: 50 }, colors: [] },
    { id: 2, variantType: '100 ml', url: '/x/p-2/', price: { value: 80 }, colors: [] },
  ]);
  assert.equal(odtieneZNotina(html, 'https://www.notino.sk', '/x/'), null);
});

test('zostavVariantyVivantis: kupónová cena, farby podľa kódu, odkaz s ?c=', () => {
  const stav = {
    url: 'https://www.vivantis.sk/kozmetika/ruz.html',
    pars: [
      { code: 'k1', typ: 'Odtieň', hodnota: '705 Soft Berry', cena: 23, rrp: 39.6, dostupny: true },
      { code: 'k2', typ: 'Odtieň', hodnota: '732 Grenadine', cena: 23.6, rrp: 39.6, dostupny: true },
      { code: 'k3', typ: 'Odtieň', hodnota: '752 Rosewood', cena: 20, rrp: 39.6, dostupny: false },
    ],
  };
  const kupony = new Map([['k1', 17.3]]);
  const r = zostavVariantyVivantis(stav, { cenaPar: p => kupony.get(p.code) ?? p.cena, farby: new Map([['k1', '#9E6665']]) });
  assert.equal(r.varianty.length, 2);
  assert.deepEqual(r.najlacnejsi, { nazov: '705 Soft Berry', stara: 39.6, nova: 17.3, url: 'https://www.vivantis.sk/kozmetika/ruz.html?c=k1', farba: '#9E6665' });
  assert.equal(r.najlacnejsiPar.code, 'k1');
});

test('kuponoveCenyZJsonLd', () => {
  const ld = [{ '@type': 'Product', offers: [
    { url: 'https://x/ruz.html?c=kCL1', price: '23.00', priceSpecification: [{ priceType: 'https://schema.org/SalePrice', price: 17.3 }] },
    { url: 'https://x/ruz.html?c=kCL2', price: '23.60' },
  ] }];
  const html = `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
  const m = kuponoveCenyZJsonLd(html);
  assert.equal(m.get('kcl1'), 17.3);
  assert.equal(m.has('kcl2'), false);
});
