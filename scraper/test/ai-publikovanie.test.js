// Poistky pre samostatné zverejňovanie (22. 12. 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { platnostSkoncila, skontrolujProdukt } from '../src/review-auto.js';
import { dovodNepublikovania, vyhodnotKontrolu } from '../src/publikuj-auto.js';
import { nechcene, nazovPokazeny, rozneDruhy } from '../src/kontrola-kvality.js';
import { kategorizujStaging } from '../src/kategorizuj-staging.js';

const ok = { produkt: 'X - krém', odkaz_url: 'https://x.sk/a', nova_cena: 5, povodna_cena: 10, zlavnene_percento: 50, kategoria: 'Pleť', podkategoria: 'Pleťové krémy' };

test('skončená zľava sa neschváli ani nezverejní', () => {
  const r = { ...ok, platna_do: '2020-01-01' };
  assert.equal(skontrolujProdukt(r).dovod, 'platnost_skoncila');
  assert.equal(dovodNepublikovania(r), 'platnost_skoncila');
  assert.equal(platnostSkoncila({ platna_do: '2026-12-22' }, new Date(2026, 11, 22, 23)), false);
});

test('erotický sortiment a podozrivá zľava sa nezverejnia', () => {
  assert.equal(nechcene('ZOLO - 360 masturbátor'), 'erotický sortiment');
  assert.equal(dovodNepublikovania({ ...ok, produkt: 'OhMiBod - vibrátor' }), 'nechceny_sortiment');
  assert.equal(dovodNepublikovania({ ...ok, zlavnene_percento: 95 }), 'zlava_nad_maximum');
  assert.equal(dovodNepublikovania(ok), null);
});

test('o návrhu kategórie rozhodne AI, nič neostane na potvrdenie', async () => {
  const riadky = [
    { id: 1, produkt: 'A', kategoria: 'Pleť', podkategoria: 'Pleťové krémy', potrebuje_kategoriu: true },
    { id: 2, produkt: 'B', kategoria: 'Jedlo', podkategoria: 'Sladkosti a snacky', potrebuje_kategoriu: true },
  ];
  const zapisy = [];
  const supabase = {
    from: t => t === 'scraper_produkty'
      ? {
        select: () => ({ eq: () => ({ order: () => ({ range: async () => ({ data: riadky }) }) }) }),
        update: p => ({ eq: async (_, id) => { zapisy.push([id, p]); return {}; } }),
      }
      : { select: () => ({ order: async () => ({ data: [] }) }) },
  };
  const klasifikuj = async () => [
    { i: 0, kategoria: 'pleť', podkategoria: 'pleťové krémy' },
    { i: 1, kategoria: 'pleť', podkategoria: 'opaľovanie' },
  ];
  await kategorizujStaging({ supabase, klasifikuj, log: () => {} });
  assert.deepEqual(zapisy.map(z => [z[0], z[1].potrebuje_kategoriu]), [[1, false], [2, false]]);
  assert.equal(zapisy[1][1].podkategoria, 'Opaľovanie');
});

test('rôzne druhy tovaru sa nespájajú', () => {
  assert.equal(nazovPokazeny('Wad - na vlasy'), true);
  assert.equal(rozneDruhy([{ nazov: 'lak na nechty' }, { nazov: 'matný tekutý rúž' }]), true);
  assert.equal(rozneDruhy([{ nazov: 'Cotton Fresh' }, { nazov: 'Floral' }]), false);
});

test('iný názor AI nesie opravu na potvrdenie druhým kolom', () => {
  const taxonomia = { jedlo: new Set(['nápoje']), pleť: new Set(['opaľovanie']) };
  const v = vyhodnotKontrolu({ kategoria: 'Jedlo', podkategoria: 'Nápoje' }, { verdikt: 'oprav', kategoria: 'pleť', podkategoria: 'opaľovanie' }, taxonomia);
  assert.equal(v.akcia, 'nejasne');
  assert.equal(v.oprava.podkategoria, 'Opaľovanie');
});
