import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zlucStaging } from '../src/zluc-staging.js';

// Minimálna náhrada Supabase v pamäti: tabuľka scraper_produkty s select/eq/order/range/update/delete/in.
function falosnaDb(riadky) {
  const rows = riadky.map(r => ({ ...r }));
  const builder = (op, payload) => {
    const filtre = [];
    let od = 0, doIdx = Infinity;
    const b = {
      select() { return b; },
      order() { return b; },
      range(a, z) { od = a; doIdx = z; return b; },
      eq(k, v) { filtre.push(r => r[k] === v); return b; },
      in(k, vs) { filtre.push(r => vs.includes(r[k])); return b; },
      then(ok, ko) {
        const zhoda = rows.filter(r => filtre.every(f => f(r)));
        let res;
        if (op === 'select') res = { data: zhoda.slice(od, doIdx + 1).map(r => ({ ...r })), error: null };
        else if (op === 'update') { zhoda.forEach(r => Object.assign(r, payload)); res = { error: null }; }
        else { zhoda.forEach(r => rows.splice(rows.indexOf(r), 1)); res = { error: null }; }
        return Promise.resolve(res).then(ok, ko);
      },
    };
    return b;
  };
  return {
    rows,
    from: () => ({
      select: () => builder('select'),
      update: p => builder('update', p),
      delete: () => builder('delete'),
    }),
  };
}

const r = (id, produkt, nova, stara, extra = {}) => ({
  id, eshop: 'Vivantis', produkt, status: 'new', nova_cena: nova, povodna_cena: stara,
  zlavnene_percento: Math.round((1 - nova / stara) * 100),
  alza_url: `https://v/${id}`, odkaz_url: `https://v/${id}`, obrazok_url: `https://v/img${id}.jpg`,
  kategoria: 'Parfémy', varianty: null, ...extra,
});
const ticho = () => {};

test('zlucStaging: veľkosti parfumu sa zlúčia do jedného riadku, ostatné ostanú', async () => {
  const db = falosnaDb([
    r(1, 'Chanel Coco Mademoiselle (100 ml)', 120, 170),
    r(2, 'Chanel Coco Mademoiselle (50 ml)', 90, 130),
    r(3, 'Dior Sauvage EDT 100 ml', 80, 120),
    { ...r(4, 'Chanel Coco Mademoiselle (200 ml)', 150, 220), status: 'approved' },   // schválené sa nedotýka
  ]);
  const res = await zlucStaging({ supabase: db, log: ticho });
  assert.equal(res.zlucenych, 1);
  assert.equal(db.rows.length, 3);
  const host = db.rows.find(x => x.id === 1);          // najmenšia URL
  assert.equal(host.produkt, 'Chanel Coco Mademoiselle');
  assert.deepEqual(host.varianty.map(v => v.nazov), ['50 ml', '100 ml']);
  assert.equal(host.nova_cena, 90);
  assert.ok(!db.rows.some(x => x.id === 2));
  assert.ok(db.rows.some(x => x.id === 3 && !x.varianty));
});

test('zlucStaging: dry-run nič nemení', async () => {
  const db = falosnaDb([r(1, 'Chanel Coco Mademoiselle (100 ml)', 120, 170), r(2, 'Chanel Coco Mademoiselle (50 ml)', 90, 130)]);
  const res = await zlucStaging({ supabase: db, dryRun: true, log: ticho });
  assert.equal(res.zlucenych, 1);
  assert.equal(db.rows.length, 2);
  assert.equal(db.rows[0].varianty, null);
});

test('zlucStaging: znovu vložený variant sa pripojí k už zlúčenému produktu', async () => {
  const db = falosnaDb([r(1, 'Chanel Coco Mademoiselle (100 ml)', 120, 170), r(2, 'Chanel Coco Mademoiselle (50 ml)', 90, 130)]);
  await zlucStaging({ supabase: db, log: ticho });
  // ďalší scrape: znovu vloží 50 ml (už je medzi variantmi) a nový 200 ml
  db.rows.push(r(5, 'Chanel Coco Mademoiselle (50 ml)', 90, 130, { alza_url: 'https://v/2', odkaz_url: 'https://v/2' }));
  db.rows.push(r(6, 'Chanel Coco Mademoiselle (200 ml)', 150, 220), r(7, 'Chanel Coco Mademoiselle (30 ml)', 70, 100));
  await zlucStaging({ supabase: db, log: ticho });
  assert.equal(db.rows.length, 1);
  assert.deepEqual(db.rows[0].varianty.map(v => v.nazov).sort(), ['100 ml', '200 ml', '30 ml', '50 ml'].sort());
});

test('zlucStaging: vône Lenor v Teta-štýle sa zlúčia aj cez čakáreň', async () => {
  const db = falosnaDb([
    r(1, 'Lenor vonné perličky do prania Floral Bouquet 195 g', 4.19, 6.99, { eshop: 'Alza', kategoria: 'Drogéria' }),
    r(2, 'Lenor vonné perličky do prania Cotton Fresh 195 g', 4.19, 6.99, { eshop: 'Alza', kategoria: 'Drogéria' }),
  ]);
  await zlucStaging({ supabase: db, log: ticho });
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].produkt, 'Lenor vonné perličky do prania 195 g');
});
