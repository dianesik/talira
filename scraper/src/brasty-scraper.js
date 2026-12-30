import 'dotenv/config';
import { createStore } from './store.js';
import { ESHOP, ZAKLAD_URL, extrahujVypis, extrahujDetail, spracujProdukt, zlavaPerc } from './adapters/brasty.js';
import { jeVyluceny } from './filters.js';
import { ohranicParfum } from './parfum-cena.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';
import { MIN_ZLAVA_PERC } from './review-auto.js';

// Brasty.sk — výpredaj /vypredaj (~1 200 produktov, 30 na stranu, obyčajné HTML, feed nemá).
//
// Zľava = voči najnižšej cene za 30 dní pred akciou (uvádza ju sám e-shop pri cene).
// Radenie od najlacnejšieho: predvolené „najpredávanejšie“ sa medzi stranami mieša.
// Detail sa otvára len pri produktoch od 40 %: overí cenu a dostupnosť, doplní značku a EAN.
// Pri odmietnutí (403, 429…) sa zber hneď zastaví, ochrana sa neobchádza.
//
//   node src/brasty-scraper.js [--dry-run] [--limit N] [--max-stran N] [--od-strany N]

const VYPIS = '/vypredaj?sort=cheapest';
const PAUZA_MS = 1200;

function parseArgs(argv) {
  const a = { dryRun: false, limit: Infinity, maxStran: 80, odStrany: 1 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run')                   a.dryRun = true;
    if (argv[i] === '--limit' && argv[i + 1])      a.limit = parseInt(argv[++i], 10);
    if (argv[i] === '--max-stran' && argv[i + 1])  a.maxStran = parseInt(argv[++i], 10);
    if (argv[i] === '--od-strany' && argv[i + 1])  a.odStrany = parseInt(argv[++i], 10);
  }
  return a;
}

const spi = ms => new Promise(r => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

class Odmietnute extends Error {}

/** HTML stránky; null = produkt neexistuje (404) alebo sa stránka nedala stiahnuť. */
async function stiahni(url) {
  for (let pokus = 0; pokus < 3; pokus++) {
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
    }
  }
  return null;
}

/** Prejde výpis po stranách. */
async function zberVypisu(args) {
  const mapa = new Map();
  let strany = null, celkom = null, chyba = false;
  const posledna = () => Math.min(strany ?? Infinity, args.odStrany + args.maxStran - 1);
  for (let n = args.odStrany; n <= posledna(); n++) {
    const html = await stiahni(`${ZAKLAD_URL}${VYPIS}${n > 1 ? `&page=${n}` : ''}`);
    const vypis = html && extrahujVypis(html);
    if (!vypis) { chyba = true; console.warn(`VAROVANIE: strana ${n} sa nedala načítať, zoznam je neúplný`); break; }
    strany ??= vypis.strany; celkom ??= vypis.celkom;
    let nove = 0;
    for (const p of vypis.produkty) if (!mapa.has(p.id)) { mapa.set(p.id, p); nove++; }
    if (n === args.odStrany || n % 10 === 0) console.log(`  strana ${n}/${strany}: +${nove} → spolu ${mapa.size}${celkom ? ` / ${celkom}` : ''}`);
    if (!vypis.produkty.length) break;
    if (n < posledna()) await spi(PAUZA_MS);
  }
  return { mapa, celkom, chyba, cely: args.odStrany === 1 && args.maxStran >= (strany ?? 0) };
}

