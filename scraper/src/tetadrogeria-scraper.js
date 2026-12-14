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
  extrahujPlatnostDoDetailu,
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
    if (argv[i] === '--dump-detail' && argv[i + 1]) a.dumpDetail = argv[++i];   // uloží HTML detailu produktu (ladenie)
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

/** Detail produktu hlási, že tovar sa už nepredáva (červený text pod názvom). */
export function jeMimoPonuky(html) {
  return /Tovar\s+už\s+nie\s+je\s+v\s+ponuke/i.test(html);
}

/** Produkty mimo ponuky: z „Nové“ / „Čaká na publikovanie“ ich vyradí (zamietnuté so štítkom), web stiahne do archívu. */
async function stiahniNedostupne(urls) {
  const { createClient } = await import('@supabase/supabase-js');
  const { updateSoStitkami } = await import('./review-auto.js');
  const { updateZlavy } = await import('./archiv-dovod.js');
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data } = await sb.from('scraper_produkty').select('id, status').in('odkaz_url', urls).in('status', ['new', 'approved']);
  for (const r of data || []) await updateSoStitkami(sb, { status: 'rejected', stitky: ['nie je v ponuke'] }, r.id);
  const { error } = await updateZlavy(sb, { je_aktivna: false, archiv_dovod: 'recheck' }, q => q.in('odkaz_url', urls).eq('je_aktivna', true));
  console.log(`  Mimo ponuky: ${urls.length} (vyradené zo Skenera ${(data || []).length}${error ? ', WARN web: ' + error.message : ''})`);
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
    platna_do: p.platna_do,
    // Teta klub cena a akcia 1+1 — len keď existujú (aby upsert nepadol pred spustením migrácie 20261130)
    ...(p.klubova_cena   ? { klubova_cena:   p.klubova_cena }   : {}),
    ...(p.akcia_typ      ? { akcia_typ:      p.akcia_typ }      : {}),
    ...(p.akcia_poznamka ? { akcia_poznamka: p.akcia_poznamka } : {}),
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

  if (args.dumpDetail) {
    const html = await fetchHtml(args.dumpDetail);
    if (!html) { console.error('Detail sa nepodarilo stiahnuť.'); process.exit(1); }
    writeFileSync('tetadrogeria-detail.html', html, 'utf8');
    console.log(`Detail uložený: tetadrogeria-detail.html (${html.length} znakov), platnosť: ${extrahujPlatnostDoDetailu(html)}`);
    return;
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

        const zListingu = produktyMap.get(url);
        if (zListingu && (zListingu.klubova_cena || zListingu.akcia_typ)) {
          // detail klubovú cenu ani 1+1 nepozná → nechaj údaje z listingu
          finalneProdukty.push(zListingu);
        } else if (detail) {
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
      .filter(p => !/\/produkty\/(Pes|Kocka|Macka)-/i.test(p.url || '')) // krmivo a potreby pre zvieratá
      .filter(p => !jeVyluceny({ produkt: p.produkt, kategoria: KATEGORIA }))
      .filter(p => !jeVylucenaZnacka({ produkt: p.produkt }, vyluceneZnacky))
      .sort((a, b) => b.zlavnene_percento - a.zlavnene_percento)
      // --limit platí na počet produktov po filtrácii (nie len na zber URL)
      .slice(0, args.limit === Infinity ? undefined : args.limit);

    // Vône / odtiene / veľkosti toho istého produktu sa spoja automaticky po skončení
    // scrapera (store.js → zluc-staging.js), rovnako ako pri všetkých ostatných e-shopoch.
    console.log(`Po filtrácii: ${filtrovane.length} produktov (z ${finalneProdukty.length} celkom)`);

    // Detail každého produktu, ktorý prešiel filtrom (typicky pár desiatok):
    //  - dátum konca zľavy ("Cena platí do DD.MM.RRRR"); ak chýba → bez dátumu (docs/scrapery.md)
    //  - fotka, ak ju karta v zozname nemá
    //  - „Tovar už nie je v ponuke“ → neukladá sa (zoznam zliav ho ešte ukazuje)
    const dnes = new Date().toISOString().slice(0, 10);
    const nedostupne = [];
    console.log(`  Načítavam detail ${filtrovane.length} produktov (platnosť zľavy, fotky)...`);
    const platne = [];
    for (const p of filtrovane) {
      const html = p.url ? await fetchHtml(p.url) : null;
      const datum = html ? extrahujPlatnostDoDetailu(html) : null;
      if (!p.obrazok_url && html) {
        p.obrazok_url = extrahujObrazokZDetailu(html);
        if (!p.obrazok_url) console.log(`    FOTKA CHÝBA: ${p.produkt}`);
      }
      if (html && jeMimoPonuky(html)) {
        console.log(`    PRESKOČENÉ (už nie je v ponuke): ${p.produkt}`);
        nedostupne.push(p.url);
        continue;
      }
      if (datum && datum < dnes) {
        console.log(`    PRESKOČENÉ (zľava skončila ${datum}): ${p.produkt}`);
        continue;
      }
      p.platna_do = datum || null;
      p.platnost_zdroj = datum ? 'web' : 'neuvedená';
      platne.push(p);
      await sleep(800);
    }
    filtrovane.length = 0;
    filtrovane.push(...platne);
    if (nedostupne.length && !args.dryRun) await stiahniNedostupne(nedostupne);

    // === FAZA 4: Uloženie do Supabase ===
    console.log(`\nFáza 4 — ukladanie do DB...`);
    for (const p of filtrovane) {
      const prefix = args.dryRun ? '[dry]' : 'ULOZENY';
      const klubInfo = (p.akcia_typ ? ` | ${p.akcia_typ} (bežná ${p.bezna_cena} €)` : '')
        + (p.klubova_cena ? ` | klub ${p.klubova_cena} €` : '');
      console.log(`  ${prefix} ${p.zlavnene_percento}% | ${p.nova_cena} € → ${p.povodna_cena} € | do ${p.platna_do} (${p.platnost_zdroj})${klubInfo} | ${p.produkt}`);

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
