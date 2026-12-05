import 'dotenv/config';
import { chromium } from 'playwright-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
chromium.use(StealthPlugin());
import { createStore } from './store.js';
import { extrahujUrlZListingu, extrahujDetail, kuponoveCenyZJsonLd } from './adapters/vivantis.js';
import {
  nacitajOdtieneVivantis, suOdtieneVivantis, farbyOdtienovVivantis, zostavVariantyVivantis,
} from './odtiene.js';
import { jeVyluceny } from './filters.js';
import { createClient } from '@supabase/supabase-js';
import { efektivnaZlavaVivantis } from './adapters/vivantis.js';
import { zaistiAkciuKupon } from './akcia-kupon.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';

// Zacni s parfumami a licenim, dalsie kategorie mozno pridat sem.
const KATEGORIE_DEFAULT = [
  { url: 'https://www.vivantis.sk/parfumy/', nazov: 'Parfumy', kategoria: 'Parfum' },
  // Líčenie zatiaľ vypnuté (rozhodnutie 5. 12. 2026): zľavy tam nie sú dosť veľké.
  // { url: 'https://www.vivantis.sk/kozmetika/dekorativna-kozmetika/', nazov: 'Líčenie', kategoria: 'Dekoratívna kozmetika' },
];

// Ostatne kategorie (pridaj cez --kategoria alebo odkomentuj)
const VSETKY_KATEGORIE = [
  ...KATEGORIE_DEFAULT,
  { url: 'https://www.vivantis.sk/kozmetika/kozmetika-pre-starostlivost-o-plet/', nazov: 'Pleť', kategoria: 'Pleťová kozmetika' },
  { url: 'https://www.vivantis.sk/kozmetika/telova-kozmetika/', nazov: 'Telo', kategoria: 'Telová kozmetika' },
  { url: 'https://www.vivantis.sk/kozmetika/vlasova-kozmetika/', nazov: 'Vlasy', kategoria: 'Vlasová kozmetika' },
  { url: 'https://www.vivantis.sk/kozmetika/dentalna-starostlivost/', nazov: 'Zuby', kategoria: 'Dentálna starostlivosť' },
];

function parseArgs(argv) {
  const a = {
    minRrpZlava: 40,
    dryRun: false,
    limit: Infinity,
    kategorieFilter: null,
    vsetky: false,
    znacky: null, // null = vsetky; inak pole stringov (lowercase)
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--min-rrp' && argv[i + 1]) a.minRrpZlava = parseInt(argv[++i], 10);
    if (argv[i] === '--dry-run') a.dryRun = true;
    if (argv[i] === '--limit' && argv[i + 1]) a.limit = parseInt(argv[++i], 10);
    if (argv[i] === '--kategoria' && argv[i + 1]) a.kategorieFilter = argv[++i].toLowerCase();
    if (argv[i] === '--vsetky') a.vsetky = true;
    if (argv[i] === '--znacky' && argv[i + 1]) a.znacky = argv[++i].split(',').map(s => s.trim().toLowerCase());
  }
  return a;
}


function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

