import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CONFIG } from './config.bf.js';
import { Fetcher } from './fetch-browser.js';
import { extrahujZoStranky, vyhodnotDetailAlza } from './adapters/alza.js';
import { parseAlzaDetail } from './recheck.js';
import { mapKategorie, zlavnenePercento } from './normalize.js';
import { createStore } from './store.js';
import { odkryAlzaDniKategorie } from './discover.js';
import { jeVyluceny, jeVylucenaKategoriaAlza } from './filters.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const a = {
    coupons: CONFIG.coupons,
    minZlava: CONFIG.minZlavaPercento ?? 50,
    limit: Infinity,
    dryRun: false,
    dump: false,
    odkryt: false
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--coupons' && argv[i + 1]) a.coupons = argv[++i].split(',').map(s => s.trim().toUpperCase());
    if (argv[i] === '--min-zlava' && argv[i + 1]) a.minZlava = parseInt(argv[i + 1], 10);
    if (argv[i] === '--limit' && argv[i + 1]) a.limit = parseInt(argv[i + 1], 10);
    if (argv[i] === '--dump') a.dump = true;
    if (argv[i] === '--dry-run') a.dryRun = true;
    if (argv[i] === '--bf-odkryt') a.odkryt = true;
    if (argv[i] === '--url' && argv[i + 1]) {
      if (!a.urls) a.urls = [];
      a.urls.push(argv[++i]);
    }
  }
  return a;
}

// Black Friday pouziva priame percentualne zlavy (bez kuponov).
// Produkt splna kriterium ak ma dostatocnu priamu zlavu ALEBO pozadovany kupon.
function splnaKriterium(p, args) {
  if (p.kupon_kod && args.coupons.length > 0 && args.coupons.includes(p.kupon_kod.toUpperCase())) return true;
  const zlavaPerc = p.povodna_cena && p.nova_cena
    ? zlavnenePercento(p.povodna_cena, p.nova_cena) : 0;
  return zlavaPerc >= args.minZlava;
}

// Generuje URL stranky - zvlada aj URL bez .htm (napr. /black-friday -> /black-friday-p2.htm).
function strankovanaUrl(baseUrl, strana) {
  if (strana === 0) return baseUrl;
  if (baseUrl.endsWith('.htm')) return baseUrl.replace(/\.htm$/, `-p${strana + 1}.htm`);
  return `${baseUrl}-p${strana + 1}.htm`;
}

