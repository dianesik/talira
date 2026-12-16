import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAlzaDetail, parseAlzaKupony, parseNotinoDetail, vyhodnotZmenu, poistka } from '../src/recheck.js';
import { naDeaktivaciu, smieAktualizovat } from '../src/sync-pravidla.js';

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
  // kupón bez informácie o kupónoch zo stránky, alebo odtiene: len dostupnosť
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

test('parseProduktJsonLd: viac variantov (Vivantis) — dostupná je aspoň jedna, cena = najnižšia dostupná', async () => {
  const { parseProduktJsonLd } = await import('../src/recheck.js');
  const v = parseProduktJsonLd(ld({ '@type': 'Product', offers: [
    { availability: 'http://schema.org/OutOfStock', price: '10' },
    { availability: 'http://schema.org/InStock', price: '40' },
    { availability: 'http://schema.org/InStock', price: '30' },
  ] }));
  assert.deepEqual(v, { dostupne: true, cena: 30 });
  assert.equal(parseProduktJsonLd(ld({ '@type': 'Product', offers: { availability: 'http://schema.org/OutOfStock', price: '5' } })).dostupne, false);
  assert.deepEqual(parseProduktJsonLd('<html></html>'), { dostupne: null, cena: null });
});

test('vyhodnotZmenu: lenDostupnost nestiahne zľavu kvôli cene inej veľkosti', () => {
  const z = { nova_cena: 40, povodna_cena: 100, zlavnene_percento: 60 };
  assert.equal(vyhodnotZmenu(z, { dostupne: true, cena: 90, lenDostupnost: true }).akcia, 'bez_zmeny');
  assert.equal(vyhodnotZmenu(z, { dostupne: false, cena: 90, lenDostupnost: true }).akcia, 'stiahni');
});

test('Alza kupón: cena po kóde sa počíta z ceny na stránke', () => {
  const html = '<div>Získajte zľavu 50 % s kódom <b>ALZADNI50</b>. Kliknite</div><script>zľavu 90 % s kódom INY</script>';
  assert.deepEqual(parseAlzaKupony(html), [{ kod: 'ALZADNI50', percento: 50 }]);
  const kupony = parseAlzaKupony(html);
  const z = { kupon_kod: 'ALZADNI50', nova_cena: 41.85, povodna_cena: 83.69, zlavnene_percento: 50 };
  const v = cena => vyhodnotZmenu(z, { dostupne: true, cena, kupony });
  assert.equal(v(83.69).akcia, 'bez_zmeny');
  assert.deepEqual(v(90).patch, { nova_cena: 45, zlavnene_percento: 46 });
  assert.equal(v(110).akcia, 'stiahni'); // 55 € z 83,69 € = 34 %
  assert.equal(vyhodnotZmenu(z, { dostupne: true, cena: 83.69, kupony: [] }).dovod, 'kupon_neplati');
});

test('sync: poistka proti hromadnému vypnutiu a bez samovoľného zapínania', () => {
  const zlavy = Array.from({ length: 40 }, (_, i) => ({ id: i, odkaz_url: 'u' + i, je_aktivna: true }));
  const davka = n => new Set(zlavy.slice(0, n).map(z => z.odkaz_url));
  assert.deepEqual(naDeaktivaciu(zlavy, davka(35)).ids, [35, 36, 37, 38, 39]);
  const stop = naDeaktivaciu(zlavy, davka(5));
  assert.deepEqual(stop.ids, []);
  assert.ok(stop.stop);
  assert.equal(naDeaktivaciu(zlavy, davka(5), { povolHromadne: true }).ids.length, 35);
  assert.equal(smieAktualizovat({ je_aktivna: false }), false);
  assert.equal(smieAktualizovat({ je_aktivna: false }, { obnov: true }), true);
  assert.equal(smieAktualizovat({ je_aktivna: true }), true);
});

test('parseProduktJsonLd: Sport Vision / A3 Sport — všetky veľkosti vypredané = nedostupné, jedna skladom = dostupné', async () => {
  const { parseProduktJsonLd } = await import('../src/recheck.js');
  const vsetkoVypredane = parseProduktJsonLd(ld({ '@type': 'Product', offers: [
    { availability: 'https://schema.org/OutOfStock', price: '119' },
    { availability: 'https://schema.org/OutOfStock', price: '119' },
  ] }));
  assert.deepEqual(vsetkoVypredane, { dostupne: false, cena: 119 });
  const jednaSkladom = parseProduktJsonLd(ld({ '@type': 'Product', offers: [
    { availability: 'https://schema.org/OutOfStock', price: '119' },
    { availability: 'https://schema.org/InStock', price: '119' },
  ] }));
  assert.equal(jednaSkladom.dostupne, true);
});

test('Alza: denne sa kontroluje len piatina zliav a v priebehu piatich dní prídu na rad všetky', async () => {
  const { castDna, ROTACIA_ALZA } = await import('../src/recheck.js');
  const zlavy = Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }));
  const dni = Array.from({ length: ROTACIA_ALZA }, (_, d) => castDna(zlavy, { den: 20000 + d }));
  assert.ok(dni.every(d => d.length === 20));
  assert.equal(new Set(dni.flat().map(z => z.id)).size, 100);
});

test('A3 Sport / Sport Vision: vypredaný produkt bez JSON-LD = nedostupný, inak sa nič nemení', async () => {
  const { upresniSportVypredane, parseProduktJsonLd } = await import('../src/recheck.js');
  const vypredany = '<span title="*Produkt je vypredaný, ak chcete, aby sme vás informovali o dostupnosti">x</span>';
  assert.equal(upresniSportVypredane(parseProduktJsonLd(vypredany), vypredany).dostupne, false);
  // bez textu ostáva nečitateľné (poistka proti zmene webu)
  assert.deepEqual(upresniSportVypredane(parseProduktJsonLd('<html></html>'), '<html></html>'), { dostupne: null, cena: null });
  // s cenou sa text ignoruje
  assert.deepEqual(upresniSportVypredane({ dostupne: true, cena: 20 }, vypredany), { dostupne: true, cena: 20 });
});
