import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ESHOP, extrahujKarty, kategoriaZUrl } from './adapters/aboutyou.js';
import { MIN_ZLAVA_PERC } from './review-auto.js';

// About You — OSOBNÝ filter zliav. Zámerne nič nezapisuje do Skenera ani na web a nie je v nočnom behu
// (fotky sa podľa bodu 19 podmienok e-shopu nesmú použiť bez súhlasu). Pred zapojením do Talira platí docs/scrapery.md.
//
// Zber: výpredajové výpisy zo sitemapy (kategórie + kombinácie so značkou). Každý dá najviac 30 produktov,
// lebo ?page= sa presmeruje na prvú stranu a filtre sale/discount/sort zakazuje robots.txt.
// Výstup: scraper/vystup/aboutyou/filter.html a produkty.json (obrázky sú odkazy na e-shop).
//
//   node src/aboutyou-scraper.js [--max-vypisov N] [--pauza ms]

const SITEMAPY = ['category', 'category-hidden', 'brandcategory'].map(s => `https://www.aboutyou.sk/sitemap/sk/sitemap-${s}-1.txt`);
const VYSTUP = new URL('../vystup/aboutyou/', import.meta.url);
// Priznaný automatický klient. Sťahuje sa cez curl (súčasť Windowsu 10+): vstavanému fetch v Node posiela
// e-shop len kostru stránky (hlavička x-csr-app-shell-cache-status), produkty do nej dočíta až prehliadač.
const UA = 'Mozilla/5.0 (compatible; price-filter/1.0)';
const MAX_CHYB_ZA_SEBOU = 3;

const argv = process.argv.slice(2);
const cislo = (k, d) => { const i = argv.indexOf(k); const n = i >= 0 ? parseInt(argv[i + 1], 10) : NaN; return Number.isFinite(n) ? n : d; };
const maxVypisov = cislo('--max-vypisov', Infinity);
const pauza = Math.max(1000, cislo('--pauza', 2000));
const spusti = promisify(execFile);
const spi = ms => new Promise(r => setTimeout(r, ms));

/** Text stránky; null pri 404 (zrušená kategória). Pri 403/429 sa neopakuje, e-shop nás nechce. */
async function stiahni(url) {
  for (let pokus = 1; ; pokus++) {
    try {
      const { stdout } = await spusti('curl', ['-sSL', '--compressed', '-m', '40', '-A', UA, '-H', 'Accept-Language: sk-SK,sk;q=0.9', '-w', '\n%{http_code}', '--', url],
        { maxBuffer: 30 * 1024 * 1024, windowsHide: true });
      const koniec = stdout.lastIndexOf('\n');
      const stav = Number(stdout.slice(koniec + 1));
      if (stav === 404 || stav === 410) return null;
      if (stav === 403 || stav === 429) throw Object.assign(new Error(`HTTP ${stav}`), { blok: true });
      if (stav !== 200) throw new Error(`HTTP ${stav}`);
      return stdout.slice(0, koniec);
    } catch (e) {
      if (e.blok || pokus === 3) throw e;
      await spi(4000 * pokus);
    }
  }
}

function uloz(mapa) {
  const produkty = [...mapa.values()].sort((a, b) => b.zlava30 - a.zlava30 || b.zlavaPovodna - a.zlavaPovodna);
  const data = { vytvorene: new Date().toISOString(), minZlava: MIN_ZLAVA_PERC, produkty };
  mkdirSync(VYSTUP, { recursive: true });
  writeFileSync(new URL('produkty.json', VYSTUP), JSON.stringify(data, null, 1));
  const sablona = readFileSync(new URL('./aboutyou-filter.html', import.meta.url), 'utf8');
  writeFileSync(new URL('filter.html', VYSTUP), sablona.replace('/*DATA*/null', () => JSON.stringify(data).replace(/</g, '\\u003c')));
}

async function main() {
  console.log(`${ESHOP} | osobný filter, bez zápisu do databázy`);
  const adresy = new Set();
  for (const s of SITEMAPY) {
    const text = await stiahni(s);
    for (const u of (text || '').split(/\s+/)) {
      if (/^https:\/\/www\.aboutyou\.sk\/c\/[^?]*\/vypredaj[-/]/.test(u) && !/[?&](?!brand=)[^=&]+=/.test(u)) adresy.add(u);
    }
  }
  const vypisy = [...adresy].slice(0, maxVypisov);
  if (!vypisy.length) throw new Error('v sitemape nie sú žiadne výpredajové výpisy');
  console.log(`Výpisov: ${vypisy.length}, odhad ${Math.round(vypisy.length * (pauza + 700) / 60000)} min`);

  const mapa = new Map();
  let chyby = 0, zaSebou = 0, prazdne = 0, predcasne = false;
  for (let i = 0; i < vypisy.length; i++) {
    try {
      const html = await stiahni(vypisy[i]);
      zaSebou = 0;
      const karty = html ? extrahujKarty(html) : [];
      if (!karty.length) prazdne++;
      const { pohlavie, druh } = kategoriaZUrl(vypisy[i]);
      for (const k of karty) {
        const stary = mapa.get(k.id);
        // najpresnejšia (najhlbšia) kategória vyhráva
        const presnejsi = !stary?.druh || (druh || '').split('/').length > stary.druh.split('/').length;
        mapa.set(k.id, { ...k, pohlavie: stary?.pohlavie || pohlavie, druh: presnejsi ? druh || stary?.druh || null : stary.druh });
      }
    } catch (e) {
      chyby++; zaSebou++;
      console.warn(`  WARN ${vypisy[i]}: ${e.message}`);
      if (e.blok || zaSebou >= MAX_CHYB_ZA_SEBOU) { predcasne = true; console.error('STOP: e-shop odmieta požiadavky, zber končí.'); break; }
    }
    if (i === 9 && !mapa.size) throw new Error('prvých 10 výpisov bez produktov, e-shop asi zmenil stránku');
    if ((i + 1) % 25 === 0) { console.log(`  ${i + 1}/${vypisy.length} výpisov → ${mapa.size} produktov`); uloz(mapa); }
    await spi(pauza);
  }

  if (!mapa.size) throw new Error('nenašiel sa žiadny produkt, predošlý výstup ostal nezmenený');
  uloz(mapa);
  const p = [...mapa.values()];
  console.log(`\nProduktov: ${p.length} | bez obrázka: ${p.filter(x => !x.obrazok).length} | bez 30-dňovej ceny: ${p.filter(x => !x.min30).length}`);
  console.log(`≥${MIN_ZLAVA_PERC} % voči 30-dňovej cene: ${p.filter(x => x.zlava30 >= MIN_ZLAVA_PERC).length} | voči pôvodnej: ${p.filter(x => x.zlavaPovodna >= MIN_ZLAVA_PERC).length}`);
  console.log(`Prázdne výpisy: ${prazdne}, chyby: ${chyby}`);
  console.log(`Filter: ${fileURLToPath(new URL('filter.html', VYSTUP))}`);
  if (predcasne) process.exitCode = 1;
}

main().catch(e => { console.error('CHYBA:', e.message); process.exit(1); });
