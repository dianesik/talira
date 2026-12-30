import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jeOverenieRobota, kartyZoStranky, parsujDetail, zlucKusyDoVariantov } from '../src/nay-bazar-scraper.js';

test('overenie prehliadača (HTTP 200 bez obsahu) sa nepovažuje za prázdny výpis', () => {
  assert.equal(jeOverenieRobota('<script>window["bobcmn"] = "10111/TSPD/300000008"</script>'), true);
  assert.equal(jeOverenieRobota('<div class="item-price" data-product-price="179"></div><script src="/TSPD/x"></script>'), false);
  assert.equal(jeOverenieRobota('<html><body>Nič sa nenašlo</body></html>'), false);
});

// Štruktúra a ceny podľa nay.sk z 30. 12. 2026
test('karta z výpisu: bežná cena a bazárová cena „od“', () => {
  const [k] = kartyZoStranky(`<article><a href="/sluchadla-sennheiser-rs-120-w-700171-cierna"><img src="https://image.nay.sk/foto/1.jpg"></a>
    <h3>Slúchadlá Sennheiser RS 120 W</h3><div class="item-price" data-product-price="129.9"></div>
    <div class="price-box-sale-variant variant-bazar" aria-label="Cena bazárového produktu od 48,90&nbsp;€">Bazár od <strong>48,90&nbsp;€</strong></div></article>`);
  assert.equal(k.nova_cena_noveho, 129.9);
  assert.equal(k.bazar_cena, 48.9);
  assert.equal(k.url, 'https://www.nay.sk/sluchadla-sennheiser-rs-120-w-700171-cierna');
});
test('detail: kusy so stavom, cenou a bežnou cenou, rovnaké sa spoja', () => {
  const kus = (stav, cena, href) => `<div class="product-box__sale js-product-box-sale" data-gtm-data-product='${JSON.stringify({ item_labels: stav, price: cena })}'>
    <a href="${href}">x</a> - 62 % 129,90 € Cena s DPH: ${cena} €</div>`;
  const d = parsujDetail(kus('Zánovné', 49.9, '/bazar/b') + kus('S kozmetickou chybou', 48.9, '/bazar/a') + kus('S kozmetickou chybou', 48.9, '/bazar/a'));
  assert.equal(d.bezna_cena, 129.9);
  assert.deepEqual(zlucKusyDoVariantov(d.kusy).map(v => [v.stav, v.cena, v.pocet]), [['S kozmetickou chybou', 48.9, 2], ['Zánovné', 49.9, 1]]);
});
