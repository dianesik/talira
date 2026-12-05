import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrahujProdukty, rozoberStitky, vyhodnotPonuku, jeDetsky, urlStrany, OBCHODY } from '../src/adapters/sportshop.js';
import { zmenaZaznamu, navratilce, obsadeneNazvy, vyberNove } from '../src/sportshop-scraper.js';

const karta = ({ nazov = 'adidas RETROPY F2 ', cena = '59,99', povodna = '90,99', stitok = 'DRUHÝ KUS -50%' } = {}) => `
<div class="wrapper-grid-view item product-item ease"
 data-productid="162641"
 data-productName="${nazov}"
 data-productCat="Tenisky"
 data-productCatBread="Produkty > Obuv > Tenisky"
 data-productbrand="adidas"
 data-productPrice="${cena}"
 data-productprevprice="${povodna}">
 <a href="https://www.a3sport.sk/tenisky/162641-adidas-retropy"><img data-original-img='/files/a.jpg.webp'></a>
 <div class="caption-product-list">
   <a href="#" class="item text-view dark-red sleva-50" title="${stitok}" rel="popover"><span>x</span></a>
 </div>
 <div class="logo-bounce-animation"></div>
</div>`;

test('karta produktu: ceny, odkaz, obrázok a štítok', () => {
  const [p] = extrahujProdukty(karta(), 'https://www.a3sport.sk');
  assert.equal(p.produkt, 'adidas RETROPY F2');
  assert.equal(p.cena, 59.99);
  assert.equal(p.povodna, 90.99);
  assert.equal(p.url, 'https://www.a3sport.sk/tenisky/162641-adidas-retropy');
  assert.equal(p.obrazok_url, 'https://www.a3sport.sk/files/a.jpg.webp');
  assert.deepEqual(p.stitky, ['DRUHÝ KUS -50%']);
});

test('druhý kus −50 % sa do ceny neráta, ostáva ako bonus', () => {
  const o = vyhodnotPonuku({ cena: 59.99, povodna: 90.99, stitky: ['DRUHÝ KUS -50%'] });
  assert.equal(o.konecna, 59.99);
  assert.equal(o.zlava, 34);
  assert.equal(o.kupon_kod, null);
  assert.match(o.bonus, /Druhý kus −50 %/);
});

test('percentuálny kupón sa ráta z ceny na stránke', () => {
  const plna = vyhodnotPonuku({ cena: 99.99, povodna: 99.99, stitky: ['-20% KÓD: MIKULAS'] });
  assert.equal(plna.konecna, 79.99);
  assert.equal(plna.zlava, 20);
  const zlavnena = vyhodnotPonuku({ cena: 50, povodna: 90, stitky: ['-10% KÓD: MIKULAS'] });
  assert.equal(zlavnena.konecna, 45);
  assert.equal(zlavnena.zlava, 50);
  assert.equal(zlavnena.kupon_kod, 'MIKULAS');
});

test('členská zľava je len bonus, neznámy štítok s percentami sa nahlási', () => {
  assert.equal(rozoberStitky(['-20% PRE ČLENOV']).kupon, null);
  assert.match(rozoberStitky(['-20% PRE ČLENOV']).bonus, /členov/);
  assert.deepEqual(rozoberStitky(['3 za cenu 2 -33%']).nezname, ['3 za cenu 2 -33%']);
  assert.deepEqual(rozoberStitky(['NOVÁ NIŽŠIA CENA']), { kupon: null, bonus: null, nezname: [] });
});

test('detské produkty sa vynechajú', () => {
  assert.equal(jeDetsky({ produkt: 'Nike Court Borough GS' }), true);
  assert.equal(jeDetsky({ produkt: 'adidas Tensaur Kids' }), true);
  assert.equal(jeDetsky({ produkt: 'Nike Air Max', catBread: 'Deti > Obuv' }), true);
  assert.equal(jeDetsky({ produkt: 'adidas Barreda', catBread: 'Produkty > Obuv > Tenisky' }), false);
});

test('adresa strán je listing pre dospelých', () => {
  assert.equal(urlStrany(OBCHODY.sportvision, 1), 'https://www.sportvision.sk/produkty/muzi+zeny+unisex/dospeli');
  assert.match(urlStrany(OBCHODY.a3sport, 3), /a3sport\.sk\/.+\/page-3$/);
});

test('vypnutá stará akcia sa vráti na ručné zverejnenie a neblokuje inú farbu', () => {
  const zlavy = [
    { odkaz_url: 'u1', produkt: 'Model A', je_aktivna: false },
    { odkaz_url: 'u2', produkt: 'Model B', je_aktivna: false },
  ];
  const skener = [
    { odkaz_url: 'u1', produkt: 'Model A', status: 'published' },
    { odkaz_url: 'u2', produkt: 'Model B', status: 'published' },
    { odkaz_url: 'u3', produkt: 'Model C', status: 'rejected' },
  ];
  const videne = new Map([['u1', { vyhovuje: true }]]);
  assert.deepEqual([...navratilce({ zlavy, skener, videne })], ['u1']);
  const obsadene = obsadeneNazvy({ zlavy, skener, videne });
  assert.equal(obsadene.has('model a'), true);
  assert.equal(obsadene.has('model b'), false);
  assert.equal(obsadene.has('model c'), true);
});

test('z farieb sa vyberie tá, ktorú má druhý obchod', () => {
  const v = (kod, konecna) => ({ o: { konecna, zlava: 50 }, p: { produkt: 'Model A', url: kod,
    obrazok_url: `/files/images/slike_proizvoda/media/AB/${kod}/images/${kod}.jpg` } });
  const farby = [v('AB-1', 40), v('AB-2', 45)];
  assert.equal(vyberNove(farby)[0].p.url, 'AB-1');
  assert.equal(vyberNove(farby, { kodyInde: new Set(['AB-2']) })[0].p.url, 'AB-2');
});

test('už uložený produkt pod prahom skončí, nad prahom sa predĺži', () => {
  const zaklad = { platnaDo: '2026-12-08', vcera: '2026-12-04' };
  assert.deepEqual(zmenaZaznamu({ ...zaklad, vyhovuje: false }), { platna_do: '2026-12-04' });
  const p = zmenaZaznamu({ ...zaklad, vyhovuje: true, ponuka: { povodna_cena: 90, zlava: 50, kupon_kod: null, bonus: null } });
  assert.equal(p.platna_do, '2026-12-08');
  assert.equal(p.kupon_kod, null);
  assert.equal(p.akcia_poznamka, null);
});
