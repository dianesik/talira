// Denná kontrola už PUBLIKOVANÝCH zliav (tabuľka zlavy, je_aktivna = true):
// otvorí stránku produktu a zistí aktuálnu cenu a dostupnosť.
//
//   vypredané / stránka zmizla                       → stiahne z webu (je_aktivna = false)
//   zľava po novej cene < MIN_ZLAVA_PERC (cena stúpla) → stiahne z webu
//   cena sa zmenila, zľava stále ≥ MIN_ZLAVA_PERC     → aktualizuje cenu a percento
//   inak                                              → bez zmeny
//
// Spustenie:  node src/recheck.js --eshop Notino|Alza|Teta Drogéria|A3 Sport|Sport Vision|Vivantis|Douglas|Pilulka|vsetky [--dry-run] [--limit 20]
//             npm run recheck / npm run recheck:dry
//
// Poistka: ak sa nepodarí prečítať viac ako 30 % stránok (výpadok webu, zmena vzhľadu) alebo by sa
// stiahlo viac ako 70 % produktov, NEZMENÍ sa nič, skript skončí s kódom 2 (na upozornenie).

import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { MIN_ZLAVA_PERC } from './review-auto.js';
import { Fetcher } from './fetch-browser.js';
import { extrahujCenyZDetailu, signalNedostupnostiNotino, zlavaZHtmlNotino, odporucanaZHtmlNotino } from './adapters/notino.js';
import { stavDetailu as stavLookfantastic } from './adapters/lookfantastic.js';
import { updateZlavy } from './archiv-dovod.js';
// import notino-scraper.js zároveň zapne stealth plugin pre playwright-extra chromium
import { BASE as NOTINO_BASE, UA as NOTINO_UA, nahodnyViewport, odklikniSuhlas, fetchHtml as notinoFetchHtml } from './notino-scraper.js';
import { chromium } from 'playwright-extra';

const MAX_CHYB_PCT = Number(process.env.RECHECK_MAX_CHYB_PCT) || 30;
const MAX_STIAHNUTYCH_PCT = Number(process.env.RECHECK_MAX_STIAHNUTYCH_PCT) || 70;
const MIN_PRE_POISTKU = 10; // poistky sa uplatnia až pri aspoň tomto počte produktov

// ── Čisté funkcie (testované) ────────────────────────────────────────────────

const DOSTUPNE = /(InStock|LimitedAvailability|OnlineOnly|InStoreOnly)$/;
const NEDOSTUPNE = /(OutOfStock|SoldOut|Discontinued|PreOrder|BackOrder|PreSale)$/;

/** Alza: Product JSON-LD → { dostupne: true|false|null, cena: number|null }. */
export function parseAlzaDetail(html) {
  const vysl = { dostupne: null, cena: null };
  const bloky = [...String(html || '').matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)];
  for (const b of bloky) {
    let j;
    try { j = JSON.parse(b[1].trim()); } catch { continue; }
    const kandidati = Array.isArray(j) ? j : (j && j['@graph'] ? j['@graph'] : [j]);
    for (const k of kandidati) {
      if (!k || (k['@type'] !== 'Product' && !(Array.isArray(k['@type']) && k['@type'].includes('Product')))) continue;
      const o = Array.isArray(k.offers) ? k.offers[0] : k.offers;
      if (!o) continue;
      const av = String(o.availability || '');
      if (DOSTUPNE.test(av)) vysl.dostupne = true;
      else if (NEDOSTUPNE.test(av)) vysl.dostupne = false;
      const c = Number(o.price ?? o.lowPrice);
      vysl.cena = Number.isFinite(c) && c > 0 ? c : null;
      return vysl;
    }
  }
  return vysl;
}

/**
 * Alza: kupóny platné na produkt z viditeľného textu („Získajte zľavu 50 % s kódom ALZADNI50“).
 * JSON-LD cena je cena PRED kupónom.
 */
export function parseAlzaKupony(html) {
  const text = String(html || '').replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;| /g, ' ').replace(/\s+/g, ' ');
  const kupony = new Map();
  for (const m of text.matchAll(/z[ľl]avu\s+(\d{1,2})\s*%\s+s\s+k[óo]dom\s+([A-Z0-9]{3,20})/gi)) {
    kupony.set(m[2].toUpperCase(), Number(m[1]));
  }
  return [...kupony].map(([kod, percento]) => ({ kod, percento }));
}

/**
 * Všeobecný Product JSON-LD (Teta, Vivantis): dostupné = aspoň jedna ponuka InStock,
 * cena = najnižšia cena dostupných ponúk. Stránka bez Product JSON-LD → { dostupne: null, cena: null }.
 */
