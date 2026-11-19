import 'dotenv/config';
import { chromium } from 'playwright-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import { writeFileSync } from 'fs';
import { createClient } from '@supabase/supabase-js';
chromium.use(StealthPlugin());
import { createStore } from './store.js';
import {
  extrahujUrlZListingu,
  extrahujProduktyZListingu,
  extrahujDetail,
  extrahujObrazokZDetailu,
} from './adapters/tetadrogeria.js';
import { jeVyluceny } from './filters.js';

// Tetadrogeria.sk — sekcia /zlava/
// Stránka nepodporuje radenie podľa % zľavy → scrapujeme všetko a radíme sami.
// SSL certifikát webu je vystavený pre *.r1.websupport.sk (nie pre www.tetadrogeria.sk)
// → Playwright musí bežať s ignoreHTTPSErrors: true.

const ZAKLAD_URL = 'https://www.tetadrogerie.sk';
// Paginovanie: ?nparams=page;N;zlava;true;active_filter;true (N je 0-indexovany)
const ZLAVA_URL  = `${ZAKLAD_URL}/produkty/?nparams=page;0;zlava;true;active_filter;true`;

// Kategorie mapovanie pre Supabase
const KATEGORIA = 'Drogéria';

function parseArgs(argv) {
  const a = {
    minZlava: 40,
    dryRun: false,
    limit: Infinity,
    dumpHtml: false,     // --dump-html: uloži listing HTML na debug
    detailMode: false,   // --detail: navštivy každú detail stránku (pomalé, presnejšie)
    maxStran: 50,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--min-zlava' && argv[i + 1])  a.minZlava   = parseInt(argv[++i], 10);
    if (argv[i] === '--dry-run')                    a.dryRun     = true;
    if (argv[i] === '--limit' && argv[i + 1])       a.limit      = parseInt(argv[++i], 10);
    if (argv[i] === '--dump-html')                  a.dumpHtml   = true;
    if (argv[i] === '--detail')                     a.detailMode = true;
    if (argv[i] === '--max-strani' && argv[i + 1]) a.maxStran   = parseInt(argv[++i], 10);
  }
  return a;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// Načíta zoznam vylúčených kozmetických značiek z Supabase.
// Pri dry-run alebo keď chýbajú env, vráti prázdne pole.
async function nacitajVyluceneZnacky() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return [];
  try {
    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data } = await sb.from('kozmetika_vylucene_znacky').select('znacka');
    return data ? data.map(r => r.znacka.toLowerCase()) : [];
  } catch { return []; }
}

function jeVylucenaZnacka(nazov, vyluceneZnacky) {
  if (!vyluceneZnacky.length) return false;
  const n = nazov.toLowerCase();
  return vyluceneZnacky.some(z => n.includes(z));
}

async function startBrowser() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,  // tetadrogeria.sk ma SSL cert pre *.r1.websupport.sk
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    viewport: { width: 1440, height: 900 },
    locale: 'sk-SK',
  });
  // Blokuj iba media/fonty — CSS a skripty nechaj pre session validaciu
  await context.route('**/*', route => {
    const typ = route.request().resourceType();
    if (['image', 'media', 'font'].includes(typ)) route.abort();
    else route.continue();
  });
  // Uvod: navstiv domovsku stranku pre session cookies
  const page = await context.newPage();
  await page.goto(ZAKLAD_URL, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(2000);
  await page.close().catch(() => {});
  return { browser, context };
}

async function fetchHtml(page, url) {
  for (let pokus = 0; pokus < 3; pokus++) {
    try {
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      if (!resp || resp.status() === 404) return null;
      if (resp.status() === 403) throw new Error('HTTP 403');
      await page.waitForTimeout(800);
      const html = await page.content();
      page.goto('about:blank', { waitUntil: 'commit' }).catch(() => {});
      return html;
    } catch (e) {
      if (pokus === 2) { console.warn(`  WARN ${url}: ${e.message}`); return null; }
      await sleep(3000 * (pokus + 1));
    }
  }
  return null;
}

// Vrati URL listingovej stranky pre dane cislo (1-indexovane)
function listingUrl(pageNum) {
  return `${ZAKLAD_URL}/produkty/?nparams=page;${pageNum - 1};zlava;true;active_filter;true`;
}

