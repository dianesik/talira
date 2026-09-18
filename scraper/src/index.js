import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CONFIG } from './config.js';
import { Fetcher } from './fetch-browser.js';
import { extrahujZoStranky } from './adapters/alza.js';
import { mapKategorie, zlavnenePercento } from './normalize.js';
import { createStore } from './store.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const a = { coupons: CONFIG.coupons, limit: Infinity, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--coupons' && argv[i + 1]) a.coupons = argv[++i].split(',').map(s => s.trim().toUpperCase());
    if (argv[i] === '--limit' && argv[i + 1]) a.limit = parseInt(argv[i + 1], 10);
    if (argv[i] === '--dump') a.dump = true;
    if (argv[i] === '--dry-run') a.dryRun = true;
  }
  return a;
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
    delayMs: CONFIG.delayMs,
    maxRetries: CONFIG.maxRetries,
    retryBaseMs: CONFIG.retryBaseMs
  });

  let celkovo = 0;
  let ulozenych = 0;
  const najdeneKupony = new Set();

  console.log(`Scraping Alza.sk - kupony: ${args.coupons.join(', ')}`);
  await fetcher.start();

  try {
    for (const kategoria of CONFIG.categories) {
      console.log(`\n[${kategoria.nazov}] ${kategoria.url}`);
      for (let strana = 0; strana < (kategoria.strany ?? CONFIG.maxPages); strana++) {
        const url = strana === 0 ? kategoria.url : kategoria.url.replace(/\.htm$/, `-${strana + 1}.htm`);
        let html;
        try {
          html = await fetcher.get(url, { dumpTo: args.dump ? `dump-${kategoria.nazov.replace(/\W+/g, '-')}-${strana}.dump.html` : null });
        } catch (e) {
          console.warn(`  preskakujem: ${e.message}`);
          break;
        }

        const produkty = extrahujZoStranky(html, 'Alza');
        if (produkty.length === 0) {
          console.warn(`  ziadne produkty - mozna bot-challenge alebo zmenena struktura`);
          if (strana === 0) break;
          continue;
        }

        for (const p of produkty) {
          celkovo++;
          for (const k of [p.kupon_kod]) if (k) najdeneKupony.add(k);
          if (p.kupon_kod && !args.coupons.includes(p.kupon_kod)) continue;
        }

        const filtrovane = produkty
          .filter(p => p.kupon_kod && args.coupons.includes(p.kupon_kod))
          .slice(0, args.limit);

        if (filtrovane.length === 0) {
          console.log(`  strana ${strana + 1}: ${produkty.length} produktov, ${produkty.filter(p => p.kupon_kod).length} s kuponom, 0 pre nas kupony`);
          continue;
        }

        const radky = filtrovane.map(p => {
          const tax = mapKategorie(kategoria.nazov, p.alza_podkategoria, mapping);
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
            zlavnene_percento: zlavnenePercento(p.povodna_cena, p.nova_cena),
            kupon_kod: p.kupon_kod,
            kupon_zlava_perc: p.kupon_zlava_perc,
            cena_po_kupone: p.cena_po_kupone,
            status: 'new'
          };
        });

        const vlozene = store ? await store.upsertProdukty(radky) : radky;
        ulozenych += vlozene.length;
        console.log(`  strana ${strana + 1}: ${radky.length} produktov s ${args.coupons.join(',')} -> ulozenych ${vlozene.length}`);
        if (celkovo >= args.limit) break;
      }
    }
  } finally {
    await fetcher.close();
  }

  console.log(`\nHotovo. Celkovo ${celkovo} produktov, zaznamenanych ${ulozenych}.`);
  if (najdeneKupony.size) console.log(`Nalezene kuphony na stranke: ${[...najdeneKupony].join(', ')}`);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});