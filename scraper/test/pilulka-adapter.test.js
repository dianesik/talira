import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rozpoznajAkciu, spracujProdukt, extrahujProdukty } from '../src/adapters/pilulka.js';

const DNES = new Date('2026-12-10T12:00:00Z');
const akcia = (title, extra = {}) => ({ title, isForWeb: true, validSince: 0, validTill: 1801436399, subtitle: '', ...extra });
const produkt = (extra = {}) => ({
  id: 1, name: 'Spophy Bandáž 4.5 m', brandName: 'Spophy', url: '/spophy-bandaz',
  price: 4.09, priceBeforeDiscount: null, giftActions: [], isAvailable: true, ...extra,
});

test('rozpozná typy akcií', () => {
  assert.equal(rozpoznajAkciu('1+1 ZDARMA').typ, '1+1');
  assert.equal(rozpoznajAkciu('2+1 ZADARMO').faktor, 2 / 3);
  assert.equal(rozpoznajAkciu('Zľava 35 % nad 2 ks').typ, '-35 % pri 2 ks');
  assert.equal(rozpoznajAkciu('Zľava 25 % nad 499 Kč').faktor, 0.75);
  assert.equal(rozpoznajAkciu('Zľava 10 % s Pilulka PRO'), null);
  assert.equal(rozpoznajAkciu('DARČEK ZADARMO'), null);
});

test('1+1 bez bežnej zľavy = presne 50 % a cena za kus', () => {
  const r = spracujProdukt(produkt({ giftActions: [akcia('1+1 ZDARMA')] }), { dnes: DNES });
  assert.equal(r.akcia_typ, '1+1');
  assert.equal(r.zlavnene_percento, 50);
  assert.equal(r.nova_cena, 2.05);
  assert.equal(r.povodna_cena, 4.09);
  assert.equal(r.platna_do, '2027-01-31');
  assert.equal(r.produkt, 'Spophy - Bandáž 4.5 m');
});

test('akcia sa sčíta s bežnou zľavou a berie sa najvýhodnejšia', () => {
  const r = spracujProdukt(produkt({
    price: 20.59, priceBeforeDiscount: 21.69,
    giftActions: [akcia('Zľava 20 % nad 2 ks'), akcia('2+1 ZADARMO')],
  }), { dnes: DNES });
  assert.equal(r.akcia_typ, '2+1');
  assert.equal(r.nova_cena, 13.73);
  assert.equal(r.zlavnene_percento, 36);
});

test('ignoruje Pilulka PRO, len pre prihlásených a skončené akcie', () => {
  const r = spracujProdukt(produkt({ giftActions: [
    akcia('1+1 ZDARMA', { isPremiumExclusive: true }),
    akcia('1+1 ZDARMA', { isForLoggedOnly: true }),
    akcia('1+1 ZDARMA', { validTill: 1700000000 }),
  ] }), { dnes: DNES });
  assert.equal(r.akcia_typ, null);
  assert.equal(r.zlavnene_percento, 0);
});

test('rozbalí produkty z __NUXT_DATA__ (devalue)', () => {
  const data = [
    ['Reactive', 1], { products: 2, total: 3 }, [4], 1,
    { id: 5, name: 6, brandName: 7, giftActions: 8, priceBeforeDiscount: 9, price: 10, url: 11 },
    77, 'Nazov', 'Znacka', [], null, 9.99, '/x',
  ];
  const html = `<script type="application/json" id="__NUXT_DATA__" data-ssr="true">${JSON.stringify(data)}</script>`;
  const { produkty, celkom } = extrahujProdukty(html);
  assert.equal(celkom, 1);
  assert.equal(produkty.length, 1);
  assert.equal(produkty[0].name, 'Nazov');
  assert.equal(produkty[0].price, 9.99);
});
