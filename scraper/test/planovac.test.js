import { test } from 'node:test';
import assert from 'node:assert/strict';
import { naRade, poslednyTermin, denTyzdna } from '../src/planovac.js';
import { stavBehu } from '../src/nocny-beh.js';

// streda 16. 12. 2026, 10:00 miestneho času
const STREDA_10 = new Date(2026, 11, 16, 10, 0);
const plan = (o = {}) => ({ uloha: 'teta', zapnute: true, dni: [1, 2, 3, 4, 5, 6, 7], cas: '09:00:00', upravene: '2026-12-01T00:00:00Z', ...o });

test('denTyzdna: pondelok = 1, nedeľa = 7', () => {
  assert.equal(denTyzdna(new Date(2026, 11, 14)), 1);
  assert.equal(denTyzdna(new Date(2026, 11, 20)), 7);
});

test('poslednyTermin: dnešný čas, ktorý už bol; budúci nie', () => {
  assert.deepEqual(poslednyTermin(plan(), STREDA_10), new Date(2026, 11, 16, 9, 0));
  // 11:00 ešte nebolo → včerajšia 11:00 (do 12 h dobehnutia sa nezmestí: 23 h)
  assert.equal(poslednyTermin(plan({ cas: '11:00' }), STREDA_10), null);
  // včera 23:00 → pred 11 h, ešte sa dobehne
  assert.deepEqual(poslednyTermin(plan({ cas: '23:00' }), STREDA_10), new Date(2026, 11, 15, 23, 0));
});

test('poslednyTermin: len vybrané dni', () => {
  assert.equal(poslednyTermin(plan({ dni: [1] }), STREDA_10), null);
  assert.ok(poslednyTermin(plan({ dni: [3] }), STREDA_10));
});

test('naRade: spustí, keď od termínu ešte nebežala', () => {
  assert.deepEqual(naRade([plan()], [], STREDA_10), [{ uloha: 'teta', sposob: 'plan' }]);
  assert.deepEqual(naRade([plan()], [{ uloha: 'teta', zaciatok: new Date(2026, 11, 16, 9, 5).toISOString() }], STREDA_10), []);
  // beh z predošlého dňa sa nepočíta
  assert.equal(naRade([plan()], [{ uloha: 'teta', zaciatok: new Date(2026, 11, 15, 9, 5).toISOString() }], STREDA_10).length, 1);
});

test('naRade: vypnutá úloha nie, Spustiť teraz áno (aj vypnutá)', () => {
  assert.deepEqual(naRade([plan({ zapnute: false })], [], STREDA_10), []);
  assert.deepEqual(naRade([plan({ zapnute: false, spustit_teraz: true })], [], STREDA_10), [{ uloha: 'teta', sposob: 'rucne' }]);
});

test('naRade: zmena plánu po termíne čaká až na ďalší termín', () => {
  assert.deepEqual(naRade([plan({ upravene: new Date(2026, 11, 16, 9, 30).toISOString() })], [], STREDA_10), []);
});

test('stavBehu: ok / upozornenie / problém', () => {
  assert.deepEqual(stavBehu([]), { stav: 'ok', sprava: null });
  assert.equal(stavBehu(['upozornenie: git pull zlyhal']).stav, 'upozornenie');
  assert.equal(stavBehu(['upozornenie: x', 'proces skončil s chybou (kód 1)']).stav, 'problem');
});

test('nové úlohy: vypnuté, len lekárne zapnuté denne; existujúce sa nemenia', async () => {
  const { noveUlohy } = await import('../src/planovac.js');
  const { JOBY } = await import('../src/nocny-beh.js');
  const nove = noveUlohy(JOBY, [{ uloha: 'alza' }]);
  assert.ok(!nove.some(n => n.uloha === 'alza'));
  assert.deepEqual(nove.filter(n => n.zapnute).map(n => [n.uloha, n.cas]), [['viplekaren', '09:30'], ['medikament', '09:45'], ['benu', '10:00']]);
  assert.deepEqual(noveUlohy(JOBY, [{ uloha: 'viplekaren', zapnute: false }]).filter(n => n.zapnute).map(n => n.uloha), ['medikament', 'benu']);
});
