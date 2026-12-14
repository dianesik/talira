import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CONFIG } from './config.js';
import { Fetcher } from './fetch-browser.js';
import { extrahujZoStranky } from './adapters/alza.js';
import { mapKategorie, zlavnenePercento } from './normalize.js';
import { createStore } from './store.js';
import { odkryAlzaDniKategorie } from './discover.js';
import { jeVyluceny, jeVylucenaKategoriaAlza } from './filters.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';
import { zistiTermin, zaistiAkciu, synchronizujProdukty } from './alzadni-akcia.js';
import { createClient } from '@supabase/supabase-js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const a = {
    coupons: CONFIG.coupons,
    minZlava: CONFIG.minZlavaPercento ?? 40,
    limit: Infinity,
    dryRun: false,
    dump: false,
    odkryt: false,
    urls: []           // --url <adresa> (aj viackrát): prejdú sa len tieto stránky
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--coupons' && argv[i + 1]) a.coupons = argv[++i].split(',').map(s => s.trim().toUpperCase());
    if (argv[i] === '--min-zlava' && argv[i + 1]) a.minZlava = parseInt(argv[i + 1], 10);
    if (argv[i] === '--limit' && argv[i + 1]) a.limit = parseInt(argv[i + 1], 10);
    if (argv[i] === '--dump') a.dump = true;
    if (argv[i] === '--dry-run') a.dryRun = true;
    if (argv[i] === '--alzadni-odkryt') a.odkryt = true;
    if (argv[i] === '--url' && argv[i + 1]) a.urls.push(argv[++i]);
  }
  return a;
}

// Vracia true ak produkt ma presne jeden z pozadovanych kuponov.
function splnaKriterium(p, args) {
  if (!p.kupon_kod) return false;
  return args.coupons.includes(p.kupon_kod.toUpperCase());
}

