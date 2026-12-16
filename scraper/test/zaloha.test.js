import { test } from 'node:test';
import assert from 'node:assert/strict';
import { naZmazanie, TABULKY } from '../src/zaloha.js';

test('záloha: nechá posledných 8, cudzie súbory nemaže', () => {
  const s = Array.from({ length: 10 }, (_, i) => `zaloha-2026-12-${String(i + 1).padStart(2, '0')}_0600.json.gz`).concat(['poznamky.txt']);
  assert.deepEqual(naZmazanie(s, 8), ['zaloha-2026-12-02_0600.json.gz', 'zaloha-2026-12-01_0600.json.gz']);
  assert.deepEqual(naZmazanie(s.slice(0, 3), 8), []);
});

test('záloha: bez údajov používateľov', () => {
  for (const t of ['profiles', 'wishlist', 'shopping_list', 'spatna_vazba', 'admin_users', 'user_brands']) assert.ok(!TABULKY.includes(t), t);
  assert.ok(TABULKY.includes('zlavy'));
});
