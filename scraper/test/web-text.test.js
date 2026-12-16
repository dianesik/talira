// Hľadanie a čistenie názvov na webe (ceny.js) a rovnaké pravidlá v scraperi (odtiene.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { cistyNazovProduktu } from '../src/odtiene.js';

const okno = {};
vm.runInNewContext(readFileSync(new URL('../../web/ceny.js', import.meta.url), 'utf8'), {
  window: okno,
  document: { createElement: () => ({}), head: { appendChild() {} } },
});
const { zhoda, cistyNazov } = okno.TaliraText;

test('hladanie ignoruje diakritiku a velkost pismen', () => {
  assert.ok(zhoda('sampon', 'Schauma šampón na vlasy'));
  assert.ok(zhoda('ŠAMPÓN', 'Schauma sampon'));
  assert.ok(zhoda('parfem', 'Cool Water', 'parfémy'));
});

test('hladanie: vsetky slova, v lubovolnom poradi, aj z roznych poli', () => {
  assert.ok(zhoda('vlasy schauma', 'Schauma šampón', 'vlasy'));
  assert.ok(!zhoda('schauma televizor', 'Schauma šampón', 'vlasy'));
  assert.ok(!zhoda('dior', 'Schauma šampón', undefined, null));
});

const pripady = [
  ['VICTORIA CRUZ (Ag 925/1000, )', 'VICTORIA CRUZ (Ag 925/1000)'],
  ['JSB Bijoux (Ag 925/1000, ) 2,62 g', 'JSB Bijoux (Ag 925/1000) 2,62 g'],
  ['AlzaGuard Business Traveler Suitcase, veľ. S –', 'AlzaGuard Business Traveler Suitcase, veľ. S'],
  ['LIMO BAR TWIN –', 'LIMO BAR TWIN'],
  // správne názvy ostávajú bez zmeny
  ['AlzaGuard Case na Samsung Galaxy S25+', 'AlzaGuard Case na Samsung Galaxy S25+'],
  ['Nivea micelárna voda 400 ml', 'Nivea micelárna voda 400 ml'],
  ['Dior - Sauvage EDT (100 ml)', 'Dior - Sauvage EDT (100 ml)'],
];

test('cistenie nazvov: web aj scraper rovnako', () => {
  for (const [vstup, vystup] of pripady) {
    assert.equal(cistyNazov(vstup), vystup);
    assert.equal(cistyNazovProduktu(vstup), vystup);
  }
});
