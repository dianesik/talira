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

// ─── Teta drogéria: spájanie podľa názvu ────────────────────────────────────
import { zlucPodlaNazvu, rozdelVelkost } from '../src/odtiene.js';

const tp = (produkt, nova, stara, img) => ({
  produkt, url: `https://teta.sk/${encodeURIComponent(produkt)}/`, obrazok_url: img || `https://teta.sk/img/${encodeURIComponent(produkt)}.jpg`,
  nova_cena: nova, povodna_cena: stara, zlavnene_percento: Math.round((1 - nova / stara) * 100),
});

test('rozdelVelkost: veľkosť na konci názvu', () => {
  assert.deepEqual(rozdelVelkost('Lenor perličky Cotton Fresh 195 g'), { zaklad: 'Lenor perličky Cotton Fresh', velkost: '195 g' });
  assert.deepEqual(rozdelVelkost('Gél 2 x 50 ml'), { zaklad: 'Gél', velkost: '2 x 50 ml' });
  assert.deepEqual(rozdelVelkost('Bez veľkosti'), { zaklad: 'Bez veľkosti', velkost: '' });
});

test('zlucPodlaNazvu: vône Lenor → jeden produkt, vlastná fotka a URL, bez farby', () => {
  const r = zlucPodlaNazvu([
    tp('Lenor vonné perličky do prania Floral Bouquet 195 g', 4.19, 6.99),
    tp('Jar Platinum 500 ml', 3, 5),
    tp('Lenor vonné perličky do prania Cotton Fresh 195 g', 4.19, 6.99),
    tp('Lenor vonné perličky do prania Gold Orchid 195 g', 4.19, 6.99),
    tp('Lenor vonné perličky do prania Spring Awakening 195 g', 4.19, 6.99),
  ]);
  assert.equal(r.length, 2);
  assert.equal(r[0].produkt, 'Lenor vonné perličky do prania 195 g');
  assert.deepEqual(r[0].varianty.map(v => v.nazov), ['Floral Bouquet', 'Cotton Fresh', 'Gold Orchid', 'Spring Awakening']);
  assert.ok(r[0].varianty.every(v => v.obrazok && v.url && !('farba' in v)));
  assert.equal(r[0].obrazok_url, r[0].varianty[0].obrazok);
  assert.equal(r[0].nova_cena, 4.19);
  assert.equal(r[0].povodna_cena, 6.99);
  assert.equal(r[1].produkt, 'Jar Platinum 500 ml');
});

test('zlucPodlaNazvu: odtiene Maybelline s číslom, cena najlacnejšieho', () => {
  const r = zlucPodlaNazvu([
    tp('Maybelline New York Superfluff gél na obočie 257 Medium Brown 5 ml', 6.99, 11.69),
    tp('Maybelline New York Superfluff gél na obočie 260 Deep Brown 5 ml', 6.49, 11.69),
    tp('Maybelline New York Superfluff gél na obočie 250 Blonde 5 ml', 6.99, 11.69),
  ]);
  assert.equal(r.length, 1);
  assert.equal(r[0].produkt, 'Maybelline New York Superfluff gél na obočie 5 ml');
  assert.deepEqual(r[0].varianty.map(v => v.nazov), ['257 Medium Brown', '260 Deep Brown', '250 Blonde']);
  assert.equal(r[0].nova_cena, 6.49);
});

test('zlucPodlaNazvu: rôzne produkty alebo veľkosti sa nespájajú', () => {
  const vstup = [
    tp('Nivea gél Care 250 ml', 2, 4),
    tp('Nivea krém Soft 250 ml', 2, 4),                    // spoločné je len jedno slovo
    tp('Lenor aviváž Gold Orchid 1 l', 5, 9),
    tp('Lenor aviváž Spring Awakening 2 l', 8, 14),        // iná vôňa aj veľkosť
    tp('Samotný produkt 100 ml', 1, 2),
  ];
  const r = zlucPodlaNazvu(vstup);
  assert.equal(r.length, vstup.length);
  assert.ok(r.every(p => !p.varianty));
});

