import 'dotenv/config';
import { createStore } from './store.js';
import { ESHOP, ZAKLAD_URL, extrahujVypis, spracujProdukt } from './adapters/douglas.js';
import { jeVyluceny } from './filters.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';
import { MIN_ZLAVA_PERC } from './review-auto.js';

// Douglas.sk — výpredaj /sk/c/sale/05 (SSR, stačí obyčajný HTTPS fetch, feed nemá).
//
// Zber: len produkty so značkou „%“ (filter flags:discountFlag). Produkty bez nej majú zľavu najviac
// okolo 37 % (overené 16. 12. 2026). Radenie podľa ceny, lebo predvolené „Najobľúbenejšie“ sa medzi
// stranami mieša a produkty sa opakujú. Douglas vráti najviac ~51 strán (≈2 450 výsledkov), ďalšie strany
// opakujú predošlé: keď je výsledkov viac, prejde sa zoznam aj od najdrahšieho a výsledky sa spoja.
//
// Zľava = voči pôvodnej cene Douglasu (ako pri ostatných e-shopoch). Douglas uvádza aj najnižšiu cenu
// za 30 dní: --voci-najnizsej počíta % voči nej (prísnejšie, prejde len zopár produktov).
// Ukladá sa len to, čo sa dá objednať (availability AVAILABLE).
//
//   node src/douglas-scraper.js [--dry-run] [--limit N] [--max-stran N] [--voci-najnizsej]

const ZOZNAM = '/sk/c/sale/05';
const FILTER = 'flags:discountFlag';
const NA_STRANU = 48;
const LIMIT_VYSLEDKOV = 2400;     // nad toto Douglas stránky opakuje → druhý prechod od najdrahšieho

function parseArgs(argv) {
  const a = { dryRun: false, limit: Infinity, maxStran: 60, vociNajnizsej: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run')                  a.dryRun = true;
    if (argv[i] === '--limit' && argv[i + 1])     a.limit = parseInt(argv[++i], 10);
    if (argv[i] === '--max-stran' && argv[i + 1]) a.maxStran = parseInt(argv[++i], 10);
    if (argv[i] === '--voci-najnizsej')           a.vociNajnizsej = true;
  }
  return a;
}

const spi = ms => new Promise(r => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function stiahni(url) {
  for (let pokus = 0; pokus < 3; pokus++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'sk-SK,sk;q=0.9', Accept: 'text/html' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) {
      if (pokus === 2) { console.warn(`  WARN ${url}: ${e.message}`); return null; }
      await spi(3000 * (pokus + 1));
    }
  }
  return null;
}

const adresa = (zoradenie, strana) =>
  `${ZAKLAD_URL}${ZOZNAM}?q=${encodeURIComponent(`:${zoradenie}:${FILTER}`)}${strana > 1 ? `&page=${strana}` : ''}`;

/** Prejde výpis po stranách, kým prichádzajú nové produkty. */
async function prejdi(zoradenie, mapa, args) {
  let strany = null, celkom = null, chyba = false;
  for (let n = 1; n <= Math.min(strany ?? args.maxStran, args.maxStran); n++) {
    const html = await stiahni(adresa(zoradenie, n));
    const vypis = html && extrahujVypis(html);
    if (!vypis) { chyba = true; console.warn(`VAROVANIE: ${zoradenie} strana ${n} sa nedala načítať, zoznam môže byť neúplný`); break; }
    strany ??= vypis.strany; celkom ??= vypis.celkom;
    let nove = 0;
    for (const p of vypis.produkty) if (p?.code && !mapa.has(String(p.code))) { mapa.set(String(p.code), p); nove++; }
    if (n === 1 || n % 10 === 0) console.log(`  ${zoradenie} strana ${n}/${strany ?? '?'}: +${nove} → spolu ${mapa.size}${celkom ? ` / ${celkom}` : ''}`);
    if (vypis.produkty.length === 0 || nove === 0) break;   // za limitom Douglas opakuje predošlé strany
    await spi(800);
  }
  return { celkom, chyba };
}

