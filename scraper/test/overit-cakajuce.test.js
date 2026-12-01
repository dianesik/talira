import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overCakajuce } from '../src/overit-cakajuce.js';

function falosnaDb(rows) {
  const zapisy = [];
  const db = {
    zapisy,
    from() {
      const q = { op: 'select', f: [] };
      const b = {
        select() { return b; }, order() { return b; }, range() { return b; }, not() { return b; },
        eq(k, v) { q.f.push(r => r[k] === v); return b; },
        in(k, v) { q.in = v; return b; },
        update(p) { q.op = 'update'; q.p = p; return b; },
        then(ok, ko) {
          let res;
          if (q.op === 'select') res = { data: rows.filter(r => q.f.every(f => f(r))), error: null };
          else { zapisy.push({ patch: q.p, ids: q.in }); res = { error: null }; }
          return Promise.resolve(res).then(ok, ko);
        },
      };
      return b;
    },
  };
  return db;
}
const ticho = () => {};
const riadky = n => Array.from({ length: n }, (_, i) => ({ id: i + 1, eshop: 'Alza', status: 'approved', produkt: 'P' + (i + 1), odkaz_url: 'u' + (i + 1) }));

test('overCakajuce: nedostupné zamietne, dostupné a neznáme nechá', async () => {
  const db = falosnaDb(riadky(12));
  const kontrolor = async rows => new Map(rows.map(r => [r.id, r.id === 3 ? { dostupne: false } : r.id === 4 ? { dostupne: null } : { dostupne: true }]));
  const v = await overCakajuce({ supabase: db, log: ticho, kontrolor });
  assert.equal(v.spolu, 12);
  assert.deepEqual(v.nedostupne.map(r => r.id), [3]);
  assert.equal(v.neznamy, 1);
  assert.deepEqual(db.zapisy, [{ patch: { status: 'rejected' }, ids: [3] }]);
});

test('overCakajuce: dry-run nič nezapíše; poistka pri hromadnej nedostupnosti', async () => {
  const db = falosnaDb(riadky(12));
  await overCakajuce({ supabase: db, log: ticho, dryRun: true, kontrolor: async rows => new Map(rows.map(r => [r.id, { dostupne: r.id === 1 ? false : true }])) });
  assert.equal(db.zapisy.length, 0);
  const v = await overCakajuce({ supabase: db, log: ticho, kontrolor: async rows => new Map(rows.map(r => [r.id, { dostupne: false }])) });
  assert.ok(v.zastavene);
  assert.equal(db.zapisy.length, 0);
});
