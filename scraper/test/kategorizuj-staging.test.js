import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { kategorizujStaging, povolenaTaxonomia, overNavrh } from '../src/kategorizuj-staging.js';
import { HLAVNE, ZNAME_PODKATEGORIE } from '../src/taxonomia.js';

// Minimálna náhrada Supabase v pamäti (tabuľky podľa mena).
function falosnaDb(tabulky) {
  const builder = (rows, op, payload) => {
    const filtre = [];
    let od = 0, doIdx = Infinity;
    const b = {
      select() { return b; },
      order() { return b; },
      range(a, z) { od = a; doIdx = z; return b; },
      eq(k, v) { filtre.push(r => r[k] === v); return b; },
      then(ok, ko) {
        const zhoda = rows.filter(r => filtre.every(f => f(r)));
        let res;
        if (op === 'select') res = { data: zhoda.slice(od, doIdx + 1).map(r => ({ ...r })), error: null };
        else { zhoda.forEach(r => Object.assign(r, payload)); res = { error: null }; }
        return Promise.resolve(res).then(ok, ko);
      },
    };
    return b;
  };
  return { from: t => ({ select: () => builder(tabulky[t], 'select'), update: p => builder(tabulky[t], 'update', p) }) };
}

const ticho = () => {};
const riadok = (id, produkt, extra = {}) => ({ id, eshop: 'Teta Drogéria', produkt, status: 'new', kategoria: 'Drogéria', podkategoria: null, potrebuje_kategoriu: true, ...extra });

test('taxonomia.js je zhodná s kategorie.js', () => {
  const okno = {};
  // kategorie.js je skript pre prehliadač: zoznamy sa nastavia hneď, zvyšok (DOM) tu nepotrebujeme
  try { vm.runInNewContext(readFileSync(new URL('../../web/kategorie.js', import.meta.url), 'utf8'), { window: okno }); } catch { /* DOM časť */ }
  assert.equal(JSON.stringify(okno.TaliraKategorie.HLAVNE), JSON.stringify(HLAVNE));
  assert.equal(JSON.stringify(okno.TaliraKategorie.ZNAME_PODKATEGORIE), JSON.stringify(ZNAME_PODKATEGORIE));
});

test('overNavrh: neznáma kategória → null, neznáma podkategória → null podkategória', () => {
  const t = povolenaTaxonomia([]);
  assert.equal(overNavrh({ kategoria: 'rakety', podkategoria: 'x' }, t), null);
  assert.deepEqual(overNavrh({ kategoria: 'Vlasy', podkategoria: 'Šampóny' }, t), { kategoria: 'vlasy', podkategoria: 'šampóny' });
  assert.deepEqual(overNavrh({ kategoria: 'vlasy', podkategoria: 'vymyslená' }, t), { kategoria: 'vlasy', podkategoria: null });
});

test('kategorizujStaging: AI zaradí rovno (bez návrhu), existujúce podkategórie a schválené sa nemenia', async () => {
  const db = falosnaDb({
    scraper_produkty: [
      riadok(1, 'Schauma šampón na vlasy 400 ml'),
      riadok(2, 'Cif krém Citrus 500 ml'),
      riadok(3, 'Niečo nezaraditeľné'),
      riadok(4, 'Garnier šampón', { podkategoria: 'Vlasová kozmetika', potrebuje_kategoriu: false }),
      riadok(5, 'Schválený šampón', { status: 'approved' }),
    ],
    podkategorie_pravidla: [],
  });
  const volania = [];
  const res = await kategorizujStaging({
    supabase: db, log: ticho,
    klasifikuj: async (riadky) => {
      volania.push(riadky.map(r => r.produkt));
      return [{ i: 0, kategoria: 'vlasy', podkategoria: 'šampóny' }, { i: 1, kategoria: 'domácnosť', podkategoria: null }, { i: 2, kategoria: 'rakety', podkategoria: 'x' }];
    },
  });
  assert.deepEqual(res, { pravidla: 0, ai: 2, bezNavrhu: 1 });
  assert.deepEqual(volania, [['Schauma šampón na vlasy 400 ml', 'Cif krém Citrus 500 ml', 'Niečo nezaraditeľné']]);
  const data = (await db.from('scraper_produkty').select()).data;
  const podla = id => data.find(x => x.id === id);
  assert.equal(podla(1).kategoria, 'Vlasy');
  assert.equal(podla(1).podkategoria, 'Šampóny');            // vždy s veľkým začiatočným písmenom
  assert.equal(podla(1).potrebuje_kategoriu, false);         // zapísané rovno, bez štítku „Návrh"
  assert.equal(podla(2).kategoria, 'Domácnosť');
  assert.equal(podla(3).kategoria, 'Drogéria');               // neplatný návrh sa zahodí
  assert.equal(podla(4).podkategoria, 'Vlasová kozmetika');
});

