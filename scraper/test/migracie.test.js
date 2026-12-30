// Funkcia SECURITY DEFINER obchádza RLS a databáza ju predvolene dovolí spustiť každému.
// Každá preto musí mať REVOKE, alebo byť v zozname zámerne verejných.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const priecinok = new URL('../../supabase/migrations/', import.meta.url);
const sql = readdirSync(priecinok).filter(f => f.endsWith('.sql')).sort()
  .map(f => readFileSync(new URL(f, priecinok), 'utf8').replace(/--.*$/gm, '')).join('\n');

const ZAMERNE_VEREJNE = ['is_admin', 'get_public_settings', 'planovac_stav', 'odhlasit_upozornenia',
  'moja_uroven', 'zlavy_dna', 'zlavy_zadarmo', 'pocty_zliav', 'zlavy_z_wishlistu'];   // členstvo: bez účtu vidí len povolené

test('migrácie: funkcie SECURITY DEFINER nie sú spustiteľné zvonku', () => {
  const definer = new Set();
  for (const m of sql.matchAll(/create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(([\s\S]*?)\bas\s+\$/gi)) {
    if (/security\s+definer/i.test(m[2]) && !/returns\s+trigger/i.test(m[2])) definer.add(m[1]);
  }
  assert.ok(definer.has('zapis_cenu_riadok') && definer.has('is_admin'), 'rozbor migrácií nenašiel známe funkcie');
  for (const f of definer) {
    if (ZAMERNE_VEREJNE.includes(f)) continue;
    assert.match(sql, new RegExp('revoke\\s+all\\s+on\\s+function\\s+public\\.' + f + '\\s*\\([^)]*\\)\\s+from\\s+public,\\s*anon', 'i'), f + ' nemá REVOKE');
  }
});