export function parseProduktJsonLd(html) {
  const vysl = { dostupne: null, cena: null };
  const bloky = [...String(html || '').matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)];
  for (const b of bloky) {
    let j;
    try { j = JSON.parse(b[1].trim()); } catch { continue; }
    const kandidati = Array.isArray(j) ? j : (j && j['@graph'] ? j['@graph'] : [j]);
    const k = kandidati.find(x => x && (x['@type'] === 'Product' || (Array.isArray(x['@type']) && x['@type'].includes('Product'))));
    if (!k || !k.offers) continue;
    const ponuky = Array.isArray(k.offers) ? k.offers : [k.offers];
    const dostupne = ponuky.filter(o => DOSTUPNE.test(String(o.availability || '')));
    const nedostupne = ponuky.filter(o => NEDOSTUPNE.test(String(o.availability || '')));
    if (dostupne.length) vysl.dostupne = true;
    else if (nedostupne.length) vysl.dostupne = false;
    const ceny = (dostupne.length ? dostupne : ponuky).map(o => Number(o.price ?? o.lowPrice)).filter(c => Number.isFinite(c) && c > 0);
    vysl.cena = ceny.length ? Math.min(...ceny) : null;
    return vysl;
  }
  return vysl;
}

/** Notino: Apollo cache v HTML → { dostupne, cena }. `cesta` = URL produktu bez domény. */
export function parseNotinoDetail(html, cesta) {
  const ceny = extrahujCenyZDetailu(html, cesta);
  const cena = ceny && ceny.price > 0 ? ceny.price : null;
  const signal = signalNedostupnostiNotino(html);
  return { dostupne: signal ? false : (cena ? true : null), cena, signal, zlavaStranky: zlavaZHtmlNotino(html), odporucana: odporucanaZHtmlNotino(html) };
}

/**
 * Rozhodne, čo urobiť so zľavou. `aktualne` = { dostupne, cena } zo stránky.
 * @returns {{ akcia: 'bez_zmeny'|'aktualizuj'|'stiahni'|'neznamy', dovod: string, patch?: object }}
 */
export function vyhodnotZmenu(z, aktualne, minZlava = MIN_ZLAVA_PERC) {
  if (aktualne.dostupne === false) return { akcia: 'stiahni', dovod: 'nedostupne' };
  if (aktualne.cena == null) return { akcia: 'neznamy', dovod: 'cena_necitatelna' };

  // odtiene: cenu zo stránky nevieme spoľahlivo porovnať → kontroluje sa len dostupnosť
  const maOdtiene = Array.isArray(z.varianty) && z.varianty.length > 0;
  // aktualne.lenDostupnost: stránka má viac variantov (veľkostí) s rôznymi cenami (Vivantis) → cena sa nedá porovnať
  if (maOdtiene || aktualne.lenDostupnost) return { akcia: 'bez_zmeny', dovod: 'len_dostupnost' };

  // Kupón: cena sa dá porovnať len ak kontrolór prečítal zo stránky, ktoré kupóny na produkt platia (Alza)
  let cena = aktualne.cena;
  if (z.kupon_kod) {
    if (!aktualne.kupony) return { akcia: 'bez_zmeny', dovod: 'len_dostupnost' };
    const kupon = aktualne.kupony.find(k => k.kod === String(z.kupon_kod).toUpperCase());
    if (!kupon) return { akcia: 'stiahni', dovod: 'kupon_neplati' };
    cena = Math.round(aktualne.cena * (100 - kupon.percento)) / 100;
  }

  const povodna = Number(z.povodna_cena);
  if (!(povodna > 0)) return { akcia: 'bez_zmeny', dovod: 'chyba_povodna_cena' };
  // podozrivo nízka cena (chyba čítania) radšej neriešime
  if (aktualne.cena < povodna * 0.05) return { akcia: 'neznamy', dovod: 'podozriva_cena' };

  const zlava = Math.round((1 - cena / povodna) * 100);
  if (zlava < minZlava) return { akcia: 'stiahni', dovod: 'zlava_pod_minimum', patch: { nova_cena: cena, zlavnene_percento: zlava } };
  // pri kupóne ignorujeme centové rozdiely zaokrúhlenia e-shopu
  const tolerancia = z.kupon_kod ? 0.02 : 0.005;
  if (Math.abs(cena - Number(z.nova_cena)) > tolerancia) {
    return { akcia: 'aktualizuj', dovod: 'zmena_ceny', patch: { nova_cena: cena, zlavnene_percento: zlava } };
  }
  return { akcia: 'bez_zmeny', dovod: 'ok' };
}

/**
 * Zľava, ktorú scraper v zozname akcií nenašiel: archivuje sa až podľa samotnej stránky produktu
 * (Diana 28. 12. 2026). Na webe ostane len pri dôkaze, že zľava stále platí.
 * @returns {{ akcia: 'nechaj'|'archivuj'|'neoverene', patch?: object }}  neoverene = stránka sa nedala prečítať
 */