function toRow(p, zlava) {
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
    zlavnene_percento: zlava,
    platna_do: null,                    // Douglas dátum konca neuvádza (docs/scrapery.md)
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
  console.log(`Douglas scraper | filter: ≥${MIN_ZLAVA_PERC} % voči ${args.vociNajnizsej ? 'najnižšej cene za 30 dní' : 'pôvodnej cene'}`);
  if (args.dryRun) console.log('(DRY-RUN: žiadne ukladanie do DB)');
  const store = args.dryRun ? null : createStore();

  // === FÁZA 1: zber ===
  console.log('\nFáza 1 — zber z výpredaja (len produkty so zľavou %)...');
  const mapa = new Map();
  const prvy = await prejdi('price-asc', mapa, args);
  let chyba = prvy.chyba;
  if (prvy.celkom && prvy.celkom > LIMIT_VYSLEDKOV && mapa.size < prvy.celkom) {
    console.log(`  Výsledkov je ${prvy.celkom}, Douglas ukáže najviac ~${LIMIT_VYSLEDKOV} → druhý prechod od najdrahšieho`);
    chyba = (await prejdi('price-desc', mapa, args)).chyba || chyba;
  }
  if (prvy.celkom && mapa.size < prvy.celkom * 0.95) console.warn(`VAROVANIE: zozbieraných ${mapa.size} z ${prvy.celkom}, časť ponuky môže chýbať`);

  // === FÁZA 2: filter ===
  console.log(`\nFáza 2 — filter ≥${MIN_ZLAVA_PERC} %...`);
  const spracovane = [...mapa.values()].map(spracujProdukt).filter(Boolean);
  const zlava = p => (args.vociNajnizsej ? p.zlava_voci_najnizsej : p.zlavnene_percento);
  const vyluceneZnacky = await nacitajVyluceneZnacky(ESHOP);
  if (vyluceneZnacky.length) console.log(`  Vylúčené značky (${vyluceneZnacky.length}): ${vyluceneZnacky.join(', ')}`);

  const nadPrahom = spracovane.filter(p => zlava(p) >= MIN_ZLAVA_PERC);
  const nedostupne = nadPrahom.filter(p => !p.dostupny);
  const filtrovane = nadPrahom
    .filter(p => p.dostupny)
    .filter(p => !jeVyluceny({ produkt: p.produkt, kategoria: p.kategoria, znacka: p.znacka }))
    .filter(p => !jeVylucenaZnacka({ znacka: p.znacka, produkt: p.produkt }, vyluceneZnacky))
    .sort((a, b) => zlava(b) - zlava(a))
    .slice(0, args.limit === Infinity ? undefined : args.limit);

  console.log(`  Spracovaných ${spracovane.length}, nad ${MIN_ZLAVA_PERC} %: ${nadPrahom.length}, vypredané vynechané: ${nedostupne.length}, na uloženie: ${filtrovane.length}`);
  if (!args.vociNajnizsej) {
    const ajNajnizsia = filtrovane.filter(p => p.zlava_voci_najnizsej >= MIN_ZLAVA_PERC).length;
    console.log(`  Z nich aj ≥${MIN_ZLAVA_PERC} % voči najnižšej cene za 30 dní: ${ajNajnizsia}`);
  }

  // === FÁZA 3: uloženie ===
  console.log(`\nFáza 3 — ${args.dryRun ? 'výpis (dry-run)' : 'ukladanie do DB'}...`);
  let ulozenych = 0, zlyhane = 0;
  for (let i = 0; i < filtrovane.length; i++) {
    const p = filtrovane[i];
    const naj = p.najnizsia_30d ? ` (najnižšia za 30 dní ${p.najnizsia_30d} €)` : '';
    console.log(`  ${args.dryRun ? '[dry]' : 'ULOŽENÝ'} ${zlava(p)}% | ${p.nova_cena} € ← ${p.povodna_cena} €${naj} | ${p.kategoria || p.druh || '?'}${p.podkategoria ? '/' + p.podkategoria : ''} | ${p.produkt}`);
    if (store) {
      try { ulozenych += (await store.upsertProdukty([toRow(p, zlava(p))])).length; }
      catch (e) { zlyhane++; console.warn(`  WARN upsert: ${e.message}`); }
    }
  }

  console.log(`\n${'='.repeat(50)}`);
  console.log(args.dryRun ? `NA ULOŽENIE (dry-run): ${filtrovane.length}` : `CELKOVO ULOŽENÝCH: ${ulozenych}`);
  if (chyba) console.log('POZOR: zber skončil predčasne pre chybu siete');
  if (zlyhane) {
    // beh, ktorý nič neuložil, nesmie v denníku vyzerať ako v poriadku
    console.error(`CHYBA: ${zlyhane} z ${filtrovane.length} produktov sa nepodarilo uložiť`);
    process.exitCode = 1;
  }
  console.log('='.repeat(50));
}

main().catch(e => { console.error(e); process.exit(1); });
