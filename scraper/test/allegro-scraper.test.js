// Allegro.sk scraper - testy cistych funkcii (bez prehliadaca/DB).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { zlavaPodlaStranky, parsePriceEur, parseDiscountPct, zberUrls, detailData, AllegroBlok, PAUZA } from '../src/allegro-scraper.js';

test('parsePriceEur: cienna s euronou sa spravne parsuje', () => {
  assert.equal(parsePriceEur('12,99 €'), 12.99);
  assert.equal(parsePriceEur('1 299 €'), 1299);
  assert.equal(parsePriceEur('1.299,00 €'), 1299);
  assert.equal(parsePriceEur('5 €'), 5);
  assert.equal(parsePriceEur('bez ceny'), null);
  assert.equal(parsePriceEur(''), null);
});

test('parseDiscountPct: percento zlavy sa parsuje', () => {
  assert.equal(parseDiscountPct('-40 %'), 40);
  assert.equal(parseDiscountPct('40%'), 40);
  assert.equal(parseDiscountPct('zľava 45%'), 45);
  assert.equal(parseDiscountPct('žiadne percento'), null);
  assert.equal(parseDiscountPct(''), null);
});

test('zlavaPodlaStranky: iba pokial je pvodna vacsia ako aktualna', () => {
  assert.deepEqual(zlavaPodlaStranky(10, { orig: 20 }), { orig: 20, pct: 50 });
  assert.deepEqual(zlavaPodlaStranky(10, { orig: 10 }), { orig: null, pct: null });
  assert.deepEqual(zlavaPodlaStranky(10, { orig: 5 }), { orig: null, pct: null });
  assert.deepEqual(zlavaPodlaStranky(10, { orig: null }), { orig: null, pct: null });
});

test('zlavaPodlaStranky: sediace percento sa berie zo stranky, nesediacie sa zahodi', () => {
  // 17 / 32.8 = 48.2 %, rozdiel od 48 % je 0.2 <= 3 -> sedi
  assert.deepEqual(zlavaPodlaStranky(17, { orig: 32.8, pct: 48 }), { orig: 32.8, pct: 48 });
  // 30 / 32.8 = 8.5 %, rozdiel od 48 % je 39.5 > 3 -> zahodi sa
  assert.deepEqual(zlavaPodlaStranky(30, { orig: 32.8, pct: 48 }), { orig: null, pct: null });
  assert.deepEqual(zlavaPodlaStranky(6.7, { orig: 20, pct: 66 }), { orig: 20, pct: 66 });
});

// Umele stranky namiesto Allegra: ziadna poziadavka nejde na internet.
test('stranky Allegra: vypis, detail, vypredane a odmietnutie', async (t) => {
  Object.assign(PAUZA, { min: 0, max: 0 });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const ld = (cena, stav = 'InStock') => `<script type="application/ld+json">${JSON.stringify({
    '@type': 'Product', name: 'Robot', brand: { name: 'Tefal' }, image: ['https://a.allegroimg.com/1.jpg'],
    offers: { price: cena, priceCurrency: 'EUR', availability: 'https://schema.org/' + stav },
  })}</script>`;
  const STRANKY = {
    '/obchod/x/ponuky': '<article><a href="/ponuka/robot-11">a</a><a href="/kategoria/hracky-5">b</a></article>',
    '/obchod/x/ponuky?p=2': '<article><a href="/ponuka/robot-12?ref=1">a</a></article>',
    '/obchod/x/ponuky?p=3': '<article></article>',
    '/ponuka/zlava-1': ld('1299.00') + '<h1>Robot</h1><p>Doprava 2,99 €</p><div><b>1 299,00 €</b> <s>2 598,00 €</s> -50 %</div>',
    '/ponuka/cudzia-2': ld('10.00') + '<h1>Robot</h1><section><b>10,00 €</b></section><aside><div><b>15,00 €</b><s>50,00 €</s></div></aside>',
    '/ponuka/vypredane-3': ld('10.00', 'OutOfStock') + '<h1>Robot</h1>',
    '/ponuka/bezceny-4': '<h1>Robot</h1><p>Doprava 2,99 €</p>',
  };
  const page = await browser.newPage();
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    const body = STRANKY[u.pathname + u.search];
    if (u.pathname === '/ponuka/blok-9') return route.fulfill({ status: 403, body: 'x' });
    return route.fulfill({ status: body ? 200 : 404, contentType: 'text/html; charset=utf-8', body: body || '' });
  });

  assert.deepEqual(await zberUrls(page, '/obchod/x/ponuky', 99), ['/ponuka/robot-11', '/ponuka/robot-12']);
  assert.deepEqual(await detailData(page, '/ponuka/zlava-1'), {
    url: '/ponuka/zlava-1', price: 1299, orig: 2598, pct: 50, brand: 'Tefal', name: 'Robot', img: 'https://a.allegroimg.com/1.jpg',
  });
  const cudzia = await detailData(page, '/ponuka/cudzia-2');
  assert.equal(cudzia.price, 10);
  assert.equal(cudzia.pct, null, 'preciarknuta cena ineho produktu sa neberie');
  assert.deepEqual(await detailData(page, '/ponuka/vypredane-3'), { nedostupne: true });
  assert.deepEqual(await detailData(page, '/ponuka/bezceny-4'), { err: 'žiadna cena' });
  await assert.rejects(detailData(page, '/ponuka/blok-9'), AllegroBlok);
});
