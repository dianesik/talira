import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsujTermin, jeAkciaAlzaDni, zaistiAkciu, synchronizujProdukty } from '../src/alzadni-akcia.js';

const ticho = () => {};

test('parsujTermin: „Termín konania od 26. 11. do 23. 12. 2026" (aj s nezalomiteľnými medzerami)', () => {
  assert.deepEqual(parsujTermin('Termín konania od 26. 11. do 23. 12. 2026. Kompletné podmienky kampane nájdete tu.'),
    { platna_od: '2026-11-26', platna_do: '2026-12-23' });
  assert.deepEqual(parsujTermin('Termín konania od 26. 11. do 23. 12. 2026'),
    { platna_od: '2026-11-26', platna_do: '2026-12-23' });
});

test('parsujTermin: rok pri začiatku, prechod cez Nový rok, nezmysly a chýbajúci text', () => {
  assert.deepEqual(parsujTermin('Termín konania od 26. 11. 2026 do 23. 12. 2026'), { platna_od: '2026-11-26', platna_do: '2026-12-23' });
  assert.deepEqual(parsujTermin('Termín konania od 20. 12. do 5. 1. 2027'), { platna_od: '2026-12-20', platna_do: '2027-01-05' });
  assert.equal(parsujTermin('Termín konania od 31. 2. do 23. 12. 2026'), null);
  assert.equal(parsujTermin('Termín konania od 30. 12. 2026 do 23. 12. 2026'), null);
  assert.equal(parsujTermin('Zľavy až 30 %'), null);
  assert.equal(parsujTermin(null), null);
});

test('jeAkciaAlzaDni: Alza dni áno, AlzaPlus+ dni a Black Friday nie, iný e-shop nie', () => {
  assert.equal(jeAkciaAlzaDni({ eshop: 'Alza', nazov_akcie: 'ALZADNI', odkaz_url: 'https://www.alza.sk/alza-dni/e39.htm' }), true);
  assert.equal(jeAkciaAlzaDni({ eshop: 'Alza', nazov_akcie: 'Alza dni', odkaz_url: null }), true);
  assert.equal(jeAkciaAlzaDni({ eshop: 'Alza', nazov_akcie: 'AlzaPlus+ dni', odkaz_url: 'https://www.alza.sk/' }), false);
  assert.equal(jeAkciaAlzaDni({ eshop: 'Alza', nazov_akcie: 'Black Friday', odkaz_url: 'https://www.alza.sk/black-friday' }), false);
  assert.equal(jeAkciaAlzaDni({ eshop: 'Vivantis', nazov_akcie: 'Alza dni', odkaz_url: '' }), false);
});

// Minimálna náhrada Supabase: eshop_akcie s riadkami, zapisuje do poľa `zapisy`.
function falosnaDb(akcie) {
  const zapisy = [];
  const db = {
    zapisy,
    from(t) {
      const q = { t, f: [], op: 'select' };
      const b = {
        select(c) { if (q.op === 'select' || q.op === 'insert') q.cols = c; return b; },
        eq(k, v) { q.f.push(r => r[k] === v); q.eq = { ...(q.eq || {}), [k]: v }; return b; },
        in(k, v) { q.in = { k, v }; return b; },
        update(p) { q.op = 'update'; q.p = p; return b; },
        insert(p) { q.op = 'insert'; q.p = p; return b; },
        then(ok, ko) {
          let res;
          if (q.op === 'select') res = { data: akcie.filter(r => q.f.every(f => f(r))), error: null };
          else if (q.op === 'insert') { const r = { id: 99, ...q.p }; akcie.push(r); zapisy.push(['insert', t, q.p]); res = { data: [r], error: null }; }
          else { zapisy.push(['update', t, q.p, q.eq, q.in]); res = { error: null }; }
          return Promise.resolve(res).then(ok, ko);
        },
      };
      return b;
    },
  };
  return db;
}

test('zaistiAkciu: existujúcej akcii Alza dni zmení dátumy podľa termínu, AlzaPlus+ nechá', async () => {
  const db = falosnaDb([
    { id: 4, eshop: 'Alza', nazov_akcie: 'AlzaPlus+ dni', odkaz_url: 'https://www.alza.sk/', je_aktivna: false, platna_od: null, platna_do: null },
    { id: 5, eshop: 'Alza', nazov_akcie: 'ALZADNI', odkaz_url: 'https://www.alza.sk/alza-dni/e39.htm', je_aktivna: true, platna_od: '2026-12-01', platna_do: '2026-12-23' },
  ]);
  const a = await zaistiAkciu({ supabase: db, termin: { platna_od: '2026-11-26', platna_do: '2026-12-23' }, log: ticho });
  assert.deepEqual(a, { id: 5, platna_od: '2026-11-26', platna_do: '2026-12-23' });
  assert.equal(db.zapisy.length, 1);
  assert.deepEqual(db.zapisy[0].slice(0, 3), ['update', 'eshop_akcie', { je_aktivna: true, platna_od: '2026-11-26', platna_do: '2026-12-23' }]);
  assert.deepEqual(db.zapisy[0][3], { id: 5 });
});

test('zaistiAkciu: ak akcia chýba, vytvorí ju s dátumami z termínu; bez zmeny nič nezapisuje', async () => {
  const db = falosnaDb([]);
  const a = await zaistiAkciu({ supabase: db, termin: { platna_od: '2026-11-26', platna_do: '2026-12-23' }, log: ticho });
  assert.equal(a.id, 99);
  assert.equal(db.zapisy[0][0], 'insert');
  assert.equal(db.zapisy[0][2].nazov_akcie, 'Alza dni');
  assert.equal(db.zapisy[0][2].platna_do, '2026-12-23');
  const pocet = db.zapisy.length;
  await zaistiAkciu({ supabase: db, termin: { platna_od: '2026-11-26', platna_do: '2026-12-23' }, log: ticho });
  // druhý beh: akcia už existuje s rovnakými dátumami, ale je_aktivna chýba → jedna úprava (je_aktivna), nie nové vloženie
  assert.ok(db.zapisy.slice(pocet).every(z => z[0] === 'update'));
});

test('zaistiAkciu: bez termínu dátumy existujúcej akcie nemení', async () => {
  const db = falosnaDb([{ id: 5, eshop: 'Alza', nazov_akcie: 'ALZADNI', odkaz_url: 'https://www.alza.sk/alza-dni/e39.htm', je_aktivna: true, platna_od: '2026-11-26', platna_do: '2026-12-23' }]);
  const a = await zaistiAkciu({ supabase: db, termin: null, log: ticho });
  assert.deepEqual(a, { id: 5, platna_od: '2026-11-26', platna_do: '2026-12-23' });
  assert.equal(db.zapisy.length, 0);
});

test('synchronizujProdukty: scraper_produkty aj zlavy dostanú eshop_akcia_id a platna_do len pre Alza s kupónom', async () => {
  const db = falosnaDb([]);
  await synchronizujProdukty({ supabase: db, akcia: { id: 5, platna_do: '2026-12-23' }, kupony: ['ALZADNI50'], log: ticho });
  assert.deepEqual(db.zapisy.map(z => z[1]), ['scraper_produkty', 'zlavy']);
  for (const z of db.zapisy) {
    assert.deepEqual(z[2], { eshop_akcia_id: 5, platna_do: '2026-12-23' });
    assert.deepEqual(z[3], { eshop: 'Alza' });
    assert.deepEqual(z[4], { k: 'kupon_kod', v: ['ALZADNI50'] });
  }
});