// Kontrola ci je listing prazdny (vsetky URL su duplicaty alebo ziadne URL)
function jeNovychUrl(novaSet, existujuce) {
  for (const u of novaSet) {
    if (!existujuce.has(u)) return true;
  }
  return false;
}

async function zberProduktovZListingov(page, args) {
  const produkty = new Map(); // url → produkt data
  const urlSet   = new Set();
  let prazdnychPoSebe = 0;

  for (let pageNum = 1; pageNum <= args.maxStran; pageNum++) {
    const url = listingUrl(pageNum);
    console.log(`  listing strana ${pageNum}: ${url}`);
    const html = await fetchHtml(page, url);

    if (!html) {
      console.log(`    chyba, zastavujem`);
      break;
    }

    // Debug dump prvej stranky
    if (args.dumpHtml && pageNum === 1) {
      const dumpPath = `tetadrogeria-listing-p1.html`;
      try {
        writeFileSync(dumpPath, html, 'utf8');
        console.log(`  HTML dump: ${dumpPath}`);
      } catch (e) {
        console.warn(`  WARN dump: ${e.message}`);
      }
    }

    // Extrakcia produktov z listingu
    const noveProdukty = extrahujProduktyZListingu(html);
    const noveUrl      = extrahujUrlZListingu(html);

    // Kontrola ci sme na konci
    const noveUrlSet = new Set(noveUrl);
    if (noveProdukty.length === 0 && !jeNovychUrl(noveUrlSet, urlSet)) {
      prazdnychPoSebe++;
      if (prazdnychPoSebe >= 2) {
        console.log(`    žiadne nové produkty 2x po sebe → koniec`);
        break;
      }
    } else {
      prazdnychPoSebe = 0;
    }

    // Ulož produkty z listingu (obsahuju ceny + % zľavy)
    for (const p of noveProdukty) {
      if (p.url && !produkty.has(p.url)) {
        produkty.set(p.url, p);
        urlSet.add(p.url);
      }
    }
    // Ulož aj URL bez detailov (pre detail mode)
    for (const u of noveUrl) {
      urlSet.add(u);
      if (!produkty.has(u)) {
        produkty.set(u, null); // placeholder
      }
    }

    console.log(`    produkty s cenami: ${noveProdukty.length}, URL celkom: ${noveUrl.length} → spolu ${produkty.size}`);

    if (produkty.size >= args.limit) {
      console.log(`    dosiahnutý limit ${args.limit}`);
      break;
    }

    await sleep(1200);
  }

  return produkty;
}

