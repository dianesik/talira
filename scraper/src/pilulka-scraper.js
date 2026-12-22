import 'dotenv/config';
import https from 'https';
import { createStore } from './store.js';
import { ESHOP, ZAKLAD_URL, extrahujProdukty, extrahujFiltreAkcii, spracujProdukt } from './adapters/pilulka.js';
import { jeVyluceny } from './filters.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';

// Pilulka.sk — sekcia Akcie a zľavy (~1900 produktov, 40 na stranu, Nuxt SSR → stačí obyčajný HTTPS fetch).
//
// Zber: listing radený podľa ceny (/akcie-a-zlavy/najdrahsie). Radenie „najväčšia zľava" má
// stovky produktov s rovnakým % (alebo bez %), takže pri stránkovaní sa premiešajú a ~15 % chýba;
// radenie podľa ceny je stabilné. Navyše prejdeme filtre akcií 1+1 / 2+1 / 3+1 ako poistku.
//
// Akcie 1+1, 2+1, „−35 % pri 2 ks"… sa prepočítajú na cenu za kus (adapters/pilulka.js)
// a % zľavy sa počíta voči pôvodnej cene. Akcia 1+1 = vždy aspoň 50 %, takže prejde vždy.

const LISTING = '/akcie-a-zlavy/najdrahsie';

