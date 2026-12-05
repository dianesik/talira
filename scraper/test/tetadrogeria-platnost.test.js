import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrahujPlatnostDoDetailu } from '../src/adapters/tetadrogeria.js';

test('extrahujPlatnostDoDetailu: bez dvojbodky, s dvojbodkou aj v značkách', () => {
  assert.equal(extrahujPlatnostDoDetailu('<div>Cena platí do 03.01.2027</div>'), '2027-01-03');
  assert.equal(extrahujPlatnostDoDetailu('<div>Cena platí do: 03.01.2027</div>'), '2027-01-03');
  assert.equal(extrahujPlatnostDoDetailu('<span>Cena platí do&nbsp;:</span> <b>6. 12. 2026</b>'), '2026-12-06');
  assert.equal(extrahujPlatnostDoDetailu('<p>Akcia platí do : 31.12.2026</p>'), '2026-12-31');
});

test('extrahujPlatnostDoDetailu: neplatný alebo chýbajúci dátum → null', () => {
  assert.equal(extrahujPlatnostDoDetailu('<div>Cena platí do 31.02.2026</div>'), null);
  assert.equal(extrahujPlatnostDoDetailu('<div>Dostupné online</div>'), null);
});
