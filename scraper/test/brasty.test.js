import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cenaZTextu, extrahujVypis, extrahujDetail, poSlovensky, spracujProdukt, zaradenie, zlavaPerc } from '../src/adapters/brasty.js';
import { ohranicParfum } from '../src/parfum-cena.js';
import { parseProduktJsonLd } from '../src/recheck.js';
import { JOBY, vyhodnotKrok } from '../src/nocny-beh.js';
import { HLAVNE, ZNAME_PODKATEGORIE } from '../src/taxonomia.js';

const ukazka = n => readFileSync(new URL(`./ukazky/${n}`, import.meta.url), 'utf8');
const VYPIS = ukazka('brasty-vypis.html');
const DETAIL = ukazka('brasty-detail.html');
const VYPREDANE = ukazka('brasty-detail-vypredane.html');

test('výpis: počet, strany, ceny a obrázok', () => {
  const v = extrahujVypis(VYPIS);
  assert.deepEqual([v.produkty.length, v.strany, v.celkom], [3, 40, 1190]);
  const p = v.produkty[0];
  assert.deepEqual([p.id, p.nova, p.povodna], ['2035610', 9.17, 17.45]);
  assert.equal(p.cesta, '/khadlaj-haneen-rosegold-parfemovany-olej-pre-zeny-20-ml');
  assert.match(p.obrazok_url, /^https:\/\/cdn\.brastygroup\.eu\/images\/w350\//);
  assert.equal(extrahujVypis('<html>údržba</html>'), null);
});

test('zľava sa uzná len voči najnižšej cene za 30 dní', () => {
  const bez = extrahujVypis(VYPIS.replaceAll(/Najnižšia cena, za ktorú[^<]*/g, 'Odporúčaná cena výrobcu'));
  assert.ok(bez.produkty.every(p => p.nova > 0 && p.povodna === null));
  const d = extrahujDetail(DETAIL.replace(/Najnižšia cena, za ktorú[^<]*/, 'Bežná cena'));
  assert.deepEqual([d.nova, d.povodna], [9.17, null]);
});

test('detail + karta → produkt', () => {
  const p = spracujProdukt(extrahujVypis(VYPIS).produkty[0], extrahujDetail(DETAIL));
  assert.equal(p.produkt, 'Khadlaj - Haneen Rosegold Parfumovaný olej pre ženy 20 ml');
  assert.deepEqual([p.znacka, p.ean, p.nova_cena, p.povodna_cena, p.zlavnene_percento, p.dostupny],
    ['Khadlaj', '6291107957801', 9.17, 17.45, 47, true]);
  assert.deepEqual([p.kategoria, p.podkategoria], ['Parfémy', 'Dámske']);
  assert.match(p.popis, /EAN 6291107957801/);
  assert.ok(ohranicParfum(p).riadok);                                       // 9,17 € za 20 ml
  assert.ok(ohranicParfum({ ...p, nova_cena: 20 }).dovod);                  // 1 €/ml → neuloží sa
});

test('vypredaný a nečitateľný produkt', () => {
  assert.equal(extrahujDetail(VYPREDANE).dostupny, false);
  assert.deepEqual(parseProduktJsonLd(VYPREDANE).dostupne, false);          // recheck
  assert.deepEqual([parseProduktJsonLd(DETAIL).dostupne, parseProduktJsonLd(DETAIL).cena], [true, 9.17]);
  assert.equal(extrahujDetail('<html></html>'), null);
  assert.equal(spracujProdukt({ cesta: '/x' }, null), null);
});

test('ceny a percentá', () => {
  assert.equal(cenaZTextu(' 1 234,50 € '), 1234.5);
  assert.equal(cenaZTextu('27,00\u00a0€'), 27);
  assert.equal(cenaZTextu('zadarmo'), null);
  assert.equal(zlavaPerc(60.3, 100), 39);     // 39,7 % nie je 40 %
  assert.equal(zlavaPerc(60, 100), 40);
  assert.equal(zlavaPerc(10, null), 0);
});

test('zaradenie: len z taxonómie, veľké začiatočné písmeno', () => {
  assert.equal(poSlovensky('čistý parfém unisex 80 ml'), 'parfum unisex 80 ml');
  assert.deepEqual(zaradenie('parfémovaná voda pre mužov 60 ml'), { kategoria: 'Parfémy', podkategoria: 'Pánske', typ_parfumu: 'EDP' });
  assert.deepEqual(zaradenie('toaletná voda unisex 50 ml'), { kategoria: 'Parfémy', podkategoria: 'Unisex', typ_parfumu: 'EDT' });
  assert.equal(zaradenie('čistý parfém pre ženy 60 ml').typ_parfumu, 'EDP');
  assert.equal(zaradenie('telový sprej pre ženy 236 ml').kategoria, 'Telo');
  assert.equal(zaradenie('darčeková sada pre ženy').kategoria, null);
  assert.equal(zaradenie('lesk na pery 5 ml').kategoria, null);
  for (const d of ['parfémovaná voda pre ženy', 'toaletná voda pre mužov', 'kolínska voda unisex', 'telový sprej pre ženy']) {
    const { kategoria, podkategoria } = zaradenie(d);
    const [kluc, nazov] = HLAVNE.find(([k]) => k === kategoria.toLowerCase());
    assert.equal(kategoria, nazov);
    assert.ok(ZNAME_PODKATEGORIE[kluc].includes(podkategoria.toLowerCase()), d);
  }
});

test('nočný beh: úloha brasty pozná prázdny výpis', () => {
  const { nula } = JOBY.brasty.kroky[0];
  assert.equal(vyhodnotKrok({ kod: 0, riadky: ['  Spracovaných 0, od 40 %: 0, na overenie: 0'], nula }).length, 1);
  assert.deepEqual(vyhodnotKrok({ kod: 0, riadky: ['  Spracovaných 1190, od 40 %: 160, na overenie: 160'], nula }), []);
});
