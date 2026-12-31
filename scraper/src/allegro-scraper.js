// Allegro.sk scraper - spusta sa: node src/allegro-scraper.js [moznosti]
// Moznosti:
//   --url /obchod/MALLShop-sk/ponuky   (default obchod MALLShop-sk)
//   --min-zlava 40                     (default, minimalna zlavka v %)
//   --dry-run                          (bez ukladania do DB)
//   --limit 10                         (test prveho N produktov)
//   --dump                             (HTML dump straniek do dump-allegro-*.html)
//
// ARCHITEKTURA:
//   Allegro.sk je chránené pred botmi (DataDome). Priamy fetch ani obyčajný
//   Playwright Chromium dostanú HTTP 403. Skript preto beží v HEADED režime
//   s playwright-extra + stealth pluginom, rovnako ako notino-scraper.js.
//   V CI prostredi bez displeja je potrebný xvfb (alebo podobný virtualný display).
//
// Extrahuje data z DOM produktu (JSON-LD + fallback na DOM).
// Vystup sa kladi do staging tabulky scraper_produkty (eshop 'Allegro').

import 'dotenv/config';
import { chromium } from 'playwright-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
chromium.use(StealthPlugin());
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
import { MIN_ZLAVA_PERC } from './review-auto.js';
import { jeVyluceny } from './filters.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';

export const BASE = 'https://allegro.sk';

// Odkaz na ponuku (detail produktu) vo vypise obchodu.
export const RE_PONUKA = /^\/(ponuka|produkt|oferta|i)\/[^/]*\d/;

/** Pauza pred kazdou strankou v ms. */
export const PAUZA = { min: 1000, max: 2500 };

/** Allegro odmietlo automaticky pristup. Dalsie poziadavky nemaju zmysel. */
export class AllegroBlok extends Error {}

// Realny profil uzivatela (SK lokalita, Windows, Chrome 131).
export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function parseArgs(argv) {
  const a = { listingUrl: '/obchod/MALLShop-sk/ponuky', minZlava: MIN_ZLAVA_PERC, limit: Infinity, dryRun: false, dump: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--min-zlava' && argv[i + 1]) a.minZlava = parseInt(argv[i + 1], 10);
    if (argv[i] === '--limit' && argv[i + 1]) a.limit = parseInt(argv[i + 1], 10);
    if (argv[i] === '--dry-run') a.dryRun = true;
    if (argv[i] === '--dump' || argv[i] === '--dump-html') a.dump = true;
    if (argv[i] === '--url' && argv[i + 1]) a.listingUrl = argv[++i];
  }
  return a;
}

