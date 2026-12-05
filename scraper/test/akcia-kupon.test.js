import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zaistiAkciuKupon } from '../src/akcia-kupon.js';
import { efektivnaZlavaVivantis } from '../src/adapters/vivantis.js';

function falosnaDb(akcie) {
  const zapisy = [];
  return {
    zapisy,
    from() {
      const q = { op: 'select', f: [] };
      const b = {
        select() { return b; },
        eq(k, v) { q.f.push(r => r[k] === v); q.eq = { ...(q.eq || {}), [k]: v }; return b; },
        update(p) { q.op = 'update'; q.p = p; return b; },
        insert(p) { q.op = 'insert'; q.p = p; return b; },
        then(ok, ko) {
          let res;
          if (q.op === 'select') res = { data: akcie.filter(r => q.f.every(f => f(r))), error: null };
          else if (q.op === 'insert') { const r = { id: 50, ...q.p }; akcie.push(r); zapisy.push(['insert', q.p]); res = { data: [r], error: null }; }
          else { zapisy.push(['update', q.p, q.eq]); res = { error: null }; }
          return Promise.resolve(res).then(ok, ko);
        },
      };
      return b;
    },
  };
}
const ticho = () => {};

test('zaistiAkciuKupon: nájde existujúcu akciu 10VIVA, nezmenenú nechá a Black Friday ignoruje', async () => {
  const db = falosnaDb([
    { id: 12, eshop: 'Vivantis', nazov_akcie: 'Black Friday', zlava_text: 'Kupón BLACKFRIDAY', je_aktivna: true },
    { id: 13, eshop: 'Vivantis', nazov_akcie: 'Kupón 10VIVA', zlava_text: 'Kupón 10VIVA', odkaz_url: 'https://www.vivantis.sk/zlava-na-heslo/', je_aktivna: true, platna_do: null },
  ]);
  const a = await zaistiAkciuKupon({ supabase: db, eshop: 'Vivantis', kupon: '10VIVA', odkazUrl: 'https://www.vivantis.sk/zlava-na-heslo/', log: ticho });
  assert.equal(a.id, 13);
  assert.equal(db.zapisy.length, 0);
});

test('zaistiAkciuKupon: opraví odkaz a vytvorí akciu, ak chýba', async () => {
  const db = falosnaDb([{ id: 13, eshop: 'Vivantis', nazov_akcie: 'Kupón 10VIVA', zlava_text: 'Kupón 10VIVA', odkaz_url: 'https://www.vivantis.sk/', je_aktivna: true }]);
  await zaistiAkciuKupon({ supabase: db, eshop: 'Vivantis', kupon: '10VIVA', odkazUrl: 'https://www.vivantis.sk/zlava-na-heslo/', log: ticho });
  assert.deepEqual(db.zapisy[0].slice(0, 2), ['update', { odkaz_url: 'https://www.vivantis.sk/zlava-na-heslo/' }]);
  const prazdna = falosnaDb([]);
  const n = await zaistiAkciuKupon({ supabase: prazdna, eshop: 'Vivantis', kupon: '10VIVA', log: ticho });
  assert.equal(n.id, 50);
  assert.equal(prazdna.zapisy[0][1].nazov_akcie, 'Kupón 10VIVA');
});

test('efektivnaZlavaVivantis: kód 10VIVA môže dotiahnuť produkt nad minimum', () => {
  // RRP 100, cena 62 (38 %), po kupóne 55,80 (44 %)
  assert.equal(efektivnaZlavaVivantis({ povodna_cena: 100, nova_cena: 62, zlavnene_percento: 38, cena_po_kupone: 55.8 }), 44);
  assert.equal(efektivnaZlavaVivantis({ povodna_cena: 100, nova_cena: 62, zlavnene_percento: 38, cena_po_kupone: null }), 38);
});
