import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrahujProdukt } from '../src/adapters/alza.js';

const karta = (nazov, id, text) => ({
  id, href: `/x/${id}.htm`,
  html: `<a class="name" href="/x/${nazov}-d${id}.htm">${nazov}</a><div class="Description">Popis</div>` +
        `<div data-coupon-code="ALZADNI50"><span class="js-coupon-description">Získajte zľavu 50 % s kódom</span></div> ${text}`,
});

test('Alza: suma „Ušetríte 2 €" sa nesmie vziať za cenu po kupóne', () => {
  const p = extrahujProdukt(karta('Yeelight MercuryE', '1', 'Cenová bomba 16,90 € Ušetrite 2 € Kúpiť s kódom ALZADNI50 8,45 €'));
  assert.equal(p.nova_cena, 8.45);
  assert.equal(p.cena_po_kupone, 8.45);
  assert.equal(p.povodna_cena, 16.9);
});

test('Alza: kupón sa počíta z aktuálnej ceny, nie z preškrtnutej (dvojica aktuálna → po kupóne)', () => {
  // preškrtnutá 210,90, aktuálna 105,78, po kupóne 52,89
  const p = extrahujProdukt(karta('Kufor', '2', '210,90 € 105,78 € Kúpiť s kódom ALZADNI50 52,89 €'));
  assert.equal(p.nova_cena, 52.89);
  assert.equal(p.povodna_cena, 210.9);
});

test('Alza: cena po kupóne pod 2 € sa uzná, ak patrí k dvojici', () => {
  const p = extrahujProdukt(karta('Lacnejšie', '3', '9,09 € 3,69 € Kúpiť s kódom ALZADNI50 1,85 €'));
  assert.equal(p.nova_cena, 1.85);
  assert.equal(p.povodna_cena, 9.09);
});

test('Alza: drobné číslo v karte nezničí cenu (ASUS: aktuálna 1163,80, po kupóne 581,90)', () => {
  const p = extrahujProdukt(karta('ASUS Vivobook', '4', 'Ušetríte 20,90 € 1 209 € 1 163,80 € Kúpiť s kódom ALZADNI50 581,90 €'));
  assert.equal(p.nova_cena, 581.9);
  assert.equal(p.povodna_cena, 1209);
});
