/**
 * Vivantis Black Friday scraper
 *
 * Fáza 1: Zberie všetky URL produktov z BF listingu
 * Fáza 2: Pre každý produkt navštívi detail, prečíta __INITIAL_STATE__state
 *         a pre každú variantu (odtieň/veľkosť) vypočíta celkovú zľavu od RRP
 *         vrátane kupóna BLACKFRIDAY.
 *
 * Spustenie:
 *   node src/vivantis-bf-scraper.js [volby]
 *
 * Volby:
 *   --min-zlava N     Minimálna celková % zľava od RRP (default: 30)
 *   --limit N         Max počet stránok listingu (default: 200)
 *   --output FILE     JSON súbor pre výsledky (default: vivantis-bf-DATUM.json)
 *   --dry-run         Nič neukladá do DB
 *   --db              Uloží do Supabase (vyžaduje .env)
 *   --url URL         Vlastná BF URL (default: https://www.vivantis.sk/black-friday-akcia/)
 *   --resume          Pokračuj od posledného checkpointu (preskočí spracované produkty)
 */

import 'dotenv/config';
import { chromium } from 'playwright-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
chromium.use(StealthPlugin());
import { writeFileSync, readFileSync, existsSync, appendFileSync } from 'node:fs';
import { createStore } from './store.js';
import { zlucStaging } from './zluc-staging.js';
import { zostavVarianty, percentoZlavy, priemernaFarbaObrazka } from './odtiene.js';

const BF_BASE_URL = 'https://www.vivantis.sk/black-friday-akcia/';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function parseArgs(argv) {
  const a = {
    minZlava: 40,
    limit: 200,
    dryRun: false,
    output: null,
    db: false,
    urlBase: BF_BASE_URL,
    resume: false,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--min-zlava' && argv[i + 1]) a.minZlava = parseInt(argv[++i], 10);
    if (argv[i] === '--limit'    && argv[i + 1]) a.limit    = parseInt(argv[++i], 10);
    if (argv[i] === '--dry-run') a.dryRun = true;
    if (argv[i] === '--output'   && argv[i + 1]) a.output   = argv[++i];
    if (argv[i] === '--db') a.db = true;
    if (argv[i] === '--url'      && argv[i + 1]) a.urlBase  = argv[++i];
    if (argv[i] === '--resume') a.resume = true;
  }
  return a;
}

