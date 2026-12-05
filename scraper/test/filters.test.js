import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jeVyluceny, jeProduktPreZvierata } from '../src/filters.js';

test('potreby pre zvieratá sa vylúčia', () => {
  for (const n of [
    'Whiskas kapsičky pre mačky s hovädzím 4 x 85 g',
    'Pedigree granule pre psov 3 kg',
    'Brit Care krmivo pre šteňatá 3 kg',
    'Catsan stelivo pre mačky 10 l',
    'Pamlsky pre psov Dentastix 7 ks',
  ]) assert.equal(jeVyluceny({ produkt: n, kategoria: 'Drogéria' }), true, n);
});

test('bežná drogéria sa nevylúči', () => {
  for (const n of [
    'Lenor vonné perličky do prania Floral Bouquet 195 g',
    'Maybelline New York Superfluff gél na obočie 257 Medium Brown 5 ml',
    'Palmolive sprchový gél Aroma Sensations 250 ml',
    'Gillette Mach3 holiaci strojček 1 ks',
  ]) assert.equal(jeProduktPreZvierata(n), false, n);
});

test('jeVyluceny: digitálne hry a DLC sa vylučujú, herné príslušenstvo nie', () => {
  for (const n of ['Arma 3 Creator DLC – PC Digital', 'Assassins Creed Shadows – Xbox Series X', 'DayZ: Frostline - PC Digital', 'Nejaká hra – PS5']) {
    assert.equal(jeVyluceny({ produkt: n }), true, n);
  }
  for (const n of ['Logitech G502 myš pre PC', 'PlayStation 5 DualSense ovládač', 'Rosefield JSSHEG-J169, pozlátené']) {
    assert.equal(jeVyluceny({ produkt: n }), false, n);
  }
});

test('jeVyluceny: produkty pre zvieratá (Bogaprotect), detské školské batohy a stolárske zvierky sa vylučujú', () => {
  for (const n of ['Bogaprotect Spot-On M, 3× 2,2 ml', 'OXYBAG Školský batoh PREMIUM', 'BAAGL Školský batoh Skate Wednesday Nevermore',
    'OXYBAG Školská sada OXY 4 ks', 'CONNEX Zvierka stolárska 400 × 120 – 2K rukoväť, pozink']) {
    assert.equal(jeVyluceny({ produkt: n }), true, n);
  }
  for (const n of ['GymBeam BeastPink Batoh Bliss Black', 'AlzaGuard Traveler Suitcase', 'Kesper Univerzálny nôž']) {
    assert.equal(jeVyluceny({ produkt: n }), false, n);
  }
});