test('kategorizujStaging: keď AI zlyhá, použijú sa pravidlá z DB (len platné kategórie)', async () => {
  const db = falosnaDb({
    scraper_produkty: [riadok(1, 'Schauma šampón na vlasy 400 ml'), riadok(2, 'Ariel tablety Color')],
    podkategorie_pravidla: [
      { kategoria: 'Vlasy', podkategoria: 'šampóny', keywords: ['šampón'], poradie: 100 },
      { kategoria: 'Drogéria', podkategoria: 'Pranie', keywords: ['ariel'], poradie: 110 },   // neplatná kategória → ignoruje sa
    ],
  });
  const res = await kategorizujStaging({ supabase: db, log: ticho, klasifikuj: async () => { throw new Error('AI nedostupná'); } });
  assert.deepEqual(res, { pravidla: 1, ai: 0, bezNavrhu: 1 });
  const data = (await db.from('scraper_produkty').select()).data;
  assert.equal(data[0].podkategoria, 'Šampóny');
  assert.equal(data[1].kategoria, 'Drogéria');
});

test('kategorizujStaging: dry-run nič nezapíše a --bez-ai nevolá AI', async () => {
  const db = falosnaDb({ scraper_produkty: [riadok(1, 'Cif krém Citrus 500 ml')], podkategorie_pravidla: [] });
  let volane = 0;
  await kategorizujStaging({ supabase: db, dryRun: true, log: ticho, klasifikuj: async () => { volane++; return [{ i: 0, kategoria: 'domácnosť' }]; } });
  assert.equal(volane, 1);
  assert.equal((await db.from('scraper_produkty').select()).data[0].kategoria, 'Drogéria');
  volane = 0;
  await kategorizujStaging({ supabase: db, pouzitAi: false, log: ticho, klasifikuj: async () => { volane++; return []; } });
  assert.equal(volane, 0);
});

test('kategorizujStaging: popis z e-shopu ide AI ako napoveda a pomáha aj pravidlám', async () => {
  const db = falosnaDb({
    scraper_produkty: [
      { ...riadok(1, 'Niceboy Stellar Pink'), odkaz_url: 'https://alza/stellar' },
      { ...riadok(2, 'Niceboy Orion'), odkaz_url: 'https://alza/orion' },
    ],
    podkategorie_pravidla: [{ kategoria: 'Technika', podkategoria: 'slúchadlá a audio', keywords: ['slúchadlá'], poradie: 100 }],
  });
  const napovedy = new Map([['https://alza/stellar', 'Bezdrôtové slúchadlá, Bluetooth 5.3']]);
  let videneAi = null;
  await kategorizujStaging({
    supabase: db, log: ticho, napovedy,
    klasifikuj: async (riadky) => { videneAi = riadky; return []; },   // AI nič nenavrhne → rozhodnú pravidlá
  });
  assert.equal(videneAi[0].popis, 'Bezdrôtové slúchadlá, Bluetooth 5.3');
  assert.equal(videneAi[1].popis, null);
  const data = (await db.from('scraper_produkty').select()).data;
  assert.equal(data[0].podkategoria, 'Slúchadlá a audio');   // pravidlo trafilo vďaka popisu
  assert.notEqual(data[1].podkategoria, 'Slúchadlá a audio'); // bez popisu sa nehádalo
});

test('kategorizujStaging: popis uložený v DB (stĺpec popis) ide AI aj bez napovedy zo scrapera', async () => {
  const db = falosnaDb({
    scraper_produkty: [{ ...riadok(1, 'REBECCA Diva BDVKOO44'), popis: 'Náhrdelník – pozlátený, dĺžka 45 cm' }],
    podkategorie_pravidla: [],
  });
  let videneAi = null;
  await kategorizujStaging({ supabase: db, log: ticho, klasifikuj: async (riadky) => { videneAi = riadky; return []; } });
  assert.equal(videneAi[0].popis, 'Náhrdelník – pozlátený, dĺžka 45 cm');
});
