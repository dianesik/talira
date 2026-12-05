import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const okno = {};
vm.runInNewContext(readFileSync(new URL('../../parovanie.js', import.meta.url), 'utf8'), { window: okno });
const P = okno.TaliraParovanie;

const obr = (shop, kod) => `https://www.${shop}.sk/files/thumbs/files/images/slike_proizvoda/media/FQ8/${kod}/images/thumbs_350/${kod}_350.jpg`;
const sv = { id: 1, eshop: 'Sport Vision', nova_cena: 53.99, obrazok_url: obr('sportvision', 'FQ8183-100') };
const a3 = { id: 2, eshop: 'A3 Sport', nova_cena: 59.99, akcia_typ: 'bonus', akcia_poznamka: 'Druhý kus −50 % (zľavnený je lacnejší z dvoch)', obrazok_url: obr('a3sport', 'FQ8183-100') };
const iny = { id: 3, eshop: 'Alza', nova_cena: 10, obrazok_url: obr('a3sport', 'FQ8183-100') };

test('kód výrobcu z adresy obrázka alebo zo stĺpca, len pre športové obchody', () => {
  assert.equal(P.kod(sv), 'FQ8183-100');
  assert.equal(P.kod({ ...sv, kod_vyrobcu: 'abc1' }), 'ABC1');
  assert.equal(P.kod(iny), '');
});

test('druhý kus −50 % je pri dvoch rovnako drahých −25 % na kus', () => {
  assert.equal(P.zaDva(a3), 44.99);
  assert.equal(P.zaDva(sv), 53.99);
});

test('spárovaný produkt: hlavná je najlacnejšia pri 1 kuse, pri 2 vyhráva A3', () => {
  const ponuky = P.mapa([a3, sv, iny]).get('FQ8183-100');
  assert.deepEqual([...ponuky.map(p => p.eshop)], ['Sport Vision', 'A3 Sport']);
  assert.equal(JSON.stringify(P.vyhodnaZaDva(ponuky)), JSON.stringify({ eshop: 'A3 Sport', cena: 44.99 }));
  assert.deepEqual([...P.zluc([a3, iny, sv]).map(z => z.id)], [3, 1]);
});

test('produkt len v jednom e-shope sa nepáruje; pri filtri e-shopu ostáva jeho karta', () => {
  assert.equal(P.mapa([sv]).size, 0);
  assert.deepEqual([...P.zluc([a3]).map(z => z.id)], [2]);
});
