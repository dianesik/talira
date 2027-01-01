import 'dotenv/config';
import { createStore } from './store.js';
import { jeVyluceny } from './filters.js';
import { ohranicParfum } from './parfum-cena.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';
import { MIN_ZLAVA_PERC } from './review-auto.js';
import { jeVeterinarne, zlavaPerc } from './lekaren-liek.js';

// Spoločný beh lekární a Lookfantastic (VIP lekáreň, Medikament, Benu…): výpis zliav → detail len pri kandidátoch od 40 % → uloženie.
// Čítanie stránok má každá lekáreň vlastné (adapters/viplekaren.js, adapters/medikament.js).
//
// Lieky: na predpis sa nezbierajú. Voľnopredajné a nejasné sa len vypíšu a spočítajú, do Skenera sa
// NEUKLADAJÚ, kým sa neoveria pravidlá reklamy na lieky (potom prepínač --aj-lieky).
//
// Nula zliav pri funkčnej stránke nie je chyba (akcie sú nárazové). Chyba je odmietnutie (403, 429…),
// nečitateľný výpis alebo keď sa väčšina detailov nedá prečítať.
//
// Prepínače: [--dry-run] [--limit N] [--max-stran N] [--aj-lieky]

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const spi = ms => new Promise(r => setTimeout(r, ms));

export function parseArgs(argv) {
  const a = { dryRun: false, limit: Infinity, maxStran: Infinity, ajLieky: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run')                  a.dryRun = true;
    if (argv[i] === '--aj-lieky')                 a.ajLieky = true;
    if (argv[i] === '--limit' && argv[i + 1])     a.limit = parseInt(argv[++i], 10);
    if (argv[i] === '--max-stran' && argv[i + 1]) a.maxStran = parseInt(argv[++i], 10);
  }
  return a;
}

class Odmietnute extends Error {}

/** Sťahovač s pauzou medzi KAŽDÝMI dvomi požiadavkami. Vracia HTML; null = neexistuje alebo sa nedá stiahnuť. */
function vytvorStahovac(pauzaMs) {
  let posledna = 0;
  return async function stiahni(url) {
    for (let pokus = 0; pokus < 3; pokus++) {
      await spi(Math.max(0, posledna + pauzaMs - Date.now()));
      try {
        const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'sk-SK,sk;q=0.9', Accept: 'text/html' }, signal: AbortSignal.timeout(30000) });
        if ([401, 403, 429].includes(r.status)) throw new Odmietnute(`HTTP ${r.status}`);
        if (r.status === 404 || r.status === 410) return null;
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return await r.text();
      } catch (e) {
        if (e instanceof Odmietnute) throw e;
        if (pokus === 2) { console.warn(`  WARN ${url}: ${e.message}`); return null; }
        await spi(3000 * (pokus + 1));
      } finally { posledna = Date.now(); }
    }
    return null;
  };
}

/** Kam s overeným produktom: 'ulozit' | 'liek' | dôvod vynechania. */
export function roztried(p, { ajLieky = false, vyluceneZnacky = [] } = {}) {
  if (!p.dostupny) return 'vypredané';
  if (p.zlavnene_percento < MIN_ZLAVA_PERC) return `po overení pod ${MIN_ZLAVA_PERC} %`;
  if (p.na_predpis) return 'na predpis';
  if (jeVeterinarne(p.cesta) || jeVyluceny({ produkt: p.produkt, kategoria: p.kategoria, znacka: p.znacka })
    || jeVylucenaZnacka({ znacka: p.znacka, produkt: p.produkt }, vyluceneZnacky)) return 'vylúčené (zvieratá, značky)';
  if (!ohranicParfum(p).riadok) return 'parfum od 1 €/ml';
  return p.liek && !ajLieky ? 'liek' : 'ulozit';
}

export function toRow(p, eshop) {
  return {
    eshop,
    produkt: p.produkt,
    znacka: p.znacka,
    alza_url: p.url,
    odkaz_url: p.url,
    obrazok_url: p.obrazok_url,
    alza_kategoria: (p.cesta || []).join(' › ') || 'Zľavy',
    kategoria: p.kategoria,
    podkategoria: p.podkategoria,
    potrebuje_kategoriu: !p.kategoria || !p.podkategoria,
    // stĺpec ean ani označenie lieku v databáze nie je, preto sú v popise (na webe sa popis neukazuje)
    popis: [p.liek === 'liek' ? 'VOĽNOPREDAJNÝ LIEK' : p.liek ? 'MOŽNO LIEK' : null, p.ean ? `EAN ${p.ean}` : null, p.exspiracia ? `exspirácia ${p.exspiracia}` : null, p.popis].filter(Boolean).join(' | ') || null,
    povodna_cena: p.povodna_cena,
    nova_cena: p.nova_cena,
    zlavnene_percento: p.zlavnene_percento,
    platna_do: null,                    // koniec akcie lekáreň neuvádza (docs/scrapery.md)
    kupon_kod: null,
    kupon_zlava_perc: null,
    cena_po_kupone: null,
    pocet_kusov: null,
    ...(p.akcia_typ ? { akcia_typ: p.akcia_typ, akcia_poznamka: p.akcia_poznamka || null } : {}),   // 1+1, odporúčaná cena: web to musí napísať
    status: 'new',
  };
}

