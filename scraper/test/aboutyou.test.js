import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cena, zlava, kategoriaZUrl, extrahujKarty } from '../src/adapters/aboutyou.js';

const karta = ({ id = 1, nova = '30,00 €', povodna = '100,00 €', min30 = '60,00 €', velkosti = 'Dostupné veľkosti: S, M' } = {}) => `
<li data-testid="productTileTracker-${id}"><a data-testid="link" href="/p/puma/tricko-${id}?x=1"><img data-testid="productImageView" src="https://cdn.aboutstatic.com/file/a?quality=75&amp;height=480"/></a>
<p data-testid="brandName">PUMA</p><p data-testid="productName">Tričko</p>
<div data-testid="priceBox"><span data-testid="finalPrice"><span>${nova}</span></span></div>
<span data-testid="SizesContainer">${velkosti}</span>
${povodna ? `<div data-testid="originalPrice"><span>Pôvodne: ${povodna}</span></div>` : ''}
${min30 ? `<div data-testid="lowestProductPrice30D"><span>Posledná najnižšia cena:</span><span>${min30}</span><span> -50%</span></div>` : ''}</li>`;

test('ceny a percentá nadol', () => {
  assert.equal(cena('1 139,00 €'), 1139);
  assert.equal(cena('1.139,50 €'), 1139.5);
  assert.equal(cena('bez ceny'), null);
  assert.equal(zlava(60.3, 100), 39);
  assert.equal(zlava(60, 100), 40);
  assert.equal(zlava(110, 100), 0);
});

test('karta: zľava voči 30-dňovej aj pôvodnej cene, obrázok, veľkosti', () => {
  const [p] = extrahujKarty(karta());
  assert.equal(p.url, 'https://www.aboutyou.sk/p/puma/tricko-1');
  assert.equal(p.obrazok, 'https://cdn.aboutstatic.com/file/a?quality=75&height=480');
  assert.deepEqual([p.cena, p.povodna, p.min30, p.zlava30, p.zlavaPovodna], [30, 100, 60, 50, 70]);
  assert.deepEqual(p.velkosti, ['S', 'M']);
  assert.equal(p.od, false);
});

test('karta: „od“, chýbajúca 30-dňová cena, zdraženie, bez ceny', () => {
  const [a, b, c, ...zvysok] = extrahujKarty(
    karta({ id: 1, nova: 'od 30,00 €', min30: null }) + karta({ id: 2, nova: '43,60 €', povodna: '139,00 €', min30: '41,70 €', velkosti: 'Dostupné v mnohých veľkostiach' })
    + karta({ id: 3, min30: '200,00 €' }) + karta({ id: 4, nova: '' }));
  assert.deepEqual([a.od, a.zlava30, a.zlavaPovodna], [true, 0, 70]);
  assert.deepEqual([b.zlava30, b.zlavaPovodna, b.velkosti.length], [0, 68, 0]);
  assert.equal(c.zlava30, 70);
  assert.equal(zvysok.length, 0);
});

test('kategória z adresy výpisu', () => {
  assert.deepEqual(kategoriaZUrl('https://www.aboutyou.sk/c/muzi/vypredaj/bundy/zimne-bundy-101315?brand=puma-182'), { pohlavie: 'muži', druh: 'bundy / zimne bundy' });
  assert.deepEqual(kategoriaZUrl('https://www.aboutyou.sk/c/zeny/vypredaj-32543'), { pohlavie: 'ženy', druh: null });
});
