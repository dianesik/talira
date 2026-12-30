// Upozornenia „Daj mi vedieť“. Sieť aj databáza sú napodobené, nič sa neposiela.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { vyberZlavy, hranicaPoklesu, MAX_WISHLIST, sediZnacka, upozornenia, posliResend, jeOdporucanaCena } from '../src/upozornenia.js';
import { zostavUpozornenie, zostavPredmet, akcia } from '../src/upozornenia-mail.js';

const teraz = new Date('2026-12-29T08:00:00Z'), od = new Date('2026-12-28T08:00:00Z');
const NOVA = '2026-12-28T20:00:00Z', STARA = '2026-12-20T20:00:00Z';
const z = (id, x = {}) => ({ id, produkt: `Značka${id} - vec`, eshop: 'Notino', kategoria: 'Pleť', podkategoria: 'Pleťové krémy', nova_cena: 10, povodna_cena: 20, zlavnene_percento: 50, je_aktivna: true, aktivna_od: NOVA, odkaz_url: 'https://x.sk/' + id, ...x });
const clovek = x => ({ od, wishlist: [], znacky: [], kategorie: [], ...x });
const ids = a => a.map(x => x.id);

test('wishlist: len keď zlacnie alebo sa vráti do zľavy', () => {
  const w = [1, 2, 3, 4].map(i => ({ zlava_id: i, cena_pri_pridani: 12, created_at: STARA }));
  const v = vyberZlavy(clovek({ wishlist: w }), [z(1, { aktivna_od: STARA }), z(2, { nova_cena: 12 }), z(3, { nova_cena: 12, aktivna_od: STARA }), z(4, { je_aktivna: false })], new Map(), teraz);
  assert.deepEqual(v.produkty.map(p => [p.id, p.dovod]), [[1, 'zlacnelo'], [2, 'vratilo']]);
});

test('značka: každá nová zľava; kategória: od 60 %, najviac 5 najlepších, bez opakovania', () => {
  const zl = [z(1, { produkt: 'Nivea - Creme' }), z(2, { produkt: 'Nivea - staré', aktivna_od: STARA }), z(3, { zlavnene_percento: 59 }),
    ...[60, 61, 62, 63, 64, 65].map((p, i) => z(10 + i, { zlavnene_percento: p })), z(20, { kategoria: 'Vlasy', zlavnene_percento: 80 }), z(21, { platna_do: '2026-12-28', zlavnene_percento: 90 })];
  const v = vyberZlavy(clovek({ znacky: ['nivea'], kategorie: [{ kategoria: 'pleť', podkategoria: null }] }), zl, new Map(), teraz);
  assert.deepEqual(ids(v.znacky), [1]);
  assert.deepEqual(ids(v.kategorie), [15, 14, 13, 12, 11]);
});

test('už poslaná zľava sa opakuje len pri nižšej cene', () => {
  const c = clovek({ znacky: ['Nivea'] }), zl = [z(1, { produkt: 'Nivea - Creme' })];
  assert.equal(vyberZlavy(c, zl, new Map([[1, 10]]), teraz).znacky.length, 0);
  assert.equal(vyberZlavy(c, zl, new Map([[1, 11]]), teraz).znacky.length, 1);
});

test('značka sedí na celý názov, nie na časť slova', () => {
  assert.equal(sediZnacka("L'Oréal - PARIS Elseve maska", "L'Oréal Paris"), true);
  assert.equal(sediZnacka('Marionnaud - krém', 'Mario'), false);
  assert.equal(sediZnacka('AlzaErgo - stolík Nivea', 'Nivea'), false);
});

test('e-mail: bezpečné znaky, kód, odhlásenie, rovnaké pravidlo odporúčanej ceny ako web', () => {
  const m = zostavUpozornenie({ produkty: [], znacky: [z(1, { produkt: '<b>X</b> - y', kupon_kod: 'KOD10', eshop: 'Vivantis', odkaz_url: 'javascript:alert(1)' })], kategorie: [], dalsieZnacky: 0 }, 'tok');
  assert.ok(!m.html.includes('<b>X') && !m.html.includes('javascript:'));
  assert.match(m.html, />KOD10<\/strong>/);
  assert.match(m.text, /Zadaj kód KOD10/);
  assert.match(m.html, /Oproti odporúčanej cene/);
  assert.match(m.text, /odhlasit\?t=tok/);
  assert.equal(jeOdporucanaCena({ eshop: 'Notino' }), false);
});

