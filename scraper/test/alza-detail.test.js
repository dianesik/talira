import test from 'node:test';
import assert from 'node:assert/strict';
import { vyhodnotDetailAlza } from '../src/adapters/alza.js';

test('nedostupny produkt sa vyradi', () => {
  assert.equal(vyhodnotDetailAlza({ nova_cena: 79.9 }, { dostupne: false, cena: 79.9 }).akcia, 'vyrad');
});
test('cena z detailu opravi cenu karty (SteelSeries 9.99 -> 25.99)', () => {
  const v = vyhodnotDetailAlza({ nova_cena: 9.99 }, { dostupne: true, cena: 25.99 });
  assert.deepEqual(v, { akcia: 'oprav', nova_cena: 25.99 });
});
test('kupon: cena sa neopravuje', () => {
  assert.equal(vyhodnotDetailAlza({ nova_cena: 9.99, kupon_kod: 'X' }, { dostupne: true, cena: 25.99 }).akcia, 'ponechaj');
});
test('necitatelny detail = ponechaj', () => {
  assert.equal(vyhodnotDetailAlza({ nova_cena: 5 }, { dostupne: null, cena: null }).akcia, 'ponechaj');
  assert.equal(vyhodnotDetailAlza({ nova_cena: 5 }, null).akcia, 'ponechaj');
});
