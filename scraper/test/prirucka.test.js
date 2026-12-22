// Príručka pre AI musí popisovať každú podkategóriu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { poznamkyPreAi } from '../src/kategorizuj-staging.js';
import { ZNAME_PODKATEGORIE } from '../src/taxonomia.js';

test('každá podkategória je v príručke', () => {
  const text = poznamkyPreAi().join(' ').toLowerCase();
  const chyba = Object.values(ZNAME_PODKATEGORIE).flat().filter(p => !text.includes(p));
  assert.deepEqual(chyba, []);
});