function nahodneZdrzanie(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function nahodnyViewport() {
  return { width: 1280 + Math.floor(Math.random() * 400), height: 720 + Math.floor(Math.random() * 400) };
}

async function zpomal(minMs = 800, maxMs = 1800) {
  await new Promise(r => setTimeout(r, nahodneZdrzanie(minMs, maxMs)));
}

// Odklikne suhlas s cookies / odstrani CMP overlay, ktory by mohol blokovat kliknutia.
export async function odklikniSuhlas(page) {
  const selectors = [
    'button:has-text("Súhlasím")', 'button:has-text("Suhlasím")',
    'button:has-text("Rozumiem")', 'button:has-text("Prijať všetko")',
    'button:has-text("Prijat vsetko")', 'button:has-text("Accept all")',
    'button:has-text("Potvrdím")', 'button:has-text("Prijať")',
  ];
  for (let pokus = 0; pokus < 2; pokus++) {
    try {
      await page.evaluate(() => {
        document.querySelectorAll('[id*="cookie"], [class*="cookie"], [id*="cmp"], [class*="cmp"]').forEach(el => el.remove());
      });
    } catch {}
    for (const sel of selectors) {
      try {
        const btn = page.locator(sel).first();
        if (await btn.isVisible({ timeout: 800 }).catch(() => false)) {
          await btn.click({ force: true });
          await page.waitForTimeout(700);
          console.log(`  Súhlas s cookies odkliknutý: ${sel}`);
          return true;
        }
      } catch {}
    }
    await page.waitForTimeout(1000);
  }
  return false;
}

// Caka kym sa stranka opravdu nacita (nie len kostra / spinner / challenge).
// Notino pouziva rovnaky pristup: kontroluje len titulku na challenge.
async function pockejNaObsah(page) {
  const challenged = /Just a moment|Len chv.il|cf-browser-verification|blocked by Cloudflare|captcha-delivery|prístup je dočasne/i;
  for (let i = 0; i < 15; i++) {
    try {
      const title = await page.title();
      if (!challenged.test(title)) return true;
    } catch {}
    await page.waitForTimeout(2000);
  }
  return false;
}

/** Nacita stranku. 404/410 = null, 403/429 = AllegroBlok (bez opakovania), ina chyba sa raz zopakuje. */
export async function fetchHtml(page, url, { maxRetries = 1, dumpTo, nazev = url } = {}) {
  let lastErr;
  for (let pokus = 0; pokus <= maxRetries; pokus++) {
    try {
      await zpomal(PAUZA.min, PAUZA.max);
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      if (!resp) throw new Error('žiadna odpoveď');
      const status = resp.status();
      if (status === 404 || status === 410) { console.log(`  ${nazev}: HTTP ${status} (preskakujem)`); return null; }
      if (status === 403 || status === 429) throw new AllegroBlok(`HTTP ${status}`);
      if (status >= 400) throw new Error(`HTTP ${status}`);
      const ok = await pockejNaObsah(page);
      if (!ok) throw new Error('stránka sa nenacítala (bot-ochrana alebo prázdny obsah)');
      await page.waitForTimeout(800);
      const html = await page.content();
      if (/captcha-delivery\.com/.test(html) && !(await page.locator('h1, article').first().isVisible({ timeout: 1000 }).catch(() => false))) throw new AllegroBlok('kontrola proti robotom');
      if (dumpTo) {
        await writeFile(dumpTo, html);
        console.log(`  HTML dump uložený: ${dumpTo}`);
      }
      console.log(`  ${nazev.length > 40 ? '...' + nazev.slice(-37) : nazev}: HTTP ${status} ✔`);
      return html;
    } catch (e) {
      if (e instanceof AllegroBlok) throw e;
      lastErr = e;
      console.warn(`  ${nazev}: pokus ${pokus + 1}/${maxRetries + 1}: ${e.message}`);
    }
  }
  throw lastErr;
}

// Parsuje cenu v eurách z textu ("12,99 €", "1299 €", "1.299,00 €").
export function parsePriceEur(text) {
  if (!text) return null;
  const s = String(text).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const m = s.match(/(\d[\d\s\u00a0]*[,.]\d{1,2})\s*€|(\d[\d\s\u00a0]*(?:[.,]\d{3})*(?:[.,]\d{1,2})?)\s*€/);
  if (!m) return null;
  let raw = (m[1] || m[2]).replace(/\s/g, '');
  if (raw.includes('.') && raw.includes(',')) raw = raw.replace(/\./g, '').replace(',', '.');
  else raw = raw.replace(',', '.');
  const p = parseFloat(raw);
  return p > 0 ? p : null;
}

// Extrahuje percento zľavy z textu ("-40 %", "40%", "zľava 40%").
export function parseDiscountPct(text) {
  if (!text) return null;
  const m = String(text).match(/[-–]?\s*(\d{1,3})\s*%/);
  return m ? Math.min(parseInt(m[1], 10), 100) : null;
}

// Zber produktovych URL z vypisu obchodu. Stranky maju ?p=2, ?p=3...
export async function zberUrls(page, listingPath, limit, { dump = false } = {}) {
  const urls = new Set();
  for (let strana = 1; strana <= 100 && urls.size < limit; strana++) {
    const u = new URL(listingPath, BASE);
    if (strana > 1) u.searchParams.set('p', String(strana));
    const html = await fetchHtml(page, u.href, {
      nazev: `výpis, strana ${strana}`,
      dumpTo: dump && strana === 1 ? 'dump-allegro-listing-first.html' : undefined,
    });
    if (!html) break;
    const cesty = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map(a => {
      try { const x = new URL(a.href); return x.hostname.endsWith('allegro.sk') ? x.pathname : ''; } catch { return ''; }
    }));
    const pred = urls.size;
    cesty.filter(c => RE_PONUKA.test(c)).forEach(c => urls.add(c));
    console.log(`  Strana ${strana}: spolu ${urls.size} produktových URL`);
    if (urls.size === pred) break;
  }
  return [...urls];
}

// Vypocita zlavu podla toho, co strana ukazuje. Pvodna cena musi byt vacsia ako aktualna.
export function zlavaPodlaStranky(cena, { orig = null, pct = null } = {}) {
  if (!(orig && orig > cena)) return { orig: null, pct: null };
  const vypocet = (1 - cena / orig) * 100;
  if (pct != null && Math.abs(vypocet - pct) > 3) return { orig: null, pct: null };
  return { orig, pct: pct ?? Math.round(vypocet) };
}

