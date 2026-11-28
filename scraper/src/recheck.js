// Denná kontrola už PUBLIKOVANÝCH zliav (tabuľka zlavy, je_aktivna = true):
// otvorí stránku produktu a zistí aktuálnu cenu a dostupnosť.
//
//   vypredané / stránka zmizla                       → stiahne z webu (je_aktivna = false)
//   zľava po novej cene < MIN_ZLAVA_PERC (cena stúpla) → stiahne z webu
//   cena sa zmenila, zľava stále ≥ MIN_ZLAVA_PERC     → aktualizuje cenu a percento
//   inak                                              → bez zmeny
//
// Spustenie:  node src/recheck.js --eshop Notino|Alza|vsetky [--dry-run] [--limit 20]
//             npm run recheck / npm run recheck:dry
//
// Poistka: ak sa nepodarí prečítať viac ako 30 % stránok (výpadok webu, zmena vzhľadu) alebo by sa
// stiahlo viac ako 70 % produktov, NEZMENÍ sa nič, skript skončí s kódom 2 (na upozornenie).

import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { MIN_ZLAVA_PERC } from './review-auto.js';
import { Fetcher } from './fetch-browser.js';
import { extrahujCenyZDetailu } from './adapters/notino.js';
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

/** Notino: Apollo cache v HTML → { dostupne, cena }. `cesta` = URL produktu bez domény. */
export function parseNotinoDetail(html, cesta) {
  const ceny = extrahujCenyZDetailu(html, cesta);
  const cena = ceny && ceny.price > 0 ? ceny.price : null;
  const mState = String(html).match(/"state"\s*:\s*"(CannotBeBought|Discontinued|SaleEnded)"/);
  // len VIDITEĽNÝ element (">Predaj bol ukončený<"); rovnaký text je v prekladovom slovníku
  // každej stránky ("pd.availability.disabled":"Predaj bol ukončený") a nič neznamená.
  const mText = String(html).match(/>\s*predaj (?:bol )?ukon[cč]en[ýy]\s*</i);
  const okolie = mText ? String(html).slice(Math.max(0, mText.index - 90), mText.index + 90).replace(/\s+/g, ' ') : '';
  const signal = mState ? `state:${mState[1]}` : (mText ? `text:predaj ukončený …${okolie}…` : null);
  return { dostupne: signal ? false : (cena ? true : null), cena, signal };
}

/**
 * Rozhodne, čo urobiť so zľavou. `aktualne` = { dostupne, cena } zo stránky.
 * @returns {{ akcia: 'bez_zmeny'|'aktualizuj'|'stiahni'|'neznamy', dovod: string, patch?: object }}
 */
export function vyhodnotZmenu(z, aktualne, minZlava = MIN_ZLAVA_PERC) {
  if (aktualne.dostupne === false) return { akcia: 'stiahni', dovod: 'nedostupne' };
  if (aktualne.cena == null) return { akcia: 'neznamy', dovod: 'cena_necitatelna' };

  // kupón alebo odtiene: cenu zo stránky nevieme spoľahlivo porovnať → kontroluje sa len dostupnosť
  const maOdtiene = Array.isArray(z.varianty) && z.varianty.length > 0;
  if (z.kupon_kod || maOdtiene) return { akcia: 'bez_zmeny', dovod: 'len_dostupnost' };

  const povodna = Number(z.povodna_cena);
  if (!(povodna > 0)) return { akcia: 'bez_zmeny', dovod: 'chyba_povodna_cena' };
  // podozrivo nízka cena (chyba čítania) radšej neriešime
  if (aktualne.cena < povodna * 0.05) return { akcia: 'neznamy', dovod: 'podozriva_cena' };

  const zlava = Math.round((1 - aktualne.cena / povodna) * 100);
  if (zlava < minZlava) return { akcia: 'stiahni', dovod: 'zlava_pod_minimum', patch: { nova_cena: aktualne.cena, zlavnene_percento: zlava } };
  if (Math.abs(aktualne.cena - Number(z.nova_cena)) > 0.005) {
    return { akcia: 'aktualizuj', dovod: 'zmena_ceny', patch: { nova_cena: aktualne.cena, zlavnene_percento: zlava } };
  }
  return { akcia: 'bez_zmeny', dovod: 'ok' };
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
    for (const z of zlavy) {
      try {
        vysledky.set(z.id, parseAlzaDetail(await f.get(z.odkaz_url)));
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

const KONTROLORI = { Notino: kontrolujNotino, Alza: kontrolujAlza };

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

export async function recheck({ supabase, eshop, dryRun = false, limit = null, povolHromadne = false, znovuOverit = false, log = console.log, kontrolor = null } = {}) {
  const vysl = { eshop, spolu: 0, stiahnute: 0, aktualizovane: 0, obnovene: 0, bezZmeny: 0, neznamy: 0, zastavene: null };
  if (!supabase) {
    supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  const kontroluj = kontrolor || KONTROLORI[eshop];
  if (!kontroluj) throw new Error(`recheck: nepodporovaný e-shop "${eshop}" (podporované: ${Object.keys(KONTROLORI).join(', ')})`);

  // znovuOverit: skontroluje zľavy stiahnuté za posledných 24 h; ak sú podľa stránky v poriadku → obnoví ich
  const zlavy = await nacitajAktivne(supabase, eshop, limit, znovuOverit);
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
    for (const { z, v } of rozhodnutia) {
      if (v.akcia !== 'stiahni' && v.akcia !== 'aktualizuj' && v.akcia !== 'obnov') continue;
      const patch = { ...(v.patch || {}), ...(v.akcia === 'stiahni' ? { je_aktivna: false } : {}), ...(v.akcia === 'obnov' ? { je_aktivna: true } : {}) };
      const { error } = await supabase.from('zlavy').update(patch).eq('id', z.id);
      if (error) { log(`    WARN zlavy ${z.id}: ${error.message}`); continue; }
      if ((v.akcia === 'stiahni' || v.akcia === 'obnov') && z.produkt_id) {
        await supabase.from('produkty_katalog').update({ je_aktivny: v.akcia === 'obnov' }).eq('id', z.produkt_id);
      }
      await supabase.from('zlavy_historia').insert({
        zlavy_id: z.id,
        nova_cena: patch.nova_cena ?? z.nova_cena,
        povodna_cena: z.povodna_cena,
        zlavnene_percento: patch.zlavnene_percento ?? z.zlavnene_percento,
        je_aktivna: v.akcia !== 'stiahni', // aktualizuj aj obnov = aktívna
        zaznamene_at: teraz,
      });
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
      const v = await recheck({ eshop: e, dryRun: a.includes('--dry-run'), povolHromadne: a.includes('--povol-hromadne'), znovuOverit: a.includes('--znovu-overit'), limit: l >= 0 ? Number(a[l + 1]) : null });
      if (v.zastavene) kod = 2;
    } catch (err) {
      console.error(`recheck ${e} zlyhal:`, err);
      kod = 1;
    }
  }
  process.exit(kod);
}
