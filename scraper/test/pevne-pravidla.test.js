import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pevnePravidlo, jePevne } from '../src/pevne-pravidla.js';

const pravidla = [
  { kategoria: 'Zábava', podkategoria: 'videohry', keywords: ['PS5', '-puzdro'], poradie: 3 },
  { kategoria: 'Domácnosť', podkategoria: 'dekorácie', keywords: ['Florencino'], poradie: 1 },
  { kategoria: 'Technika', podkategoria: 'mobily', keywords: ['xiaomi'], poradie: 10 },
];

test('pevné sú len pravidlá s poradím 1–9', () => {
  assert.deepEqual(pravidla.map(jePevne), [true, true, false]);
  assert.equal(pevnePravidlo('Xiaomi vysávač', pravidla), null);
});

test('celé slovo bez diakritiky a veľkosti písmen, s výnimkou', () => {
  assert.equal(pevnePravidlo('Elden Ring - PS5', pravidla).podkategoria, 'videohry');
  assert.equal(pevnePravidlo('FLORENCINO Mulled Wine', pravidla).podkategoria, 'dekorácie');
  assert.equal(pevnePravidlo('Púzdro na PS5 ovládač', pravidla), null);
  assert.equal(pevnePravidlo('Model XPS500', pravidla), null);
});