export function vyhodnotNevidenu(z, aktualne, minZlava = MIN_ZLAVA_PERC) {
  if (!aktualne || (aktualne.dostupne == null && aktualne.cena == null)) return { akcia: 'neoverene' };
  if (aktualne.dostupne === false) return { akcia: 'archivuj' };
  if (aktualne.zlavaStranky) {   // Notino píše zľavu priamo na stránke
    // označená „oproti odporúčanej cene“ ostáva, kým ju stránka tak ukazuje
    const rrp = z.akcia_typ === 'odporucana' && aktualne.zlavaStranky.pct == null;
    const { pct, povodna } = rrp ? (aktualne.odporucana || {}) : aktualne.zlavaStranky;
    if (!(pct >= minZlava)) return { akcia: 'archivuj' };
    if (z.kupon_kod || aktualne.cena == null) return { akcia: 'nechaj' };   // na webe je cena po kóde, neprepisujeme ju
    const patch = { nova_cena: aktualne.cena, zlavnene_percento: pct, ...(povodna ? { povodna_cena: povodna } : {}),
      ...(z.akcia_typ === 'odporucana' && !rrp ? { akcia_typ: null } : {}) };
    return { akcia: 'nechaj', patch };
  }
  if (z.akcia_typ && aktualne.lenDostupnost) return { akcia: 'nechaj' };   // 1+1: akcia na stránke stále je
  const v = vyhodnotZmenu({ ...z, varianty: null }, aktualne, minZlava);
  if (v.akcia === 'neznamy') return { akcia: 'neoverene' };
  if (v.akcia === 'aktualizuj') return { akcia: 'nechaj', patch: v.patch };
  return { akcia: v.akcia === 'bez_zmeny' && v.dovod === 'ok' ? 'nechaj' : 'archivuj' };
}

/** Otvorí stránky nevidených zliav. Vráti Map(id → vyhodnotNevidenu). */
export async function overNevidene(eshop, zlavy, { log = console.log, kontrolor = KONTROLORI[eshop] } = {}) {
  if (!kontrolor) return new Map(zlavy.map(z => [z.id, { akcia: 'archivuj' }]));
  // odtiene: otvorí sa ten, ktorého cena je na webe
  const naOtvorenie = zlavy.map(z => {
    const v = (Array.isArray(z.varianty) ? z.varianty : []).find(x => x.url && Math.abs(Number(x.nova) - Number(z.nova_cena)) < 0.005);
    return v ? { ...z, odkaz_url: v.url } : z;
  });
  const aktualne = await kontrolor(naOtvorenie, log);
  return new Map(zlavy.map((z, i) => {
    const v = vyhodnotNevidenu(z, aktualne.get(z.id));
    // cena otvoreného odtieňa sa zmení aj v zozname odtieňov
    if (v.patch?.nova_cena && naOtvorenie[i] !== z) {
      v.patch.varianty = z.varianty.map(x => (x.url === naOtvorenie[i].odkaz_url
        ? { ...x, nova: v.patch.nova_cena, ...(v.patch.povodna_cena ? { stara: v.patch.povodna_cena } : {}) } : x));
    }
    return [z.id, v];
  }));
}

/** Poistka: vráti dôvod zastavenia alebo null. */
export function poistka(pocty, { povolHromadne = false } = {}) {
  const { spolu, neznamy, stiahnute } = pocty;
  if (spolu < MIN_PRE_POISTKU) return null;
  if (neznamy / spolu * 100 > MAX_CHYB_PCT) return `veľa nečitateľných stránok (${neznamy}/${spolu})`;
  // povolHromadne (--povol-hromadne): vedomé jednorazové upratovanie (napr. po skončení akcie)
  if (!povolHromadne && stiahnute / spolu * 100 > MAX_STIAHNUTYCH_PCT) return `podozrivo veľa na stiahnutie (${stiahnute}/${spolu}) — ak je to správne, spusti s --povol-hromadne`;
  return null;
}

// ── Načítanie stránok po e-shopoch ───────────────────────────────────────────

async function kontrolujNotino(zlavy, log) {
  const browser = await chromium.launch({
    headless: false, // Cloudflare blokuje headless; Notino scraper beží rovnako headed
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--lang=sk-SK,sk', '--accept-lang=sk-SK,sk', '--disable-blink-features=AutomationControlled'],
  });
  const ctx = await browser.newContext({ userAgent: NOTINO_UA, locale: 'sk-SK', timezoneId: 'Europe/Bratislava', viewport: nahodnyViewport() });
  await ctx.route('**/*', route => (['image', 'font', 'media', 'websocket'].includes(route.request().resourceType()) ? route.abort() : route.continue()));
  const page = await ctx.newPage();
  const vysledky = new Map();
  try {
    await page.goto(NOTINO_BASE + '/', { waitUntil: 'domcontentloaded', timeout: 40000 }).catch(() => {});
    await odklikniSuhlas(page);
    for (const z of zlavy) {
      const cesta = String(z.odkaz_url).replace(NOTINO_BASE, '');
      try {
        const html = await notinoFetchHtml(page, z.odkaz_url, { nazev: cesta, maxRetries: 1 });
        vysledky.set(z.id, html === null ? { dostupne: false, cena: null } : parseNotinoDetail(html, cesta));
      } catch (e) {
        log(`    chyba: ${e.message}`);
        vysledky.set(z.id, { dostupne: null, cena: null });
      }
    }
  } finally {
    await browser.close();
  }
  return vysledky;
}