test('zlucPodlaNazvu: stabilný kľúč URL nezávisí od najlacnejšieho', () => {
  const a = zlucPodlaNazvu([tp('Lenor vonné perličky do prania Floral Bouquet 195 g', 4, 7), tp('Lenor vonné perličky do prania Cotton Fresh 195 g', 5, 7)]);
  const b = zlucPodlaNazvu([tp('Lenor vonné perličky do prania Floral Bouquet 195 g', 5, 7), tp('Lenor vonné perličky do prania Cotton Fresh 195 g', 4, 7)]);
  assert.equal(a[0].url, b[0].url);
});

test('zostavVarianty: obrazok sa prenesie len pri platnej http(s) URL', () => {
  const r = zostavVarianty([
    { nazov: 'A', nova: 1, stara: 2, url: 'u1', obrazok: 'https://x/a.jpg' },
    { nazov: 'B', nova: 1, stara: 2, url: 'u2', obrazok: 'javascript:alert(1)' },
  ]);
  assert.equal(r.varianty[0].obrazok, 'https://x/a.jpg');
  assert.equal('obrazok' in r.varianty[1], false);
});

test('zlucPodlaNazvu: veľkosti toho istého produktu (aj parfum) → varianty "50 ml", "100 ml"', () => {
  const par = (produkt, nova, stara) => ({ ...tp(produkt, nova, stara, 'https://x/rovnaka.jpg'), typ_parfumu: 'EDT', kategoria: 'Parfémy' });
  const r = zlucPodlaNazvu([
    par('Dior Sauvage EDT 100 ml', 80, 120),
    par('Dior Sauvage EDT 60 ml', 60, 95),
    par('Dior Sauvage EDP 100 ml', 90, 130),
  ]);
  assert.equal(r.length, 2);
  const m = r[0];
  assert.equal(m.produkt, 'Dior Sauvage EDT');
  assert.deepEqual(m.varianty.map(v => v.nazov), ['60 ml', '100 ml']);
  assert.ok(m.varianty.every(v => !('obrazok' in v)));   // rovnaká fotka → čipy bez fotky
  assert.equal(m.nova_cena, 60);
  assert.equal(m._clenovia.length, 2);
  assert.equal(r[1].produkt, 'Dior Sauvage EDP 100 ml');
});

test('zlucPodlaNazvu: rôzne parfumy s rovnakou veľkosťou sa nespájajú ako vône', () => {
  const par = (produkt) => ({ ...tp(produkt, 50, 100), typ_parfumu: 'EDP' });
  const r = zlucPodlaNazvu([par('Paco Rabanne 1 Million Parfum 100 ml'), par('Paco Rabanne 1 Million Intense 100 ml')]);
  assert.equal(r.length, 2);
  assert.ok(r.every(p => !p.varianty));
});

test('zlucPodlaNazvu: veľkosť v zátvorke (Vivantis) sa zlúči', () => {
  const r = zlucPodlaNazvu([tp('Chanel Coco Mademoiselle (50 ml)', 90, 130), tp('Chanel Coco Mademoiselle (100 ml)', 120, 170)]);
  assert.equal(r.length, 1);
  assert.equal(r[0].produkt, 'Chanel Coco Mademoiselle');
  assert.deepEqual(r[0].varianty.map(v => v.nazov), ['50 ml', '100 ml']);
});

