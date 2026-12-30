// Chyby nájdené pri kontrole 30. 12. 2026 (docs/kontrola-scraperov-2026-12-30.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zlavaPodlaStranky, zlavaZoZdrojov, jeSpracovanyOdtien, zakladProduktu } from '../src/notino-scraper.js';

const S_NAPOVEDOU = `<div data-testid="originalPriceDiscountWrapper"><span data-testid="originalPriceWrapper"><span>32,80</span><span>€</span>
  <div>Najnižšia cena, za ktorú sa produkt ponúkal počas posledných 30 dní pred zahájením akcie/výpredaja.</div></span><span>Ušetríte 48%</span></div>
  <span data-testid="pd-price">17,00</span>`;

test('cena iného odtieňa sa neuloží: 48,90 € pri pôvodnej 32,80 € a „Ušetríte 48 %“', () => {
  assert.deepEqual(zlavaPodlaStranky(48.9, { orig: 32.8, pct: 48 }), { orig: null, pct: null });
});
test('percento bez pôvodnej ceny alebo nesediace s cenou nie je zľava', () => {
  assert.equal(zlavaPodlaStranky(17, { orig: null, pct: 48 }).pct, null);
  assert.equal(zlavaPodlaStranky(30, { orig: 32.8, pct: 48 }).pct, null);
});
test('sediaca zľava prejde, percento sa berie zo stránky', () => {
  assert.deepEqual(zlavaPodlaStranky(17, { orig: 32.8, pct: 48 }), { orig: 32.8, pct: 48 });
  assert.deepEqual(zlavaPodlaStranky(6.7, { orig: 20, pct: 66 }), { orig: 20, pct: 66 });
  assert.deepEqual(zlavaPodlaStranky(5, { orig: 10 }), { orig: 10, pct: 50 });
});
test('pôvodná cena sa prečíta aj s textom nápovedy medzi cenou a percentom', () => {
  assert.deepEqual(zlavaZoZdrojov(S_NAPOVEDOU, { orig: null, pct: 48 }), { orig: 32.8, pct: 48 });
  assert.deepEqual(zlavaZoZdrojov('<p></p>', { orig: 10, pct: 50 }), { orig: 10, pct: 50 });
});

test('odtieň už spracovaného produktu sa preskočí, iný produkt nie', () => {
  const b = '/pur/make-up/';
  const s = new Map([[b, new Set([`${b}p-1/`, `${b}p-2/`])]]);
  assert.equal(zakladProduktu(`https://www.notino.sk${b}p-1/`), b);
  assert.equal(jeSpracovanyOdtien(`${b}p-2/`, s), true);
  assert.equal(jeSpracovanyOdtien(b, s), true);
  assert.equal(jeSpracovanyOdtien(`${b}p-9/`, s), false);
  assert.equal(jeSpracovanyOdtien('/elgon/farba/p-1/', s), false);
});
