// Notino.sk scraper - spusta sa: node src/notino-scraper.js [moznosti]
// Moznosti:
//   --url /kozmetika/vypredaj/   (default kategoria vypredaj)
//   --znacky olaplex,redken      (celé stránky značiek; bez mien sa striedajú ZNACKY z config.notino.js)
//   --min-zlava 40               (default, minimalna zlavka v %)
//   --dry-run                    (bez ukladania do DB)
//   --limit 10                   (test prveho N produktov)
//   --dump                       (HTML dump zlyhanych straniek do dump-notino-*.html)
//
// ARCHITEKTURA / OBCHODENIE CLOUDFLARE:
//   Notino.sk je chránené Cloudflou. Headless Chromium (aj s playwright-extra +
//   puppeteer-extra-plugin-stealth) dostava JavaScriptovy challenge
//   ("Just a moment..." / "Len chvíľu...", HTTP 403) – jeho TLS/JA3 otlak prstov
//   je pre Cloudflare snadne rozpoznatelny a challenge sa nikdy nevyrieši.
//   Skutocny (headed) prehliadac s realisticou UA/locales Cloudflare pousti bez
//   challenge (HTTP 200, realny obsah). Skript preto bezi V HEADED REŽIME.
//   V CI prostredi bez displeja je potrebny xvfb (alebo podobny virtualny display).
//
// Extrahuje data z Apollo cache v <script> tagu (SSR) – nazov, znacka, ceny,
// obrazok. Vystup sa kladi do staging tabulky scraper_produkty (eshop 'Notino').

import 'dotenv/config';
import { chromium } from 'playwright-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
chromium.use(StealthPlugin());
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
// store.js má upsertDoKatalogu (store-notino.js ho nemal → ukladanie do DB padalo).
import { createStore } from './store.js';
import { odtieneZNotina, percentoZlavy } from './odtiene.js';
import {
  extrahujCenyZDetailu,
  extrahujMetaZDetailu,
  signalNedostupnostiNotino, objemZNotina, zlavaZHtmlNotino, odporucanaZHtmlNotino } from './adapters/notino.js';
import { ZNACKY, MAX_PRODUKTOV } from './config.notino.js';
import { nacitajStav, zoradZnacky, oznacHotovu } from './notino-poradie.js';
import { jeVyluceny, priradPodkategoriu } from './filters.js';
import { pevnePravidlo } from './pevne-pravidla.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';

async function nacitajPodkatPravidlaZDB() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data, error } = await supabase
      .from('podkategorie_pravidla')
      .select('kategoria, podkategoria, keywords, poradie')
      .order('poradie');
    if (error || !data || data.length === 0) return null;
    console.log(`  Podkategórie: ${data.length} pravidiel načítaných z DB.`);
    return data;
  } catch (e) {
    console.warn(`  WARN: pravidlá podkategórií z DB sa nenačítali (${e.message}). Používam zabudované.`);
    return null;
  }
}

export const BASE = 'https://www.notino.sk';

// Realny profil uzivatela (Sk/CZ lokalita, Windows, Chrome 131).
export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Odvod kategorie z prveho segmentu listing URL (napr. /kozmetika/ -> Kozmetika).
const KATEGORIE_Z_URL = {
  kozmetika: 'Kozmetika',
  parfemy: 'Parfémy',
  vypredaj: 'Parfémy', // /vypredaj/ je výpredajová sekcia parfumov
  akcia: 'Parfémy',    // /akcia/ = parfémy v akcii
  vlasy: 'Vlasy',
  telo: 'Telo a kúpel',
  makijaz: 'Makijáz',
  znecitlivenie: 'Znečiteľnenie',
  kade: 'Kadeřnícke potreby',
  sun: 'Sun',
  deti: 'Deti',
  muzi: 'Muži',
  zena: 'Ženy',
};

