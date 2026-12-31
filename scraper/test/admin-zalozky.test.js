// Záložky v Nastaveniach adminu: každé tlačidlo musí mať panel a byť v zozname prepínača.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../web/admin.html', import.meta.url), 'utf8');

test('každá záložka nastavení sa dá otvoriť', () => {
  const tlacidla = [...html.matchAll(/data-tab="([\w-]+)"[^>]*onclick="prepniNasTab\('([\w-]+)'\)/g)];
  const zoznam = html.match(/function prepniNasTab\(tab\)[\s\S]*?\[([^\]]+)\]\.forEach/)[1].match(/[\w-]+/g);
  assert.ok(tlacidla.length >= 8, String(tlacidla.length));
  for (const [, tab, ciel] of tlacidla) {
    assert.equal(tab, ciel);
    assert.ok(html.includes(`id="nas-tab-${tab}"`), `chýba panel ${tab}`);
    assert.ok(zoznam.includes(tab), `prepínač nepozná ${tab}`);
  }
});