test('zlucPodlaNazvu: odtieň uprostred názvu (Persil, Super Lock) — spoločný začiatok aj koniec', () => {
  const r = zlucPodlaNazvu([
    tp('Persil Color Gel prací prostriedok 22 praní 990 ml', 4.99, 8.99),
    tp('Persil Active Gel prací prostriedok 22 praní 990 ml', 4.99, 8.99),
    tp('Maybelline New York Super Lock Brow Glue Black gél na obočie 8 g', 6.99, 11.79),
    tp('Maybelline New York Super Lock Brow Glue Deep Brown gél na obočie 8 g', 6.99, 11.79),
    tp('Maybelline New York Super Lock Brow Glue gél na obočie 8 g', 6.99, 11.79),
  ].map(p => p).filter(Boolean));
  assert.equal(r.length, 2);
  assert.equal(r[0].produkt, 'Persil Gel prací prostriedok 22 praní 990 ml');
  assert.deepEqual(r[0].varianty.map(v => v.nazov), ['Color', 'Active']);
  assert.equal(r[1].produkt, 'Maybelline New York Super Lock Brow Glue gél na obočie 8 g');
  assert.deepEqual(r[1].varianty.map(v => v.nazov), ['Black', 'Deep Brown', 'Základný']);
});

test('zlucPodlaNazvu: dlhší názov bez veľkosti (Garnier masky, Maybelline ceruzka) sa zlúči', () => {
  const r = zlucPodlaNazvu([
    tp('Garnier textilná pleťová maska Zelený čaj', 1.99, 3.49),
    tp('Garnier textilná pleťová maska Kokos', 1.99, 3.49),
    tp('Garnier textilná pleťová maska Granátové jablko', 1.99, 3.49),
    tp('Samsung Galaxy S24 Ultra', 900, 1500),
    tp('Samsung Galaxy S24 Plus', 700, 1200),
  ]);
  assert.equal(r.length, 3);
  assert.equal(r[0].produkt, 'Garnier textilná pleťová maska');
  assert.equal(r[0].varianty.length, 3);
});

test('zlucPodlaNazvu: viacslovné vône (Listerine) sa zlúčia', () => {
  const r = zlucPodlaNazvu([
    tp('Listerine ústna voda Smart Rinse Berry Kids 500 ml', 2.99, 5.19),
    tp('Listerine ústna voda Clean & Fresh Mild Taste 500 ml', 2.99, 5.19),
    tp('Listerine ústna voda Freshburst 500 ml', 2.99, 5.19),
  ]);
  assert.equal(r.length, 1);
  assert.equal(r[0].produkt, 'Listerine ústna voda 500 ml');
  assert.equal(r[0].varianty.length, 3);
});

test('zlucPodlaNazvu: podobné názvy s rôznou veľkosťou (Garnier Cryo Jelly) sa zlúčia', () => {
  const r = zlucPodlaNazvu([
    tp('Garnier Cryo Jelly textilná pleťová maska s chladivým efektom -7 °C, 27 g', 1.99, 3.49),
    tp('Garnier Cryo Jelly očná textilná maska s chladivým efektom -7 °C, 5 g', 1.99, 3.49),
  ]);
  assert.equal(r.length, 1);
  assert.equal(r[0].varianty.length, 2);
  assert.match(r[0].produkt, /^Garnier Cryo Jelly/);
  assert.ok(r[0].varianty.every(v => /g$/.test(v.nazov)));
});

test('zlucPodlaNazvu: Ajax vône (Floral Fiesta / Boost / Ultra …) sú JEDEN produkt', () => {
  const r = zlucPodlaNazvu([
    tp('Ajax univerzálny čistiaci prostriedok Floral Fiesta Red Flowers červený 1000 ml', 1.69, 2.99),
    tp('Ajax univerzálny čistiaci prostriedok Floral Fiesta Lagoon Flowers modrý 1000 ml', 1.69, 2.99),
    tp('Ajax univerzálny čistiaci prostriedok Boost Vinegar & Levander 1000 ml', 1.69, 2.99),
    tp('Ajax univerzálny čistiaci prostriedok Boost Baking Soda & Lemon 1000 ml', 1.69, 2.99),
    tp('Ajax univerzálny čistiaci prostriedok Uplifting 1000 ml', 1.69, 2.99),
    tp('Ajax univerzálny čistiaci prostriedok Ultra Lavender 1000 ml', 1.69, 2.99),
  ]);
  assert.equal(r.length, 1);
  assert.equal(r[0].produkt, 'Ajax univerzálny čistiaci prostriedok 1000 ml');
  assert.equal(r[0].varianty.length, 6);
});
