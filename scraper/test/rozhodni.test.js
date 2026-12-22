// Rozhodca: nič neostáva na ručnú prácu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rozhodniZvysok } from '../src/rozhodni.js';

test('dočasné sa odstráni, nechcené zamietne, zvyšok sa zverejní', async () => {
  const r = (id, produkt, extra = {}) => ({ id, produkt, eshop: 'X', status: 'new', odkaz_url: 'https://x.sk/' + id, nova_cena: 5, povodna_cena: 10, zlavnene_percento: 50, ...extra });
  const rows = [r(1, 'A - šampón'), r(2, 'B - pod prahom', { zlavnene_percento: 10, nova_cena: 9 }), r(3, 'C - vibrátor')];
  const supabase = { from: t => ({
    select: () => { const q = { in: () => q, eq: () => q, order: () => q, range: async () => ({ data: t === 'scraper_produkty' ? rows : [] }), then: ok => ok({ data: [], error: null }) }; return q; },
  }) };
  const ai = async davka => davka.map((_, i) => ({ i, predavat: true, kategoria: 'vlasy', podkategoria: 'šampóny' }));
  const v = await rozhodniZvysok({ supabase, ai, dryRun: true, log: () => {} });
  assert.deepEqual(v, { zverejnene: 1, zamietnute: 1, zmazane: 1, ostava: 0 });
});