const riadok = p => `${p.zlavnene_percento}% | ${p.nova_cena} € ← ${p.povodna_cena} € | ${p.kategoria ? `${p.kategoria}/${p.podkategoria || '?'}` : '?'} | ${p.produkt}${p.exspiracia ? ` (exspirácia ${p.exspiracia})` : ''} | ${p.url}`;

/**
 * @param {object} o
 * @param {string} o.eshop
 * @param {number} o.pauzaMs   pauza medzi požiadavkami
 * @param {(stiahni, args) => Promise<{ karty: object[], chyba: boolean }>} o.zberVypisu  karta = { url, nova, povodna }
 * @param {(karta, html) => object|null} o.spracuj   null = stránka sa nedá prečítať
 */
export async function spustiLekaren({ eshop, pauzaMs, zberVypisu, spracuj }) {
  const args = parseArgs(process.argv.slice(2));
  if (!args.dryRun && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    console.error('Chyba: skopíruj scraper/.env.example → scraper/.env a vyplň SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }
  console.log(`${eshop} scraper | filter: ≥${MIN_ZLAVA_PERC} %${args.dryRun ? ' (DRY-RUN: žiadne ukladanie do DB)' : ''}`);
  const stiahni = vytvorStahovac(pauzaMs);
  const store = args.dryRun ? null : createStore();
  let chyba = false;

  console.log('\nFáza 1 — výpis zliav...');
  let karty = [];
  try { ({ karty, chyba } = await zberVypisu(stiahni, args)); }
  catch (e) {
    if (!(e instanceof Odmietnute)) throw e;
    chyba = true; console.error(`CHYBA: ${eshop} odmieta požiadavky (${e.message}), zber zastavený`);
  }
  const nadPrahom = karty.filter(k => zlavaPerc(k.nova, k.povodna) >= MIN_ZLAVA_PERC);
  const kandidati = nadPrahom.slice(0, args.limit === Infinity ? undefined : args.limit);
  console.log(`  Vo výpise ${karty.length} zliav, podľa výpisu od ${MIN_ZLAVA_PERC} %: ${nadPrahom.length}, na overenie: ${kandidati.length}`);

  console.log('\nFáza 2 — overenie na stránke produktu...');
  const vyluceneZnacky = await nacitajVyluceneZnacky(eshop);
  const ulozit = [], lieky = [], pocty = {};
  let necitatelne = 0;
  for (let i = 0; i < kandidati.length; i++) {
    if (i && i % 10 === 0) console.log(`  … ${i}/${kandidati.length}`);
    let html;
    try { html = await stiahni(kandidati[i].url); }
    catch (e) { chyba = true; console.error(`CHYBA: ${eshop} odmieta požiadavky (${e.message}), overovanie zastavené`); break; }
    const p = html && spracuj(kandidati[i], html);
    if (!p) { necitatelne++; console.warn(`  nečitateľné: ${kandidati[i].url}`); continue; }
    const kam = roztried(p, { ajLieky: args.ajLieky, vyluceneZnacky });
    if (kam === 'ulozit') ulozit.push(p);
    else if (kam === 'liek') lieky.push(p);
    else pocty[kam] = (pocty[kam] || 0) + 1;
  }
  if (necitatelne >= 3 && necitatelne > kandidati.length / 2) { chyba = true; console.error('CHYBA: väčšina stránok produktov sa nedá prečítať, asi sa zmenil web'); }
  console.log(`  Vynechané: ${Object.entries(pocty).map(([k, n]) => `${k} ${n}`).join(', ') || 'nič'}${necitatelne ? `, nečitateľné ${necitatelne}` : ''}`);

  console.log(`\nFáza 3 — ${args.dryRun ? 'výpis (dry-run)' : 'ukladanie do DB'}...`);
  const podlaZlavy = (a, b) => b.zlavnene_percento - a.zlavnene_percento;
  let ulozenych = 0, zlyhane = 0;
  for (const p of ulozit.sort(podlaZlavy)) {
    console.log(`  ${args.dryRun ? '[dry]' : 'ULOŽENÝ'} ${riadok(p)}`);
    if (!store) continue;
    try { ulozenych += (await store.upsertProdukty([toRow(p, eshop)])).length; }
    catch (e) { zlyhane++; console.warn(`  WARN upsert: ${e.message}`); }
  }
  if (lieky.length) console.log(`\n  Lieky bokom, neuložené (${lieky.filter(p => p.liek === 'liek').length} liekov, ${lieky.filter(p => p.liek !== 'liek').length} nejasných):`);
  for (const p of lieky.sort(podlaZlavy)) console.log(`  [${p.liek}] ${riadok(p)}`);

  console.log(`\n${'='.repeat(50)}`);
  console.log(args.dryRun ? `NA ULOŽENIE (dry-run): ${ulozit.length}` : `CELKOVO ULOŽENÝCH: ${ulozenych}`);
  if (!ulozit.length && !chyba) console.log(`Dnes tu nie je nič od ${MIN_ZLAVA_PERC} %, stránka funguje.`);
  if (zlyhane) console.error(`CHYBA: ${zlyhane} z ${ulozit.length} produktov sa nepodarilo uložiť`);
  if (chyba || zlyhane) process.exitCode = 1;   // neúplný beh nesmie v denníku vyzerať v poriadku ani archivovať nevidené
}
