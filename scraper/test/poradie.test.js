// Poradie „Odporúčané“ na webe (web/poradie.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const okno = {};
vm.runInNewContext(readFileSync(new URL('../../web/poradie.js', import.meta.url), 'utf8'), { window: okno });
const { zorad, body } = okno.TaliraPoradie;

const N = { den: '2026-12-28' };
let id = 0;
const z = (x = {}) => ({ id: ++id, eshop: 'A', _kat: 'šport', znacka: 'X' + id, zlavnene_percento: 50, povodna_cena: 100, nova_cena: 50, created_at: '2026-12-01', obrazok_url: 'x.jpg', ...x });
const najdlhsiRad = (pole, k) => { let m = 0, n = 0, p; for (const o of pole) { n = o[k] === p ? n + 1 : 1; p = o[k]; m = Math.max(m, n); } return m; };

test('nic sa nestrati, nezdvoji a vstup sa nezmeni', () => {
  const v = Array.from({ length: 1200 }, (_, i) => z({ _kat: 'k' + i % 7 }));
  const kopia = v.map(x => x.id);
  const r = zorad(v, N);
  assert.equal(r.length, 1200);
  assert.equal(new Set(r.map(x => x.id)).size, 1200);
  assert.deepEqual(v.map(x => x.id), kopia);
  assert.equal(zorad([], N).length, 0);
});

test('v ten isty den rovnake poradie, na druhy den trochu ine', () => {
  const v = Array.from({ length: 100 }, () => z());
  const ids = den => zorad(v, { den }).map(x => x.id).join();
  assert.equal(ids('2026-12-28'), ids('2026-12-28'));
  assert.notEqual(ids('2026-12-28'), ids('2026-12-29'));
});

test('vacsia zlava, uspora, cerstvost a znama znacka maju viac bodov', () => {
  const zaklad = z({ id: 1 });
  const b = (zmena, n = {}) => body({ ...zaklad, ...zmena }, { ...N, ...n });
  assert.ok(b({ zlavnene_percento: 70 }) > b({}));
  assert.ok(b({ povodna_cena: 400, nova_cena: 200 }) > b({}));
  assert.ok(b({ created_at: '2026-12-27' }) > b({}));
  assert.ok(b({}, { znamaZnacka: () => true }) > b({}));
  assert.ok(Number.isFinite(b({ created_at: null, povodna_cena: null, zlavnene_percento: null })));
});

test('zlava z odporucanej ceny nema body za percenta ani eura', () => {
  const n = { ...N, odporucana: () => true };
  const x = z();
  assert.equal(body({ ...x, zlavnene_percento: 83, povodna_cena: 5000 }, n), body(x, n));
  assert.ok(body(x, n) < body(x, N));
});

test('neista uspora (varianty) nedostane body za vysoku povodnu cenu', () => {
  const n = { ...N, istaUspora: () => false };
  const x = z();
  assert.equal(body({ ...x, povodna_cena: 5000 }, n), body(x, n));
});

test('najviac 2 za sebou z kategorie a e-shopu, aj ked prevlada sport', () => {
  const v = [...Array.from({ length: 74 }, () => z({ zlavnene_percento: 70 })),
    ...Array.from({ length: 40 }, (_, i) => z({ eshop: 'B' + i % 3, _kat: 'k' + i % 4, zlavnene_percento: 40 }))];
  const prve = zorad(v, N).slice(0, 48);
  assert.ok(najdlhsiRad(prve, '_kat') <= 2);
  assert.ok(najdlhsiRad(prve, 'eshop') <= 2);
});

test('bez obrazka az na koniec', () => {
  const bez = z({ obrazok_url: ' ', zlavnene_percento: 90, eshop: 'B', _kat: 'iné' });
  assert.equal(zorad([bez, ...Array.from({ length: 10 }, () => z())], N).at(-1).id, bez.id);
});