async function scrapujKategoriu({ kategoria, fetcher, stranka, mapping, args, videno, store, stats, extraKupony }) {
  const pocetStran = kategoria.strany ?? CONFIG.maxPages;
  let lokalneUlozene = 0;
  const najdeneKupony = new Map();
  let chybyZaSebou = 0;
  let prazdneZaSebou = 0;
  const MAX_CHYB = 5;
  const MAX_PRAZDNYCH = 3;

  for (let strana = 0; strana < pocetStran; strana++) {
    const url = strankovanaUrl(kategoria.url, strana);
    let html;
    try {
      html = await fetcher.get(url, {
        stranka,
        dumpTo: args.dump ? `dump-bf-${kategoria.nazov.replace(/\W+/g, '-')}-${strana + 1}.dump.html` : null
      });
      chybyZaSebou = 0;
    } catch (e) {
      chybyZaSebou++;
      console.warn(`  strana ${strana + 1} – chyba ${chybyZaSebou}/${MAX_CHYB}: ${e.message}`);
      if (chybyZaSebou >= MAX_CHYB) {
        console.warn(`  Prilis vela chyb za sebou → zastavujem.`);
        break;
      }
      continue;
    }

    const produkty = extrahujZoStranky(html, 'Alza');
    if (produkty.length === 0) {
      prazdneZaSebou++;
      console.log(`  strana ${strana + 1}: prazdna (${prazdneZaSebou}/${MAX_PRAZDNYCH})`);
      if (prazdneZaSebou >= MAX_PRAZDNYCH) {
        console.log(`  ${MAX_PRAZDNYCH} prazdne stranky za sebou → koniec zoznamu.`);
        break;
      }
      continue;
    }
    prazdneZaSebou = 0;

    const nove = produkty.filter(p => !videno.has(p.alza_url));
    nove.forEach(p => videno.add(p.alza_url));
    const noveFiltered = nove.filter(p => !jeVyluceny({ produkt: p.produkt, kategoria: kategoria.nazov }));
    if (noveFiltered.length < nove.length) {
      console.log(`  (vylúčené: ${nove.length - noveFiltered.length} produktov – knihy/hry/iné)`);
    }
    for (const p of noveFiltered) {
      const k = p.kupon_kod || '(bez kuponu)';
      najdeneKupony.set(k, (najdeneKupony.get(k) || 0) + 1);
      if (extraKupony && p.kupon_kod && /^2026ALZAEXTRA\d+$/i.test(p.kupon_kod) && p.pocet_kusov !== 0) {
        extraKupony.push({
          produkt: p.produkt,
          alza_url: p.alza_url,
          kategoria: kategoria.nazov,
          povodna_cena: p.povodna_cena,
          nova_cena: p.nova_cena,
          kupon_kod: p.kupon_kod,
          kupon_zlava_perc: p.kupon_zlava_perc ?? null
        });
      }
    }
    // pocet_kusov === 0 znamena Vypredane / Na objednávku / Nedostupné
    const dostupne = noveFiltered.filter(p => p.pocet_kusov !== 0);
    if (dostupne.length < noveFiltered.length) {
      console.log(`  (preskocene: ${noveFiltered.length - dostupne.length} vypredanych/nedostupnych)`);
    }
    const predZhoda = dostupne.filter(p => splnaKriterium(p, args));
    // Overenie na detaile: zoznam casto neukazuje nedostupnost ani cenu variantu.
    const zhoda = [];
    let vyradenychDetail = 0, opravenychCien = 0;
    for (const p of predZhoda) {
      let detail = null;
      try {
        detail = parseAlzaDetail(await fetcher.get(p.alza_url, { stranka }));
      } catch (e) {
        console.warn(`  detail ${p.alza_url}: ${e.message} (ponechavam podla zoznamu)`);
      }
      const v = vyhodnotDetailAlza(p, detail);
      if (v.akcia === 'vyrad') { vyradenychDetail++; continue; }
      if (v.akcia === 'oprav') {
        opravenychCien++;
        p.nova_cena = v.nova_cena;
        if (!splnaKriterium(p, args)) { vyradenychDetail++; continue; }
      }
      zhoda.push(p);
    }
    if (vyradenychDetail || opravenychCien) {
      console.log(`  (detail: vyradenych ${vyradenychDetail} nedostupnych/bez zlavy, opravenych cien ${opravenychCien})`);
    }

    stats.skenovanych += produkty.length;
    stats.celkovo += nove.length;

    const kuponSuhrn = [...najdeneKupony.entries()].sort((a,b) => b[1]-a[1]).slice(0,5).map(([k,n]) => `${k}:${n}`).join(', ');
    console.log(`  strana ${strana + 1}: ${produkty.length} produktov, ${zhoda.length} splna ≥${args.minZlava}% | kupony: ${kuponSuhrn}`);

    if (zhoda.length === 0) continue;

    const radky = zhoda.map(p => {
      const tax = mapKategorie(kategoria.nazov, p.alza_podkategoria, mapping);
      const zlavaPercKupon = p.cena_po_kupone && p.povodna_cena
        ? zlavnenePercento(p.povodna_cena, p.cena_po_kupone) : 0;
      const zlavaPercPriama = zlavnenePercento(p.povodna_cena, p.nova_cena);
      return {
        eshop: p.eshop,
        produkt: p.produkt,
        alza_url: p.alza_url,
        obrazok_url: p.obrazok_url,
        odkaz_url: p.odkaz_url,
        alza_kategoria: tax.alza_kategoria,
        alza_podkategoria: tax.alza_podkategoria,
        kategoria: tax.kategoria,
        podkategoria: tax.podkategoria,
        potrebuje_kategoriu: tax.potrebuje_kategoriu,
        povodna_cena: p.povodna_cena,
        nova_cena: p.nova_cena,
        zlavnene_percento: Math.max(zlavaPercKupon, zlavaPercPriama),
        kupon_kod: p.kupon_kod,
        kupon_zlava_perc: p.kupon_zlava_perc,
        cena_po_kupone: p.cena_po_kupone,
        popis: p.popis ?? null,   // iba napoveda pre AI zaradenie do kategorie, do DB sa neuklada
        pocet_kusov: p.pocet_kusov ?? null,
        status: 'new'
      };
    });

    const res = store ? await store.upsertDoKatalogu(radky) : null;
    const pocetUlozenych = res ? (res.staging + res.snapshots) : radky.length;
    lokalneUlozene += pocetUlozenych;
    stats.ulozenych += pocetUlozenych;
    const resInfo = res ? ` (staging:${res.staging} snap:${res.snapshots} akt:${res.aktivovane})` : '';
    console.log(`  [${kategoria.nazov}] strana ${strana + 1}: ULOZENYCH ${pocetUlozenych}${resInfo} → ${radky.map(r => r.produkt).slice(0, 3).join(' | ')}${radky.length > 3 ? ' ...' : ''}`);

    if (stats.celkovo >= args.limit) break;
  }
  console.log(`\n[${kategoria.nazov}] SÚHRN KUPÓNOV NA STRÁNKE:`);
  [...najdeneKupony.entries()].sort((a,b) => b[1]-a[1]).forEach(([k,n]) => console.log(`  ${k}: ${n} produktov`));
  return lokalneUlozene;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.dryRun && (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    console.error('Chyba: skopiruj scraper/.env.example -> scraper/.env a vypln SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
  }

  const mapping = JSON.parse(readFileSync(join(__dirname, 'mapping.json'), 'utf8'));
  const store = args.dryRun ? null : createStore();
  const fetcher = new Fetcher({
    baseUrl: CONFIG.baseUrl,
    delayMinMs: CONFIG.delayMinMs,
    delayMaxMs: CONFIG.delayMaxMs,
    maxRetries: CONFIG.maxRetries,
    retryBaseMs: CONFIG.retryBaseMs,
    waitUntil: 'networkidle',  // caka kym React dokonci vsetky API volania a vyrenderuje ceny
    pageLoadWaitMs: 1500       // extra buffer po networkidle
  });

  const stats = { celkovo: 0, skenovanych: 0, ulozenych: 0 };
  const videno = new Set();
  const extraKupony = [];

  console.log(`Scraping Alza.sk Black Friday | filter: priama zlava ≥${args.minZlava}%`);
  console.log(`Pauza: ${CONFIG.delayMinMs / 1000}–${CONFIG.delayMaxMs / 1000} s | resource blocking: ${CONFIG.blokujZdroje ? 'ZAP' : 'VYP'} | paralel: ${CONFIG.paralelneKategorie}`);

  await fetcher.start({ blokujZdroje: CONFIG.blokujZdroje });

  try {
    let kategorie = [...CONFIG.categories];

    if (args.urls && args.urls.length > 0) {
      for (const url of args.urls) {
        const nazov = url.replace(/^https?:\/\/[^/]+/, '').replace(/\/\d+-y0\.htm$/, '').replace(/^\//, '').replace(/\//g, ' / ') || url;
        kategorie.push({ url, nazov });
      }
      console.log(`Specificke URL kategorie: ${kategorie.map(k => k.nazov).join(', ')}`);
    } else if (args.odkryt) {
      const objavene = await odkryAlzaDniKategorie(fetcher, CONFIG.alzaDniUrl);
      if (objavene.length > 0) {
        const existujuceUrls = new Set(kategorie.map(k => k.url));
        for (const k of objavene) {
          if (existujuceUrls.has(k.url)) continue;
          if (jeVylucenaKategoriaAlza(k.nazov)) {
            console.log(`  Preskočená kategória (filter): ${k.nazov}`);
            continue;
          }
          kategorie.push(k);
        }
        console.log(`Celkovo ${kategorie.length} kategorii (staticke + objavene).`);
      } else {
        console.warn('Objavovanie kategorii nezistilo ziadne. Pouzivam staticke.');
      }
    }

    const paralel = Math.max(1, CONFIG.paralelneKategorie ?? 1);

    for (let i = 0; i < kategorie.length; i += paralel) {
      const davka = kategorie.slice(i, i + paralel);
      const stranky = await Promise.all(
        davka.map((_, idx) => idx === 0 ? Promise.resolve(null) : fetcher.novaNahradnaStranka())
      );

      await Promise.all(
        davka.map((kat, idx) =>
          scrapujKategoriu({
            kategoria: kat,
            fetcher,
            stranka: stranky[idx],
            mapping,
            args,
            videno,
            store,
            stats,
            extraKupony
          })
        )
      );

      for (const s of stranky) {
        if (s) await s.close().catch(() => {});
      }
    }
  } finally {
    await fetcher.close();
  }

  console.log(`\nHotovo. Skenovanych ${stats.skenovanych} produktov, ${stats.celkovo} unikatnych.`);
  if (stats.ulozenych > 0) console.log(`Ulozenych do skenera: ${stats.ulozenych}.`);
  else if (args.dryRun) console.log('(dry-run: ziadne ulozenie do DB)');

  if (extraKupony.length > 0) {
    const { writeFileSync } = await import('node:fs');
    const datum = new Date().toISOString().slice(0, 10);
    const subor = `extra-kupony-${datum}.json`;
    writeFileSync(subor, JSON.stringify(extraKupony, null, 2), 'utf8');
    console.log(`\nExtra kupony (2026ALZAEXTRA*): ${extraKupony.length} produktov → ${subor}`);
  }
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