// `stlpce`: ktoré stĺpce notification_prefs v databáze sú (bez nich PostgREST vráti chybu 42703)
const PO_MIGRACII = ['upozornenia', 'wishlist_zlacnenie'];
function db(prefs, { stlpce = PO_MIGRACII, tabulky = {}, rpc = { data: 2 } } = {}) {
  const zapisy = [];
  const data = { notification_prefs: prefs, zlavy: [z(1, { produkt: 'Nivea - Creme' })], user_brands: [{ id: 1, znacka: 'Nivea' }], ...tabulky };
  return { zapisy, rpc: async () => rpc, auth: { admin: { getUserById: async () => ({ data: { user: { email: 'a@b.test', email_confirmed_at: STARA } } }) } }, from: t => ({
    select: vyber => {
      let filter = () => true;
      const chyba = t === 'notification_prefs' && PO_MIGRACII.find(s => vyber.split(', ').includes(s) && !stlpce.includes(s));
      const q = {
        eq: (k, v) => { if (t === 'notification_prefs') filter = r => r[k] === v; return q; },
        or: v => { const k = v.split(',').map(x => x.split('.')[0]); filter = r => k.some(x => r[x] === true); return q; },
        order: () => q, range: async () => (chyba ? { error: { code: '42703', message: 'column does not exist' } } : { data: (data[t] || []).filter(filter) }),
      };
      return q;
    },
    upsert: async p => { zapisy.push([t, p]); return {}; },
    update: p => ({ eq: async () => { zapisy.push([t, p]); return {}; } }),
  }) };
}
const pref = x => ({ user_id: 'u', upozornenia: true, upozornenia_suhlas_at: od.toISOString(), upozornenia_poslane_at: null, wishlist_zlacnenie: false, wishlist_zlacnenie_suhlas_at: null, odhlasit_token: 'tok', ...x });
const spusti = async (p, posielat = true, nastav = {}) => { const s = db([p], nastav), maily = []; const v = await upozornenia({ supabase: s, posielat, posli: async m => { maily.push(m); }, teraz, pauza: 0, log: () => {} }); return { v, maily, zapisy: s.zapisy }; };

test('pošle sa len so súhlasom, najviac raz denne, náhľad nič nepošle ani nezapíše', async () => {
  const ok = await spusti(pref());
  assert.equal(ok.maily.length, 1);
  assert.deepEqual(ok.zapisy.map(x => x[0]), ['upozornenia_poslane', 'notification_prefs']);
  assert.equal((await spusti(pref({ upozornenia: false }))).maily.length, 0);
  assert.equal((await spusti(pref({ upozornenia_suhlas_at: null }))).maily.length, 0);
  assert.equal((await spusti(pref({ upozornenia_poslane_at: '2026-12-29T02:00:00Z' }))).maily.length, 0);
  const nahlad = await spusti(pref(), false);
  assert.deepEqual([nahlad.maily.length, nahlad.zapisy.length, nahlad.v.poslane], [0, 0, 1]);
});

test('e-maily chodia len členom; bez migrácie členstva každému, pri chybe databázy nikomu', async () => {
  const s = rpc => spusti(pref(), true, { rpc });
  const zadarmo = await s({ data: 1 });
  assert.deepEqual([zadarmo.maily.length, zadarmo.zapisy.length, zadarmo.v.bezClenstva], [0, 0, 1]);
  assert.equal((await s({ data: 2 })).maily.length, 1);
  assert.equal((await s({ error: { code: 'PGRST202', message: 'x' } })).maily.length, 1);
  const chyba = await s({ error: { code: '500', message: 'x' } });
  assert.deepEqual([chyba.maily.length, chyba.v.chyby], [0, 1]);
});

