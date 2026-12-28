// Štítky, wishlist a koniec zľavy na webe (web/ceny.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const okno = {};
vm.runInNewContext(readFileSync(new URL('../../web/ceny.js', import.meta.url), 'utf8'), {
  window: okno, document: { createElement: () => ({}), head: { appendChild() {} } },
});
const { stitky, uspora, zlacneloOd, koniec } = okno.TaliraCeny;
const z = x => ({ eshop: 'Alza', povodna_cena: 200, nova_cena: 100, zlavnene_percento: 50, ...x });

test('od 100 € su na nalepke eura, pod 100 € percenta', () => {
  assert.deepEqual({ ...stitky(z()) }, { nalepka: '−100 €', maly: '−50 %' });
  assert.deepEqual({ ...stitky(z({ povodna_cena: 99.9, nova_cena: 50 })) }, { nalepka: '−50 %', maly: '−50 €' });
});

test('varianty a odporucana cena: eura netvrdime, ostanu percenta', () => {
  for (const x of [z({ varianty: [{ velikost: 'M' }] }), z({ eshop: 'Vivantis' })]) {
    assert.equal(uspora(x), 0);
    assert.deepEqual({ ...stitky(x) }, { nalepka: '−50 %', maly: '' });
  }
});

test('zlacnelo od ulozenia len pri skutocnom poklese', () => {
  assert.equal(zlacneloOd(30, 22), 8);
  assert.equal(zlacneloOd(22, 30), 0);
  assert.equal(zlacneloOd(22, 21.9), 0);
  assert.equal(zlacneloOd(null, 22), 0);
  assert.equal(zlacneloOd(22, null), 0);
});

test('koniec zlavy len ked ho potvrdzuje akcia e-shopu', () => {
  const akcie = [{ id: 17, platna_do: '2027-01-25' }];
  assert.equal(koniec(z({ platna_do: '2027-01-25', eshop_akcia_id: 17 }), akcie), '2027-01-25');
  assert.equal(koniec(z({ platna_do: '2027-01-25', eshop_akcie_ids: [17] }), akcie), '2027-01-25');
  assert.equal(koniec(z({ platna_do: '2027-01-04', eshop_akcia_id: 17 }), akcie), '');   // poistka z rechecku
  assert.equal(koniec(z({ platna_do: '2027-01-25' }), akcie), '');
  assert.equal(koniec(z({ platna_do: null, eshop_akcia_id: 17 }), akcie), '');
});
