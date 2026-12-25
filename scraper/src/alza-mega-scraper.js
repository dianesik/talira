// Alza „Mega výpredaj" (duplikát scrapera Alza dni, index.js). Ukladá produkty, ktorých kód obsahuje
// číslo 40, 45 alebo 50 (config.mega.js). Pravidlá akcie: alza-mega.js.
//
//   node src/alza-mega-scraper.js [--dry-run] [--limit 50] [--url <adresa>] [--bez-review]
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CONFIG } from './config.mega.js';
import { Fetcher } from './fetch-browser.js';
import { extrahujZoStranky } from './adapters/alza.js';
import { mapKategorie, zlavnenePercento } from './normalize.js';
import { createStore } from './store.js';
import { jeVyluceny, jeVylucenaKategoriaAlza } from './filters.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';
import { parsujTermin, synchronizujProdukty } from './alzadni-akcia.js';
import { kodVyhovuje, najdiKategorie, zaistiMegaAkciu, zosuladVarianty } from './alza-mega.js';
import { spracujPoBehu } from './po-behu.js';
import { zaistiAkciuKupon } from './akcia-kupon.js';
import { cenaZaKus, prepojMnozstevne, zapisPodmienky } from './mnozstevne-akcie.js';
import { createClient } from '@supabase/supabase-js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const a = {
    limit: Infinity,
    dryRun: false,
    dump: false,
    bezReview: false,
    znacky: false,     // --znacky: aj s --url prejsť celé stránky značiek, ktoré majú 1+1
    urls: []           // --url <adresa> (aj viackrát): prejdú sa len tieto stránky
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--limit' && argv[i + 1]) a.limit = parseInt(argv[i + 1], 10);
    if (argv[i] === '--dump') a.dump = true;
    if (argv[i] === '--dry-run') a.dryRun = true;
    if (argv[i] === '--bez-review') a.bezReview = true;
    if (argv[i] === '--znacky') a.znacky = true;
    if (argv[i] === '--url' && argv[i + 1]) a.urls.push(argv[++i]);
  }
  return a;
}