// Scrapuje jednu kategoriu (moze bezat paralelne na vlastnej stranke fetchera).
async function scrapujKategoriu({ kategoria, fetcher, stranka, mapping, args, videno, store, stats, vyluceneZnacky = [], akcia = null }) {
  const pocetStran = kategoria.strany ?? CONFIG.maxPages;
  let lokalneUlozene = 0;
  const najdeneKupony = new Map(); // kupon_kod -> pocet
  let chybyZaSebou = 0;
  let prazdneZaSebou = 0;
  const MAX_CHYB = 5;      // po 5 chybach za sebou zastav
  const MAX_PRAZDNYCH = 3; // po 3 prazdnych strankach za sebou zastav

  for (let strana = 0; strana < pocetStran; strana++) {
    const url = strana === 0 ? kategoria.url : kategoria.url.replace(/\.htm$/, `-p${strana + 1}.htm`);
    let html;
    try {
      html = await fetcher.get(url, {
        stranka,
        dumpTo: args.dump ? `dump-${kategoria.nazov.replace(/\W+/g, '-')}-${strana + 1}.dump.html` : null
      });
      chybyZaSebou = 0;
    } catch (e) {
      chybyZaSebou++;
      console.warn(`  strana ${strana + 1} – chyba ${chybyZaSebou}/${MAX_CHYB}: ${e.message}`);
      if (chybyZaSebou >= MAX_CHYB) {
        console.warn(`  Prilis vela chyb za sebou → zastavujem.`);
        break;
      }
      continue; // preskoc tuto stranku, pokracuj dalej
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
    }
    // pocet_kusov === 0 znamena Vypredane / Na objednávku / Nedostupné
    const dostupne = noveFiltered.filter(p => p.pocet_kusov !== 0);
    if (dostupne.length < noveFiltered.length) {
      console.log(`  (preskocene: ${noveFiltered.length - dostupne.length} vypredanych/nedostupnych)`);
    }
    const zhodaKupon = dostupne.filter(p => splnaKriterium(p, args));
    // Brand blocklist (eshop_vylucene_znacky, eshop = 'Alza')
    const zhoda = zhodaKupon.filter(p => !jeVylucenaZnacka({ znacka: p.znacka, produkt: p.produkt }, vyluceneZnacky));
    if (zhoda.length < zhodaKupon.length) {
      console.log(`  (vylúčené značky: ${zhodaKupon.length - zhoda.length})`);
    }

    stats.skenovanych += produkty.length;
    stats.celkovo += nove.length;

    const kuponSuhrn = [...najdeneKupony.entries()].sort((a,b) => b[1]-a[1]).slice(0,5).map(([k,n]) => `${k}:${n}`).join(', ');
    console.log(`  strana ${strana + 1}: ${produkty.length} produktov, ${zhoda.length} x ${args.coupons.join('/')} | kupony: ${kuponSuhrn}`);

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
        // akcia e-shopu „Alza dni": prepojenie a platnost podla terminu konania z event stranky
        ...(akcia ? { eshop_akcia_id: akcia.id, ...(akcia.platna_do ? { platna_do: akcia.platna_do } : {}) } : {}),
        pocet_kusov: p.pocet_kusov ?? null,
        status: 'new'
      };
    });

    const res = store ? await store.upsertDoKatalogu(radky) : null;
    if (store) await store.doplnPopisy(radky);   // starším záznamom doplní popis (typ produktu) pre AI zaradenie
    const pocetUlozenych = res ? (res.staging + res.snapshots) : radky.length; // dry-run: počet, ktorý by sa uložil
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
  // Brand blocklist (eshop_vylucene_znacky, eshop = 'Alza') — načíta sa aj pri --dry-run
  const vyluceneZnacky = await nacitajVyluceneZnacky('Alza');
  if (vyluceneZnacky.length) console.log(`Vylúčené značky (${vyluceneZnacky.length}): ${vyluceneZnacky.join(', ')}`);
  const fetcher = new Fetcher({
    baseUrl: CONFIG.baseUrl,
    delayMinMs: CONFIG.delayMinMs,
    delayMaxMs: CONFIG.delayMaxMs,
    maxRetries: CONFIG.maxRetries,
    retryBaseMs: CONFIG.retryBaseMs
  });

  const stats = { celkovo: 0, skenovanych: 0, ulozenych: 0 };
  const videno = new Set();

  console.log(`Scraping Alza.sk | filter: kupon ${args.coupons.join(',')} (ostatné AlzaDni kupóny a priama zľava sa neukladajú)`);
  console.log(`Pauza: ${CONFIG.delayMinMs / 1000}–${CONFIG.delayMaxMs / 1000} s | resource blocking: ${CONFIG.blokujZdroje ? 'ZAP' : 'VYP'} | paralel: ${CONFIG.paralelneKategorie}`);

  await fetcher.start({ blokujZdroje: CONFIG.blokujZdroje });

  try {
    // Akcia e-shopu „Alza dni": termin z event stranky -> eshop_akcie (vytvori / upravi datumy)
    let akcia = null;
    const termin = await zistiTermin(fetcher, CONFIG.alzaDniUrl);
    if (termin) console.log(`Termín konania Alza dni: ${termin.platna_od} – ${termin.platna_do}`);
    const akciaDb = args.dryRun ? null : createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    if (akciaDb) akcia = await zaistiAkciu({ supabase: akciaDb, termin, odkazUrl: CONFIG.alzaDniUrl, kupon: args.coupons[0] });

    // S --url sa namiesto configu a objavovania berú len zadané stránky; názov je prvá časť cesty ("/beauty/..." -> "Beauty").
    let kategorie = args.urls.length
      ? args.urls.map(url => {
          const cast = new URL(url).pathname.split('/')[1] || 'Alza Dni';
          return { nazov: cast.charAt(0).toUpperCase() + cast.slice(1).replace(/-/g, ' '), url };
        })
      : [...CONFIG.categories];

    if (args.odkryt && !args.urls.length) {
      const objavene = await odkryAlzaDniKategorie(fetcher, CONFIG.alzaDniUrl);
      if (objavene.length > 0) {
        // Zluc so statickyma kategorami, bez duplikatov podla URL. Vyluc neziaduce kategorie.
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
        console.warn('Objavovanie kategoriinezistilo ziadne. Pouzivam staticke.');
      }
    }

    const paralel = Math.max(1, CONFIG.paralelneKategorie ?? 1);

    // Spracuj kategorie po davkach (paralelne v ramci davky).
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
            vyluceneZnacky,
            akcia
          })
        )
      );

      for (const s of stranky) {
        if (s) await s.close().catch(() => {});
      }
    }

    // uz ulozene produkty (z predoslych behov) prepoj s akciou a zjednot im platnost
    if (akcia && akciaDb) await synchronizujProdukty({ supabase: akciaDb, akcia, kupony: args.coupons });
  } finally {
    await fetcher.close();
  }

  console.log(`\nHotovo. Skenovanych ${stats.skenovanych} produktov, ${stats.celkovo} unikatnych.`);
  if (stats.ulozenych > 0) console.log(`Ulozenych do skenera: ${stats.ulozenych}.`);
  else if (args.dryRun) console.log('(dry-run: ziadne ulozenie do DB)');

  // Poistka pre nočný beh: Alza nevrátila žiadne produkty (blokovanie, zmena webu, koniec akcie)
  if (stats.skenovanych === 0) {
    console.error('STOP: Alza — nenájdený žiadny produkt (blokovanie, zmena webu alebo koniec akcie Alza Dni)');
    process.exitCode = 2;
  }

}

main().catch(e => {
  console.error(e);
  process.exit(1);
});