function toRow(p) {
  return {
    eshop: ESHOP,
    produkt: p.produkt,
    znacka: p.znacka,
    alza_url: p.url,
    odkaz_url: p.url,
    obrazok_url: p.obrazok_url,
    alza_kategoria: p.druh || 'Výpredaj',
    kategoria: p.kategoria,
    podkategoria: p.podkategoria,
    typ_parfumu: p.typ_parfumu,
    potrebuje_kategoriu: !p.kategoria || !p.podkategoria,
    popis: p.popis,
    povodna_cena: p.povodna_cena,
    nova_cena: p.nova_cena,
    zlavnene_percento: p.zlavnene_percento,
    platna_do: null,                    // Brasty koniec akcie neuvádza (docs/scrapery.md)
    kupon_kod: null,
    kupon_zlava_perc: null,
    cena_po_kupone: null,
    pocet_kusov: null,
    status: 'new',
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.dryRun && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    console.error('Chyba: skopíruj scraper/.env.example → scraper/.env a vyplň SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }
  console.log(`Brasty scraper | filter: ≥${MIN_ZLAVA_PERC} % voči najnižšej cene za 30 dní`);
  if (args.dryRun) console.log('(DRY-RUN: žiadne ukladanie do DB)');
  const store = args.dryRun ? null : createStore();

  // === FÁZA 1: výpis ===
  console.log('\nFáza 1 — zber z výpredaja...');
  const { mapa, celkom, chyba: chybaVypisu, cely } = await zberVypisu(args);
  let chyba = chybaVypisu;
  if (cely && celkom && mapa.size < celkom * 0.95) console.warn(`VAROVANIE: zozbieraných ${mapa.size} z ${celkom}, časť ponuky môže chýbať`);

  const karty = [...mapa.values()];
  const nadPrahom = karty.filter(k => zlavaPerc(k.nova, k.povodna) >= MIN_ZLAVA_PERC);
  const kandidati = nadPrahom.slice(0, args.limit === Infinity ? undefined : args.limit);
  console.log(`  Spracovaných ${karty.length}, od ${MIN_ZLAVA_PERC} %: ${nadPrahom.length}, na overenie: ${kandidati.length}`);

  // === FÁZA 2: overenie na stránke produktu ===
  console.log('\nFáza 2 — overenie ceny a dostupnosti na stránke produktu...');
  const vyluceneZnacky = await nacitajVyluceneZnacky(ESHOP);
  if (vyluceneZnacky.length) console.log(`  Vylúčené značky (${vyluceneZnacky.length}): ${vyluceneZnacky.join(', ')}`);
  const pocty = { necitatelne: 0, vypredane: 0, podPrahom: 0, vylucene: 0, drahyParfum: 0 };
  const filtrovane = [];
  for (let i = 0; i < kandidati.length; i++) {
    if (i) await spi(PAUZA_MS);
    if (i && i % 25 === 0) console.log(`  … ${i}/${kandidati.length}`);
    let html;
    try { html = await stiahni(new URL(kandidati[i].cesta, ZAKLAD_URL).toString()); }
    catch (e) {   // odmietnutie: čo je overené, sa uloží, ďalej sa nepokračuje
      chyba = true; console.warn(`VAROVANIE: Brasty odmieta požiadavky (${e.message}), overovanie zastavené`); break;
    }
    const p = spracujProdukt(kandidati[i], extrahujDetail(html));
    if (!p) { pocty.necitatelne++; continue; }
    if (!p.dostupny) { pocty.vypredane++; continue; }
    if (p.zlavnene_percento < MIN_ZLAVA_PERC) { pocty.podPrahom++; continue; }
    if (jeVyluceny({ produkt: p.produkt, kategoria: p.kategoria, znacka: p.znacka })
      || jeVylucenaZnacka({ znacka: p.znacka, produkt: p.produkt }, vyluceneZnacky)) { pocty.vylucene++; continue; }
    if (!ohranicParfum(p).riadok) { pocty.drahyParfum++; continue; }   // to isté pravidlo má store.js; tu aby sedel aj dry-run
    filtrovane.push(p);
  }
  filtrovane.sort((a, b) => b.zlavnene_percento - a.zlavnene_percento);
  console.log(`  Vynechané: vypredané ${pocty.vypredane}, na detaile pod ${MIN_ZLAVA_PERC} % ${pocty.podPrahom}, vylúčené ${pocty.vylucene}, parfum od 1 €/ml ${pocty.drahyParfum}, nečitateľné ${pocty.necitatelne}`);

  // === FÁZA 3: uloženie ===
  console.log(`\nFáza 3 — ${args.dryRun ? 'výpis (dry-run)' : 'ukladanie do DB'}...`);
  let ulozenych = 0, zlyhane = 0;
  for (const p of filtrovane) {
    console.log(`  ${args.dryRun ? '[dry]' : 'ULOŽENÝ'} ${p.zlavnene_percento}% | ${p.nova_cena} € ← ${p.povodna_cena} € (30 dní) | ${p.kategoria ? `${p.kategoria}/${p.podkategoria || '?'}` : '?'} | EAN ${p.ean || '–'} | ${p.produkt}${args.dryRun ? ` | ${p.url}` : ''}`);
    if (store) {
      try { ulozenych += (await store.upsertProdukty([toRow(p)])).length; }
      catch (e) { zlyhane++; console.warn(`  WARN upsert: ${e.message}`); }
    }
  }

  console.log(`\n${'='.repeat(50)}`);
  console.log(args.dryRun ? `NA ULOŽENIE (dry-run): ${filtrovane.length}` : `CELKOVO ULOŽENÝCH: ${ulozenych}`);
  if (chyba || zlyhane) {
    // neúplný beh nesmie v denníku vyzerať v poriadku ani archivovať nevidené zľavy
    if (chyba) console.error('CHYBA: zber skončil predčasne, zoznam je neúplný');
    if (zlyhane) console.error(`CHYBA: ${zlyhane} z ${filtrovane.length} produktov sa nepodarilo uložiť`);
    process.exitCode = 1;
  }
  console.log('='.repeat(50));
}

main().catch(e => { console.error(e instanceof Odmietnute ? `CHYBA: Brasty odmieta požiadavky (${e.message})` : e); process.exit(1); });
