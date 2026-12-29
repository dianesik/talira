// Upozornenia „Daj mi vedieť“. Sieť aj databáza sú napodobené, nič sa neposiela.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { vyberZlavy, sediZnacka, upozornenia, posliResend, jeOdporucanaCena } from '../src/upozornenia.js';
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

function db(prefs) {
  const zapisy = [];
  const data = { notification_prefs: prefs, zlavy: [z(1, { produkt: 'Nivea - Creme' })], user_brands: [{ id: 1, znacka: 'Nivea' }] };
  return { zapisy, auth: { admin: { getUserById: async () => ({ data: { user: { email: 'a@b.test', email_confirmed_at: STARA } } }) } }, from: t => ({
    select: () => { const filtre = []; const q = { eq: (k, v) => { if (t === 'notification_prefs') filtre.push([k, v]); return q; }, order: () => q, range: async () => ({ data: (data[t] || []).filter(r => filtre.every(([k, v]) => r[k] === v)) }) }; return q; },
    upsert: async p => { zapisy.push([t, p]); return {}; },
    update: p => ({ eq: async () => { zapisy.push([t, p]); return {}; } }),
  }) };
}
const pref = x => ({ user_id: 'u', upozornenia: true, upozornenia_suhlas_at: od.toISOString(), upozornenia_poslane_at: null, odhlasit_token: 'tok', ...x });
const spusti = async (p, posielat = true) => { const s = db([p]), maily = []; const v = await upozornenia({ supabase: s, posielat, posli: async m => { maily.push(m); }, teraz, pauza: 0, log: () => {} }); return { v, maily, zapisy: s.zapisy }; };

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
