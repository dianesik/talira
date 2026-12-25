import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mnozstevnaZKarty, noveAkcie } from '../src/mnozstevne-akcie.js';
import { zostavZlavaRow } from '../src/publikuj-auto.js';

const ikona = v => `<img src="https://webapi.alza.cz/api/catalog/icons/dynamicIcon?path=https%3a%2f%2fcdn.alza.cz%2fdynamic-icon-buy-some-get-other-free-sk-1.svg&amp;value=${v}">`;

test('1+1 sa číta z ikonky na karte', () => {
  assert.equal(mnozstevnaZKarty(ikona('1%2B1')), '1+1');
  assert.equal(mnozstevnaZKarty(ikona('2%2b1')), '2+1');
  assert.equal(mnozstevnaZKarty('<a>AlzaGuard sklo – 1+1 zdarma</a>'), null);   // balenie, nie akcia
  assert.equal(mnozstevnaZKarty(ikona('%')), null);
});

test('akcia sa pridá popri inej a odoberie, keď skončí', () => {
  const m = new Map([['1+1', 20]]);
  assert.deepEqual(noveAkcie({ eshop_akcie_ids: [17] }, '1+1', m), [17, 20]);
  assert.equal(noveAkcie({ eshop_akcie_ids: [17, 20] }, '1+1', m), null);
  assert.deepEqual(noveAkcie({ eshop_akcie_ids: [17, 20] }, null, m), [17]);
  assert.equal(noveAkcie({ eshop_akcie_ids: null }, null, m), null);
});

test('pri zverejnení sa prenesú všetky akcie', () => {
  assert.deepEqual(zostavZlavaRow({ produkt: 'X', eshop: 'Alza', nova_cena: 5, povodna_cena: 10, eshop_akcia_id: 17, eshop_akcie_ids: [17, 20] }).eshop_akcie_ids, [17, 20]);
});