function toRow(p) {
  return {
    eshop: 'Teta Drogéria',
    produkt: p.produkt,
    alza_url: p.url,
    odkaz_url: p.url,
    obrazok_url: p.obrazok_url || null,
    alza_kategoria: 'Zľavy',
    alza_podkategoria: null,
    kategoria: KATEGORIA,
    podkategoria: null,
    potrebuje_kategoriu: true,
    povodna_cena: p.povodna_cena,
    nova_cena: p.nova_cena,
    zlavnene_percento: p.zlavnene_percento,
    kupon_kod: null,
    kupon_zlava_perc: null,
    cena_po_kupone: null,
    pocet_kusov: null,
    status: 'new',
    // vône/odtiene toho istého produktu (každý s vlastnou fotkou), ak sa zlúčili
    ...(Array.isArray(p.varianty) && p.varianty.length ? { varianty: p.varianty } : {}),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.dryRun && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    console.error('Chyba: skopíruj scraper/.env.example → scraper/.env a vyplň SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  console.log(`Teta Drogéria scraper | filter: ≥${args.minZlava}% | mode: ${args.detailMode ? 'detail' : 'listing'}`);
  if (args.dryRun)   console.log('(DRY-RUN: žiadne ukladanie do DB)');
  if (args.dumpHtml) console.log('(--dump-html: uloží listing HTML na disk)');
  console.log(`Upozornenie: SSL cert webu je pre *.r1.websupport.sk → používame ignoreHTTPSErrors`);

  const store = args.dryRun ? null : createStore();
  const { browser, context } = await startBrowser();

  let ulozenych = 0;

  try {
    // === FAZA 1: Zber zo stránok listingu ===
    console.log('\nFáza 1 — zbieranie produktov z /zlava/ listingov...');
    const listPage = await context.newPage();
    const produktyMap = await zberProduktovZListingov(listPage, args);
    await listPage.close().catch(() => {});

    const vsetkyUrl   = [...produktyMap.keys()];
    const sListingInfo = [...produktyMap.values()].filter(Boolean).length;
    console.log(`\nFáza 1 hotová: ${vsetkyUrl.length} URL, ${sListingInfo} s cenovými info z listingu`);

    // === FAZA 2: Detail stránky (voliteľné) ===
    let finalneProdukty = [];

    if (args.detailMode) {
      console.log(`\nFáza 2 — detail stránky (${vsetkyUrl.length} produktov)...`);
      const detailPage = await context.newPage();
      let sprac = 0;

      for (const url of vsetkyUrl) {
        const html = await fetchHtml(detailPage, url);
        sprac++;

        if (!html) { await sleep(1000); continue; }
        const detail = extrahujDetail(html, url);

        if (detail) {
          finalneProdukty.push(detail);
        } else if (produktyMap.get(url)) {
          // Fallback: použi listing info ak detail zlyhal
          finalneProdukty.push(produktyMap.get(url));
        }

        if (sprac % 25 === 0) {
          console.log(`  Pokrok: ${sprac}/${vsetkyUrl.length} | nájdených: ${finalneProdukty.length}`);
        }
        await sleep(1000);
      }

      await detailPage.close().catch(() => {});
    } else {
      // Bez detail mode: použi len listing info
      finalneProdukty = [...produktyMap.values()].filter(Boolean);
    }

    // === FAZA 3: Filter + zoradenie podľa % zľavy ===
    console.log(`\nFáza 3 — filter ≥${args.minZlava}% a zoradenie...`);

    const vyluceneZnacky = await nacitajVyluceneZnacky();
    if (vyluceneZnacky.length > 0) {
      console.log(`  Vylúčené značky (${vyluceneZnacky.length}): ${vyluceneZnacky.join(', ')}`);
    }

    const filtrovane = finalneProdukty
      .filter(p => p.zlavnene_percento >= args.minZlava)
      .filter(p => !jeVyluceny({ produkt: p.produkt, kategoria: KATEGORIA }))
      .filter(p => !jeVylucenaZnacka(p.produkt, vyluceneZnacky))
      .sort((a, b) => b.zlavnene_percento - a.zlavnene_percento);

    // Vône / odtiene / veľkosti toho istého produktu sa spoja automaticky po skončení
    // scrapera (store.js → zluc-staging.js), rovnako ako pri všetkých ostatných e-shopoch.
    console.log(`Po filtrácii: ${filtrovane.length} produktov (z ${finalneProdukty.length} celkom)`);

    // Karta v zozname niekedy fotku nemá → dotiahni ju z detailu produktu
    const bezFotky = filtrovane.filter(p => !p.obrazok_url && p.url);
    if (bezFotky.length > 0) {
      console.log(`  ${bezFotky.length} produktov bez fotky v zozname — hľadám fotku v detaile...`);
      const fotoPage = await context.newPage();
      for (const p of bezFotky) {
        const html = await fetchHtml(fotoPage, p.url);
        p.obrazok_url = html ? extrahujObrazokZDetailu(html) : null;
        console.log(`    ${p.obrazok_url ? 'fotka nájdená' : 'FOTKA CHÝBA'}: ${p.produkt}`);
        await sleep(800);
      }
      await fotoPage.close().catch(() => {});
    }

    // === FAZA 4: Uloženie do Supabase ===
    console.log(`\nFáza 4 — ukladanie do DB...`);
    for (const p of filtrovane) {
      const prefix = args.dryRun ? '[dry]' : 'ULOZENY';
      console.log(`  ${prefix} ${p.zlavnene_percento}% | ${p.nova_cena} € → ${p.povodna_cena} € | ${p.produkt}`);

      if (store) {
        try {
          const vlozene = await store.upsertProdukty([toRow(p)]);
          ulozenych += vlozene.length;
        } catch (e) {
          console.warn(`  WARN upsert: ${e.message}`);
        }
      }
    }

  } finally {
    await browser.close();
  }

  console.log(`\n${'='.repeat(50)}`);
  console.log(`CELKOVO ULOŽENÝCH: ${ulozenych}`);
  console.log('='.repeat(50));
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
