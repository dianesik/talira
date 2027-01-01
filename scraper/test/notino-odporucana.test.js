// Notino „O X % výhodnejšie“: ukladá sa, ale označené ako zľava oproti odporúčanej cene (Diana 31. 12. 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { odporucanaZHtmlNotino } from '../src/adapters/notino.js';
import { zlavaProduktu, lenZnacka, parseArgs } from '../src/notino-scraper.js';
import { ZNACKY } from '../src/config.notino.js';
import { parseNotinoDetail, vyhodnotNevidenu } from '../src/recheck.js';
import { vyhodnotPreWeb } from '../src/po-behu.js';
import { jeOdporucanaCena } from '../src/upozornenia-mail.js';

// výrez skutočnej stránky Olaplex N°4C, 31. 12. 2026
const stranka = (veta = 'O 52 % výhodnejšie', typ = 'Recommended') => `
  <div data-testid="originalPriceDiscountWrapper"><span data-testid="originalPriceWrapper"><span content="34,00">34,00</span><span>€</span></span><span>${veta}</span></div>
  <span data-testid="pd-price">16,10</span>
  <script>{"price":{"__typename":"Price","value":81.9},"originalPrice":{"__typename":"OriginalPrice","value":96,"currency":"EUR","tax":23,"type":"HistoricalMax"},
  "price":{"__typename":"Price","value":16.1},"originalPrice":{"__typename":"OriginalPrice","value":34,"currency":"EUR","tax":23,"type":"${typ}"}}</script>`;

test('odporúčaná cena sa prečíta a produkt sa označí', () => {
  assert.deepEqual(odporucanaZHtmlNotino(stranka()), { pct: 52, povodna: 34 });
  assert.deepEqual(zlavaProduktu(16.1, stranka()), { orig: 34, pct: 52, odporucana: true });
  assert.equal(odporucanaZHtmlNotino(stranka(undefined, 'Converted')).pct, 52);
});
test('najvyššia cena za dva roky ani neznámy typ sa neuzná', () => {
  assert.equal(zlavaProduktu(16.1, stranka(undefined, 'HistoricalMax')).pct, null);
  assert.equal(odporucanaZHtmlNotino(stranka(undefined, 'Ine')).pct, null);
});
test('skutočná zľava ostáva neoznačená, cena inej veľkosti neprejde', () => {
  assert.deepEqual(zlavaProduktu(16.1, stranka('Ušetríte 52%')), { orig: 34, pct: 52, odporucana: false });
  assert.equal(zlavaProduktu(27, stranka()).pct, null);
});

test('nevidená zľava: označená ostáva, neoznačená sa archivuje, skutočná stratí označenie', () => {
  const teraz = parseNotinoDetail(stranka(), '/olaplex/x/');
  assert.deepEqual(vyhodnotNevidenu({ akcia_typ: 'odporucana' }, teraz),
    { akcia: 'nechaj', patch: { nova_cena: 16.1, zlavnene_percento: 52, povodna_cena: 34 } });
  assert.equal(vyhodnotNevidenu({}, teraz).akcia, 'archivuj');
  const skutocna = parseNotinoDetail(stranka('Ušetríte 52%'), '/olaplex/x/');
  assert.equal(vyhodnotNevidenu({ akcia_typ: 'odporucana' }, skutocna).patch.akcia_typ, null);
});

test('označenie sa prenesie na zverejnenú zľavu a späť', () => {
  const sp = { nova_cena: 10, povodna_cena: 20 }, z = { ...sp, zlavnene_percento: 50, je_aktivna: true };
  const o = { akcia_typ: 'odporucana' };
  assert.deepEqual(vyhodnotPreWeb({ ...sp, ...o }, z), { akcia: 'obnov', patch: o });
  assert.deepEqual(vyhodnotPreWeb(sp, { ...z, ...o }), { akcia: 'obnov', patch: { akcia_typ: null } });
  assert.equal(vyhodnotPreWeb({ ...sp, akcia_typ: 'bonus' }, z).akcia, 'nic');
});

test('web aj e-mail napíšu „oproti odporúčanej cene“', () => {
  const window = {};
  vm.runInNewContext(readFileSync(new URL('../../web/ceny.js', import.meta.url), 'utf8'),
    { window, document: { createElement: () => ({}), head: { appendChild() {} } } });
  const z = { eshop: 'Notino', povodna_cena: 34, nova_cena: 16.1, zlavnene_percento: 52 };
  assert.match(window.TaliraCeny.popis({ ...z, akcia_typ: 'odporucana' }), /oproti odporúčanej cene/);
  assert.equal(window.TaliraCeny.uspora({ ...z, akcia_typ: 'odporucana' }), 0);
  assert.equal(window.TaliraCeny.popis(z), '');
  assert.equal(jeOdporucanaCena({ ...z, akcia_typ: 'odporucana' }), true);
});

test('značky: zoznam z nastavenia alebo z príkazu, len vlastné produkty', () => {
  assert.deepEqual(parseArgs(['--znacky', '--min-zlava', '40']).znacky, ZNACKY);
  assert.deepEqual(parseArgs(['--znacky', 'olaplex, Redken']).znacky, ['olaplex', 'redken']);
  assert.equal(parseArgs([]).znacky, null);
  assert.deepEqual(lenZnacka(['/olaplex/a/', '/panska-kozmetika/b/'], 'olaplex'), ['/olaplex/a/']);
  assert.deepEqual(lenZnacka(['/mac/a/', '/mac-cosmetics/b/', '/macadamia/c/'], 'mac'), ['/mac/a/', '/mac-cosmetics/b/']);
});
