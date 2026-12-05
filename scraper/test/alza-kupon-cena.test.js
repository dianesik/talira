import test from 'node:test';
import assert from 'node:assert/strict';
import { extrahujProdukt } from '../src/adapters/alza.js';

// Zjednodusena karta zo zoznamu Alza Dni (triedy prevzate zo zivej stranky).
const karta = (navyse, kuponCena, cena) => ({
  id: '1',
  href: '/televizor-d1.htm',
  html: `<a class="name" href="/televizor-d1.htm">Televizor</a>
    <span>${navyse}</span>
    <div data-coupon-code="ALZADNI50"><span class="coupon-block__price">${kuponCena}</span></div>
    <span class="ads-pb__price-value js-price-box__primary-price__value">${cena}</span>`,
});

test('kupon: hodnota darceka nie je cena po kupone', () => {
  const p = extrahujProdukt(karta('Predplatne za 0,10 € v hodnote 30&nbsp;€', '324,50&nbsp;€', '649&nbsp;€'));
  assert.equal(p.cena_po_kupone, 324.5);
  assert.equal(p.povodna_cena, 649);
});

test('kupon: usetrena suma nie je cena po kupone', () => {
  const p = extrahujProdukt(karta('Ušetríte 101,99&nbsp;€', '299&nbsp;€', '598&nbsp;€'));
  assert.equal(p.cena_po_kupone, 299);
  assert.equal(p.povodna_cena, 598);
});

test('kupon: tisicky s medzerou', () => {
  const p = extrahujProdukt(karta('Montaz 39,90&nbsp;€', '786&nbsp;€', '1&nbsp;572&nbsp;€'));
  assert.equal(p.cena_po_kupone, 786);
  assert.equal(p.povodna_cena, 1572);
});
