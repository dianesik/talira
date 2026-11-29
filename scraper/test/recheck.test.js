import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAlzaDetail, parseNotinoDetail, vyhodnotZmenu, poistka } from '../src/recheck.js';

test('Notino: signál ukončeného predaja len z viditeľného elementu', () => {
  // text v prekladovom slovníku stránky nie je signál
  const slovnik = '<script>{"pd.availability.disabled":"Predaj bol ukončený"}</script>';
  assert.notEqual(parseNotinoDetail(slovnik, '/x/y/').dostupne, false);
  // viditeľný štítok je signál
  const stitok = '<div><span class="a">Predaj bol ukončený</span></div>';
  assert.equal(parseNotinoDetail(stitok, '/x/y/').dostupne, false);
});

const ld = o => `<html><script type="application/ld+json">${JSON.stringify(o)}</script></html>`;
const zlava = { nova_cena: 10, povodna_cena: 20, zlavnene_percento: 50 };

test('Alza JSON-LD: dostupnosť a cena', () => {
  const v = parseAlzaDetail(ld({ '@type': 'Product', offers: { availability: 'https://schema.org/InStock', price: '12.5' } }));
  assert.deepEqual(v, { dostupne: true, cena: 12.5 });
  const n = parseAlzaDetail(ld({ '@type': 'Product', offers: { availability: 'https://schema.org/Discontinued', price: 0 } }));
  assert.deepEqual(n, { dostupne: false, cena: null });
  assert.deepEqual(parseAlzaDetail('<html>nič</html>'), { dostupne: null, cena: null });
  const g = parseAlzaDetail(ld({ '@graph': [{ '@type': 'WebPage' }, { '@type': 'Product', offers: [{ availability: 'OutOfStock', price: 5 }] }] }));
  assert.equal(g.dostupne, false);
});

test('vyhodnotenie zmeny', () => {
  assert.equal(vyhodnotZmenu(zlava, { dostupne: false, cena: null }).akcia, 'stiahni');
  assert.equal(vyhodnotZmenu(zlava, { dostupne: null, cena: null }).akcia, 'neznamy');
  assert.equal(vyhodnotZmenu(zlava, { dostupne: true, cena: 10 }).akcia, 'bez_zmeny');
  // cena stúpla, zľava stále ≥ 40 % → aktualizuj
  const a = vyhodnotZmenu(zlava, { dostupne: true, cena: 11 });
  assert.equal(a.akcia, 'aktualizuj');
  assert.deepEqual(a.patch, { nova_cena: 11, zlavnene_percento: 45 });
  // cena stúpla, zľava pod 40 % → stiahni
  assert.equal(vyhodnotZmenu(zlava, { dostupne: true, cena: 14 }).akcia, 'stiahni');
  // cena klesla → aktualizuj
  assert.equal(vyhodnotZmenu(zlava, { dostupne: true, cena: 8 }).akcia, 'aktualizuj');
  // kupón alebo odtiene: len dostupnosť
  assert.equal(vyhodnotZmenu({ ...zlava, kupon_kod: 'K' }, { dostupne: true, cena: 19 }).akcia, 'bez_zmeny');
  assert.equal(vyhodnotZmenu({ ...zlava, varianty: [{}] }, { dostupne: true, cena: 19 }).akcia, 'bez_zmeny');
  // podozrivo nízka cena = chyba čítania
  assert.equal(vyhodnotZmenu(zlava, { dostupne: true, cena: 0.5 }).akcia, 'neznamy');
});

test('poistka proti hromadným chybám', () => {
  assert.equal(poistka({ spolu: 5, neznamy: 5, stiahnute: 0 }), null); // príliš málo produktov
  assert.ok(poistka({ spolu: 20, neznamy: 10, stiahnute: 0 }));
  assert.ok(poistka({ spolu: 20, neznamy: 0, stiahnute: 18 }));
  assert.equal(poistka({ spolu: 20, neznamy: 2, stiahnute: 3 }), null);
  // vedomé hromadné upratovanie: povolené stiahnutie, ale chybová poistka platí stále
  assert.equal(poistka({ spolu: 20, neznamy: 0, stiahnute: 18 }, { povolHromadne: true }), null);
  assert.ok(poistka({ spolu: 20, neznamy: 10, stiahnute: 0 }, { povolHromadne: true }));
});

test('Notino scraper: slovník stránky ("Predaj bol ukončený") nesmie označiť produkt za vypredaný', async () => {
  const { signalNedostupnostiNotino } = await import('../src/adapters/notino.js');
  assert.equal(signalNedostupnostiNotino('<script>{"pd.availability.disabled":"Predaj bol ukončený"}</script><p>Na sklade</p>'), null);
  assert.ok(signalNedostupnostiNotino('<div>Predaj bol ukončený</div>'));
  assert.ok(signalNedostupnostiNotino('{"state":"CannotBeBought"}'));
});
