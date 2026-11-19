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