function parseArgs(argv) {
  const a = { minZlava: 40, dryRun: false, maxStran: 80, limit: Infinity, vsetko: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--min-zlava' && argv[i + 1]) a.minZlava = parseInt(argv[++i], 10);
    if (argv[i] === '--dry-run')                   a.dryRun = true;
    if (argv[i] === '--max-strani' && argv[i + 1]) a.maxStran = parseInt(argv[++i], 10);
    if (argv[i] === '--limit' && argv[i + 1])      a.limit = parseInt(argv[++i], 10);
    if (argv[i] === '--vypis-vsetko')              a.vsetko = true;   // vypíše aj produkty pod hranicou (ladenie)
  }
  return a;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

function _fetchRaw(url, presmerovani = 0) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,*/*',
        'Accept-Language': 'sk-SK,sk;q=0.9',
      },
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && presmerovani < 5) {
        res.resume();
        resolve(_fetchRaw(new URL(res.headers.location, url).toString(), presmerovani + 1));
        return;
      }
      if (res.statusCode >= 400) { res.resume(); reject(new Error(`HTTP ${res.statusCode}`)); return; }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', c => data += c);
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('timeout')));
  });
}

async function fetchHtml(url) {
  for (let pokus = 0; pokus < 3; pokus++) {
    try { return await _fetchRaw(url); }
    catch (e) {
      if (pokus === 2) { console.warn(`  WARN ${url}: ${e.message}`); return null; }
      await sleep(3000 * (pokus + 1));
    }
  }
  return null;
}

// Hranaté zátvorky v ?vt[0]=2 nechávame tak, ako ich posiela web (zakódované server ignoruje).
const sStranou = (cesta, n) => `${ZAKLAD_URL}${cesta}${cesta.includes('?') ? '&' : '?'}page=${n}`;

/** Prejde listing po stranách, kým prichádzajú nové produkty. */
async function zberListingu(cesta, popis, mapa, args, { ajBezNovych = false } = {}) {
  let celkom = null, prazdnych = 0, chyba = false;
  for (let n = 1; n <= args.maxStran; n++) {
    const html = await fetchHtml(sStranou(cesta, n));
    if (!html) { chyba = true; console.warn(`VAROVANIE: ${popis} — strana ${n} sa nestiahla, zoznam môže byť neúplný`); break; }
    const { produkty, celkom: c } = extrahujProdukty(html);
    if (c != null) celkom = c;
    let nove = 0;
    for (const p of produkty) if (p && p.id != null && !mapa.has(p.id)) { mapa.set(p.id, p); nove++; }
    if (n === 1 || n % 10 === 0) console.log(`  ${popis} strana ${n}: ${produkty.length} produktov (+${nove}) → spolu ${mapa.size}${celkom ? ` / ${celkom}` : ''}`);
    if (produkty.length === 0 || (nove === 0 && !ajBezNovych)) { if (++prazdnych >= 2 || produkty.length === 0) break; } else prazdnych = 0;
    if (celkom != null && n * 40 >= celkom) break;
    await sleep(800);
  }
  return { celkom, chyba };
}

function toRow(p) {
  return {
    eshop: ESHOP,
    produkt: p.produkt,
    alza_url: p.url,
    odkaz_url: p.url,
    obrazok_url: p.obrazok_url,
    alza_kategoria: p.kategorie[0] || 'Akcie a zľavy',
    alza_podkategoria: p.kategorie[1] || null,
    kategoria: p.kategorie[0] || null,
    podkategoria: null,                 // zaradí kategorizačná pipeline (store.js)
    potrebuje_kategoriu: true,
    povodna_cena: p.povodna_cena,
    nova_cena: p.nova_cena,
    zlavnene_percento: p.zlavnene_percento,
    platna_do: p.platna_do,
    ...(p.akcia_typ      ? { akcia_typ: p.akcia_typ }           : {}),
    ...(p.akcia_poznamka ? { akcia_poznamka: p.akcia_poznamka } : {}),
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
  console.log(`Pilulka scraper | filter: ≥${args.minZlava}% (vrátane akcií 1+1, 2+1, −X % pri 2 ks…)`);
  if (args.dryRun) console.log('(DRY-RUN: žiadne ukladanie do DB)');
  const store = args.dryRun ? null : createStore();

  // === FÁZA 1: zber ===
  console.log('\nFáza 1 — zber z Akcie a zľavy...');
  const mapa = new Map();
  const { celkom, chyba } = await zberListingu(LISTING, 'listing', mapa, args);
  if (celkom && mapa.size < celkom * 0.95) {
    console.warn(`VAROVANIE: zozbieraných ${mapa.size} z ${celkom} — časť ponuky môže chýbať`);
  }

  // Poistka: filtre akcií x+1 (1+1 nesmie chýbať)
  const prvaHtml = await fetchHtml(`${ZAKLAD_URL}/akcie-a-zlavy/najvacsia-zlava`);
  const filtre = extrahujFiltreAkcii(prvaHtml);
  if (!filtre.some(f => f.nazov === '1+1')) console.log('  (filter 1+1 na webe teraz nie je — žiadna akcia 1+1)');
  for (const f of filtre) {
    const pred = mapa.size;
    await zberListingu(f.url, `filter ${f.nazov}`, mapa, args, { ajBezNovych: true });
    console.log(`  filter ${f.nazov}: web uvádza ${f.pocet ?? '?'} produktov, nových navyše ${mapa.size - pred}`);
  }

  // === FÁZA 2: prepočet akcií a filter ===
  console.log(`\nFáza 2 — prepočet akcií a filter ≥${args.minZlava}%...`);
  const spracovane = [...mapa.values()].map(p => spracujProdukt(p)).filter(Boolean);
  const vyluceneZnacky = await nacitajVyluceneZnacky(ESHOP);
  if (vyluceneZnacky.length) console.log(`  Vylúčené značky (${vyluceneZnacky.length}): ${vyluceneZnacky.join(', ')}`);

  const typy = {};
  for (const p of spracovane) if (p.akcia_typ) typy[p.akcia_typ] = (typy[p.akcia_typ] || 0) + 1;
  console.log(`  Akcie v ponuke: ${Object.entries(typy).map(([k, v]) => `${k}: ${v}`).join(', ') || 'žiadne'}`);

  const nedostupne = spracovane.filter(p => !p.dostupny && p.zlavnene_percento >= args.minZlava);
  const filtrovane = spracovane
    .filter(p => p.zlavnene_percento >= args.minZlava)
    .filter(p => p.dostupny && !p.len_pre_pro)
    .filter(p => !jeVyluceny({ produkt: p.produkt, kategoria: p.kategorie[0], znacka: p.znacka }))
    .filter(p => p.kategorie[0] !== 'Pre maznáčikov')   // krmivá a potreby pre zvieratá Talira neberie
    .filter(p => !jeVylucenaZnacka({ znacka: p.znacka, produkt: p.produkt }, vyluceneZnacky))
    .sort((a, b) => b.zlavnene_percento - a.zlavnene_percento)
    .slice(0, args.limit === Infinity ? undefined : args.limit);

  // platnosť len z akcie e-shopu, inak bez dátumu (docs/scrapery.md)
  for (const p of filtrovane) { p.platnost_zdroj = p.platna_do ? 'akcia' : 'neuvedená'; p.platna_do ||= null; }

  console.log(`  Spracovaných ${spracovane.length}, po filtri ${filtrovane.length}` +
    ` (z toho s akciou ${filtrovane.filter(p => p.akcia_typ).length}, vypredané vynechané: ${nedostupne.length})`);
  for (const p of nedostupne) console.log(`    VYPREDANÉ: ${p.akcia_typ || ''} ${p.zlavnene_percento}% | ${p.produkt}`);

  // === FÁZA 3: uloženie ===
  console.log(`\nFáza 3 — ${args.dryRun ? 'výpis (dry-run)' : 'ukladanie do DB'}...`);
  let ulozenych = 0;
  for (const p of filtrovane) {
    const akcia = p.akcia_typ ? ` | ${p.akcia_typ} (1 ks ${p.bezna_cena} €)` : '';
    console.log(`  ${args.dryRun ? '[dry]' : 'ULOZENY'} ${p.zlavnene_percento}% | ${p.nova_cena} € ← ${p.povodna_cena} € | do ${p.platna_do} (${p.platnost_zdroj})${akcia} | ${p.produkt}`);
    if (store) {
      try { ulozenych += (await store.upsertProdukty([toRow(p)])).length; }
      catch (e) { console.warn(`  WARN upsert: ${e.message}`); }
    }
  }
  if (args.vsetko) {
    console.log('\nPod hranicou (s akciou):');
    for (const p of spracovane.filter(x => x.akcia_typ && x.zlavnene_percento < args.minZlava).sort((a, b) => b.zlavnene_percento - a.zlavnene_percento)) {
      console.log(`  ${p.zlavnene_percento}% | ${p.akcia_typ} | ${p.produkt}`);
    }
  }

  console.log(`\n${'='.repeat(50)}`);
  console.log(args.dryRun ? `NA ULOŽENIE (dry-run): ${filtrovane.length}` : `CELKOVO ULOŽENÝCH: ${ulozenych}`);
  if (chyba) console.log('POZOR: zber skončil predčasne pre chybu siete');
  console.log('='.repeat(50));
}

main().catch(e => { console.error(e); process.exit(1); });