// Kódy s vlastnou stránkou (config kuponoveAkcie): akcia je zapnutá, kým kód na stránke je.
async function obnovKuponoveAkcie({ db, fetcher }) {
  for (const k of CONFIG.kuponoveAkcie) {
    try {
      const html = await fetcher.get(k.odkazUrl);
      if (html.includes(k.kupon)) await zaistiAkciuKupon({ supabase: db, eshop: 'Alza', ...k });
      else if (extrahujZoStranky(html).length) {   // stránka funguje, ale kód už na nej nie je
        await db.from('eshop_akcie').update({ je_aktivna: false }).eq('eshop', 'Alza').ilike('zlava_text', `%${k.kupon}%`);
        console.log(`  Akcia ${k.kupon}: kód na stránke už nie je, vypnutá.`);
      }
    } catch (e) { console.warn(`  WARN akcia ${k.kupon}: ${e.message}`); }
  }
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
        stats.nedokoncene.push(kategoria.nazov);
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
    // kód od 40 %, inak 1+1 ako zľava 50 % (mnozstevne-akcie.js)
    const zhodaKupon = dostupne.map(p => kodVyhovuje(p.kupon_kod, CONFIG.cislaKodov) ? p : cenaZaKus(p)).filter(Boolean);
    // Brand blocklist (eshop_vylucene_znacky, eshop = 'Alza')
    const zhoda = zhodaKupon.filter(p => !jeVylucenaZnacka({ znacka: p.znacka, produkt: p.produkt }, vyluceneZnacky));
    if (zhoda.length < zhodaKupon.length) {
      console.log(`  (vylúčené značky: ${zhodaKupon.length - zhoda.length})`);
    }

    stats.skenovanych += produkty.length;
    stats.celkovo += nove.length;
    for (const p of nove) if (p.kupon_kod) stats.kody.set(p.kupon_kod, (stats.kody.get(p.kupon_kod) || 0) + 1);
    for (const p of produkty) stats.mnozstevne.set(p.odkaz_url, p.mnozstevna);
    for (const p of zhoda) {
      (p.akcia_typ ? stats.bonusove : stats.vybrane).set(p.alza_url, { nova: p.cena_po_kupone ?? p.nova_cena, stara: p.povodna_cena, poznamka: p.akcia_poznamka });
    }
    for (const p of produkty) if (p.mnozstevna) {
      const z = p.produkt.split(/\s/)[0].toUpperCase();
      if (!stats.znacky.has(z)) stats.znacky.set(z, { url: p.odkaz_url, kategoria: kategoria.nazov, ma50: !!cenaZaKus(p) });
    }

    const kuponSuhrn = [...najdeneKupony.entries()].sort((a,b) => b[1]-a[1]).slice(0,5).map(([k,n]) => `${k}:${n}`).join(', ');
    console.log(`  strana ${strana + 1}: ${produkty.length} produktov, ${zhoda.length} x kód ${CONFIG.cislaKodov.join('/')} alebo 1+1 | kupony: ${kuponSuhrn}`);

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
        // akcia e-shopu „Mega výpredaj": prepojenie a platnost podla terminu konania z event stranky
        ...(p.akcia_typ ? { akcia_typ: p.akcia_typ, akcia_poznamka: p.akcia_poznamka }
          : akcia ? { eshop_akcia_id: akcia.id, ...(akcia.platna_do ? { platna_do: akcia.platna_do } : {}) } : {}),
        pocet_kusov: p.pocet_kusov ?? null,
        status: 'new'
      };
    });

    const sKodom = radky.filter(r => !r.akcia_typ), bonusy = radky.filter(r => r.akcia_typ);
    const res = store ? await store.upsertDoKatalogu(sKodom) : null;
    if (store && bonusy.length) {
      await store.upsertProdukty(bonusy);
      res.staging += bonusy.length;
    }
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
  const zaciatok = new Date().toISOString();
  // spracovanie po behu volá main() sám, až keď sú záznamy prepojené s akciou
  const store = args.dryRun ? null : createStore({ zlucitNaKonci: false, kontrolovatNaKonci: false });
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

  const stats = { celkovo: 0, skenovanych: 0, ulozenych: 0, kody: new Map(), vybrane: new Map(), bonusove: new Map(), znacky: new Map(), mnozstevne: new Map(), nedokoncene: [] };
  const videno = new Set();

  console.log(`Scraping Alza.sk | Mega výpredaj | kódy s číslom ${CONFIG.cislaKodov.join(', ')}`);
  console.log(`Pauza: ${CONFIG.delayMinMs / 1000}–${CONFIG.delayMaxMs / 1000} s | resource blocking: ${CONFIG.blokujZdroje ? 'ZAP' : 'VYP'} | paralel: ${CONFIG.paralelneKategorie}`);

  await fetcher.start({ blokujZdroje: CONFIG.blokujZdroje });

  try {
    // Event stránka: termín konania → eshop_akcie, a odkazy na podkategórie
    // (networkidle sa tu nedočká, preto domcontentloaded a pauza)
    await fetcher.page.goto(CONFIG.eventUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await fetcher.page.waitForTimeout(5000);
    const eventHtml = await fetcher.page.content();
    const termin = parsujTermin(await fetcher.page.evaluate(() => document.body.innerText));
    console.log(termin ? `Termín konania: ${termin.platna_od} – ${termin.platna_do}` : '  WARN: termín konania sa na stránke nenašiel');
    const db = args.dryRun ? null : createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const akcia = db ? await zaistiMegaAkciu({ supabase: db, termin, nazov: CONFIG.nazovAkcie, odkazUrl: CONFIG.eventUrl }) : null;

    if (db) await obnovKuponoveAkcie({ db, fetcher });

    // S --url sa berú len zadané stránky; názov je prvá časť cesty ("/beauty/..." -> "Beauty").
    let kategorie = args.urls.map(url => {
      const cast = new URL(url).pathname.split('/')[1] || 'Mega výpredaj';
      return { nazov: cast.charAt(0).toUpperCase() + cast.slice(1).replace(/-/g, ' '), url };
    });
    if (!kategorie.length) {
      kategorie = najdiKategorie(eventHtml, CONFIG.nazvyPodlaId).filter(k => {
        if (jeVylucenaKategoriaAlza(k.nazov)) { console.log(`  Preskočená kategória (filter): ${k.nazov}`); return false; }
        return true;
      });
      console.log(`Kategórie (${kategorie.length}): ${kategorie.map(k => k.nazov).join(', ')}`);
      if (!kategorie.length) { console.warn('  WARN: podkategórie sa nenašli, prejdem celý zoznam.'); kategorie = [...CONFIG.categories]; }
    }

    const paralel = Math.max(1, CONFIG.paralelneKategorie ?? 1);

    // Spracuj kategorie po davkach (paralelne v ramci davky).
    for (let i = 0; i < kategorie.length; i += paralel) {
      if (stats.celkovo >= args.limit) break;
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

    // 1+1 platí na produkty značky aj mimo Mega výpredaja: prejdú sa celé stránky týchto značiek
    if ((!args.urls.length || args.znacky) && stats.celkovo < args.limit) {
      for (const [znacka, z] of [...stats.znacky]) {
        if (!z.ma50) continue;
        try {
          const detail = await fetcher.get(z.url);
          const url = (detail.match(/href="(https:\/\/www\.alza\.sk\/[^"\/]+\/v\d+\.htm)"/) || [])[1];
          if (!url) { console.warn(`  WARN značka ${znacka}: odkaz na stránku značky sa nenašiel`); continue; }
          console.log(`\nZnačka s 1+1: ${znacka} → ${url}`);
          await scrapujKategoriu({ kategoria: { nazov: z.kategoria, url }, fetcher, stranka: null, mapping, args, videno, store, stats, vyluceneZnacky, akcia });
        } catch (e) { console.warn(`  WARN značka ${znacka}: ${e.message}`); }
      }
    }

    if (db && stats.vybrane.size + stats.bonusove.size) {
      await zapisPodmienky({ supabase: db, sKodom: [...stats.vybrane.keys()], bonusy: new Map([...stats.bonusove].map(([u, v]) => [u, v.poznamka])) });
      const kupony = [...stats.kody.keys()].filter(k => kodVyhovuje(k, CONFIG.cislaKodov));
      const uplny = args.limit === Infinity && !args.urls.length && !stats.nedokoncene.length;
      const prepoj = async () => {
        if (akcia) await synchronizujProdukty({ supabase: db, akcia, kupony });
        await prepojMnozstevne({ supabase: db, videne: stats.mnozstevne, uplny });
      };
      await prepoj();   // pred spracovaním, inak by kontrola kvality skrátila platnosť podľa skončených Alza dní
      if (uplny) await zosuladVarianty({ supabase: db, videne: stats.vybrane });
      if (uplny) await zosuladVarianty({ supabase: db, videne: stats.bonusove });
      if (!args.bezReview) {
        await spracujPoBehu({ supabase: db, eshop: 'Alza', od: zaciatok });
        await prepoj();   // zľavy, ktoré spracovanie práve zverejnilo alebo vrátilo z archívu
      }
    }
  } finally {
    await fetcher.close();
  }

  console.log(`\nHotovo. Skenovanych ${stats.skenovanych} produktov, ${stats.celkovo} unikatnych.`);
  if (stats.ulozenych > 0) console.log(`Ulozenych do skenera: ${stats.ulozenych}.`);
  else if (args.dryRun) console.log('(dry-run: ziadne ulozenie do DB)');

  console.log(`Kódy v akcii: ${[...stats.kody].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  console.log(`S množstevnou akciou (1+1…): ${[...stats.mnozstevne.values()].filter(Boolean).length}`);
  console.log(`Vybraných (kód s číslom ${CONFIG.cislaKodov.join('/')}): ${stats.vybrane.size}, s 1+1 ako 50 %: ${stats.bonusove.size}`);
  if (stats.nedokoncene.length) {
    console.error(`STOP: nedokončené kategórie (chyby webu): ${stats.nedokoncene.join(', ')}`);
    process.exitCode = 2;
  }

  // Poistka pre nočný beh: Alza nevrátila žiadne produkty (blokovanie, zmena webu, koniec akcie)
  if (stats.skenovanych === 0) {
    console.error('STOP: Alza — nenájdený žiadny produkt (blokovanie, zmena webu alebo koniec akcie Mega výpredaj)');
    process.exitCode = 2;
  }

}

main().catch(e => {
  console.error(e);
  process.exit(1);
});