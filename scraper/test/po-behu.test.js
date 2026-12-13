import test from 'node:test';
import assert from 'node:assert/strict';
import { vyhodnotPreWeb, cenaNaWeb } from '../src/po-behu.js';

const z = (o = {}) => ({ je_aktivna: true, nova_cena: 15.95, povodna_cena: 31.9, zlavnene_percento: 50, kupon_kod: 'ALZADNI50', platna_do: '2026-12-23', archiv_dovod: null, ...o });
const sp = (o = {}) => ({ nova_cena: 31.9 * 0.5, cena_po_kupone: 15.95, povodna_cena: 31.9, kupon_kod: 'ALZADNI50', platna_do: '2026-12-23', ...o });

test('cenaNaWeb: s kódom sa ráta cena po kupóne', () => {
  assert.deepEqual(cenaNaWeb(sp({ nova_cena: 31.9, cena_po_kupone: 15.95 })), { cena: 15.95, povodna: 31.9, zlava: 50 });
  assert.equal(cenaNaWeb({ nova_cena: null, povodna_cena: 10 }), null);
});

test('vyhodnotPreWeb: platná zľava v archíve sa vráti, ručne archivovaná nie', () => {
  assert.equal(vyhodnotPreWeb(sp(), z()).akcia, 'nic');
  const v = vyhodnotPreWeb(sp(), z({ je_aktivna: false, archiv_dovod: 'recheck' }));
  assert.equal(v.akcia, 'vrat');
  assert.equal(v.patch.je_aktivna, true);
  assert.equal(v.patch.archiv_dovod, null);
  assert.equal(vyhodnotPreWeb(sp(), z({ je_aktivna: false, archiv_dovod: 'rucne' })).akcia, 'nic');
});

test('vyhodnotPreWeb: nová cena sa prenesie, zľava pod 40 % sa stiahne', () => {
  const v = vyhodnotPreWeb(sp({ cena_po_kupone: 14.5 }), z());
  assert.equal(v.akcia, 'obnov');
  assert.equal(v.patch.nova_cena, 14.5);
  const s = vyhodnotPreWeb(sp({ kupon_kod: null, cena_po_kupone: null, nova_cena: 25 }), z());
  assert.equal(s.akcia, 'stiahni');
  assert.equal(s.patch.archiv_dovod, 'cena');
  // v archíve a stále pod minimom → nič
  assert.equal(vyhodnotPreWeb(sp({ kupon_kod: null, cena_po_kupone: null, nova_cena: 25 }), z({ je_aktivna: false })).akcia, 'nic');
});

test('cenaNaWeb: spojené varianty → najlacnejší zľavnený variant', () => {
  const omega = { odkaz_url: 'u240', nova_cena: 8.94, cena_po_kupone: 8.94, kupon_kod: 'ALZADNI40', povodna_cena: 14.9,
    varianty: [{ url: 'u60', nova: 2.69, stara: 4.49 }, { url: 'u240', nova: 9.5, stara: 14.9 }] };
  assert.deepEqual(cenaNaWeb(omega), { cena: 2.69, povodna: 4.49, zlava: 40 });
  // ak je zlacnený práve scrapnutý variant pod ostatné, berie sa jeho čerstvá cena
  assert.equal(cenaNaWeb({ ...omega, cena_po_kupone: 1.99, nova_cena: 1.99 }).cena, 1.99);
});