/**
 * Precita produkt z otvorenej stranky. Bezi v prehliadaci, preto nesmie pouzivat nic zvonka.
 * Cena len z udajov pre vyhladavace (JSON-LD, itemprop), nie podla nazvov tried: tie chytia aj dopravu a splatky.
 * Prečiarknuta cena len vtedy, ked je v tom istom bloku aj aktualna cena.
 */
export function citajProduktZDom() {
  const text = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const cislo = v => { const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return n > 0 ? n : null; };
  const ceny = t => [...t.matchAll(/(\d{1,3}(?:[ .]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*€/g)]
    .map(m => cislo(/[ .]\d{3}(?!\d)/.test(m[1]) ? m[1].replace(/[ .](?=\d{3})/g, '') : m[1]));

  let produkt = null;
  for (const sc of document.querySelectorAll('script[type="application/ld+json"]')) {
    let data;
    try { data = JSON.parse(sc.textContent); } catch { continue; }
    const uzly = [data].flat().flatMap(x => (x?.['@graph'] ? x['@graph'] : [x]));
    produkt = uzly.find(x => x && [x['@type']].flat().includes('Product'));
    if (produkt) break;
  }
  const ponuka = [produkt?.offers].flat().find(Boolean) || {};
  const meta = p => document.querySelector(`[itemprop="${p}"]`);
  const hodnota = el => el?.getAttribute('content') || el?.getAttribute('href') || text(el);
  const mena = ponuka.priceCurrency || hodnota(meta('priceCurrency'));
  const price = mena && mena !== 'EUR' ? null : cislo(ponuka.price ?? ponuka.lowPrice) ?? cislo(meta('price')?.getAttribute('content'));

  const stav = String(ponuka.availability || hodnota(meta('availability')) || '');
  const dostupne = /OutOfStock|SoldOut|Discontinued/i.test(stav) ? false : (price ? true : null);

  let orig = null, pct = null;
  for (const el of price ? document.querySelectorAll('s, del, [style*="line-through"]') : []) {
    const stara = ceny(text(el))[0];
    if (!stara || stara <= price) continue;
    let blok = el.parentElement;
    for (let i = 0; i < 4 && blok && blok !== document.body; i++, blok = blok.parentElement) {
      const t = text(blok);
      if (!ceny(t).includes(price)) continue;
      orig = stara;
      const m = t.match(/[-−–]\s*(\d{1,2})\s*%/);
      pct = m ? parseInt(m[1], 10) : null;
      break;
    }
    if (orig) break;
  }

  const znacka = produkt?.brand?.name || (typeof produkt?.brand === 'string' ? produkt.brand : '') || hodnota(meta('brand'));
  const obr = [produkt?.image].flat()[0];
  return {
    name: text(document.querySelector('h1')) || produkt?.name || null,
    price, orig, pct, dostupne,
    brand: znacka || '',
    img: (typeof obr === 'string' ? obr : obr?.url) || document.querySelector('meta[property="og:image"]')?.content || '',
  };
}

// Detail stranka - extrakcia udajov z DOM.
export async function detailData(page, url) {
  let html;
  try {
    html = await fetchHtml(page, BASE + url, { nazev: url });
  } catch (e) {
    if (e instanceof AllegroBlok) throw e;
    return { err: e.message };
  }
  if (!html) return { err: 'HTTP 404 (preskočené)' };

  const dom = await page.evaluate(citajProduktZDom);
  if (dom.dostupne === false) return { nedostupne: true };
  if (!dom.name) return { err: 'žiaden názov produktu' };
  if (!dom.price) return { err: 'žiadna cena' };
  const { orig, pct } = zlavaPodlaStranky(dom.price, { orig: dom.orig, pct: dom.pct });
  return { url, price: dom.price, orig, pct, brand: dom.brand, name: dom.name, img: dom.img };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.dryRun && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    console.error('Chyba: chýbajú SUPABASE_URL a SUPABASE_SERVICE_ROLE_KEY v .env.');
    process.exit(1);
  }

  console.log(`Allegro | ${args.listingUrl} | min ${args.minZlava}% | dry-run: ${args.dryRun} | headed: ANO`);
  const store = args.dryRun ? null : createStore();
  const vyluceneZnacky = await nacitajVyluceneZnacky('Allegro');
  if (vyluceneZnacky.length) console.log(`Vylúčené značky (${vyluceneZnacky.length}): ${vyluceneZnacky.join(', ')}`);

  const browser = await chromium.launch({
    headless: false,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--lang=sk-SK,sk',
      '--accept-lang=sk-SK,sk',
      '--disable-blink-features=AutomationControlled',
    ],
  });
  const ctx = await browser.newContext({
    userAgent: UA,
    locale: 'sk-SK',
    timezoneId: 'Europe/Bratislava',
    viewport: nahodnyViewport(),
  });
  await ctx.route('**/*', route => {
    if (['image', 'font', 'media', 'websocket'].includes(route.request().resourceType())) {
      route.abort();
    } else {
      route.continue();
    }
  });
  const page = await ctx.newPage();

  try {
    // Najprv najstranka + cookies, aby sa DataDome pytal na realny prehliadac.
    console.log(`\nNajstranka: ${BASE}/`);
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
    await zpomal(1000, 2000);
    await odklikniSuhlas(page);

    console.log(`\nNačítavam: ${BASE + args.listingUrl}`);
    const allUrls = await zberUrls(page, args.listingUrl, args.limit < Infinity ? args.limit : 99999, { dump: args.dump });
    const urls = args.limit < Infinity ? allUrls.slice(0, args.limit) : allUrls;
    console.log(`\nSpracovávam ${urls.length} produktov...`);

    const vysledky = [];
    let sken = 0, najd = 0, uloz = 0, chyby = 0;

    for (const url of urls) {
      sken++;
      const d = await detailData(page, url);
      if (d.nedostupne) { console.log(`  Preskočený (vypredané): ${url}`); continue; }
      if (d.err) {
        if (!/HTTP 404/.test(d.err)) chyby++;
        console.warn(`  Chyba ${url}: ${d.err}`);
        if (args.dump) {
          try { await writeFile(`dump-allegro-fail-${Date.now()}.html`, await page.content()); } catch {}
        }
        continue;
      }
      if (!d.pct || d.pct < args.minZlava) {
        if (sken % 10 === 0) console.log(`  [${sken}/${urls.length}] ...`);
        continue;
      }
      if (jeVyluceny({ produkt: d.name, znacka: d.brand })) {
        console.log(`  Preskočený (filter): ${d.brand} | ${d.name}`);
        continue;
      }
      if (jeVylucenaZnacka({ znacka: d.brand, produkt: d.name }, vyluceneZnacky)) {
        console.log(`  Preskočený (vylúčená značka): ${d.brand} | ${d.name}`);
        continue;
      }

      najd++;
      const row = {
        eshop: 'Allegro',
        produkt: d.brand ? `${d.brand} - ${d.name}` : d.name,
        odkaz_url: BASE + url,
        obrazok_url: d.img,
        kategoria: null,
        podkategoria: null,
        povodna_cena: d.orig,
        nova_cena: d.price,
        zlavnene_percento: d.pct,
        kupon_kod: null,
        kupon_zlava_perc: null,
        pocet_kusov: null,
        status: 'new',
      };
      console.log(`  [${sken}/${urls.length}] ${d.brand} | ${d.name.substring(0, 45)} | -${d.pct}% | ${d.price}€ (bolo ${d.orig ?? '?'}€)`);
      vysledky.push(row);

      if (store) {
        try {
          await store.upsertDoKatalogu([row]);
          uloz++;
        } catch (e) {
          console.warn(`  DB chyba pri ukladaní ${url}: ${e.message}`);
        }
      }
    }

    if (args.dryRun) {
      console.log(`(dry-run: ${vysledky.length} produktov by sa uložilo do DB)`);
    }

    console.log(`\nHotovo. Sken: ${sken}, nájdené ≥${args.minZlava}%: ${najd}.`);

    if (sken >= 5 && chyby / sken > 0.5) {
      console.error(`STOP: Allegro — nenačítalo sa ${chyby} z ${sken} produktov (blokovanie alebo zmena webu)`);
      process.exitCode = 2;
    }
    if (!args.dryRun) console.log(`Uložené: ${uloz}.`);

  } catch (e) {
    if (!(e instanceof AllegroBlok)) throw e;
    console.error(`STOP: Allegro odmietlo automatický prístup (${e.message}). Použi zberač: prehliadac/allegro-zberac.js + node src/import-csv.js`);
    process.exitCode = 2;
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(e => { console.error(e); process.exit(1); });
}
