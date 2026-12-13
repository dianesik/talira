import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  opravNazov, nazovPokazeny, podozriveVarianty, nechcene, skontrolujZaznam, duplikaty, kontrolaKvality,
} from '../src/kontrola-kvality.js';

const akcie = [{ id: 5, eshop: 'Alza', nazov_akcie: 'ALZADNI', zlava_text: '-50% s kódom ALZADNI50', platna_do: '2026-12-23', je_aktivna: true }];
const zaznam = (extra = {}) => ({
  id: 1, eshop: 'Alza', produkt: 'DASIQUE Tint 3,5 g', status: 'approved', created_at: '2026-12-05T10:00:00',
  nova_cena: 6, povodna_cena: 10, cena_po_kupone: 6, kupon_kod: 'ALZADNI40', platna_do: '2027-01-04',
  obrazok_url: 'https://x/a.jpg', kategoria: 'Líčenie', podkategoria: 'Rúže a lesky', varianty: null, ...extra,
});

test('zvyšky v názve sa orežú, useknuté názvy sa spoznajú', () => {
  assert.equal(opravNazov('AlzaGuard Suitcase, veľ. S –'), 'AlzaGuard Suitcase, veľ. S');
  assert.equal(opravNazov('Silver Cat (Ag 925/1000, )'), 'Silver Cat (Ag 925/1000)');
  assert.equal(opravNazov('3mk Silky Matt Privacy pre'), '3mk Silky Matt Privacy');
  for (const n of ['DC – – figúrka', 'Michael Kors - (Ag 925/1000)', 'Arma 3 Creator DLC: - PC Digital']) assert.equal(nazovPokazeny(n), true, n);
  for (const n of ['DC – Black Adam – figúrka', 'Silver Cat (Ag 925/1000)', 'Arma 3 – PC Digital']) assert.equal(nazovPokazeny(n), false, n);
});

test('rôzne ceny variantov sú podozrivé len mimo veľkostí', () => {
  assert.equal(podozriveVarianty([{ nazov: 'Okarun', nova: 19 }, { nazov: 'Momo', nova: 40 }]), true);
  assert.equal(podozriveVarianty([{ nazov: '50 ml', nova: 19 }, { nazov: '100 ml', nova: 40 }]), false);
  assert.equal(podozriveVarianty([{ nazov: 'Nude', nova: 5 }, { nazov: 'Rose', nova: 5.5 }]), false);
});

test('nechcený sortiment', () => {
  assert.equal(nechcene('Bogaprotect Spot-On S, 3×'), 'produkt pre zvieratá');
  assert.equal(nechcene('California Farms olej, 3 000 mg CBD'), 'CBD produkt');
  assert.equal(nechcene('Volkswagen Textilné koberce Premium'), 'doplnok do auta');
  assert.equal(nechcene('Siguro Wok Pure Delight'), null);
});

test('platnosť sa skráti podľa akcie, drahšia cena a chýbajúci obrázok sa nahlásia', () => {
  const ok = skontrolujZaznam(zaznam(), { akcie });
  assert.deepEqual(ok.opravy, { platna_do: '2026-12-23', eshop_akcia_id: 5 });
  assert.deepEqual(ok.problemy, []);
  const zle = skontrolujZaznam(zaznam({ cena_po_kupone: 7, obrazok_url: null, kategoria: null }), { akcie });
  assert.equal(zle.problemy.length, 3);
});

test('druhý rovnaký záznam je duplikát', () => {
  assert.deepEqual([...duplikaty([zaznam(), zaznam({ id: 2, created_at: '2026-12-05T11:00:00' }), zaznam({ id: 3, cena_po_kupone: 5 })])], [2]);
});

test('beh: sporný nový záznam sa vráti medzi nové, starší schválený sa nemení; e-mail len pri behu', async () => {
  const rows = [
    zaznam({ id: 1, produkt: 'DC – – figúrka', platna_do: '2026-12-23' }),
    zaznam({ id: 2, status: 'new', produkt: 'Kufor, veľ. S –', platna_do: '2026-12-23' }),
  ];
  const zmeny = [];
  const dotaz = data => { const b = { select: () => b, eq: (k, v) => { if (k === 'status') data = data.filter(r => r.status === v); return b; }, order: () => b, range: () => b, gte: () => b,
    then: (ok, ko) => Promise.resolve({ data, error: null }).then(ok, ko) }; return b; };
  const supabase = { from: t => ({
    select: () => dotaz(t === 'scraper_produkty' ? rows : t === 'eshop_akcie' ? akcie : []),
    update: patch => ({ eq: async (_, id) => { zmeny.push([id, patch]); return { error: null }; } }),
  }) };
  const maily = [];
  const v = await kontrolaKvality({ supabase, od: '2026-12-05T00:00:00', pouzitAi: false, zapisSpravu: true, log: () => {},
    posli: async m => { maily.push(m); return { dovod: 'test' }; } });
  assert.equal(v.vratene, 1);
  assert.deepEqual(zmeny.sort((a, b) => a[0] - b[0]), [[1, { status: 'new', stitky: ['pokazený alebo neúplný názov'] }], [2, { produkt: 'Kufor, veľ. S' }]]);
  assert.equal(maily.length, 1);
});