test('e-mail: tmavý režim nemení plochy a ani plný e-mail Gmail neskráti (limit 102 kB)', () => {
  const vela = n => Array.from({ length: n }, (_, i) => z(i + 1, { produkt: 'Značka - ' + 'dlhý názov produktu '.repeat(5), obrazok_url: 'https://x.sk/' + 'a'.repeat(150), odkaz_url: 'https://x.sk/' + 'b'.repeat(150) }));
  const m = zostavUpozornenie({ produkty: vela(5), znacky: vela(12), kategorie: vela(5), dalsieZnacky: 3 }, 'tok');
  assert.ok(Buffer.byteLength(m.html) < 100000, String(Buffer.byteLength(m.html)));
  assert.match(m.html, /background-image:linear-gradient\(#ffffff,#ffffff\)/);
  assert.match(m.html, /mail-hlavicka\.png/);
});

test('akcia 1+1: štítok a koľko človek spolu zaplatí', () => {
  const a = (akcia_poznamka, povodna_cena, nova_cena) => akcia({ akcia_poznamka, povodna_cena, nova_cena });
  assert.deepEqual(a('1+1 zadarmo · cena za kus pri kúpe 2 rôznych v rovnakej cene', 16.9, 8.45), { stitok: '1+1 zadarmo', veta: 'Vyber 2 rôzne kusy v rovnakej cene, spolu zaplatíš 16,90 €' });
  assert.equal(a('1+1 zadarmo · cena za kus pri kúpe 2 ks', 10.19, 5.1).veta, 'Vezmi 2 kusy, spolu zaplatíš 10,19 €');
  assert.equal(a('2+1 zadarmo · cena za kus pri kúpe 3 ks', 26.79, 15.65).veta, 'Vezmi 3 kusy, spolu zaplatíš 46,95 €');
  assert.deepEqual(a('*za kus pri kúpe 2 KS', 8.29, 2.99), { stitok: null, veta: 'Cena za kus pri kúpe 2 ks' });
  assert.deepEqual(a(null, 2, 1), { stitok: null, veta: null });
});

test('predmet e-mailu: konkrétny a pravdivý', () => {
  const p = x => zostavPredmet({ produkty: [], znacky: [], kategorie: [], ...x });
  const l = z(1, { produkt: 'Lumene - krém', nova_cena: 9.45 }), y = z(2, { produkt: 'Yves Rocher - pena', zlavnene_percento: 55 });
  assert.equal(p({ produkty: [{ ...l, dovod: 'zlacnelo' }] }), 'Oplatilo sa počkať: Lumene už za 9,45 €');
  assert.equal(p({ produkty: [{ ...l, dovod: 'vratilo' }] }), 'Je to späť: Lumene znova v zľave za 9,45 €');
  assert.equal(p({ znacky: [l] }), 'Lumene: nová zľava −50 %');
  assert.equal(p({ znacky: [l, y] }), 'Lumene a Yves Rocher: nové zľavy až −55 %');
  assert.equal(p({ kategorie: [y, l, l] }), 'Až −55 %: 3 najlepšie zľavy pre teba');
  assert.equal(p({ kategorie: [y, l, l, l, l] }), 'Až −55 %: 5 najlepších zliav pre teba');
});

test('Resend dostane hlavičku na odhlásenie jedným klikom', async () => {
  let o;
  await posliResend({ komu: 'a@b.test', predmet: 'P', html: 'h', text: 't', odhlasit: 'https://talira.sk/x', kluc: 'k', env: { RESEND_API_KEY: 'r' }, posli: async (_, x) => { o = x; return { ok: true }; } });
  assert.equal(JSON.parse(o.body).headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.equal(o.headers['Idempotency-Key'], 'k');
});

test('odhlásenie: otvorenie odkazu nič nemení, odhlási až potvrdenie', async () => {
  const { handler } = createRequire(import.meta.url)('../../netlify/functions/odhlasit.js');
  const f = global.fetch; let volania = 0;
  global.fetch = async () => { volania++; return { ok: true, json: async () => true }; };
  try {
    const q = { t: '11111111-2222-4333-8444-555555555555' };
    assert.equal((await handler({ httpMethod: 'GET', queryStringParameters: { t: '"><script>' } })).statusCode, 400);
    assert.equal((await handler({ httpMethod: 'GET', queryStringParameters: q })).statusCode, 200);
    assert.equal(volania, 0);
    assert.match((await handler({ httpMethod: 'POST', queryStringParameters: q })).body, /Hotovo/);
    assert.equal(volania, 1);
  } finally { global.fetch = f; }
});

test('wishlist: hranica poklesu 5 %, najmenej 0,50 €, pri drahých veciach stačí 10 €', () => {
  assert.deepEqual([4, 10, 40, 200, 900].map(hranicaPoklesu), [0.5, 0.5, 2, 10, 10]);
  const pokles = (pred, po) => vyberZlavy(clovek({ wishlist: [{ zlava_id: 1, cena_pri_pridani: pred, created_at: STARA }] }), [z(1, { nova_cena: po, aktivna_od: STARA })], new Map(), teraz).produkty.length;
  assert.deepEqual([[10, 9.51], [10, 9.5], [40, 38.5], [40, 38], [900, 891], [900, 890], [null, 5], [10, 12]].map(([a, b]) => pokles(a, b)), [0, 1, 0, 1, 0, 1, 0, 0]);
});

test('wishlist: tá istá cena sa neoznámi dvakrát, ani keď sa zľava vráti', () => {
  const w = clovek({ wishlist: [{ zlava_id: 1, cena_pri_pridani: 20, created_at: STARA }] });
  const v = (nova_cena, oznamena, kedy = '2026-12-25T08:00:00Z') => vyberZlavy(w, [z(1, { nova_cena })], new Map([[1, oznamena]]), teraz, new Map([[1, kedy]])).produkty.map(p => [p.dovod, p.predtym]);
  assert.deepEqual(v(10, 10), []);          // rovnaká cena, vrátená z archívu
  assert.deepEqual(v(9.8, 10), []);         // pár centov
  assert.deepEqual(v(12, 10), []);          // zdraželo
  assert.deepEqual(v(9, 10), [['zlacnelo', 10]]);
  assert.deepEqual(v(10, 10, '2026-12-01T08:00:00Z'), [['zlacnelo', 20]]);   // oznámené ešte pred uložením
});

test('wishlist: najviac 10 vecí, najväčší pokles prvý, plný e-mail Gmail neskráti', () => {
  const dlhy = { produkt: 'Značka - ' + 'dlhý názov produktu '.repeat(5), obrazok_url: 'https://x.sk/' + 'a'.repeat(150), odkaz_url: 'https://x.sk/' + 'b'.repeat(150) };
  const zl = Array.from({ length: 13 }, (_, i) => z(i + 1, { ...dlhy, nova_cena: 20 - i }));
  const v = vyberZlavy(clovek({ wishlist: zl.map(x => ({ zlava_id: x.id, cena_pri_pridani: 30, created_at: STARA })) }), zl, new Map(), teraz);
  assert.deepEqual([v.produkty.length, v.dalsieProdukty, v.produkty[0].id], [MAX_WISHLIST, 3, 13]);
  const plny = Array.from({ length: 12 }, (_, i) => z(100 + i, dlhy));
  const m = zostavUpozornenie({ ...v, znacky: plny, kategorie: plny.slice(0, 5), dalsieZnacky: 3 }, 'tok');
  assert.ok(Buffer.byteLength(m.html) < 100000, String(Buffer.byteLength(m.html)));
  assert.match(m.text, /Ďalšie novinky z tvojho wishlistu: 3\./);
});

const LACNEJSIE = { zlavy: [z(1, { produkt: 'Nivea - Creme' }), z(2, { aktivna_od: STARA })], wishlist: [{ id: 1, zlava_id: 2, cena_pri_pridani: 15, created_at: STARA }] };
const WISHLIST = { wishlist_zlacnenie: true, wishlist_zlacnenie_suhlas_at: od.toISOString() };

test('samostatné prepínače: každý posiela len svoju časť, oba spolu jeden e-mail', async () => {
  const maily = async p => (await spusti(pref(p), true, { tabulky: LACNEJSIE })).maily.map(m => [/Z TVOJHO WISHLISTU/.test(m.text), /ZNAČKY, KTORÉ SLEDUJEŠ/.test(m.text)]);
  assert.deepEqual(await maily({ ...WISHLIST, upozornenia: false }), [[true, false]]);
  assert.deepEqual(await maily({}), [[false, true]]);
  assert.deepEqual(await maily(WISHLIST), [[true, true]]);
  assert.deepEqual(await maily({ upozornenia: false }), []);
  assert.deepEqual(await maily({ upozornenia: false, wishlist_zlacnenie: true }), []);   // bez dátumu súhlasu nič
  assert.deepEqual(await maily({ ...WISHLIST, upozornenia_poslane_at: '2026-12-29T02:00:00Z' }), []);
});

test('bez migrácie nič nespadne: starý prepínač funguje ako doteraz, bez stĺpcov sa nepošle nič', async () => {
  const stary = await spusti(pref(), true, { stlpce: ['upozornenia'], tabulky: LACNEJSIE });
  assert.equal(stary.maily.length, 1);
  assert.match(stary.maily[0].text, /Z TVOJHO WISHLISTU/);
  const len = await spusti(pref({ ...WISHLIST, upozornenia: false }), true, { stlpce: ['upozornenia'], tabulky: LACNEJSIE });
  assert.equal(len.maily.length, 0);
  const nic = await spusti(pref(WISHLIST), true, { stlpce: [], tabulky: LACNEJSIE });
  assert.deepEqual([nic.maily.length, nic.zapisy.length, nic.v.chyby], [0, 0, 0]);
});

test('e-mail: pri variantoch s rôznymi cenami je cena „od“', () => {
  const x = { ...z(1, { varianty: [{ nova: 10 }, { nova: 14 }] }), dovod: 'zlacnelo', predtym: 15 };
  const t = y => zostavUpozornenie({ produkty: [y], znacky: [], kategorie: [] }, 'tok').text;
  assert.match(t(x), /od 10,00 €.*Najnižšia cena klesla z 15,00 €/);
  assert.equal(zostavPredmet({ produkty: [x], znacky: [], kategorie: [] }), 'Oplatilo sa počkať: Značka1 už od 10,00 €');
  assert.match(t({ ...x, varianty: [{ nova: 10 }, { nova: 10 }] }), /: 10,00 €.*Zlacnelo z 15,00 €/);
});