async function kontrolujAlza(zlavy, log) {
  const f = new Fetcher({ baseUrl: 'https://www.alza.sk', delayMinMs: 10000, delayMaxMs: 20000, maxRetries: 1 });
  await f.start();
  const vysledky = new Map();
  try {
    let hotovo = 0;
    for (const z of zlavy) {
      // priebežný výpis: nočný spúšťač ukončí proces, ktorý 20 minút nič nevypíše
      if (++hotovo % 10 === 0) log(`  … Alza: skontrolovaných ${hotovo} z ${zlavy.length}`);
      try {
        const html = await f.get(z.odkaz_url);
        const v = { ...parseAlzaDetail(html), kupony: parseAlzaKupony(html) };
        if (z.akcia_typ) {   // 1+1: cena za kus sa nedá porovnať, overí sa, či akcia na stránke ešte je
          v.lenDostupnost = true;
          if (v.cena != null && !/Akcia\s+\d\s*\+\s*\d/i.test(html)) v.dostupne = false;
        }
        vysledky.set(z.id, v);
      } catch (e) {
        log(`    chyba ${z.odkaz_url}: ${e.message}`);
        vysledky.set(z.id, { dostupne: null, cena: null });
      }
    }
  } finally {
    await f.close();
  }
  return vysledky;
}

const spi = ms => new Promise(r => setTimeout(r, ms));

