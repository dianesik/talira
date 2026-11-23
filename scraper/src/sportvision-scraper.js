import 'dotenv/config';
import https from 'https';
import http from 'http';
import { createClient } from '@supabase/supabase-js';
import { createStore } from './store.js';
import {
  extrahujProduktyZListingu,
  extrahujPocetStran,
  extrahujVelkostiZDetailu,
} from './adapters/sportvision.js';

// Sport Vision SK — Black Friday scraper
// Playwright len na získanie session cookies + blokovanie všetkého okrem HTML
// → rýchle načítanie stránok

const ZAKLAD_URL = 'https://www.sportvision.sk';
const BF_URL     = `${ZAKLAD_URL}/produkty/black-friday`;
const KATEGORIA  = 'Šport';
const KUPON_KOD  = 'BF';


function parseArgs(argv) {
  const a = {
    minZlava:   50,
    minBfPerc:  0,
    dryRun:     false,
    limit:      Infinity,
    maxStran:   Infinity,
    skipDetail: false,
    lenDospeli: false,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--min-zlava'   && argv[i+1]) a.minZlava   = parseInt(argv[++i], 10);
    if (argv[i] === '--min-bf'      && argv[i+1]) a.minBfPerc  = parseInt(argv[++i], 10);
    if (argv[i] === '--dry-run')                  a.dryRun     = true;
    if (argv[i] === '--limit'       && argv[i+1]) a.limit      = parseInt(argv[++i], 10);
    if (argv[i] === '--max-strani'  && argv[i+1]) a.maxStran   = parseInt(argv[++i], 10);
    if (argv[i] === '--skip-detail')              a.skipDetail = true;
    if (argv[i] === '--len-dospeli')              a.lenDospeli = true;
  }
  return a;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function normKey(znacka, produkt) {
  return `${znacka.toLowerCase()}|||${produkt.toLowerCase().replace(/\s+/g, ' ').trim()}`;
}

// Plain HTTPS fetch — nahrada za Playwright.
// Sport Vision je SSR — adapter to potvrdil komentárom "žiadny JS nie je potrebný".
// Stránky sa načítajú bez session cookies aj bez browser warmup.
function _fetchRaw(url) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const mod = parsed.protocol === 'https:' ? https : http;
    const req = mod.request({
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      method: 'GET',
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
  for (let i = 0; i < 3; i++) {
    try {
      return await _fetchRaw(url);
    } catch (e) {
      if (i === 2) { console.warn(`  WARN ${url}: ${e.message}`); return null; }
      await sleep(2000 * (i + 1));
    }
  }
  return null;
}

function listingUrl(pageNum) {
  return pageNum === 1 ? BF_URL : `${BF_URL}/page-${pageNum}`;
}

async function nacitajVyluceneZnacky() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.warn('  WARN: chýbajú SUPABASE env premenné — vylúčené značky sa nenačítajú');
    return [];
  }
  try {
    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const { data, error } = await sb.from('sport_vylucene_znacky').select('znacka');
    if (error) { console.warn(`  WARN: sport_vylucene_znacky: ${error.message}`); return []; }
    const znacky = data ? data.map(r => r.znacka.toLowerCase()) : [];
    if (znacky.length === 0) console.log('  (sport_vylucene_znacky je prázdna)');
    return znacky;
  } catch (e) { console.warn(`  WARN: ${e.message}`); return []; }
}

function jeVylucenaZnacka(znacka, vyluceneZnacky) {
  if (!vyluceneZnacky.length) return false;
  const z = znacka.toLowerCase();
  return vyluceneZnacky.some(vz => z === vz || z.includes(vz));
}

function toRow(p, varianty) {
  return {
    eshop:              'Sport Vision',
    produkt:            p.produkt,
    alza_url:           p.url,
    odkaz_url:          p.url,
    obrazok_url:        p.obrazok_url || null,
    alza_kategoria:     p.kategoria_sv || 'Black Friday',
    alza_podkategoria:  null,
    kategoria:          KATEGORIA,
    podkategoria:       p.kategoria_sv || null,
    potrebuje_kategoriu: false,
    povodna_cena:       p.povodna_cena,
    nova_cena:          p.cena_po_kupone,
    zlavnene_percento:  p.zlavnene_percento,
    kupon_kod:          KUPON_KOD,
    kupon_zlava_perc:   p.kupon_zlava_perc,
    cena_po_kupone:     p.cena_po_kupone,
    pocet_kusov:        null,
    varianty:           varianty && varianty.length > 0 ? varianty : null,
    platne_do:          '2026-11-30',
    status:             'new',
  };
}

