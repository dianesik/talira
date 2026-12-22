// Výsledok behu pre Denník scraperov.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zhrnutieRechecku } from '../src/dennik.js';

test('súhrn kontroly cien', () => {
  const r = ['RECHECK SÚHRN (Alza): skontrolovaných 253, stiahnutých 51, aktualizovaných 1, obnovených 0, bez zmeny 201, neznámych 0', 'iné'];
  assert.deepEqual(zhrnutieRechecku(r), ['» Alza: overených 253, stiahnutých 51, zmenená cena 1']);
});
