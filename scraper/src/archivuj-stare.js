// Archív starých zliav: aktívna zľava, ktorú scraper ani recheck nevideli DNI dní, prejde do archívu
// (zlavy.je_aktivna = false, produkty_katalog.je_aktivny = false).
// „Videná“ = scraper_produkty.naposledy_scrapnute (zapisujú ho scrapery aj recheck pri overení).
// Zľavy bez záznamu v skeneri (ručne pridané) sa nemenia.
//
//   node src/archivuj-stare.js              ostrý beh (10 dní)
//   node src/archivuj-stare.js --dni 14     iný limit
//   node src/archivuj-stare.js --dry-run    len vypíše, nič nezmení
//   node src/archivuj-stare.js --eshop "Sport Vision"   len jeden e-shop
// Spúšťa ho nočná úloha recheck (nocny-beh.js) po kontrole zliav.

import 'dotenv/config';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { updateZlavy } from './archiv-dovod.js';

export const PREDVOLENE_DNI = 10;

/** Čistá funkcia: aktívne zľavy, ktoré treba archivovať. videne = Map(eshop|url → ISO čas). */
export function vyberStare(zlavy, videne, { teraz = Date.now(), dni = PREDVOLENE_DNI } = {}) {
  const hranica = teraz - dni * 86400000;
  return zlavy.filter(z => {
    if (!z.odkaz_url) return false;
    const cas = videne.get(`${z.eshop}|${z.odkaz_url}`);
    if (!cas) return false;                                         // ručná zľava / bez záznamu v skeneri
    if (z.created_at && Date.parse(z.created_at) > hranica) return false;   // čerstvo zverejnená
    return Date.parse(cas) < hranica;
  });
}

async function nacitajVsetko(sb, tabulka, stlpce, filter) {
  const vysl = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await filter(sb.from(tabulka).select(stlpce)).order('id').range(od, od + 999);
    if (error) throw error;
    vysl.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return vysl;
}

export async function archivujStare(sb, { dni = PREDVOLENE_DNI, dryRun = false, eshop = null, log = console.log } = {}) {
  const zlavy = await nacitajVsetko(sb, 'zlavy', 'id, eshop, produkt, odkaz_url, produkt_id, created_at', q => (eshop ? q.eq('eshop', eshop) : q).eq('je_aktivna', true));
  const sp = await nacitajVsetko(sb, 'scraper_produkty', 'id, eshop, odkaz_url, naposledy_scrapnute', q => q.not('odkaz_url', 'is', null));
  const videne = new Map();
  for (const r of sp) {
    if (!r.naposledy_scrapnute) continue;
    const k = `${r.eshop}|${r.odkaz_url}`;
    if (!videne.has(k) || videne.get(k) < r.naposledy_scrapnute) videne.set(k, r.naposledy_scrapnute);
  }
  const stare = vyberStare(zlavy, videne, { dni });
  const poEshopoch = {};
  stare.forEach(z => { poEshopoch[z.eshop] = (poEshopoch[z.eshop] || 0) + 1; });
  log(`ARCHÍV STARÝCH (nevidené ${dni}+ dní): ${stare.length} z ${zlavy.length} aktívnych${dryRun ? ' [DRY-RUN]' : ''}`);
  Object.entries(poEshopoch).forEach(([e, n]) => log(`  ${e}: ${n}`));
  if (!dryRun) {
    for (let i = 0; i < stare.length; i += 200) {
      const davka = stare.slice(i, i + 200);
      const { error } = await updateZlavy(sb, { je_aktivna: false, archiv_dovod: 'stare' }, q => q.in('id', davka.map(z => z.id)));
      if (error) throw error;
      const ids = davka.map(z => z.produkt_id).filter(Boolean);
      if (ids.length) {
        const { error: e2 } = await sb.from('produkty_katalog').update({ je_aktivny: false }).in('id', ids);
        if (e2) throw e2;
      }
    }
  }
  return { archivovanych: stare.length, aktivnych: zlavy.length, poEshopoch };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const i = a.indexOf('--dni');
  const dni = i >= 0 ? Number(a[i + 1]) : PREDVOLENE_DNI;
  if (!(dni >= 3)) { console.error('--dni musí byť aspoň 3'); process.exit(1); }
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  try {
    const e = a.indexOf('--eshop');
    await archivujStare(sb, { dni, dryRun: a.includes('--dry-run'), eshop: e >= 0 ? a[e + 1] : null });
  } catch (e) {
    console.error('archív starých zlyhal:', e.message || e);
    process.exit(1);
  }
}
