// Kontrola produktov „Čaká na publikovanie" (scraper_produkty.status = 'approved') PRED publikovaním:
// otvorí stránku produktu a ak je podľa nej momentálne nedostupný / vypredaný, zamietne ho
// (listing Alzy dostupnosť nie vždy ukáže, napr. pocet_kusov ostane null).
//
// Spustenie:  node src/overit-cakajuce.js --eshop Alza [--dry-run] [--limit 20]
//             npm run overit:cakajuce -- --eshop Alza --dry-run
//
// Poistka: ak by sa zamietlo viac ako 70 % produktov (výpadok webu, zmena vzhľadu), nezmení sa nič.

import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { Fetcher } from './fetch-browser.js';
import { parseAlzaDetail } from './recheck.js';

const MAX_PCT = Number(process.env.OVERIT_MAX_NEDOSTUPNYCH_PCT) || 70;
const MIN_PRE_POISTKU = 10;

async function nacitajCakajuce(supabase, eshop, limit) {
  let vsetky = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await supabase.from('scraper_produkty')
      .select('id, produkt, odkaz_url').eq('status', 'approved').eq('eshop', eshop)
      .not('odkaz_url', 'is', null).order('id', { ascending: true }).range(od, od + 999);
    if (error) throw error;
    vsetky = vsetky.concat(data || []);
    if (!data || data.length < 1000) break;
  }
  return limit ? vsetky.slice(0, limit) : vsetky;
}

/** Alza: Playwright fetcher, Product JSON-LD → { dostupne: true|false|null, cena }. */
async function kontrolujAlza(rows, log) {
  const f = new Fetcher({ baseUrl: 'https://www.alza.sk', delayMinMs: 4000, delayMaxMs: 7000, maxRetries: 1 });
  await f.start();
  const vysl = new Map();
  try {
    for (const r of rows) {
      try { vysl.set(r.id, parseAlzaDetail(await f.get(r.odkaz_url))); }
      catch (e) { log(`    chyba ${r.odkaz_url}: ${e.message}`); vysl.set(r.id, { dostupne: null, cena: null }); }
    }
  } finally { await f.close(); }
  return vysl;
}

export async function overCakajuce({ supabase, eshop = 'Alza', dryRun = false, limit = null, log = console.log, kontrolor = null } = {}) {
  const vysl = { spolu: 0, nedostupne: [], neznamy: 0, zamietnute: 0, zastavene: null };
  if (!supabase) supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const kontroluj = kontrolor || (eshop === 'Alza' ? kontrolujAlza : null);
  if (!kontroluj) throw new Error(`overit-cakajuce: nepodporovaný e-shop "${eshop}" (zatiaľ len Alza)`);

  const rows = await nacitajCakajuce(supabase, eshop, limit);
  vysl.spolu = rows.length;
  if (rows.length === 0) { log(`overit-cakajuce ${eshop}: nič na kontrolu.`); return vysl; }
  log(`\nOVERENIE ČAKAJÚCICH${dryRun ? ' [DRY-RUN]' : ''} — ${eshop}: ${rows.length} produktov`);

  const aktualne = await kontroluj(rows, log);
  for (const r of rows) {
    const a = aktualne.get(r.id);
    if (!a || a.dostupne === null || a.dostupne === undefined) { vysl.neznamy++; continue; }
    if (a.dostupne === false) { vysl.nedostupne.push(r); log(`  ✗ NEDOSTUPNÝ  ${String(r.produkt).slice(0, 60)}`); }
  }

  if (rows.length >= MIN_PRE_POISTKU && (vysl.nedostupne.length / rows.length) * 100 > MAX_PCT) {
    vysl.zastavene = `nedostupných ${vysl.nedostupne.length} z ${rows.length} (> ${MAX_PCT} %) — podozrivé`;
    log(`\n  STOP: ${vysl.zastavene} — nemení sa nič, skontroluj ručne.`);
    return vysl;
  }
  if (!dryRun && vysl.nedostupne.length) {
    const ids = vysl.nedostupne.map(r => r.id);
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from('scraper_produkty').update({ status: 'rejected' }).in('id', ids.slice(i, i + 200)).eq('status', 'approved');
      if (error) log(`    WARN zamietnutie: ${error.message}`); else vysl.zamietnute += Math.min(200, ids.length - i);
    }
  }
  log(`\nOVERENIE: ${vysl.spolu} skontrolovaných, nedostupných ${vysl.nedostupne.length}${dryRun ? ' (nič sa nezmenilo)' : `, zamietnutých ${vysl.zamietnute}`}, bez odpovede ${vysl.neznamy}.`);
  return vysl;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const arg = n => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : null; };
  overCakajuce({ eshop: arg('--eshop') || 'Alza', dryRun: a.includes('--dry-run'), limit: arg('--limit') ? Number(arg('--limit')) : null })
    .then(v => { if (v.zastavene) process.exitCode = 2; })
    .catch(e => { console.error(e); process.exit(1); });
}
