import { test } from 'node:test';
import assert from 'node:assert/strict';
import { povolenaTaxonomia } from '../src/kategorizuj-staging.js';
import { efektivnaZlavaRiadku, dovodNepublikovania, vyhodnotKontrolu, zostavZlavaRow } from '../src/publikuj-auto.js';

const tax = povolenaTaxonomia([]);
const zaklad = { produkt: 'Pantene šampón 400 ml', odkaz_url: 'https://x/1', nova_cena: 3, povodna_cena: 6, zlavnene_percento: 50, kategoria: 'Vlasy', podkategoria: 'šampóny' };

test('efektívna zľava zohľadní kupón', () => {
  assert.equal(efektivnaZlavaRiadku({ zlavnene_percento: 30, povodna_cena: 100, cena_po_kupone: 55 }), 45);
  assert.equal(efektivnaZlavaRiadku({ zlavnene_percento: 43 }), 43);
});

test('poistky pred AI', () => {
  assert.equal(dovodNepublikovania(zaklad), null);
  assert.equal(dovodNepublikovania({ ...zaklad, zlavnene_percento: 20, povodna_cena: 4 }), 'zlava_pod_minimum');
  assert.equal(dovodNepublikovania({ ...zaklad, nova_cena: null }), 'chyba_cena');
  assert.equal(dovodNepublikovania({ ...zaklad, odkaz_url: null }), 'chyba_nazov_alebo_url');
  // kupón: 30 % priamo, ale po kupóne 45 % → prejde
  assert.equal(dovodNepublikovania({ ...zaklad, zlavnene_percento: 30, kupon_kod: 'K', cena_po_kupone: 3.3, povodna_cena: 6 }), null);
});

test('vyhodnotenie AI odpovede', () => {
  assert.equal(vyhodnotKontrolu(zaklad, { verdikt: 'ok' }, tax).akcia, 'publikuj');
  assert.equal(vyhodnotKontrolu(zaklad, undefined, tax).akcia, 'nejasne');
  assert.equal(vyhodnotKontrolu(zaklad, { verdikt: 'nejasne' }, tax).akcia, 'nejasne');
  // chýba podkategória pri kategórii, ktorá ich má → nie je to „ok"
  assert.equal(vyhodnotKontrolu({ ...zaklad, podkategoria: null }, { verdikt: 'ok' }, tax).akcia, 'nejasne');
  // kategória bez podkategórií môže byť bez nej (v reálnej taxonómii ju už majú všetky, preto vlastná)
  const taxBezPod = { ...tax, hygiena: new Set() };
  assert.equal(vyhodnotKontrolu({ ...zaklad, kategoria: 'Hygiena', podkategoria: null }, { verdikt: 'ok' }, taxBezPod).akcia, 'publikuj');
  // AI nesmie sama zmeniť existujúcu kategóriu ani podkategóriu → ručná kontrola
  assert.equal(vyhodnotKontrolu({ ...zaklad, kategoria: 'Pleť' }, { verdikt: 'oprav', kategoria: 'vlasy', podkategoria: 'šampóny' }, tax).dovod, 'ai_meni_kategoriu');
  assert.equal(vyhodnotKontrolu(zaklad, { verdikt: 'oprav', kategoria: 'vlasy', podkategoria: 'kondicionéry' }, tax).dovod, 'ai_meni_podkategoriu');
  // „oprav" na tú istú hodnotu = ok
  const rovnake = vyhodnotKontrolu(zaklad, { verdikt: 'oprav', kategoria: 'vlasy', podkategoria: 'šampóny' }, tax);
  assert.equal(rovnake.akcia, 'publikuj');
  assert.equal(rovnake.dovod, 'ok');
  // chýbajúca podkategória: AI ju dopĺňa (potvrdzuje sa 2. kolom)
  const d = vyhodnotKontrolu({ ...zaklad, podkategoria: null }, { verdikt: 'oprav', kategoria: 'vlasy', podkategoria: 'šampóny' }, tax);
  assert.equal(d.dovod, 'doplnena');
  assert.deepEqual(d.patch, { podkategoria: 'šampóny', potrebuje_kategoriu: false });
  // žiadna podkategória nehodí sa (napr. obočie v Líčení) → publikuje sa len s kategóriou
  const bez = { ...zaklad, kategoria: 'Líčenie', podkategoria: null };
  assert.equal(vyhodnotKontrolu(bez, { verdikt: 'ok', ziadna_podkategoria: true }, tax).akcia, 'publikuj');
  assert.equal(vyhodnotKontrolu(bez, { verdikt: 'ok' }, tax).akcia, 'nejasne');
  // AI vymyslí kategóriu mimo taxonómie → nejasné
  assert.equal(vyhodnotKontrolu(zaklad, { verdikt: 'oprav', kategoria: 'autá', podkategoria: null }, tax).akcia, 'nejasne');
});

test('riadok do zlavy používa cenu po kupóne', () => {
  const r = zostavZlavaRow({ ...zaklad, kupon_kod: 'K', cena_po_kupone: 2.5, eshop: 'Alza' });
  assert.equal(r.nova_cena, 2.5);
  assert.equal(r.je_aktivna, true);
  assert.equal(zostavZlavaRow(zaklad).nova_cena, 3);
});