function pridajDoSkupin(skupiny, produkty) {
  for (const p of produkty) {
    const klic = normKey(p.znacka, p.produkt);
    const ex = skupiny.get(klic);
    if (!ex || p.cena_po_kupone < ex.cena_po_kupone) skupiny.set(klic, p);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.dryRun && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    console.error('Chyba: vyplň SUPABASE_URL a SUPABASE_SERVICE_ROLE_KEY v scraper/.env');
    process.exit(1);
  }

  console.log(`Sport Vision BF scraper | zľava ≥${args.minZlava}% | ${args.skipDetail ? 'bez detailov' : 's veľkosťami'}`);
  if (args.dryRun) console.log('(DRY-RUN)');

  const store = args.dryRun ? null : createStore();
  const vyluceneZnacky = await nacitajVyluceneZnacky();
  if (vyluceneZnacky.length) console.log(`Vylúčené značky: ${vyluceneZnacky.join(', ')}`);

  const skupiny = new Map();

  {
    // ── Fáza 1: Strana 1 ───────────────────────────────────────────────────
    console.log('\nFáza 1 — počet stránok...');
    const html1 = await fetchHtml(listingUrl(1));
    if (!html1) { console.error('Nepodarilo sa načítať stránku 1!'); process.exit(1); }

    const celkomStran = extrahujPocetStran(html1);
    const maxStran = Math.min(celkomStran, args.maxStran);
    console.log(`Stránok: ${celkomStran} | scrapujeme: ${maxStran}`);

    pridajDoSkupin(skupiny, extrahujProduktyZListingu(html1, { lenDospeli: args.lenDospeli }));
    console.log(`  strana 1: ${skupiny.size} unikátnych`);

    // ── Fáza 2: Stránkovanie ───────────────────────────────────────────────
    if (maxStran > 1) {
      console.log('\nFáza 2 — stránkovanie...');
      for (let i = 2; i <= maxStran; i++) {
        const html = await fetchHtml(listingUrl(i));
        if (!html) { await sleep(1500); continue; }

        const pred = skupiny.size;
        pridajDoSkupin(skupiny, extrahujProduktyZListingu(html, { lenDospeli: args.lenDospeli }));

        if (i % 50 === 0 || i === maxStran) {
          console.log(`  strana ${i}/${maxStran}: +${skupiny.size - pred} → spolu ${skupiny.size}`);
        }
        await sleep(400 + Math.random() * 400);
      }
    }

    // ── Fáza 3: Filter ─────────────────────────────────────────────────────
    console.log('\nFáza 3 — filtrovanie...');
    const filtrovane = [...skupiny.values()]
      .filter(p => p.zlavnene_percento >= args.minZlava)
      .filter(p => args.minBfPerc <= 0 || p.kupon_zlava_perc >= args.minBfPerc)
      .filter(p => !jeVylucenaZnacka(p.znacka, vyluceneZnacky))
      .sort((a, b) => b.zlavnene_percento - a.zlavnene_percento)
      .slice(0, args.limit === Infinity ? undefined : args.limit);

    console.log(`Po filtrácii: ${filtrovane.length} (z ${skupiny.size} unikátnych)`);

    // ── Fáza 4: Voliteľné — veľkosti ──────────────────────────────────────
    if (!args.skipDetail && filtrovane.length > 0) {
      console.log(`\nFáza 4 — veľkosti (${filtrovane.length})...`);
      let n = 0;
      for (const p of filtrovane) {
        const html = await fetchHtml(p.url);
        p._velkosti = html ? extrahujVelkostiZDetailu(html) : [];
        n++;
        if (n % 10 === 0 || n === filtrovane.length) console.log(`  ${n}/${filtrovane.length}`);
        await sleep(400 + Math.random() * 400);
      }

      // Filter podľa veľkostí — obuv: aspoň jedna EU 36-46; oblečenie: aspoň jedna dospelá
      const predFilter = filtrovane.length;
      const isObuv = p => (p.kategoria_sv || '').toLowerCase().includes('obuv');
      const isAdultShoeSize = s => { const n = parseFloat(s); return n >= 36 && n <= 46; };
      // Detské veľkosti: "18-24m.", "2-3r.", "3-4r." — mesačné/ročné vekové označenia
      const DETSKA_VELKOST = /^\d+(-\d+)?(m|r)\.?$/i;
      const isAdultClothSize = s => !DETSKA_VELKOST.test(s) && (!/^\d+$/.test(s) || parseInt(s, 10) > 176);
      filtrovane.splice(0, filtrovane.length, ...filtrovane.filter(p => {
        if (!p._velkosti || !p._velkosti.length) return true;
        if (isObuv(p)) return p._velkosti.some(isAdultShoeSize);
        return p._velkosti.some(isAdultClothSize);
      }));
      if (filtrovane.length < predFilter)
        console.log(`  Veľkostný filter: ${predFilter - filtrovane.length} detských produktov odfiltrovaných`);
    }

    // ── Fáza 5: Uloženie ───────────────────────────────────────────────────
    console.log('\nFáza 5 — ukladanie...');
    let ulozenych = 0;

    for (const p of filtrovane) {
      const velkosti = p._velkosti || [];
      const varianty = velkosti.map(eu => ({ velikost: `EU ${eu}` }));
      const velTxt   = velkosti.length ? ` [${velkosti.join(', ')}]` : '';

      console.log(
        `  ${args.dryRun ? '[dry]' : 'OK'} BF-${p.kupon_zlava_perc}% | ${p.cena_po_kupone} € (pôv. ${p.povodna_cena} €) | ` +
        `-${p.zlavnene_percento}% | ${p.znacka} — ${p.produkt}${velTxt}`
      );

      if (store) {
        try { ulozenych += (await store.upsertProdukty([toRow(p, varianty)])).length; }
        catch (e) { console.warn(`  WARN: ${e.message}`); }
      } else {
        ulozenych++;
      }
    }

    console.log(`\n${'='.repeat(60)}`);
    console.log(`CELKOVO: ${ulozenych}`);
    console.log('='.repeat(60));

  }
}

main().catch(e => { console.error(e); process.exit(1); });