export function parseArgs(argv) {
  const a = { znacky: null, listingUrl: '/kozmetika/vypredaj/', minZlava: 40, limit: Infinity, dryRun: false, dump: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--min-zlava' && argv[i + 1]) a.minZlava = parseInt(argv[i + 1], 10);
    if (argv[i] === '--limit' && argv[i + 1]) a.limit = parseInt(argv[i + 1], 10);
    if (argv[i] === '--dry-run') a.dryRun = true;
    if (argv[i] === '--dump') a.dump = true;
    if (argv[i] === '--url' && argv[i + 1]) a.listingUrl = argv[++i];
    if (argv[i] === '--znacky') {
      const mena = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i].split(',') : ZNACKY;
      a.znacky = mena.map(z => z.trim().toLowerCase().replace(/^\/|\/$/g, '')).filter(Boolean);
    }
  }
  return a;
}

function nahodneZdrzanie(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function nahodnyViewport() {
  return {
    width: 1280 + Math.floor(Math.random() * 400),
    height: 720 + Math.floor(Math.random() * 400),
  };
}

async function zpomal(minMs = 800, maxMs = 1800) {
  await new Promise(r => setTimeout(r, nahodneZdrzanie(minMs, maxMs)));
}

// Odklikne suhlas s cookies / odstrani CMP overlay (Usercentrics atď.), ktory
// by mohol blokovat kliknutia na tlacidla na liste.
export async function odklikniSuhlas(page) {
  const selectors = [
    'button:has-text("Súhlasím")',
    'button:has-text("Suhlasím")',
    'button:has-text("Súhlasim")',
    'button:has-text("Suhlasim")',
    'button:has-text("Rozumiem")',
    'button:has-text("Prijať všetko")',
    'button:has-text("Prijat vsetko")',
    'button:has-text("Potvrdím")',
    'button:has-text("Accept all")',
    'button:has-text("Prijať")',
  ];
  for (let pokus = 0; pokus < 2; pokus++) {
    // 1) Odstranit Usercentrics overlay (interceptuje pointer events).
    try {
      await page.evaluate(() => {
        document.querySelectorAll('#usercentrics-cmp-ui, [id^="usercentrics"], .usercentrics-cmp-ui, .uc-modal').forEach(el => el.remove());
      });
    } catch {}
    // 2) Skusit kliknut na tlacidlo suhlasu (force – prechadza cez overlay).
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

// Caka kym sa stranka opravdu nacita (nie len Cloudflare challenge / skeleton).
// Vracia true ak obsah vyzera ako realna stranka Notina.
async function pockejNaObsah(page) {
  const challenged = /Just a moment|Len chv.il|cf-browser-verification|blocked by Cloudflare/i;
  for (let i = 0; i < 15; i++) {
    try {
      const title = await page.title();
      if (title.length > 10 && !challenged.test(title)) return true;
    } catch {}
    await page.waitForTimeout(2000);
  }
  return false;
}

// Nacita HTML s exponenciálnym backoffom a opakovanymi pokusmi.
export async function fetchHtml(page, url, { maxRetries = 2, dumpTo, nazev } = {}) {
  let lastErr;
  for (let pokus = 0; pokus <= maxRetries; pokus++) {
    try {
      await zpomal(1000, 2500);
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      if (!resp) throw new Error('žiadna odpoveď');
      if (resp.status() === 403) throw new Error(`HTTP 403 (Cloudflare bot-detekcia)`);
      if (resp.status() === 404) { console.log(`  ${nazev || url}: HTTP 404 (preskakujem)`); return null; }
      if (resp.status() >= 400) throw new Error(`HTTP ${resp.status()}`);
      const ok = await pockejNaObsah(page);
      if (!ok) throw new Error('stránka sa nenacítala (Cloudflare challenge alebo prázdny obsah)');
      await page.waitForTimeout(800);
      const html = await page.content();
      const kratky = nazev.length > 40 ? '...' + nazev.slice(-37) : nazev;
      console.log(`  ${kratky}: HTTP ${resp.status()} ✔`);
      if (html.length < 10000) throw new Error(`html príliš krátky (${html.length} B)`);
      if (dumpTo) {
        await writeFile(dumpTo, html);
        console.log(`  HTML dump uložený: ${dumpTo}`);
      }
      return html;
    } catch (e) {
      lastErr = e;
      const zdrzanie = 4000 * 2 ** pokus;
      console.warn(`  ${nazev || url} retry ${pokus + 1}/${maxRetries + 1}: ${e.message} (počakám ${zdrzanie} ms)`);
      await new Promise(r => setTimeout(r, zdrzanie));
      try {
        await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 40000 }).catch(() => {});
        await odklikniSuhlas(page);
      } catch {}
    }
  }
  throw lastErr;
}

function kategoriaZUrl(listingUrl) {
  const cast = listingUrl.replace(/\/+$/, '').split('/');
  const seg = (cast[cast.length - 2] || cast[cast.length - 1] || '').toLowerCase();
  return KATEGORIE_Z_URL[seg] || null;
}

// Zber produktovych URL z listing stranky po kliknuti na "Zobraziť ďalšie".
// karty = len odkazy z kariet produktov (stránka značky), nie z menu. Podľa adresy sa filtrovať nedá:
// Mugler má produkty aj pod /thierry-mugler/, Rabanne pod /paco-rabanne/, MAC pod /mac-cosmetics/.
async function zberUrls(page, listingPath, limit, { dump = false, karty = false } = {}) {
  const html = await fetchHtml(page, BASE + listingPath, {
    nazev: 'listing',
    dumpTo: dump ? 'dump-notino-listing-first.html' : undefined,
  });
  await odklikniSuhlas(page);

  const SKIP = new Set([
    // Statické utility stránky
    'kategoria', 'znacky', 'vypredaj', 'akcie', 'akcia', 'zlavy', 'prebiehajuce-akcie', 'special-offer', 'blog', 'salony',
    'ochrana-osobnych-udajov', 'kontakty', 'reklamacie', 'doprava-a-platba',
    'store', 'osobne-odbery', 'notino',
    // Všetky hlavné kategórie (ich 2-segmentové subkategórie nie sú produkty)
    'kozmetika', 'parfemy', 'vlasy', 'telo', 'makijaz', 'znecitlivenie',
    'kade', 'sun', 'deti', 'muzi', 'zena',
    // Ostatné ne-produktové sekcie
    'darceky', 'novinky', 'najpredavanejsie', 'recenzie', 'clanky', 'inspiracia',
    'vyhladavanie', 'oblubene', 'kosik', 'porovnanie',
    // Odkazy v pätičke (recenzie obchodu, mobilná aplikácia) – nie sú produkty, vracajú 404
    'notino-sk', 'app',
  ]);

  const ziskajUrls = () => page.evaluate(({ skip, odkazy }) => {
    return [...new Set(
      [...document.querySelectorAll(odkazy)]
        .filter(a => a.hostname === location.hostname)
        .map(a => { try { return new URL(a.href).pathname; } catch { return ''; } })
        .filter(p => {
          const parts = p.split('/').filter(Boolean);
          // /znacka/produkt/ alebo konkrétny variant /znacka/produkt/p-16082569/ (tak odkazuje /akcia/)
          return (parts.length === 2 || (parts.length === 3 && /^p-\d+$/.test(parts[2]))) && !skip.includes(parts[0]);
        })
    )];
  }, { skip: [...SKIP], odkazy: karty ? '[data-testid="product-container"] a[href]' : 'a[href]' });

  const allUrls = new Set(await ziskajUrls());
  console.log(`  Listing: ${allUrls.size} produktových URL po prvom načítaní.`);

  for (let kolo = 0; kolo < 60 && allUrls.size < limit; kolo++) {
    const btn = page.locator('text=Zobraziť ďalšie').first();
    if (!(await btn.isVisible({ timeout: 4000 }).catch(() => false))) {
      // listing so stránkovaním (napr. /akcia/): prejdi na ďalšiu stranu
      const dalsia = await page.locator('a[aria-label="Ďalšia strana"], a:has-text("Ďalšia strana")').first().getAttribute('href', { timeout: 2000 }).catch(() => null);
      if (!dalsia) {
        console.log(`  Koniec – ${allUrls.size} URL celkovo (žiadne ďalej tlačidlo).`);
        break;
      }
      await zpomal();
      await fetchHtml(page, new URL(dalsia, BASE).href, { nazev: 'listing ' + (kolo + 2) });
      const prev = allUrls.size;
      (await ziskajUrls()).forEach(u => allUrls.add(u));
      console.log(`  Strana ${kolo + 2}: ${allUrls.size} URL`);
      if (allUrls.size === prev) break;
      continue;
    }
    await odklikniSuhlas(page); // CMP overlay by mohol blokovat klik
    try {
      await btn.scrollIntoViewIfNeeded();
      await btn.click({ force: true });
    } catch (e) {
      console.warn(`  Klik na "Zobraziť ďalšie" zlyhal: ${e.message}. Pokračujem s URL získanými zatiaľ.`);
      break;
    }
    await page.waitForTimeout(2500);

    const prev = allUrls.size;
    (await ziskajUrls()).forEach(u => allUrls.add(u));
    if (allUrls.size === prev) {
      console.log(`  Počet sa nezmenil – koniec.`);
      break;
    }
    console.log(`  Kolo ${kolo + 1}: ${allUrls.size} URL`);
  }
  return [...allUrls];
}

// Zľava len podľa toho, čo ukazuje stránka. Bez nej null (produkt sa neuloží).
// Pôvodná cena musí byť známa a percento k nej sedieť: „Ušetríte 48 %“ pri 48,90 € a pôvodnej 32,80 €
// znamená, že cena patrí inému odtieňu (Rodial Glass Tint, 30. 12. 2026).
const MAX_ROZDIEL_PCT = 2;
export function zlavaPodlaStranky(cena, { orig = null, pct = null } = {}) {
  if (!(orig > cena)) return { orig: null, pct: null };
  const vypocet = (1 - cena / orig) * 100;
  if (pct != null && Math.abs(vypocet - pct) > MAX_ROZDIEL_PCT) return { orig: null, pct: null };
  return { orig, pct: pct ?? Math.round(vypocet) };
}

/** Preškrtnutá cena a percento: prednosť majú označené prvky v HTML, inak to, čo sa vyčítalo z textu stránky. */
export function zlavaZoZdrojov(html, dom = {}) {
  const h = zlavaZHtmlNotino(html);
  return h.pct != null && h.povodna ? { orig: h.povodna, pct: h.pct } : { orig: dom.orig ?? null, pct: dom.pct ?? null };
}

/**
 * Zľava produktu. Keď stránka píše „O X % výhodnejšie“, je to rozdiel oproti odporúčanej cene (odporucana = true),
 * inak platí skutočná zľava „Ušetríte X %“.
 */
export function zlavaProduktu(cena, html, dom = {}) {
  const o = odporucanaZHtmlNotino(html);
  const odporucana = o.pct != null;
  return { ...zlavaPodlaStranky(cena, odporucana ? { orig: o.povodna, pct: o.pct } : zlavaZoZdrojov(html, dom)), odporucana };
}

/** Stránka produktu bez čísla odtieňa: /znacka/produkt/p-123/ → /znacka/produkt/ */
export const zakladProduktu = url => String(url).replace(BASE, '').replace(/p-\d+\/?$/, '');

/** Patrí adresa k produktu s odtieňmi, ktorý už tento beh spracoval? (výpis má každý odtieň zvlášť → vznikali duplicity) */
export function jeSpracovanyOdtien(url, spracovane) {
  const cesta = String(url).replace(BASE, '');
  const odtiene = spracovane.get(zakladProduktu(cesta));
  return !!odtiene && (cesta === zakladProduktu(cesta) || odtiene.has(cesta));
}

// "Bolo X €" a "Ušetríte X %" presne tak, ako ich vidí zákazník na otvorenej stránke.
async function zlavaZoStranky(page) {
  try {
    const dom = await page.evaluate(() => {
      const parsePrice = s => {
        const m = (s || '').replace(/[\s ]/g, '').match(/(\d+)[,.](\d{2})/);
        return m ? parseFloat(m[0].replace(',', '.')) : null;
      };
      // Precrtknuty element = "bolo X€" (semanticky s/del alebo class-based)
      let orig = null;
      for (const el of document.querySelectorAll(
        's, del, [class*="originalPrice"], [class*="original-price"], [class*="crossed"], [class*="was-price"], [class*="previousPrice"]'
      )) {
        const p = parsePrice(el.textContent);
        if (p && p > 0.5) { orig = p; break; }
      }
      // "Ušetríte X%" — zobrazene percento zlav priamo na stranke
      const txt = document.body.innerText;
      const dm = txt.match(/[Uu]šetr[ií]te\s+(\d+)\s*%/);
      // Bez precrtnutej ceny je "bolo" cena vypísaná tesne pred "Ušetríte X%" ("49,90€ Ušetríte 52%").
      // Apollo "originalPrice" je v takom prípade len odporúčaná cena výrobcu (RRP) → nafúknutá zľava.
      if (!orig && dm) {
        const pred = txt.slice(Math.max(0, dm.index - 40), dm.index);
        const mp = pred.match(/(\d[\d\s]*[,.]\d{2})\s*€\s*$/);
        if (mp) orig = parsePrice(mp[1]);
      }
      return { orig, pct: dm ? parseInt(dm[1], 10) : null };
    });
    return dom;
  } catch {
    return { orig: null, pct: null };
  }
}

// Naviguje na detail stranku a extrahuje ceny + meta z Apollo cache (SSR script).
async function detailData(page, url) {
  let html;
  try {
    html = await fetchHtml(page, BASE + url, { nazev: url, maxRetries: 2 });
  } catch (e) {
    return { err: e.message };
  }
  if (!html) return { err: 'HTTP 404 (preskočené)' };

  // DOM extrakcia — najspolahlivejsia: priamo ta cena a percento ktore vidi pouzivatel.
  // Apollo cache uklada "originalPrice" ako RRP (odporucana malo. cena), ktora sa LISI
  // od "bolo X€" zobrazeneho na stranke. DOM extrakcia tu ma prednost pred Apollo cache.
  const dom = await zlavaZoStranky(page);
  const { orig: domOrig, pct: domPct } = zlavaZoZdrojov(html, dom);

  const ceny = extrahujCenyZDetailu(html, url);
  if (!ceny || !ceny.price) return { err: 'žiadne cenové údaje' };
  const meta = extrahujMetaZDetailu(html, url) || {};

  // DOM ma prednost: ukazuje "bolo" cenu a "Ušetríte X%" ktore vidi pouzivatel
  // Odporúčaná cena sa berie len keď ju stránka sama ukazuje, a produkt sa tak aj označí.
  const { orig: finalOrig, pct, odporucana } = zlavaProduktu(ceny.price, html, dom);
  if (odporucana) console.log(`    O ${pct}% výhodnejšie ako odporúčaná cena ${finalOrig}€`);

  if (domPct !== null) {
    console.log(`    DOM: Ušetríte ${domPct}% (bolo ${domOrig ?? '?'}€) | Apollo orig: ${ceny.originalPrice ?? 'null'}€`);
  }

  // Dostupnost: hladame specificke hodnoty v Apollo cache pre hlavny produkt.
  // "CannotBeBought" / "Discontinued" / "SaleEnded" = nedostupne/ukoncene.
  // Text "predaj bol ukončený" je zobrazovany fallback na stranke produktu.
  // Pozor: text "Predaj bol ukončený" je v slovníku každej stránky → kontroluje sa len viditeľný element.
  let pocetKusov = null;
  if (signalNedostupnostiNotino(html)) pocetKusov = 0;

  // Kozmetika s odtieňmi: všetky odtiene z Apollo cache → jeden záznam,
  // hlavná cena = najlacnejší odtieň (s jeho pôvodnou cenou a percentom).
  const odtiene = odtieneZNotina(html, BASE, url);
  if (odtiene) {
    const n = odtiene.najlacnejsi;
    // Pôvodná cena odtieňa v Apollo je odporúčaná cena výrobcu → číta sa zo stránky najlacnejšieho odtieňa.
    let zlava = { orig: finalOrig, pct, odporucana };
    if (n.url && n.url !== BASE + url) {
      try {
        const htmlOdtiena = await fetchHtml(page, n.url, { nazev: n.url, maxRetries: 2 });
        zlava = htmlOdtiena ? zlavaProduktu(n.nova, htmlOdtiena, await zlavaZoStranky(page)) : { orig: null, pct: null };
      } catch {
        zlava = { orig: null, pct: null };
      }
    }
    for (const v of odtiene.varianty) v.stara = v.url === n.url ? zlava.orig : null;
    console.log(`    odtiene: ${odtiene.varianty.length} (s farbou ${odtiene.varianty.filter(v => v.farba).length}), najlacnejší ${n.nazov} ${n.nova} € (bolo ${zlava.orig ?? '?'} €)`);
    return {
      url,
      price: n.nova,
      orig: zlava.orig,
      pct: zlava.pct,
      odporucana: !!zlava.odporucana,
      brand: meta.brandName || '',
      name: meta.name || '',
      img: meta.imageUrl || '',
      pocetKusov,
      varianty: odtiene.varianty,
    };
  }

  return {
    url,
    price: ceny.price,
    orig: finalOrig,
    pct,
    odporucana,
    brand: meta.brandName || '',
    name: meta.name || '',
    img: meta.imageUrl || '',
    pocetKusov,
    objemMl: objemZNotina(html, ceny.price),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.dryRun && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    console.error('Chyba: chyba .env so SUPABASE_URL a SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  console.log(`Notino | ${args.znacky ? 'značky: ' + args.znacky.join(', ') : args.listingUrl} | min ${args.minZlava}% | dry-run: ${args.dryRun} | headed: ANO`);
  const podkatPravidla = args.dryRun ? null : await nacitajPodkatPravidlaZDB();
  const store = args.dryRun ? null : createStore();
  // Brand blocklist (eshop_vylucene_znacky, eshop = 'Notino') — načíta sa aj pri --dry-run
  const vyluceneZnacky = await nacitajVyluceneZnacky('Notino');
  if (vyluceneZnacky.length) console.log(`Vylúčené značky (${vyluceneZnacky.length}): ${vyluceneZnacky.join(', ')}`);

  const browser = await chromium.launch({
    headless: false, // Cloudflare blokuje headless (TLS/JA3 otlak); headed prechadza bez challenge.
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
  // Blokuj obrazky, fonty, media a websockety - urychli nacitanie, CSS nechajem (layout/tlacidla).
  await ctx.route('**/*', route => {
    if (['image', 'font', 'media', 'websocket'].includes(route.request().resourceType())) {
      route.abort();
    } else {
      route.continue();
    }
  });
  const page = await ctx.newPage();

  try {
    const limit = args.limit < Infinity ? args.limit : 99999;
    let allUrls = [];
    const poslednaUrl = new Map();   // posledný produkt značky → čo zapísať, keď je celá prejdená
    for (const znacka of args.znacky ? zoradZnacky(args.znacky, nacitajStav()) : [null]) {
      if (znacka && allUrls.length >= Math.min(limit, MAX_PRODUKTOV)) {
        console.log(`Na tento beh stačí (${allUrls.length} produktov), značky od „${znacka}“ prídu na rad nabudúce.`);
        break;
      }
      const cesta = znacka ? `/${znacka}/` : args.listingUrl;
      console.log(`\nNačítavam: ${BASE + cesta}`);
      try {
        const uz = new Set(allUrls);
        const najdene = await zberUrls(page, cesta, limit, { dump: args.dump, karty: !!znacka });
        const nove = najdene.filter(u => !uz.has(u));
        allUrls.push(...nove);
        if (znacka && !nove.length) console.warn(`  WARN: značka ${znacka} nemá na stránke žiadne nové produkty`);
        if (znacka && nove.length) poslednaUrl.set(nove[nove.length - 1], { znacka, urls: najdene });
        else if (znacka && !args.dryRun && args.limit === Infinity) oznacHotovu(znacka, najdene);
      } catch (e) {
        if (!znacka) throw e;   // jedna nefunkčná značka nezastaví ostatné, ale beh sa označí ako neúplný
        console.error(`STOP: Notino — značka ${znacka} sa nenačítala: ${e.message}`);
        process.exitCode = 2;
      }
    }
    const urls = args.limit < Infinity ? allUrls.slice(0, args.limit) : allUrls;
    console.log(`\nSpracovávam ${urls.length} produktov...`);

    const vysledky = [];
    let sken = 0, najd = 0, uloz = 0, chyby = 0;
    const spracovaneOdtiene = new Map();   // základ produktu → adresy jeho odtieňov

    let predosla = null;
    // Striedanie: značka je hotová až po poslednom produkte. Skúšobný a skrátený beh sa neráta.
    const zapisHotovu = url => {
      const h = poslednaUrl.get(url);
      if (h && !args.dryRun && args.limit === Infinity && !(chyby / sken > 0.5)) oznacHotovu(h.znacka, h.urls);
    };
    for (const url of urls) {
      if (predosla) zapisHotovu(predosla);
      predosla = url;
      sken++;
      if (jeSpracovanyOdtien(url, spracovaneOdtiene)) {
        console.log(`  Preskočený (odtieň už spracovaného produktu): ${url}`);
        continue;
      }
      const d = await detailData(page, url);
      if (d.varianty) spracovaneOdtiene.set(zakladProduktu(url), new Set(d.varianty.map(v => String(v.url || '').replace(BASE, ''))));
      if (d.err) {
        if (!/HTTP 404/.test(d.err)) chyby++; // 404 = nie je produkt (recenzie, app), nie blokovanie
        console.warn(`  Chyba ${url}: ${d.err}`);
        if (args.dump) {
          try {
            await writeFile(`dump-notino-fail-${Date.now()}.html`, await page.content());
          } catch {}
        }
        continue;
      }
      if (!d.pct || d.pct < args.minZlava) {
        if (sken % 10 === 0) console.log(`  [${sken}/${urls.length}] ...`);
        continue;
      }
      if (d.pocetKusov === 0) {
        console.log(`  Preskočený (vypredané): ${d.brand} | ${d.name}`);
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
      const kategoriaZUrl_ = args.znacky ? 'Kozmetika' : kategoriaZUrl(args.listingUrl);   // značka kategóriu neurčuje
      // len pevné pravidlá (celé slová); tip podľa kúska slova robil z „tyčinky s SPF“ sladkosť. Zvyšok zaradí AI.
      const prirad = pevnePravidlo(d.name, podkatPravidla) || {};
      const row = {
        eshop: 'Notino',
        produkt: d.brand ? `${d.brand} - ${d.name}` : d.name,
        notino_url: BASE + d.url,
        obrazok_url: d.img,
        odkaz_url: BASE + d.url,
        // „Kozmetika" v Talire neexistuje: bez pravidla ostane prázdne a zaradí to kategorizuj-staging.
        kategoria:   prirad.kategoria || (kategoriaZUrl_ === 'Kozmetika' ? null : kategoriaZUrl_),
        podkategoria: prirad.podkategoria || (kategoriaZUrl_ === 'Kozmetika' ? null : priradPodkategoriu(d.name)),
        povodna_cena: d.orig,
        nova_cena: d.price,
        zlavnene_percento: d.pct,
        akcia_typ: d.odporucana ? 'odporucana' : null,   // web: „oproti odporúčanej cene“
        kupon_kod: null,
        kupon_zlava_perc: null,
        pocet_kusov: d.pocetKusov,
        status: 'new',
        ...(d.varianty ? { varianty: d.varianty } : {}),
        ...(d.objemMl ? { objem_ml: d.objemMl } : {}),   // len pre pravidlo parfumov (parfum-cena.js), do DB nejde
      };
      console.log(`  [${sken}/${urls.length}] ${d.brand} | ${d.name.substring(0, 45)} | -${d.pct}% | ${d.price}€ (bolo ${d.orig}€)`);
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

    if (predosla) zapisHotovu(predosla);

    if (args.dryRun) {
      console.log(`(dry-run: ${vysledky.length} produktov by sa uložilo do DB)`);
    }

    console.log(`\nHotovo. Sken: ${sken}, nájdené ≥${args.minZlava}%: ${najd}.`);

    // Poistka pre nočný beh: väčšina detailov sa nenačítala (Cloudflare, zmena webu) → exit kód 2 + riadok "STOP:"
    if (sken >= 5 && chyby / sken > 0.5) {
      console.error(`STOP: Notino — nenačítalo sa ${chyby} z ${sken} produktov (blokovanie alebo zmena webu)`);
      process.exitCode = 2;
    }
    if (!args.dryRun) console.log(`Uložené: ${uloz}.`);

  } finally {
    await browser.close();
  }
}

// main() sa spustí len pri priamom spustení (recheck.js odtiaľto importuje pomocné funkcie)
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(e => { console.error(e); process.exit(1); });
}
