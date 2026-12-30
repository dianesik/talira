import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAUZA_MS, extrahujVypis, spracujProdukt } from '../src/adapters/medikament.js';
import { roztried } from '../src/lekaren-beh.js';
import { parseProduktJsonLd } from '../src/recheck.js';
import { JOBY, vyhodnotKrok } from '../src/nocny-beh.js';

const ukazka = n => readFileSync(new URL(`./ukazky/${n}`, import.meta.url), 'utf8');
const VYPIS = ukazka('medikament-vypis.html');
const DETAIL = ukazka('medikament-detail.html');
const karta = extrahujVypis(VYPIS).karty[0];

test('výpis: ceny, strany a počet', () => {
  const v = extrahujVypis(VYPIS);
  assert.deepEqual([v.karty.length, v.strany, v.celkom], [2, 16, 248]);
  assert.deepEqual([karta.nazov, karta.nova, karta.povodna], ['BIODERMA Photoderm SPF 30 sprej 200 ml', 13.93, 24.93]);
  assert.match(karta.url, /^https:\/\/www\.medikament\.sk\/p\/33864-/);
});

test('prázdny výpis nie je to isté ako zmenená stránka', () => {
  assert.deepEqual(extrahujVypis('<div wire:snapshot="{&quot;found&quot;:0}"></div>'), { karty: [], strany: 1, celkom: 0 });
  assert.equal(extrahujVypis('<html>Prístup zamietnutý</html>'), null);
});

test('detail → produkt', () => {
  const p = spracujProdukt(karta, DETAIL);
  assert.deepEqual([p.nova_cena, p.povodna_cena, p.zlavnene_percento, p.dostupny, p.exspiracia], [13.93, 24.93, 44, true, 'skrátená']);
  assert.deepEqual([p.kategoria, p.podkategoria, p.liek], ['Pleť', 'Opaľovanie', null]);
  assert.equal(roztried(p), 'ulozit');
  assert.equal(spracujProdukt(karta, '<html></html>'), null);
});

test('30-dňová cena vyššia než terajšia má prednosť pred pôvodnou', () => {
  const p = spracujProdukt(karta, DETAIL.replace('<strong>13,93 €</strong>', '<strong>18,00 €</strong>'));
  assert.deepEqual([p.povodna_cena, p.zlavnene_percento], [18, 22]);
  // za posledných 30 dní bol lacnejší než teraz, alebo údaj chýba → zľava sa neuzná
  assert.equal(spracujProdukt(karta, DETAIL.replace('<strong>13,93 €</strong>', '<strong>12,00 €</strong>')).povodna_cena, null);
  assert.equal(spracujProdukt(karta, DETAIL.replace('<strong>13,93 €</strong>', '')).povodna_cena, null);
});

test('liek bez označenia ide bokom', () => {
  const s = DETAIL.replaceAll('BIODERMA Photoderm SPF 30 sprej 200 ml', 'Ibalgin 400 mg tbl 24 ks');
  assert.equal(roztried(spracujProdukt(karta, s)), 'liek');
  assert.equal(spracujProdukt(karta, s).liek, 'nejasné');
});

test('pauza podľa robots.txt; nočný beh a recheck', () => {
  assert.equal(PAUZA_MS, 60_000);
  const { nula } = JOBY.medikament.kroky[0];
  assert.deepEqual(vyhodnotKrok({ kod: 0, riadky: ['CELKOVO ULOŽENÝCH: 0'], nula }), []);
  assert.deepEqual([parseProduktJsonLd(DETAIL).dostupne, parseProduktJsonLd(DETAIL).cena], [true, 13.93]);
});