// Inicializuje Playwright browser + context s realistickymi nastaveniami.
async function startBrowser() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    viewport: { width: 1440, height: 900 },
    locale: 'sk-SK',
  });
  // Blokuj iba media/fonty — CSS a skripty nechaj, Vivantis ich pouziva pre session validaciu.
  await context.route('**/*', route => {
    const typ = route.request().resourceType();
    if (['image', 'media', 'font'].includes(typ)) {
      route.abort();
    } else {
      route.continue();
    }
  });
  // Uvod: navstiv domovsku stranku aby sme dostali session cookies
  const page = await context.newPage();
  await page.goto('https://www.vivantis.sk/', { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(2500);
  // Zavrieme uvodnú stránku — detailové stránky otvárame samostatne
  await page.close().catch(() => {});
  return { browser, context };
}

// Nacita HTML stranky cez Playwright.
// Pouziva zdielanu stranku alebo otvori novu (pre paralel).
// poNacitani(page) — volitelne: spusti sa na nacitanej stranke pred odchodom z nej;
// vtedy funkcia vrati { html, extra }.
async function fetchHtml(urlOrPage, url, poNacitani) {
  const page = typeof urlOrPage === 'string' ? null : urlOrPage;
  const targetUrl = page ? url : urlOrPage;
  const pg = page || null;

  // Toto by nemalo nastat — interny error
  if (!pg) throw new Error('fetchHtml vyzaduje Playwright page objekt');

  for (let pokus = 0; pokus < 3; pokus++) {
    try {
      const resp = await pg.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      if (!resp || resp.status() === 404) return null;
      if (resp.status() === 403) throw new Error('HTTP 403');
      await pg.waitForTimeout(600);
      const html = await pg.content();
      const extra = poNacitani ? await poNacitani(pg).catch(() => null) : undefined;
      pg.goto('about:blank', { waitUntil: 'commit' }).catch(() => {});
      return poNacitani ? { html, extra } : html;
    } catch (e) {
      if (pokus === 2) { console.warn(`  WARN ${targetUrl}: ${e.message}`); return null; }
      await sleep(3000 * (pokus + 1));
    }
  }
  return null;
}

// Zberie URL produktov z listingových strán danej kategorie.
// limit: zastaví po nazbieraní dostatočného počtu (pre testovanie)
async function zberUrlKategorie(katUrl, page, limit = Infinity) {
  const urls = new Set();
  const DELAY = 1200;

  for (let pageNum = 1; pageNum <= 500; pageNum++) {
    const url = pageNum === 1 ? katUrl : `${katUrl}?page=${pageNum}`;
    const html = await fetchHtml(page, url);
    if (!html) {
      console.log(`  strana ${pageNum}: chyba, zastavujem`);
      break;
    }

    const pageUrls = extrahujUrlZListingu(html, katUrl);
    if (pageUrls.length === 0) {
      console.log(`  strana ${pageNum}: 0 URL → koniec listingu`);
      break;
    }

    const predTym = urls.size;
    pageUrls.forEach(u => urls.add(u));
    console.log(`  strana ${pageNum}: ${pageUrls.length} URL (spolu: ${urls.size})`);

    if (urls.size === predTym) {
      console.log(`  Žiadne nové URL → koniec listingu`);
      break;
    }

    if (urls.size >= limit) {
      console.log(`  Dosiahnutý limit ${limit} URL`);
      break;
    }

    await sleep(DELAY);
  }

  return [...urls];
}

// Produkt s odtieňmi: hlavná cena = najlacnejší odtieň, všetky odtiene do detail.varianty.
function pouziOdtiene(detail, html, { stav, farby }) {
  const kupony = kuponoveCenyZJsonLd(html);
  const cenaPar = p => kupony.get((p.code || '').toLowerCase()) ?? p.cena;
  const zostava = zostavVariantyVivantis(stav, { cenaPar, farby });
  if (!zostava || !zostava.najlacnejsiPar) return;
  const par = zostava.najlacnejsiPar;
  const poKupone = kupony.get((par.code || '').toLowerCase()) ?? null;
  const rrp = par.rrp || detail.povodna_cena;
  detail.varianty          = zostava.varianty;
  detail.povodna_cena      = rrp;
  detail.nova_cena         = par.cena;
  detail.zlavnene_percento = rrp && par.cena < rrp ? Math.floor(((rrp - par.cena) / rrp) * 100) : 0;
  detail.cena_po_kupone    = poKupone && poKupone < par.cena ? poKupone : null;
  detail.kupon_zlava_perc  = detail.cena_po_kupone ? Math.round(((par.cena - detail.cena_po_kupone) / par.cena) * 100) : null;
  console.log(`    odtiene: ${zostava.varianty.length} (s farbou ${zostava.varianty.filter(v => v.farba).length}), najlacnejší ${zostava.najlacnejsi.nazov} ${zostava.najlacnejsi.nova} €`);
}

// Akcia e-shopu pre kupón 10VIVA (extra 10 % „do vypredania zásob"); nastaví sa v main().
let AKCIA_10VIVA = null;
const jeKupon10Viva = kod => String(kod || '').toUpperCase().startsWith('10VIVA');

function toRow(detail, kat) {
  return {
    ...(AKCIA_10VIVA && jeKupon10Viva(detail.kupon_kod) ? { eshop_akcia_id: AKCIA_10VIVA.id } : {}),
    eshop: 'Vivantis',
    produkt: detail.produkt,
    alza_url: detail.url,
    odkaz_url: detail.url,
    obrazok_url: detail.obrazok_url,
    alza_kategoria: kat.nazov,
    alza_podkategoria: null,
    kategoria: kat.kategoria,
    podkategoria: null,
    potrebuje_kategoriu: false,
    povodna_cena: detail.povodna_cena,
    nova_cena: detail.nova_cena,
    zlavnene_percento: detail.zlavnene_percento,
    kupon_kod: detail.kupon_kod,
    kupon_zlava_perc: detail.kupon_zlava_perc,
    cena_po_kupone: detail.cena_po_kupone,
    pocet_kusov: null,
    status: 'new',
    ...(detail.varianty ? { varianty: detail.varianty } : {}),
  };
}

async function spracujKategoriu({ kat, args, store, context, vyluceneZnacky = [] }) {
  console.log(`\n${'='.repeat(50)}`);
  console.log(`KATEGÓRIA: ${kat.nazov}`);
  console.log(`${'='.repeat(50)}`);

  // Faza 1: Zber URL (jedna stranka po druhej, sekvenenne)
  console.log('\nFáza 1 — zber URL z listingov...');
  const listingPage = await context.newPage();
  const urls = await zberUrlKategorie(kat.url, listingPage, args.limit);
  await listingPage.close().catch(() => {});

  const obmedz = args.limit < urls.length ? urls.slice(0, args.limit) : urls;
  console.log(`Fáza 1 hotová: ${obmedz.length} produktov${args.limit < Infinity ? ` (limit: ${args.limit})` : ''}`);

  if (obmedz.length === 0) return 0;

  // Faza 2: Detail stranky sekvenenne (1 stranka, Playwright)
  // Paralel by zrychil ale zvysil spotrebu pamate — zatial sekvenenne
  console.log(`\nFáza 2 — detailové stránky (filter ≥${args.minRrpZlava}% od RRP)...`);

  const detailPage = await context.newPage();
  const DELAY = 1000;
  let spracovanych = 0;
  let sRrp = 0;
  let ulozenych = 0;

  for (let i = 0; i < obmedz.length; i++) {
    // Pri kozmetike s odtieňmi prečítame zo stránky všetky odtiene + farby ich krúžkov.
    const nacitane = await fetchHtml(detailPage, obmedz[i], async pg => {
      const stav = await nacitajOdtieneVivantis(pg);
      if (!suOdtieneVivantis(stav)) return null;
      return { stav, farby: await farbyOdtienovVivantis(pg, stav) };
    });
    const html = nacitane?.html;
    if (!html) { spracovanych++; await sleep(DELAY); continue; }

    const detail = extrahujDetail(html, obmedz[i]);
    if (detail && nacitane.extra) pouziOdtiene(detail, html, nacitane.extra);
    spracovanych++;
    if (detail) sRrp++;

    if (detail && jeVyluceny({ produkt: detail.produkt, kategoria: kat.kategoria, znacka: detail.brand })) {
      if (spracovanych % 50 === 0) console.log(`  (vylúčené: ${detail.produkt})`);
      await sleep(DELAY); continue;
    }

    if (detail && jeVylucenaZnacka({ znacka: detail.brand, produkt: detail.produkt }, vyluceneZnacky)) {
      if (spracovanych % 50 === 0) console.log(`  (vylúčená značka: ${detail.produkt})`);
      await sleep(DELAY); continue;
    }

    // --znacky je jednorazový CLI výber (napr. npm run vivantis:luxus), nie trvalý filter
    if (args.znacky && detail) {
      const brand = (detail.brand || detail.produkt || '').toLowerCase();
      const povolena = args.znacky.some(z => brand.includes(z) || detail.produkt.toLowerCase().includes(z));
      if (!povolena) { await sleep(DELAY); continue; }
    }

    // produkt, ktorý dosiahne minimum až vďaka kódu (napr. 35 % + 10VIVA), sa tiež berie
    if (detail && efektivnaZlavaVivantis(detail) >= args.minRrpZlava) {
      if (store) {
        try {
          const res = await store.upsertDoKatalogu([toRow(detail, kat)]);
          ulozenych += (res.staging + res.snapshots);
        } catch (e) {
          console.warn(`  WARN upsert: ${e.message}`);
        }
      }
      const prefix = args.dryRun ? '[dry]' : 'ULOZENY';
      const efekt = efektivnaZlavaVivantis(detail);
      console.log(`  ${prefix} ${detail.zlavnene_percento}%${efekt > detail.zlavnene_percento ? ` (s kódom ${detail.kupon_kod}: ${efekt}%)` : ''} | ${detail.nova_cena} € (RRP: ${detail.povodna_cena} €) | ${detail.produkt}`);
    }

    if (spracovanych % 50 === 0 || i === obmedz.length - 1) {
      console.log(`  Pokrok: ${spracovanych}/${obmedz.length} | s RRP: ${sRrp} | uložených: ${ulozenych}`);
    }

    await sleep(DELAY);
  }

  await detailPage.close().catch(() => {});
  console.log(`\n${kat.nazov} SÚHRN: spracovaných ${spracovanych}, s RRP ${sRrp}, uložených ${ulozenych}`);
  return ulozenych;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.dryRun && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    console.error('Chyba: skopíruj scraper/.env.example → scraper/.env a vyplň SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  const zdroj = args.vsetky ? VSETKY_KATEGORIE : KATEGORIE_DEFAULT;
  const kategorie = args.kategorieFilter
    ? zdroj.filter(k => k.nazov.toLowerCase().includes(args.kategorieFilter))
    : zdroj;

  if (kategorie.length === 0) {
    console.error(`Žiadna kategória nezodpovedá filtru: ${args.kategorieFilter}`);
    process.exit(1);
  }

  const store = args.dryRun ? null : createStore();
  // Brand blocklist (eshop_vylucene_znacky, eshop = 'Vivantis') — načíta sa aj pri --dry-run
  const vyluceneZnacky = await nacitajVyluceneZnacky('Vivantis');
  if (vyluceneZnacky.length) console.log(`Vylúčené značky (${vyluceneZnacky.length}): ${vyluceneZnacky.join(', ')}`);

  console.log(`Vivantis scraper | filter: ≥${args.minRrpZlava}% od RRP | kategórie: ${kategorie.map(k => k.nazov).join(', ')}`);
  if (args.dryRun) console.log('(DRY-RUN: žiadne ukladanie do DB)');

  // Akcia e-shopu pre kupón 10VIVA (vytvorí sa / nájde); produkty s týmto kódom sa s ňou prepoja
  if (!args.dryRun) {
    AKCIA_10VIVA = await zaistiAkciuKupon({
      supabase: createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY),
      eshop: 'Vivantis', kupon: '10VIVA', nazov: 'Kupón 10VIVA', zlavaText: 'Kupón 10VIVA',
      odkazUrl: 'https://www.vivantis.sk/zlava-na-heslo/',
    });
  }

  const { browser, context } = await startBrowser();

  let celkoveUlozene = 0;
  try {
    for (const kat of kategorie) {
      const ulozene = await spracujKategoriu({ kat, args, store, context, vyluceneZnacky });
      celkoveUlozene += ulozene;
    }
  } finally {
    await browser.close();
  }

  console.log(`\n${'='.repeat(50)}`);
  console.log(`CELKOVO ULOŽENÝCH: ${celkoveUlozene}`);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