// Alza čaká 10–20 s medzi stránkami, takže všetky zľavy naraz sa nestihnú.
// Každý deň sa kontroluje len 1/ROTACIA_ALZA zliav (podľa id a dňa), každá príde na rad raz za ROTACIA_ALZA dní.
export const ROTACIA_ALZA = 5;
export function castDna(zlavy, { den = Math.floor(Date.now() / 86400000), pocet = ROTACIA_ALZA } = {}) {
  const cislo = z => { const n = Number(z.id); return Number.isFinite(n) ? n : [...String(z.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7); };
  return zlavy.filter(z => cislo(z) % pocet === den % pocet);
}

// Teta: server-side HTML, stačí obyčajný HTTPS fetch. 404/410 = produkt zmizol (stiahnuť).
async function kontrolujHttpJsonLd(zlavy, log, pauzaMs = 1000, upresni = v => v) {
  const vysledky = new Map();
  let n = 0;
  for (const z of zlavy) {
    // priebežný výpis: bez výstupu by nočný beh po 20 min ticha proces ukončil (A3 Sport má tisíce zliav)
    if (++n % 100 === 0) log(`  … ${n}/${zlavy.length}`);
    try {
      const r = await fetch(z.odkaz_url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36', 'Accept-Language': 'sk-SK,sk;q=0.9' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 404 || r.status === 410) vysledky.set(z.id, { dostupne: false, cena: null });
      else if (!r.ok) throw new Error(`HTTP ${r.status}`);
      else {
        const html = await r.text();
        const v = upresni(parseProduktJsonLd(html), html);
        // Teta: dáta pre vyhľadávače ešte hlásia skladom, ale stránka píše „Tovar už nie je v ponuke“
        if (/Tovar\s+už\s+nie\s+je\s+v\s+ponuke/i.test(html)) v.dostupne = false;
        vysledky.set(z.id, v);
      }
    } catch (e) {
      log(`    chyba ${z.odkaz_url}: ${e.message}`);
      vysledky.set(z.id, { dostupne: null, cena: null });
    }
    await spi(pauzaMs);
  }
  return vysledky;
}

/**
 * A3 Sport / Sport Vision: úplne vypredaný produkt nemá na stránke Product JSON-LD (ani cenu),
 * len text „Produkt je vypredaný…“. Bez tohto by bol „nečitateľný“ a recheck by ho nikdy nestiahol.
 * (16. 12. 2026: 40 zo 40 nečitateľných stránok bolo takýchto.)
 */
export function upresniSportVypredane(v, html) {
  if (v.cena == null && v.dostupne == null && /Produkt\s+je\s+vypredan/i.test(String(html || ''))) return { ...v, dostupne: false };
  return v;
}

const kontrolujTeta = (zlavy, log) => kontrolujHttpJsonLd(zlavy, log, 1000);
// A3 Sport a Sport Vision: rovnaký Product JSON-LD (ponuka na každú veľkosť; dostupné = aspoň jedna veľkosť skladom)
const kontrolujSport = (zlavy, log) => kontrolujHttpJsonLd(zlavy, log, 1200, upresniSportVypredane);

// Vivantis: Playwright (headless), JSON-LD ponuky variantov. Zľavy s kupónom/odtieňmi sa kontrolujú len na dostupnosť.
async function kontrolujVivantis(zlavy, log) {
  // rovnako ako vivantis-scraper.js: playwright-extra + stealth (obyčajný Playwright dostáva 403)
  const { default: StealthPlugin } = await import('puppeteer-extra-plugin-stealth');
  chromium.use(StealthPlugin());
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', viewport: { width: 1440, height: 900 }, locale: 'sk-SK' });
  await ctx.route('**/*', route => (['image', 'media', 'font'].includes(route.request().resourceType()) ? route.abort() : route.continue()));
  const vysledky = new Map();
  try {
    const uvod = await ctx.newPage();
    await uvod.goto('https://www.vivantis.sk/', { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
    await uvod.waitForTimeout(2000);
    await uvod.close().catch(() => {});
    const page = await ctx.newPage();
    for (const z of zlavy) {
      try {
        const resp = await page.goto(z.odkaz_url, { waitUntil: 'domcontentloaded', timeout: 60000 });
        if (!resp || resp.status() === 404 || resp.status() === 410) vysledky.set(z.id, { dostupne: false, cena: null });
        else if (resp.status() >= 400) throw new Error(`HTTP ${resp.status()}`);
        else {
          await page.waitForTimeout(500);
          const html = await page.content();
          const v = parseProduktJsonLd(html);
          // text "Predaj bol ukončený" (viditeľný) = ukončené
          if (v.dostupne !== false && />\s*predaj (?:bol )?ukon[cč]en[ýy]\s*</i.test(html)) v.dostupne = false;
          vysledky.set(z.id, { ...v, lenDostupnost: true });
        }
      } catch (e) {
        log(`    chyba ${z.odkaz_url}: ${e.message}`);
        vysledky.set(z.id, { dostupne: null, cena: null });
      }
      await spi(2500);
    }
  } finally {
    await browser.close();
  }
  return vysledky;
}

// Allegro.sk: rovnaké čítanie ako allegro-scraper.js. Keď Allegro automatický prístup odmietne,
// kontrola hneď skončí a zvyšné zľavy ostanú neoverené (nič sa nearchivuje).
async function kontrolujAllegro(zlavy, log) {
  const { chromium: prehliadac } = await import('playwright');
  const { fetchHtml, citajProduktZDom, zlavaPodlaStranky, AllegroBlok } = await import('./allegro-scraper.js');
  const vysledky = new Map(zlavy.map(z => [z.id, { dostupne: null, cena: null }]));
  const browser = await prehliadac.launch({ headless: false });
  try {
    const page = await (await browser.newContext({ locale: 'sk-SK', timezoneId: 'Europe/Bratislava' })).newPage();
    for (const z of zlavy) {
      try {
        const html = await fetchHtml(page, z.odkaz_url);
        if (html === null) { vysledky.set(z.id, { dostupne: false, cena: null }); continue; }
        const v = await page.evaluate(citajProduktZDom);
        const { orig, pct } = zlavaPodlaStranky(v.price, v);
        vysledky.set(z.id, { dostupne: v.dostupne, cena: v.price, zlavaStranky: pct ? { pct, povodna: orig } : null });
      } catch (e) {
        log(`    chyba ${z.odkaz_url}: ${e.message}`);
        if (e instanceof AllegroBlok) { log('  Allegro odmietlo automatický prístup, kontrola Allegra končí.'); break; }
      }
      await spi(2500);
    }
  } finally {
    await browser.close();
  }
  return vysledky;
}

// Alza je posledná: je najpomalšia, ostatné e-shopy sa tak vždy stihnú skontrolovať.
// Douglas: Product JSON-LD na stránke variantu (InStock / OutOfStock, cena); zmazaný produkt = 404
const kontrolujDouglas = (zlavy, log) => kontrolujHttpJsonLd(zlavy, log, 1000);

// VIP lekáreň: Product JSON-LD na stránke produktu
const kontrolujViplekaren = (zlavy, log) => kontrolujHttpJsonLd(zlavy, log, 1200);

// Lookfantastic: cena zobrazeného variantu (ostatné varianty môžu byť za plnú cenu)
const kontrolujLookfantastic = (zlavy, log) => kontrolujHttpJsonLd(zlavy, log, 1200, (_, html) => stavLookfantastic(html));

// Medikament: Product JSON-LD. robots.txt žiada minútu medzi požiadavkami; výpis po každom produkte,
// aby nočný beh po 20 minútach ticha proces neukončil
async function kontrolujMedikament(zlavy, log) {
  const v = new Map();
  for (const [i, z] of zlavy.entries()) {
    for (const [id, x] of await kontrolujHttpJsonLd([z], log, 60_000)) v.set(id, x);
    log(`  … ${i + 1}/${zlavy.length}`);
  }
  return v;
}

// Pilulka: Product JSON-LD. Pri akciách typu 1+1 sa cena za kus nedá porovnať → len dostupnosť.
async function kontrolujPilulka(zlavy, log) {
  const v = await kontrolujHttpJsonLd(zlavy, log, 1000);
  for (const z of zlavy) if (z.akcia_typ && v.has(z.id)) v.set(z.id, { ...v.get(z.id), lenDostupnost: true });
  return v;
}

const KONTROLORI = { Pilulka: kontrolujPilulka, Notino: kontrolujNotino, 'Teta Drogéria': kontrolujTeta, 'A3 Sport': kontrolujSport, 'Sport Vision': kontrolujSport, Vivantis: kontrolujVivantis, Alza: kontrolujAlza, Douglas: kontrolujDouglas, 'Medikament': kontrolujMedikament, 'VIP Lekáreň': kontrolujViplekaren, Allegro: kontrolujAllegro, Lookfantastic: kontrolujLookfantastic };

// ── Platnosť zľavy ───────────────────────────────────────────────────────────

// E-shopy, ktoré samy uvádzajú koniec zľavy: ten sa nesmie prepísať na „dnes + 7 dní“ (docs/scrapery.md, bod 4).
// Do 14. 12. 2026 sa do Skenera dopĺňal vymyslený dátum, preto sa verí len novším záznamom.
// Teta má dátum na každej stránke a scraper ho pri každom behu obnoví, tam to neprekáža.
const DATUM_Z_ESHOPU_OD = { 'Teta Drogéria': '', Pilulka: '2026-12-15', Alza: '2026-12-15' };
const PREDLZENIE_DNI = 7;
const den = (dni, teraz) => new Date(teraz + dni * 86400000).toISOString().slice(0, 10);

/**
 * Čistá funkcia: nový dátum platnosti overenej zľavy bez kupónu, alebo null = nemeniť.
 * @param konce  Map odkaz_url → koniec zľavy uvedený e-shopom; null = nepodarilo sa ho zistiť (vtedy sa nemení nič)
 */
export function novaPlatnost(z, konce, teraz = Date.now()) {
  if (z.kupon_kod || !konce) return null;
  const terajsia = z.platna_do ? String(z.platna_do).slice(0, 10) : null;
  const koniec = konce.get(z.odkaz_url);
  if (koniec) return koniec >= den(0, teraz) && koniec !== terajsia ? koniec : null;
  return terajsia && terajsia > den(3, teraz) ? null : den(PREDLZENIE_DNI, teraz);
}

/** Konce zliav podľa e-shopu zo Skenera. E-shop, ktorý ich neuvádza → prázdna mapa. Chyba čítania → null. */
export async function nacitajKonce(supabase, eshop, zlavy, log = console.log) {
  const konce = new Map();
  const od = DATUM_Z_ESHOPU_OD[eshop];
  if (od === undefined) return konce;
  const urls = [...new Set(zlavy.filter(z => !z.kupon_kod && z.odkaz_url).map(z => z.odkaz_url))];
  for (let i = 0; i < urls.length; i += 40) {
    const { data, error } = await supabase.from('scraper_produkty').select('odkaz_url, platna_do, created_at')
      .eq('eshop', eshop).in('odkaz_url', urls.slice(i, i + 40));
    if (error) { log(`    WARN platnosť zo Skenera: ${error.message} (dátumy sa nemenia)`); return null; }
    for (const r of data || []) {
      if (!r.platna_do || String(r.created_at || '') < od) continue;
      const d = String(r.platna_do).slice(0, 10);
      if (!konce.has(r.odkaz_url) || konce.get(r.odkaz_url) < d) konce.set(r.odkaz_url, d);
    }
  }
  return konce;
}

// ── Hlavná funkcia ───────────────────────────────────────────────────────────

async function nacitajAktivne(supabase, eshop, limit, znovuOverit = false) {
  if (znovuOverit) {
    // zľavy, ktoré recheck stiahol za posledných 24 h (na opätovné overenie a prípadné obnovenie)
    const od24 = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { data: h, error: errH } = await supabase.from('zlavy_historia').select('zlavy_id')
      .eq('je_aktivna', false).gte('zaznamene_at', od24);
    if (errH) throw errH;
    const ids = [...new Set((h || []).map(x => x.zlavy_id))];
    let nacitane = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await supabase.from('zlavy').select('*').in('id', ids.slice(i, i + 100))
        .eq('eshop', eshop).eq('je_aktivna', false).not('odkaz_url', 'is', null);
      if (error) throw error;
      nacitane = nacitane.concat(data || []);
    }
    return limit ? nacitane.slice(0, limit) : nacitane;
  }
  let vsetky = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await supabase.from('zlavy').select('*').eq('eshop', eshop).eq('je_aktivna', true)
      .not('odkaz_url', 'is', null).order('id', { ascending: true }).range(od, od + 999);
    if (error) throw error;
    vsetky = vsetky.concat(data || []);
    if (!data || data.length < 1000) break;
  }
  return limit ? vsetky.slice(0, limit) : vsetky;
}

export async function recheck({ supabase, eshop, dryRun = false, limit = null, povolHromadne = false, znovuOverit = false, cele = false, log = console.log, kontrolor = null } = {}) {
  const vysl = { eshop, spolu: 0, stiahnute: 0, aktualizovane: 0, obnovene: 0, bezZmeny: 0, neznamy: 0, zastavene: null };
  if (!supabase) {
    supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  const kontroluj = kontrolor || KONTROLORI[eshop];
  if (!kontroluj) throw new Error(`recheck: nepodporovaný e-shop "${eshop}" (podporované: ${Object.keys(KONTROLORI).join(', ')})`);

  // znovuOverit: skontroluje zľavy stiahnuté za posledných 24 h; ak sú podľa stránky v poriadku → obnoví ich
  let zlavy = await nacitajAktivne(supabase, eshop, limit, znovuOverit);
  if (eshop === 'Alza' && !limit && !znovuOverit && !cele && zlavy.length > 0) {
    const vsetkych = zlavy.length;
    zlavy = castDna(zlavy);
    log(`recheck Alza: dnes ${zlavy.length} z ${vsetkych} aktívnych zliav (každá raz za ${ROTACIA_ALZA} dní; všetky naraz: --cele)`);
  }
  vysl.spolu = zlavy.length;
  if (zlavy.length === 0) { log(`recheck ${eshop}: žiadne aktívne zľavy.`); return vysl; }

  log(`\n${'='.repeat(60)}\nRECHECK${dryRun ? ' [DRY-RUN]' : ''} — ${eshop}: ${zlavy.length} aktívnych zliav\n${'='.repeat(60)}`);
  const aktualne = await kontroluj(zlavy, log);

  const rozhodnutia = zlavy.map(z => {
    const v = vyhodnotZmenu(z, aktualne.get(z.id) || { dostupne: null, cena: null });
    // v režime znovuOverit je „v poriadku" = obnoviť; stiahnuté a neznáme zostávajú nedotknuté
    if (znovuOverit && (v.akcia === 'bez_zmeny' || v.akcia === 'aktualizuj')) return { z, v: { ...v, akcia: 'obnov' } };
    return { z, v };
  });
  for (const { z, v } of rozhodnutia) {
    const meno = String(z.produkt).slice(0, 55);
    const sig = aktualne.get(z.id)?.signal;
    if (v.akcia === 'obnov') { vysl.obnovene++; log(`  ↺ OBNOVIŤ     ${meno} (podľa stránky v poriadku${v.patch ? `, cena ${v.patch.nova_cena} €, zľava ${v.patch.zlavnene_percento} %` : ''})`); }
    else if (v.akcia === 'stiahni') { vysl.stiahnute++; log(`  ✗ STIAHNUTÉ   ${meno} (${v.dovod}${sig ? ', signál ' + sig : ''}${v.patch ? `, cena ${v.patch.nova_cena} €, zľava ${v.patch.zlavnene_percento} %` : ''})`); }
    else if (v.akcia === 'aktualizuj') { vysl.aktualizovane++; log(`  ~ CENA        ${meno}: ${z.nova_cena} € → ${v.patch.nova_cena} € (${v.patch.zlavnene_percento} %)`); }
    else if (v.akcia === 'neznamy') { vysl.neznamy++; log(`  ? NEZNÁME     ${meno} (${v.dovod})`); }
    else vysl.bezZmeny++;
  }

  const dovodStopu = poistka(vysl, { povolHromadne: povolHromadne || znovuOverit });
  if (dovodStopu) {
    vysl.zastavene = dovodStopu;
    log(`\n  STOP: ${dovodStopu} — nemení sa nič, skontroluj ručne.`);
  } else if (!dryRun) {
    const teraz = new Date().toISOString();
    // Overená (dostupná) zľava bez kupónu: platí do dátumu, ktorý uvádza e-shop. Ak ho neuvádza, predĺži sa,
    // aby zmizla, len keď ju recheck stiahne.
    const konce = await nacitajKonce(supabase, eshop, zlavy, log);
    for (const { z, v } of rozhodnutia) {
      if (v.akcia === 'neznamy' || v.akcia === 'stiahni' || z.kupon_kod) continue;
      const platnaDo = novaPlatnost(z, konce);
      if (!platnaDo) continue;
      if (v.akcia === 'bez_zmeny' || v.akcia === 'aktualizuj') v.patch = { ...(v.patch || {}), platna_do: platnaDo };
      if (v.akcia === 'bez_zmeny') v.akcia = 'aktualizuj_platnost';
    }
    for (const { z, v } of rozhodnutia) {
      if (v.akcia !== 'stiahni' && v.akcia !== 'aktualizuj' && v.akcia !== 'obnov' && v.akcia !== 'aktualizuj_platnost') continue;
      const patch = { ...(v.patch || {}), ...(v.akcia === 'stiahni' ? { je_aktivna: false } : {}), ...(v.akcia === 'obnov' ? { je_aktivna: true } : {}) };
      if (v.akcia === 'stiahni') patch.archiv_dovod = 'recheck';
      if (v.akcia === 'obnov') patch.archiv_dovod = null;
      const { error } = await updateZlavy(supabase, patch, q => q.eq('id', z.id));
      if (error) { log(`    WARN zlavy ${z.id}: ${error.message}`); continue; }
      if ((v.akcia === 'stiahni' || v.akcia === 'obnov') && z.produkt_id) {
        await supabase.from('produkty_katalog').update({ je_aktivny: v.akcia === 'obnov' }).eq('id', z.produkt_id);
      }
      if (patch.nova_cena != null && z.odkaz_url) {
        const cena = z.kupon_kod ? { cena_po_kupone: patch.nova_cena } : { nova_cena: patch.nova_cena };
        const { error: errSk } = await supabase.from('scraper_produkty')
          .update({ ...cena, ...(patch.zlavnene_percento != null ? { zlavnene_percento: patch.zlavnene_percento } : {}) })
          .eq('eshop', eshop).eq('odkaz_url', z.odkaz_url);
        if (errSk) log(`    WARN Skener cena: ${errSk.message}`);
      }
      if (v.akcia === 'aktualizuj_platnost') continue; // len predĺženie platnosti, nie zmena ceny → bez záznamu v histórii
      await supabase.from('zlavy_historia').insert({
        zlavy_id: z.id,
        nova_cena: patch.nova_cena ?? z.nova_cena,
        povodna_cena: z.povodna_cena,
        zlavnene_percento: patch.zlavnene_percento ?? z.zlavnene_percento,
        je_aktivna: v.akcia !== 'stiahni', // aktualizuj aj obnov = aktívna
        zaznamene_at: teraz,
      });
    }
    // overené zľavy = scraper ich „videl“ (Skener → Scrapnuté); staré nevidené archivuje archivuj-stare.js
    const overene = rozhodnutia.filter(({ z, v }) => z.odkaz_url && ['bez_zmeny', 'aktualizuj', 'obnov', 'aktualizuj_platnost'].includes(v.akcia)).map(({ z }) => z.odkaz_url);
    for (let i = 0; i < overene.length; i += 200) {
      try {
        const { error } = await supabase.from('scraper_produkty').update({ naposledy_scrapnute: teraz }).eq('eshop', eshop).in('odkaz_url', overene.slice(i, i + 200));
        if (error) { log(`    WARN naposledy_scrapnute: ${error.message}`); break; }
      } catch (e) { log(`    WARN naposledy_scrapnute: ${e.message}`); break; }
    }
  }

  log(`\nRECHECK SÚHRN (${eshop}): skontrolovaných ${vysl.spolu}, stiahnutých ${vysl.stiahnute}, aktualizovaných ${vysl.aktualizovane}, obnovených ${vysl.obnovene}, bez zmeny ${vysl.bezZmeny}, neznámych ${vysl.neznamy}${dryRun ? ' [DRY-RUN]' : ''}${vysl.zastavene ? ' [ZASTAVENÉ]' : ''}`);
  return vysl;
}

// ── CLI ──────────────────────────────────────────────────────────────────────

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const i = a.lastIndexOf('--eshop'); // posledný výskyt vyhráva (npm run recheck -- --eshop Notino)
  const l = a.lastIndexOf('--limit');
  const eshopArg = i >= 0 ? a[i + 1] : 'vsetky';
  const eshopy = eshopArg === 'vsetky' ? Object.keys(KONTROLORI) : [eshopArg];
  let kod = 0;
  for (const e of eshopy) {
    try {
      const v = await recheck({ eshop: e, dryRun: a.includes('--dry-run'), povolHromadne: a.includes('--povol-hromadne'), znovuOverit: a.includes('--znovu-overit'), cele: a.includes('--cele'), limit: l >= 0 ? Number(a[l + 1]) : null });
      if (v.zastavene) kod = 2;
    } catch (err) {
      console.error(`recheck ${e} zlyhal:`, err);
      kod = 1;
    }
  }
  process.exit(kod);
}
