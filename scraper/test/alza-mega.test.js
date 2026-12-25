import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kodVyhovuje, najdiKategorie, obnovVarianty, zaistiMegaAkciu } from '../src/alza-mega.js';
import { CONFIG } from '../src/config.mega.js';
import { extrahujProdukt } from '../src/adapters/alza.js';
import { archivujSkoncene } from '../src/archivuj-skoncene.js';
import { deaktivujNevidene } from '../src/deaktivuj-nevidene.js';
import { JOBY } from '../src/nocny-beh.js';

/** Falošná databáza: filtre eq/lt/in naozaj filtrujú, update naozaj mení. */
function db(tabulky) {
  return { from(t) {
    const f = []; let patch = null, vloz = null;
    const b = {
      select: () => b, order: () => b, range: () => b,
      eq: (k, v) => (f.push(r => r[k] === v), b), lt: (k, v) => (f.push(r => r[k] != null && r[k] < v), b), in: (k, v) => (f.push(r => v.includes(r[k])), b),
      update: p => (patch = p, b), insert: p => (vloz = p, b),
      then(ok, ko) {
        const riadky = tabulky[t] ??= [];
        if (vloz) { const n = { id: 99, ...vloz }; riadky.push(n); return Promise.resolve({ data: [n], error: null }).then(ok, ko); }
        const data = riadky.filter(r => f.every(x => x(r)));
        if (patch) data.forEach(r => Object.assign(r, patch));
        return Promise.resolve({ data: data.map(r => ({ ...r })), error: null }).then(ok, ko);
      },
    };
    return b;
  } };
}
const ticho = () => {};

test('kód vyhovuje podľa čísla 40, 45, 50', () => {
  const ano = k => kodVyhovuje(k, CONFIG.cislaKodov);
  for (const k of ['VYPREDAJ40SK', 'VYPREDAJ45SK', 'VYPREDAJ50SK', 'mega50']) assert.ok(ano(k), k);
  for (const k of ['VYPREDAJ5SK', 'VYPREDAJ35SK', 'VYPREDAJ140', 'VYPREDAJ', null]) assert.ok(!ano(k), k);
});

test('podkategórie z event stránky, bez opakovania', () => {
  const k = najdiKategorie('<a href="/beauty/mega-vypredaj/18852918-e49.htm"><a href="/beauty/mega-vypredaj/18852918-e49.htm"><a href="/mega-vypredaj/18876334-e49.htm"><a href="/mega-vypredaj/e49.htm">', CONFIG.nazvyPodlaId);
  assert.deepEqual(k.map(x => x.nazov), ['Beauty', 'Potraviny']);
  assert.equal(k[0].url, 'https://www.alza.sk/beauty/mega-vypredaj/18852918-e49.htm');
});

test('číslo v kóde sa nečíta ako cena', () => {
  const p = extrahujProdukt({ id: '1', href: '/tv-d1.htm', html: `<a class="name" href="/tv-d1.htm">Televizor</a>
    <div data-coupon-code="VYPREDAJ40">VYPREDAJ40 <span class="coupon-block__price">537,90&nbsp;€</span></div>
    <span class="js-price-box__primary-price__value">896,50&nbsp;€</span>` });
  assert.equal(p.kupon_kod, 'VYPREDAJ40');
  assert.equal(p.cena_po_kupone, 537.9);
  assert.equal(p.povodna_cena, 896.5);
});

test('varianty staršej karty sa zosúladia s novou akciou', () => {
  const varianty = ['a', 'b', 'c'].map(url => ({ url, nova: 5, stara: 10 }));
  const videne = new Map([['a', { nova: 6, stara: 12 }], ['b', { nova: 7, stara: 14 }]]);
  assert.deepEqual(obnovVarianty({ odkaz_url: 'a', varianty }, videne).map(v => [v.url, v.nova]), [['a', 6], ['b', 7]]);
  assert.equal(obnovVarianty({ odkaz_url: 'a', varianty }, new Map([['a', { nova: 6, stara: 12 }]])), null);
  assert.equal(obnovVarianty({ odkaz_url: 'c', varianty }, videne), null);        // a, b sa uvoľnia
  assert.equal(obnovVarianty({ odkaz_url: 'c', varianty }, new Map()), undefined);
});

test('akcia: vlastný záznam, Alza dni sa nedotkne', async () => {
  const t = { eshop_akcie: [{ id: 5, eshop: 'Alza', nazov_akcie: 'Alza dni', platna_do: '2026-12-23' }] };
  const termin = { platna_od: '2026-12-25', platna_do: '2027-01-25' };
  const volaj = () => zaistiMegaAkciu({ supabase: db(t), termin, nazov: CONFIG.nazovAkcie, odkazUrl: CONFIG.eventUrl, log: ticho });
  assert.equal((await volaj()).id, 99);
  assert.equal((await volaj()).platna_do, '2027-01-25');
  assert.equal(t.eshop_akcie.length, 2);
  assert.equal(t.eshop_akcie[0].platna_do, '2026-12-23');
});

test('skončené zľavy idú do archívu, dnešný posledný deň a bez dátumu nie', async () => {
  const z = (id, platna_do) => ({ id, eshop: 'Alza', produkt_id: id, je_aktivna: true, platna_do });
  const t = { zlavy: [z(1, '2026-12-23'), z(2, '2026-12-25'), z(3, null)], produkty_katalog: [{ id: 1, je_aktivny: true }] };
  await archivujSkoncene(db(t), { dnes: '2026-12-25', dryRun: true, log: ticho });
  assert.ok(t.zlavy[0].je_aktivna);
  const v = await archivujSkoncene(db(t), { dnes: '2026-12-25', log: ticho });
  assert.equal(v.archivovanych, 1);
  assert.deepEqual(t.zlavy.map(x => x.je_aktivna), [false, true, true]);
  assert.equal(t.zlavy[0].archiv_dovod, 'skoncene');
  assert.equal(t.produkty_katalog[0].je_aktivny, false);
});

test('nevidené: úloha Mega výpredaj nesiaha na zľavy Alza dní', async () => {
  const t = { zlavy: [
    { id: 1, eshop: 'Alza', odkaz_url: 'x', je_aktivna: true, kupon_kod: 'ALZADNI50' },
    { id: 2, eshop: 'Alza', odkaz_url: 'y', je_aktivna: true, kupon_kod: 'VYPREDAJ40SK' },
  ] };
  await deaktivujNevidene(db(t), 'Alza', new Set(['z']), { lenKod: JOBY['alza-mega'].lenKod });
  assert.deepEqual(t.zlavy.map(z => z.je_aktivna), [true, false]);
});
