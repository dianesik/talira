import { test } from 'node:test';
import assert from 'node:assert/strict';

test('createStore: zlučovanie variantov sa zapne automaticky (a dá sa vypnúť)', async () => {
  process.env.SUPABASE_URL = 'http://localhost:1';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test';
  const { createStore } = await import('../src/store.js');
  const pred = process.listenerCount('beforeExit');
  createStore();
  assert.equal(process.listenerCount('beforeExit'), pred + 1);
  createStore({ zlucitNaKonci: false });
  assert.equal(process.listenerCount('beforeExit'), pred + 1);
  process.removeAllListeners('beforeExit');
});
