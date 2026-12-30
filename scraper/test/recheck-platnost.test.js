import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novaPlatnost, nacitajKonce, recheck } from '../src/recheck.js';

const TERAZ = Date.parse('2026-12-30T10:00:00Z');
const z = o => ({ odkaz_url: 'u', platna_do: '2027-01-06', ...o });

test('platnosť: koniec uvedený e-shopom má prednosť, aj keď je skorší', () => {
  assert.equal(novaPlatnost(z(), new Map([['u', '2026-12-31']]), TERAZ), '2026-12-31');
  assert.equal(novaPlatnost(z({ platna_do: '2026-12-31' }), new Map([['u', '2026-12-31']]), TERAZ), null);
  // skončenú zľavu recheck nepredlžuje ani nepresúva do minulosti
  assert.equal(novaPlatnost(z({ platna_do: '2026-12-31' }), new Map([['u', '2026-12-29']]), TERAZ), null);
});

test('platnosť: bez dátumu z e-shopu sa predĺži ako doteraz', () => {
  assert.equal(novaPlatnost(z(), new Map(), TERAZ), null);
  assert.equal(novaPlatnost(z({ platna_do: '2027-01-01' }), new Map(), TERAZ), '2027-01-06');
  assert.equal(novaPlatnost(z({ platna_do: null }), new Map(), TERAZ), '2027-01-06');
  assert.equal(novaPlatnost(z({ platna_do: '2027-01-01', kupon_kod: 'X' }), new Map(), TERAZ), null);
  assert.equal(novaPlatnost(z({ platna_do: '2027-01-01' }), null, TERAZ), null); // Skener sa nedal prečítať
});

// Náhrada Supabase: `skener` = riadky alebo chyba, zápisy do zlavy sa zbierajú do `zapisy`
function falosna({ skener = [], chyba = null, zlavy = [], zapisy = [] }) {
  return { from: tabulka => {
    const q = { op: 'select', patch: null, id: null };
    const vysledok = () => {
      if (q.op === 'update' && tabulka === 'zlavy') zapisy.push({ id: q.id, ...q.patch });
      if (q.op !== 'select') return { error: null };
      return tabulka === 'zlavy' ? { data: zlavy } : { data: chyba ? null : skener, error: chyba };
    };
    const b = new Proxy({}, { get: (_, k) => {
      if (k === 'then') return (ok, zle) => Promise.resolve(vysledok()).then(ok, zle);
      return (...a) => {
        if (k === 'update' || k === 'insert') { q.op = k; q.patch = a[0]; }
        if (k === 'eq' && a[0] === 'id') q.id = a[1];
        return b;
      };
    } });
    return b;
  } };
}

test('konce zo Skenera: vymyslené staré dátumy a e-shopy bez dátumu sa neberú', async () => {
  const skener = [
    { odkaz_url: 'a', platna_do: '2027-01-10', created_at: '2026-12-01T00:00:00Z' },
    { odkaz_url: 'b', platna_do: '2027-01-31', created_at: '2026-12-20T00:00:00Z' },
    { odkaz_url: 'c', platna_do: null, created_at: '2026-12-20T00:00:00Z' },
  ];
  const riadky = skener.map(r => ({ odkaz_url: r.odkaz_url }));
  const zisti = (eshop, o = {}) => nacitajKonce(falosna({ skener, ...o }), eshop, riadky, () => {});
  assert.deepEqual([...(await zisti('Pilulka'))], [['b', '2027-01-31']]);
  assert.equal((await zisti('Teta Drogéria')).get('a'), '2027-01-10');
  assert.equal((await zisti('A3 Sport')).size, 0);   // 3-dňová poistka nie je dátum z e-shopu
  assert.equal(await zisti('Teta Drogéria', { chyba: { message: 'x' } }), null);
});

test('recheck: Teta dostane na web skutočný koniec zľavy', async () => {
  const za = d => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  const zlavy = [{ id: 1, odkaz_url: 'a', produkt: 'Jar', nova_cena: 5, povodna_cena: 10, zlavnene_percento: 50, platna_do: za(6) }];
  const zapisy = [];
  const supabase = falosna({ zlavy, zapisy, skener: [{ odkaz_url: 'a', platna_do: za(1), created_at: '2026-12-20' }] });
  await recheck({ supabase, eshop: 'Teta Drogéria', log: () => {}, kontrolor: async () => new Map([[1, { dostupne: true, cena: 5 }]]) });
  assert.deepEqual(zapisy, [{ id: 1, platna_do: za(1) }]);
});
