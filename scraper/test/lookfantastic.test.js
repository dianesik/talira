import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cena, extrahujVypis, citajDetail, spracujProdukt, stavDetailu } from '../src/adapters/lookfantastic.js';
import { roztried, toRow } from '../src/lekaren-beh.js';
import { vyhodnotZmenu } from '../src/recheck.js';

const ukazka = n => readFileSync(new URL(`./ukazky/lookfantastic-${n}.html`, import.meta.url), 'utf8');
const KARTA = { url: 'https://eu.lookfantastic.com/p/dirtea/15366752/', nazov: 'DIRTEA', znacka: 'Dirtea', cesta: ['Health and Beauty', 'Vitamins'], obrazok_url: 'https://static.thcdn.com/x.jpg' };

test('cena: čiarka sú tisíce, bodka desatiny', () => {
  assert.equal(cena('32.20€'), 32.2);
  assert.equal(cena(' 1,030.40€ per L'), 1030.4);
  assert.equal(cena('SAVE 20%'), null);
});

test('výpis: názov, značka, ceny a ďalšia strana', () => {
  const v = extrahujVypis(ukazka('vypis'), 1);
  assert.equal(v.karty.length, 3);
  assert.equal(v.dalsia, true);
  assert.equal(extrahujVypis(ukazka('vypis'), 2).dalsia, false);
  const k = v.karty[0];
  assert.equal(k.url, 'https://eu.lookfantastic.com/p/medik8-moisture-minis/17949197/');
  assert.equal(k.znacka, 'Medik8');
  assert.deepEqual(k.cesta, ['Health and Beauty', 'Skin Care']);
  assert.deepEqual([k.nova, k.povodna], [25.76, 32.2]);
  // produkt bez zľavy: cena je, pôvodná nie
  assert.ok(v.karty[2].nova > 0);
  assert.equal(v.karty[2].povodna, null);
  assert.equal(extrahujVypis('<html>404</html>'), null);
});

test('detail s variantmi: platí cena a dostupnosť zobrazeného variantu, nie ostatných', () => {
  const html = ukazka('varianty');   // zobrazený 19,55 €, ostatné tri za plných 39,10 €
  const d = citajDetail(html);
  assert.deepEqual([d.nova, d.povodna, d.dostupny, d.znacka], [19.55, 39.1, true, 'Dirtea']);
  const vypredany = html.replace(/("sku":"15366752"[^}]*?schema\.org\/)InStock/g, '$1OutOfStock');
  assert.notEqual(vypredany, html);
  assert.equal(citajDetail(vypredany).dostupny, false);
});

test('uloží sa ako zľava oproti odporúčanej cene, na kategorizáciu', () => {
  const p = spracujProdukt(KARTA, ukazka('varianty'));
  assert.equal(roztried(p), 'ulozit');
  const r = toRow(p, 'Lookfantastic');
  assert.equal(r.akcia_typ, 'odporucana');
  assert.equal(r.zlavnene_percento, 50);
  assert.equal(r.platna_do, null);
  assert.equal(r.potrebuje_kategoriu, true);
  assert.match(r.popis, /^Vitamins: /);
});

test('vypredaný sa neuloží, nečitateľná stránka = null', () => {
  assert.equal(roztried(spracujProdukt(KARTA, ukazka('vypredane'))), 'vypredané');
  assert.equal(spracujProdukt(KARTA, '<html></html>'), null);
});

test('recheck: zľava trvá, skončila, vypredané, nečitateľné', () => {
  const z = { nova_cena: 19.55, povodna_cena: 39.1 };
  const html = ukazka('varianty');
  assert.equal(vyhodnotZmenu(z, stavDetailu(html)).akcia, 'bez_zmeny');
  const koniec = html.replace(/<span[^>]*line-through[^>]*>.*?<\/span>/, '').replace('19.55€', '39.10€');
  assert.equal(vyhodnotZmenu(z, stavDetailu(koniec)).dovod, 'zlava_pod_minimum');
  assert.equal(vyhodnotZmenu(z, stavDetailu(ukazka('vypredane'))).akcia, 'stiahni');
  assert.equal(vyhodnotZmenu(z, stavDetailu('<html></html>')).akcia, 'neznamy');
});
