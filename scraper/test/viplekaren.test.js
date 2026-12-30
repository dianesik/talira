import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extrahujVypis, jeZostupne, spracujProdukt } from '../src/adapters/viplekaren.js';
import { druhLieku, jeNaPredpis, jeVeterinarne, zaradenie } from '../src/lekaren-liek.js';
import { parseArgs, roztried, toRow } from '../src/lekaren-beh.js';
import { parseProduktJsonLd } from '../src/recheck.js';
import { JOBY, vyhodnotKrok } from '../src/nocny-beh.js';
import { HLAVNE, ZNAME_PODKATEGORIE } from '../src/taxonomia.js';

const ukazka = n => readFileSync(new URL(`./ukazky/${n}`, import.meta.url), 'utf8');
const VYPIS = ukazka('viplekaren-vypis.html');
const DOPLNOK = ukazka('viplekaren-detail.html');
const LIEK = ukazka('viplekaren-detail-liek.html');
const karta = { url: 'https://www.viplekaren.sk/produkt/x/' };

test('výpis: ceny, strany a radenie', () => {
  const v = extrahujVypis(VYPIS);
  assert.deepEqual([v.karty.length, v.strany], [4, 51]);
  assert.deepEqual([v.karty[0].nova, v.karty[0].povodna], [3.2, 7.49]);
  assert.equal(v.karty[3].povodna, null);                    // viac balení („až −37 %“) → bez jednoznačnej ceny
  assert.ok(jeZostupne(v.karty));
  assert.ok(!jeZostupne([...v.karty].reverse()));
});

test('zmenená alebo ochranná stránka nie je prázdny výpis', () => {
  assert.equal(extrahujVypis('<html>Overíme, že ste človek</html>'), null);
  assert.deepEqual(extrahujVypis('<p>0 produktov</p><ul class="products"></ul>').karty, []);
});

test('zľava sa ráta z najnižšej ceny za 30 dní, nie z prečiarknutej', () => {
  const p = spracujProdukt(karta, DOPLNOK);
  assert.deepEqual([p.nova_cena, p.povodna_cena, p.zlavnene_percento, p.dostupny], [5.2, 8.8, 40, true]);   // vo výpise −49 %
  const l = spracujProdukt(karta, LIEK);
  assert.deepEqual([l.nova_cena, l.povodna_cena, l.zlavnene_percento], [5.25, 6.1, 13]);                    // vo výpise −51 %
  const bez = spracujProdukt(karta, DOPLNOK.replace(/<div class="lowest-price-history[\s\S]*?<\/div>/, ''));
  assert.deepEqual([bez.povodna_cena, bez.zlavnene_percento], [null, 0]);
  assert.equal(spracujProdukt(karta, '<html></html>'), null);
});

test('doplnok sa ukladá, liek ide bokom', () => {
  const p = spracujProdukt(karta, DOPLNOK);
  assert.equal(p.liek, null);
  assert.equal(roztried(p), 'ulozit');
  assert.deepEqual([p.kategoria, p.podkategoria], ['Zdravie', 'Doplnky stravy']);
  const l = { ...spracujProdukt(karta, LIEK), zlavnene_percento: 50 };
  assert.equal(l.liek, 'liek');
  assert.equal(roztried(l), 'liek');
  assert.equal(roztried(l, { ajLieky: true }), 'ulozit');
  assert.match(toRow(l, 'VIP Lekáreň').popis, /^VOĽNOPREDAJNÝ LIEK \| EAN \d+/);
  assert.equal(roztried({ ...l, na_predpis: true }, { ajLieky: true }), 'na predpis');
  assert.equal(roztried({ ...p, dostupny: false }), 'vypredané');
  assert.equal(roztried({ ...p, zlavnene_percento: 39 }), 'po overení pod 40 %');
  assert.equal(roztried({ ...p, cesta: ['Veterinárne produkty'] }), 'vylúčené (zvieratá, značky)');
});

test('rozpoznanie lieku a predpisu', () => {
  assert.equal(druhLieku({ popis: 'Obsahuje liečivo ibuprofén.' }), 'liek');
  assert.equal(druhLieku({ popis: 'Výživový doplnok. Neužívajte s liekmi.' }), null);
  assert.equal(druhLieku({ popis: 'Výživový doplnok s liečivom', lekarska: true }), null);
  assert.equal(druhLieku({ popis: 'Kvapky na suché oči', lekarska: true }), 'nejasné');
  assert.equal(druhLieku({ popis: 'Krém na tvár' }), null);
  assert.equal(jeNaPredpis('Výdaj lieku je viazaný na lekársky predpis.'), true);
  assert.equal(jeNaPredpis('Liek nie je viazaný na lekársky predpis.'), false);
  assert.ok(jeVeterinarne(['Zdravotnícke pomôcky a veterina', 'Prípravky proti blchám a kliešťom']));
});

test('zaradenie je z taxonómie', () => {
  for (const c of ['Krémy na opaľovanie', 'Masky na tvár', 'Šampóny na lupiny', 'Zubné pasty', 'Tehotenské testy']) {
    const z = zaradenie([c], '');
    assert.ok(HLAVNE.some(h => [].concat(h).includes(z.kategoria)), c);
    assert.ok(ZNAME_PODKATEGORIE[z.kategoria.toLowerCase()].includes(z.podkategoria.toLowerCase()), c);
  }
});

test('nočný beh: nula zliav nie je chyba, pád áno; recheck číta stránku', () => {
  const { nula } = JOBY.viplekaren.kroky[0];
  assert.deepEqual(vyhodnotKrok({ kod: 0, riadky: ['  Vo výpise 0 zliav', 'CELKOVO ULOŽENÝCH: 0'], nula }), []);
  assert.equal(vyhodnotKrok({ kod: 1, riadky: [], nula }).length, 1);
  assert.deepEqual([parseProduktJsonLd(DOPLNOK).dostupne, parseProduktJsonLd(DOPLNOK).cena], [true, 5.2]);
  assert.deepEqual([parseArgs(['--dry-run', '--limit', '3']).limit, parseArgs([]).ajLieky], [3, false]);
});
