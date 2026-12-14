import test from 'node:test';
import assert from 'node:assert/strict';
import { skontrolujProdukt } from '../src/review-auto.js';

const p = (o = {}) => ({ produkt: 'Britax - Römer Kidfix M i-Size', eshop: 'Alza', kategoria: 'Deti', podkategoria: 'Hračky', zlavnene_percento: 40, ...o });

test('schválenie: bez podkategórie alebo s neznámou ostane v Nové', () => {
  assert.equal(skontrolujProdukt(p({ podkategoria: null })).dovod, 'chyba_podkategoria');
  assert.equal(skontrolujProdukt(p({ podkategoria: 'Autosedačky' })).dovod, 'chyba_podkategoria');
});

test('schválenie: nepotvrdený návrh kategórie ostane v Nové', () => {
  assert.equal(skontrolujProdukt(p({ potrebuje_kategoriu: true })).dovod, 'kategoria_navrh');
});

test('schválenie: kompletný produkt prejde', () => {
  assert.equal(skontrolujProdukt(p()).akcia, 'approve');
});
