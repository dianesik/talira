import 'dotenv/config';
import https from 'https';
import http from 'http';
import { writeFileSync } from 'fs';
import { createStore } from './store.js';
import {
  extrahujUrlZListingu,
  extrahujProduktyZListingu,
  extrahujDetail,
  extrahujObrazokZDetailu,
} from './adapters/tetadrogeria.js';
import { jeVyluceny } from './filters.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';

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
    maxStran: 150,   // zľavová sekcia má ~65 strán (po 60 produktov); strop 50 orezával ~20 % ponuky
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

// Brand blocklist: znacky-blocklist.js (tabuľka eshop_vylucene_znacky, eshop = 'Teta Drogéria').

// Plain HTTPS fetch — nahrada za Playwright.
// Tetadrogerie.sk je SSR (PHP/WebSupport), nevyzaduje JS ani session cookies.
// SSL cert webu je pre *.r1.websupport.sk -> rejectUnauthorized: false.
function _fetchRaw(url) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const mod = parsed.protocol === 'https:' ? https : http;
    const req = mod.request({
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      method: 'GET',
      rejectUnauthorized: false,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,*/*',
        'Accept-Language': 'sk-SK,sk;q=0.9',
      },
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const loc = res.headers.location.startsWith('http')
          ? res.headers.location
          : `${parsed.origin}${res.headers.location}`;
        resolve(_fetchRaw(loc));
        return;
      }
      if (res.statusCode === 404) { resolve(null); return; }
      if (res.statusCode >= 400) { reject(new Error(`HTTP ${res.statusCode}`)); return; }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', c => data += c);
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.setTimeout(20000, () => { req.destroy(); reject(new Error('timeout')); });
    req.end();
  });
}

async function fetchHtml(url) {
  for (let pokus = 0; pokus < 3; pokus++) {
    try {
      const html = await _fetchRaw(url);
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

async function zberProduktovZListingov(args) {
  const produkty = new Map(); // url → produkt data
  const urlSet   = new Set();
  let prazdnychPoSebe = 0;
  let koniecPrirodzeny = false;

  for (let pageNum = 1; pageNum <= args.maxStran; pageNum++) {
    const url = listingUrl(pageNum);
    console.log(`  listing strana ${pageNum}: ${url}`);
    const html = await fetchHtml(url);

    if (!html) {
        console.log(`    chyba, zastavujem`);
      console.warn(`VAROVANIE: zber Tety skončil predčasne (chyba na strane ${pageNum}) — zoznam môže byť neúplný`);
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
        koniecPrirodzeny = true;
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

  if (!koniecPrirodzeny && produkty.size < args.limit && urlSet.size >= args.maxStran * 50) {
    console.warn(`VAROVANIE: dosiahnutý strop ${args.maxStran} strán — zoznam môže byť neúplný (zvýš --max-strani)`);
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

  let ulozenych = 0;

  {
    // === FAZA 1: Zber zo stránok listingu ===
    console.log('\nFáza 1 — zbieranie produktov z /zlava/ listingov...');
    const produktyMap = await zberProduktovZListingov(args);

    const vsetkyUrl   = [...produktyMap.keys()];
    const sListingInfo = [...produktyMap.values()].filter(Boolean).length;
    console.log(`\nFáza 1 hotová: ${vsetkyUrl.length} URL, ${sListingInfo} s cenovými info z listingu`);

    // === FAZA 2: Detail stránky (voliteľné) ===
    let finalneProdukty = [];

    if (args.detailMode) {
      console.log(`\nFáza 2 — detail stránky (${vsetkyUrl.length} produktov)...`);
      let sprac = 0;

      for (const url of vsetkyUrl) {
        const html = await fetchHtml(url);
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

    } else {
      // Bez detail mode: použi len listing info
      finalneProdukty = [...produktyMap.values()].filter(Boolean);
    }

    // === FAZA 3: Filter + zoradenie podľa % zľavy ===
    console.log(`\nFáza 3 — filter ≥${args.minZlava}% a zoradenie...`);

    const vyluceneZnacky = await nacitajVyluceneZnacky('Teta Drogéria');
    if (vyluceneZnacky.length > 0) {
      console.log(`  Vylúčené značky (${vyluceneZnacky.length}): ${vyluceneZnacky.join(', ')}`);
    }

    const filtrovane = finalneProdukty
      .filter(p => p.zlavnene_percento >= args.minZlava)
      .filter(p => !jeVyluceny({ produkt: p.produkt, kategoria: KATEGORIA }))
      .filter(p => !jeVylucenaZnacka({ produkt: p.produkt }, vyluceneZnacky))
      .sort((a, b) => b.zlavnene_percento - a.zlavnene_percento)
      // --limit platí na počet produktov po filtrácii (nie len na zber URL)
      .slice(0, args.limit === Infinity ? undefined : args.limit);

    // Vône / odtiene / veľkosti toho istého produktu sa spoja automaticky po skončení
    // scrapera (store.js → zluc-staging.js), rovnako ako pri všetkých ostatných e-shopoch.
    console.log(`Po filtrácii: ${filtrovane.length} produktov (z ${finalneProdukty.length} celkom)`);

    // Karta v zozname niekedy fotku nemá → dotiahni ju z detailu produktu
    const bezFotky = filtrovane.filter(p => !p.obrazok_url && p.url);
    if (bezFotky.length > 0) {
      console.log(`  ${bezFotky.length} produktov bez fotky v zozname — hľadám fotku v detaile...`);
      for (const p of bezFotky) {
        const html = await fetchHtml(p.url);
        p.obrazok_url = html ? extrahujObrazokZDetailu(html) : null;
        console.log(`    ${p.obrazok_url ? 'fotka nájdená' : 'FOTKA CHÝBA'}: ${p.produkt}`);
        await sleep(800);
      }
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

  }

  console.log(`\n${'='.repeat(50)}`);
  console.log(`CELKOVO ULOŽENÝCH: ${ulozenych}`);
  console.log('='.repeat(50));
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