// Zistí kategóriu z URL produktu
function kategoriazUrl(url) {
  if (/\/parfumy\//.test(url)) return 'Parfum';
  if (/\/bytove-vone|\/svieck/.test(url)) return 'Bytové vône';
  if (/\/kozmetika\/dekorativna/.test(url)) return 'Dekoratívna kozmetika';
  if (/\/kozmetika\//.test(url)) return 'Kozmetika';
  if (/\/vlasova-kozmetika|\/vlasy/.test(url)) return 'Vlasová kozmetika';
  if (/\/hodinky\//.test(url)) return 'Hodinky';
  if (/\/sperky\//.test(url)) return 'Šperky';
  if (/\/modne-doplnky\//.test(url)) return 'Módne doplnky';
  if (/\/pristroje|\/elektronika/.test(url)) return 'Prístroje';
  if (/\/zdravie\//.test(url)) return 'Zdravie';
  return 'Iné';
}

// ─────────────────────────────────────────────────────────────
// FÁZA 1 — zber URL z BF listingových stránok
// ─────────────────────────────────────────────────────────────

async function zberUrlZListingu(page, urlBase, maxStran) {
  const urls = new Set();
  const videno = new Set();

  for (let pageNum = 1; pageNum <= maxStran; pageNum++) {
    const url = pageNum === 1 ? urlBase : `${urlBase}?page=${pageNum}`;

    let success = false;
    for (let pokus = 0; pokus < 3; pokus++) {
      try {
        const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
        if (!resp || resp.status() === 404) {
          console.log(`Strana ${pageNum}: 404 → koniec listingu`);
          return [...urls];
        }
        await page.waitForTimeout(700);
        success = true;
        break;
      } catch (e) {
        if (pokus === 2) { console.warn(`  Strana ${pageNum} zlyhala: ${e.message}`); break; }
        await sleep(3000 * (pokus + 1));
      }
    }
    if (!success) break;

    // Extrahuj URL produktov z kariet
    const pageUrls = await page.evaluate(() => {
      return [...document.querySelectorAll('[data-testid="productCard-Link"]')]
        .map(a => a.href)
        .filter(h => h && h.includes('.html'));
    });

    if (pageUrls.length === 0) {
      console.log(`Strana ${pageNum}: 0 URL → koniec listingu`);
      break;
    }

    const noveUrls = pageUrls.filter(u => !videno.has(u));
    if (noveUrls.length === 0 && pageNum > 1) {
      console.log(`Strana ${pageNum}: žiadne nové URL → koniec`);
      break;
    }
    noveUrls.forEach(u => { videno.add(u); urls.add(u); });
    console.log(`  Listing strana ${pageNum}: ${pageUrls.length} URL (nové: ${noveUrls.length}, spolu: ${urls.size})`);

    await sleep(900);
  }
  return [...urls];
}

// ─────────────────────────────────────────────────────────────
// FÁZA 2 — detail produktu: extrakcia variantov zo stavu stránky
// ─────────────────────────────────────────────────────────────

// Prečíta __INITIAL_STATE__state.productsStore a vráti pole variantov so zľavami
async function extrahujVariantyZDetailu(page) {
  return page.evaluate(() => {
    const state = window['__INITIAL_STATE__state'];
    const prod = state?.productsStore?.product;
    if (!prod) return null;

    const pars = Array.isArray(prod.pars) ? prod.pars : [];
    if (pars.length === 0) return null;

    // Zostavíme mapu: lowercase variantCode → BLACKFRIDAY kupónové dáta
    const bfKupon = {};
    if (Array.isArray(prod.sales)) {
      for (const sale of prod.sales) {
        if (sale.code !== 'BLACKFRIDAY') continue;
        const pieceSales = sale.feedData?.pieceSales || {};
        for (const [code, data] of Object.entries(pieceSales)) {
          bfKupon[code.toLowerCase()] = {
            percent: data.percent,
            priceAfterSale: data.priceAfterSale,
            validTo: data.validTo,
          };
        }
      }
    }

    // Hlavný obrázok produktu (nie variantu/odtieňa)
    const produktObrazok = prod.imgList?.[0]?.url?.replace('%SIZE%', 'w400_h400_fN') || null;
    if (!produktObrazok) console.log(`  [DEBUG img] id=${prod.id} imgList=${JSON.stringify(prod.imgList?.slice(0,2))} images=${JSON.stringify(prod.images?.slice(0,2))}`);

    const varianty = [];

    for (const par of pars) {
      // Preskočiť nedostupné varianty (stock = 0 všade)
      const stock = par.stocks;
      const dostupny = stock && (stock.main > 0 || stock.mailstep > 0);
      if (!dostupny) continue;

      const kod = (par.code || '').toLowerCase();
      const rrp = parseFloat(par.price?.rrpWithVat?.decimal || 0);
      const aktualCena = parseFloat(par.price?.withVat?.decimal || 0);
      if (!aktualCena) continue;

      let novaCena = aktualCena;
      let kupKod = null;
      let kupPercent = null;
      let totalPerc = null;

      // Skontroluj BLACKFRIDAY kupón
      const bf = bfKupon[kod];
      if (bf && bf.priceAfterSale) {
        novaCena = bf.priceAfterSale;
        kupKod = 'BLACKFRIDAY';
        kupPercent = bf.percent;
      }

      // Vypočítaj celkovú zľavu od RRP
      if (rrp > 0 && novaCena < rrp) {
        totalPerc = Math.floor(((rrp - novaCena) / rrp) * 100);
      } else if (!rrp && kupKod) {
        // Bez RRP — zobraz len % kupóna ako odhad
        totalPerc = kupPercent;
      }
      // totalPerc môže byť null ak nemáme RRP ani kupón — do JSON ideme aj tak

      varianty.push({
        variantKod: par.code,
        variantNazov: par.name,     // napr. "Odtieň" alebo "Objem"
        variantHodnota: par.value,  // napr. "MC2" alebo "100 ml"
        rrp: rrp || null,
        aktualCena,
        novaCena: kupKod ? novaCena : aktualCena,
        kuponKod: kupKod,
        kuponPercent: kupPercent,
        totalPerc,
        obrazokUrl: produktObrazok,
        // malý obrázok „šmuhy" odtieňa — z neho sa počíta farba krúžku
        swatchUrl: (par.imgList || []).find(i => i.type === 'variant_miniature')?.url || null,
      });
    }

    return {
      nazov: prod.name,
      brand: typeof prod.brand === 'object' ? (prod.brand?.name || '') : (prod.brand || ''),
      url: prod.urlRelative ? `https://www.vivantis.sk${prod.urlRelative}` : null,
      varianty,
    };
  });
}

// ─────────────────────────────────────────────────────────────
// CHECKPOINT — ukladá/načítava stav pri výpadku
// ─────────────────────────────────────────────────────────────

function checkpointSubor(outputFile) {
  return outputFile.replace(/\.json$/, '') + '.checkpoint.json';
}

function nacitajCheckpoint(cpFile) {
  if (!existsSync(cpFile)) return null;
  try {
    return JSON.parse(readFileSync(cpFile, 'utf8'));
  } catch { return null; }
}

function ulozCheckpoint(cpFile, data) {
  try { writeFileSync(cpFile, JSON.stringify(data, null, 2), 'utf8'); } catch {}
}

// ─────────────────────────────────────────────────────────────
// HLAVNÁ FUNKCIA
// ─────────────────────────────────────────────────────────────

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.db && !args.dryRun && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    console.error('Chyba: pre --db nastav SUPABASE_URL a SUPABASE_SERVICE_ROLE_KEY v scraper/.env');
    process.exit(1);
  }

  const store = (args.db && !args.dryRun) ? createStore() : null;

  // Kozmetika brand filter — ak sú nejaké povolené, sprístupni len tie; inak všetky
  let kozmetikaBrandFilter = null; // null = všetky; Set = len povolené
  if (store) {
    const povolene = await store.nacitajBrandFilterPre('kozmetika');
    if (povolene.length > 0) {
      kozmetikaBrandFilter = new Set(povolene.map(z => z.toLowerCase()));
      console.log(`Kozmetika brand filter: ${povolene.length} povolených značiek`);
    } else {
      console.log('Kozmetika brand filter: žiadne schválené značky → spracúvam všetky kozmetické produkty');
    }
  }

  const outputFile = args.output || `output/vivantis-bf-${new Date().toISOString().slice(0, 10)}.json`;
  const cpFile = checkpointSubor(outputFile);

  // Načítaj checkpoint ak --resume
  let cp = args.resume ? nacitajCheckpoint(cpFile) : null;
  if (cp) {
    console.log(`RESUME: načítavam checkpoint z ${cpFile}`);
    console.log(`  URLs: ${cp.urls?.length || 0} | spracovaných: ${cp.processed?.size || Object.keys(cp.processed || {}).length}`);
  }

  console.log(`Vivantis BF scraper | zľava od RRP ≥${args.minZlava}%`);
  console.log(`URL: ${args.urlBase}`);
  if (args.dryRun) console.log('(DRY-RUN)');

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    viewport: { width: 1440, height: 900 },
    locale: 'sk-SK',
  });
  // Blokuj iba médiá/fonty — skripty potrebujeme pre __INITIAL_STATE__
  await context.route('**/*', route => {
    const typ = route.request().resourceType();
    if (['media', 'font'].includes(typ)) route.abort();
    else route.continue();
  });

  // Warm-up pre session cookies
  const warmPage = await context.newPage();
  await warmPage.goto(args.urlBase, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
  await warmPage.waitForTimeout(2000);
  await warmPage.close();

  const listingPage = await context.newPage();
  const detailPage  = await context.newPage();

  // Obnov stav z checkpointu (ak --resume)
  const vsetkyVarianty = cp?.vsetkyVarianty || [];
  const najdeneVarianty = cp?.najdeneVarianty || [];
  const kupon30Varianty = cp?.kupon30Varianty || [];
  const spracovaneUrls = new Set(cp?.spracovaneUrls || []);
  let pocetProduktov = cp?.pocetProduktov || 0;
  let pocetVariantov = cp?.pocetVariantov || 0;

  try {
    // ── Fáza 1: Zber URL (preskočí ak checkpoint má URLs) ────
    let produktUrls;
    if (cp?.urls?.length > 0) {
      produktUrls = cp.urls;
      console.log(`\n── Fáza 1: Preskočená (${produktUrls.length} URL z checkpointu)`);
      await listingPage.close();
    } else {
      console.log('\n── Fáza 1: Zbieranie URL z listingu ──────────────────');
      produktUrls = await zberUrlZListingu(listingPage, args.urlBase, args.limit);
      console.log(`Fáza 1 hotová: ${produktUrls.length} produktov na spracovanie\n`);
      await listingPage.close();
      // Uloží checkpoint po Fáze 1
      ulozCheckpoint(cpFile, { urls: produktUrls, spracovaneUrls: [], vsetkyVarianty: [], najdeneVarianty: [], pocetProduktov: 0, pocetVariantov: 0 });
    }

    if (produktUrls.length === 0) {
      console.log('Žiadne URL nenájdené.');
      return;
    }

    // ── Fáza 2: Detail každého produktu ──────────────────────
    const zostavajuce = produktUrls.filter(u => !spracovaneUrls.has(u));
    if (spracovaneUrls.size > 0) console.log(`Fáza 2: preskakujem ${spracovaneUrls.size} už spracovaných, zostáva ${zostavajuce.length}`);
    console.log('── Fáza 2: Kontrola variantov na detailných stránkach ─');
    for (let i = 0; i < zostavajuce.length; i++) {
      const url = zostavajuce[i];

      let detail = null;
      for (let pokus = 0; pokus < 3; pokus++) {
        try {
          const resp = await detailPage.goto(url, { waitUntil: 'domcontentloaded', timeout: 50000 });
          if (!resp || resp.status() === 404) break;
          // Počkaj kým Vue/SSR hydratácia nasadí __INITIAL_STATE__
          await detailPage.waitForTimeout(500);
          detail = await extrahujVariantyZDetailu(detailPage);
          if (detail) break;
          await detailPage.waitForTimeout(1000); // extra čas na hydratáciu
          detail = await extrahujVariantyZDetailu(detailPage);
          break;
        } catch (e) {
          if (pokus === 2) { console.warn(`  WARN ${url}: ${e.message}`); break; }
          await sleep(2500 * (pokus + 1));
        }
      }

      if (!detail) {
        spracovaneUrls.add(url);
        if ((i + 1) % 100 === 0) console.log(`  Pokrok: ${i + 1}/${zostavajuce.length}`);
        await sleep(800);
        continue;
      }

      pocetProduktov++;
      const kat = kategoriazUrl(url);

      // Kozmetika brand filter: preskočí kozmetické produkty, ktorých značka nie je povolená
      const jeKozmetika = kat.toLowerCase().includes('kozmetika');
      if (jeKozmetika && kozmetikaBrandFilter !== null) {
        const brandLow = (detail.brand || '').toLowerCase();
        if (!kozmetikaBrandFilter.has(brandLow)) {
          spracovaneUrls.add(url);
          await sleep(850);
          continue;
        }
      }

      pocetVariantov += detail.varianty.length;

      const produktNazov = `${detail.brand} - ${detail.nazov}`.replace(/^-\s+/, '');
      // DB filter: celková zľava od RRP (základná + kupón) ≥ minZlava
      const kvalifikujuce = detail.varianty.filter(v => v.totalPerc != null && v.totalPerc >= args.minZlava);

      // Všetky varianty do JSON
      for (const v of detail.varianty) {
        vsetkyVarianty.push({
          eshop: 'Vivantis',
          brand: detail.brand,
          produkt: produktNazov,
          variantKod: v.variantKod,
          variantNazov: v.variantNazov,
          variantHodnota: v.variantHodnota,
          url,
          obrazokUrl: v.obrazokUrl,
          kategoria: kat,
          rrp: v.rrp,
          aktualCena: v.aktualCena,
          novaCena: v.novaCena,
          zlavnenePercento: v.totalPerc,
          kuponKod: v.kuponKod,
          kuponPercent: v.kuponPercent,
        });
      }

      if (kvalifikujuce.length > 0) {
        console.log(`  ✓ ${produktNazov} → ${kvalifikujuce.length}/${detail.varianty.length} variant(ov) ≥${args.minZlava}%`);
        for (const v of kvalifikujuce) {
          const label = v.variantHodnota ? `[${v.variantHodnota}]` : '';
          console.log(`      ${label} ${v.totalPerc}% | ${v.novaCena} € (RRP: ${v.rrp} €)${v.kuponKod ? ` + ${v.kuponKod}` : ''}`);
          najdeneVarianty.push({
            eshop: 'Vivantis', brand: detail.brand, produkt: produktNazov,
            variantKod: v.variantKod, variantNazov: v.variantNazov, variantHodnota: v.variantHodnota,
            url, obrazokUrl: v.obrazokUrl, kategoria: kat,
            rrp: v.rrp, aktualCena: v.aktualCena, novaCena: v.novaCena,
            zlavnenePercento: v.totalPerc, kuponKod: v.kuponKod, kuponPercent: v.kuponPercent,
          });
        }

        // JSON 2: varianty s BLACKFRIDAY kupónom ≥30% (pre zvedavosť, nezávisle od DB filtra)
        for (const v of detail.varianty) {
          if (v.kuponKod === 'BLACKFRIDAY' && v.kuponPercent != null && v.kuponPercent >= 30) {
            kupon30Varianty.push({
              eshop: 'Vivantis', brand: detail.brand, produkt: produktNazov,
              variantKod: v.variantKod, variantNazov: v.variantNazov, variantHodnota: v.variantHodnota,
              url, obrazokUrl: v.obrazokUrl, kategoria: kat,
              rrp: v.rrp, aktualCena: v.aktualCena, novaCena: v.novaCena,
              zlavnenePercento: v.totalPerc, kuponKod: v.kuponKod, kuponPercent: v.kuponPercent,
            });
          }
        }

        // Kozmetika s odtieňmi (rúž, make-up, tiene…) → JEDEN záznam s poľom varianty.
        // Hlavná cena = najlacnejší odtieň. Ostatné produkty (veľkosti parfumov) ako doteraz.
        const odtienovy = detail.varianty.length >= 2
          && detail.varianty.some(v => /^odtie[nň]/i.test(v.variantNazov || ''));
        let ulozeneAkoOdtiene = false;
        if (odtienovy) {
          const farby = new Map();
          for (const v of detail.varianty) {
            if (!v.swatchUrl) continue;
            const hex = await priemernaFarbaObrazka(detailPage, v.swatchUrl.replace('%SIZE%', 'w100_h100_fN'));
            if (hex) farby.set(v.variantKod, hex);
          }
          const zostava = zostavVarianty(detail.varianty.map(v => ({
            nazov: v.variantHodnota,
            nova:  v.novaCena,
            stara: v.rrp,
            url:   `${url.split('?')[0]}?c=${v.variantKod}`,
            farba: farby.get(v.variantKod) || null,
          })));
          if (zostava) {
            ulozeneAkoOdtiene = true;
            const najl = zostava.najlacnejsi;
            const najlPar = detail.varianty.find(v => `${url.split('?')[0]}?c=${v.variantKod}` === najl.url);
            console.log(`      → 1 záznam s ${zostava.varianty.length} odtieňmi, najlacnejší ${najl.nazov} ${najl.nova} €`);
            if (store) {
              const radok = {
                eshop: 'Vivantis',
                produkt: produktNazov,
                alza_url: url,
                odkaz_url: url,
                obrazok_url: najlPar?.obrazokUrl || null,
                alza_kategoria: kat,
                alza_podkategoria: null,
                kategoria: kat,
                podkategoria: null,
                potrebuje_kategoriu: true,
                povodna_cena: najl.stara,
                nova_cena: najlPar?.aktualCena ?? najl.nova,
                zlavnene_percento: najlPar?.totalPerc ?? percentoZlavy(najl.stara, najl.nova),
                kupon_kod: najlPar?.kuponKod || null,
                kupon_zlava_perc: najlPar?.kuponPercent || null,
                cena_po_kupone: najlPar?.kuponKod ? najl.nova : null,
                pocet_kusov: null,
                platna_do: '2026-11-30',
                status: 'new',
                varianty: zostava.varianty,
              };
              try { await store.upsertDoKatalogu([radok]); } catch (e) { console.warn(`  WARN DB: ${e.message}`); }
            }
          }
        }

        // Ulož do DB ak zapnuté — jeden variant naraz (viac variantov naraz spôsobuje ON CONFLICT chybu)
        if (store && !ulozeneAkoOdtiene) {
          for (const v of kvalifikujuce) {
            const radok = {
              eshop: 'Vivantis',
              produkt: `${produktNazov}${v.variantHodnota ? ` (${v.variantHodnota})` : ''}`,
              alza_url: url,
              odkaz_url: url,
              obrazok_url: v.obrazokUrl,
              alza_kategoria: kat,
              alza_podkategoria: null,
              kategoria: kat,
              podkategoria: null,
              potrebuje_kategoriu: true,
              povodna_cena: v.rrp,
              nova_cena: v.novaCena,
              zlavnene_percento: v.totalPerc,
              kupon_kod: v.kuponKod,
              kupon_zlava_perc: v.kuponPercent,
              cena_po_kupone: v.kuponKod ? v.novaCena : null,
              pocet_kusov: null,
              platna_do: '2026-11-30',
              status: 'new',
            };
            try { await store.upsertDoKatalogu([radok]); } catch (e) { console.warn(`  WARN DB: ${e.message}`); }
          }
        }
      }

      spracovaneUrls.add(url);

      // Checkpoint každých 25 produktov
      if (pocetProduktov % 25 === 0) {
        ulozCheckpoint(cpFile, {
          urls: produktUrls,
          spracovaneUrls: [...spracovaneUrls],
          vsetkyVarianty,
          najdeneVarianty,
          kupon30Varianty,
          pocetProduktov,
          pocetVariantov,
        });
      }

      if ((i + 1) % 50 === 0) {
        console.log(`  Pokrok: ${i + 1}/${zostavajuce.length} | produktov: ${pocetProduktov} | variantov: ${pocetVariantov} | nájdených: ${najdeneVarianty.length}`);
      }

      await sleep(850);
    }
  } finally {
    await browser.close();
  }

  // ── Výstup ────────────────────────────────────────────────
  console.log(`\n${'='.repeat(55)}`);
  console.log(`HOTOVO: ${pocetProduktov} produktov | ${pocetVariantov} variantov celkom`);
  console.log(`Do DB (≥${args.minZlava}%): ${najdeneVarianty.length} variantov`);

  // Zoraď pre konzolový výpis podľa %
  const topPreVypis = [...najdeneVarianty].sort((a, b) => (b.zlavnenePercento || 0) - (a.zlavnenePercento || 0));
  if (topPreVypis.length > 0) {
    console.log(`\nTOP varianty ≥${args.minZlava}%:`);
    topPreVypis.slice(0, 20).forEach(v => {
      const label = v.variantHodnota ? ` [${v.variantHodnota}]` : '';
      const kupon = v.kuponKod ? ` +${v.kuponKod}` : '';
      console.log(`  ${v.zlavnenePercento}%${label}${kupon} | ${v.novaCena} € → RRP ${v.rrp} € | ${v.produkt}`);
    });
  }

  // Auto-registrácia nových značiek do DB (je_nova=true, čaká na schválenie v admin)
  if (store) {
    const parfumBrands = [...new Set(vsetkyVarianty.filter(v => v.kategoria === 'Parfum').map(v => v.brand).filter(Boolean))];
    const kozBrands    = [...new Set(vsetkyVarianty.filter(v => v.kategoria && v.kategoria.toLowerCase().includes('kozmetika')).map(v => v.brand).filter(Boolean))];
    if (parfumBrands.length > 0) {
      const nove = await store.autoRegistrujZnacky(parfumBrands, 'parfum');
      if (nove.length > 0) console.log(`\nNové parfum značky (čakajú na schválenie): ${nove.join(', ')}`);
    }
    if (kozBrands.length > 0) {
      const nove = await store.autoRegistrujZnacky(kozBrands, 'kozmetika');
      if (nove.length > 0) console.log(`Nové kozmetika značky (čakajú na schválenie): ${nove.join(', ')}`);
    }
  }

  // Vône / odtiene / veľkosti toho istého produktu → jeden záznam s variantmi
  if (store) await zlucStaging({ eshop: 'Vivantis' }).catch(e => console.warn(`  WARN zlučovanie variantov: ${e.message}`));

  // JSON 1 = všetky varianty, zoradené od najvyššej zľavy
  vsetkyVarianty.sort((a, b) => (b.zlavnenePercento || -1) - (a.zlavnenePercento || -1));
  writeFileSync(outputFile, JSON.stringify(vsetkyVarianty, null, 2), 'utf8');
  console.log(`\nJSON (všetky): ${outputFile} (${vsetkyVarianty.length} variantov)`);

  // JSON 2 = varianty s BLACKFRIDAY kupónom ≥30%, zoradené od najvyššieho kupóna
  kupon30Varianty.sort((a, b) => (b.kuponPercent || 0) - (a.kuponPercent || 0));
  const kupon30File = outputFile.replace(/\.json$/, '') + '-kupon30.json';
  writeFileSync(kupon30File, JSON.stringify(kupon30Varianty, null, 2), 'utf8');
  console.log(`JSON (BLACKFRIDAY kupón ≥30%): ${kupon30File} (${kupon30Varianty.length} variantov)`);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
