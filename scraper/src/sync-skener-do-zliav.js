/**
 * sync-skener-do-zliav.js
 * Presunie všetky publikované produkty zo scraper_produkty do zlavy.
 * - Nové URL → INSERT
 * - Existujúce URL → UPDATE (je_aktivna=true, ceny, platna_do)
 *
 * Použitie:
 *   node src/sync-skener-do-zliav.js            (ostrá verzia)
 *   node src/sync-skener-do-zliav.js --dry-run   (iba výpis, nič nepíše)
 *   node src/sync-skener-do-zliav.js --eshop "Sport Vision"
 */

import { config } from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { createClient } from '@supabase/supabase-js';

// Načítaj .env: cwd → vedľa súboru → base repo (pri spustení z worktree)
const __dir = dirname(fileURLToPath(import.meta.url));
[
  resolve(process.cwd(), '.env'),
  resolve(__dir, '../.env'),
  resolve(__dir, '../../../../../scraper/.env'),
].find(p => { try { return config({ path: p }).parsed; } catch { return false; } });

const DRY = process.argv.includes('--dry-run');
const ESHOP_FILTER = (() => {
  const idx = process.argv.indexOf('--eshop');
  return idx !== -1 ? process.argv[idx + 1] || '' : '';
})();
const BATCH = 500;

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY,
);

function toZlavaRow(sp) {
  const novaCtena = (sp.kupon_kod && sp.cena_po_kupone != null)
    ? sp.cena_po_kupone
    : (sp.nova_cena != null ? sp.nova_cena : null);
  const row = {
    produkt:           sp.produkt,
    eshop:             sp.eshop,
    znacka:            sp.znacka            || null,
    kategoria:         sp.kategoria         || null,
    podkategoria:      sp.podkategoria      || null,
    nova_cena:         novaCtena,
    povodna_cena:      sp.povodna_cena      != null ? sp.povodna_cena : null,
    obrazok_url:       sp.obrazok_url       || null,
    odkaz_url:         sp.odkaz_url         || null,
    zlavnene_percento: sp.zlavnene_percento || null,
    kupon_kod:         sp.kupon_kod         || null,
    typ_parfumu:       sp.typ_parfumu        || null,
    je_aktivna:        true,
    platna_do:         sp.platna_do || sp.platne_do || null,
  };
  if (Array.isArray(sp.varianty) && sp.varianty.length) row.varianty = sp.varianty;
  return row;
}

async function main() {
  console.log(`\n=== sync-skener-do-zliav${DRY ? ' [DRY-RUN]' : ''} ===\n`);

  // 1. Načítaj všetky published produkty zo scraper_produkty
  let query = supabase.from('scraper_produkty')
    .select('*')
    .eq('status', 'published')
    .not('odkaz_url', 'is', null);
  if (ESHOP_FILTER) query = query.eq('eshop', ESHOP_FILTER);

  const { data: produkty, error: errFetch } = await query;
  if (errFetch) { console.error('Chyba načítania scraper_produkty:', errFetch.message); process.exit(1); }
  console.log(`Nájdených published produktov: ${produkty.length}${ESHOP_FILTER ? ` (${ESHOP_FILTER})` : ''}`);

  if (!produkty.length) { console.log('Nič na sync.'); return; }

  // 2. Načítaj existujúce URL z zlavy
  const { data: existujuce, error: errZlavy } = await supabase
    .from('zlavy').select('id, odkaz_url, je_aktivna, platna_do');
  if (errZlavy) { console.error('Chyba načítania zlavy:', errZlavy.message); process.exit(1); }
  const zlavyMap = new Map(existujuce.map(r => [r.odkaz_url, r]));
  console.log(`Produktov v zlavy: ${existujuce.length}\n`);

  let inserts = [], updates = [];
  for (const sp of produkty) {
    if (!sp.odkaz_url) continue;
    const existuje = zlavyMap.get(sp.odkaz_url);
    if (existuje) {
      updates.push({ id: existuje.id, ...toZlavaRow(sp) });
    } else {
      inserts.push(toZlavaRow(sp));
    }
  }

  console.log(`Na INSERT: ${inserts.length}`);
  console.log(`Na UPDATE (obnova): ${updates.length}\n`);

  if (DRY) {
    if (inserts.length) {
      console.log('-- INSERT ukážky (prvé 3):');
      inserts.slice(0, 3).forEach(r => console.log(`  ${r.eshop} | ${r.produkt?.slice(0, 50)} | ${r.nova_cena} €`));
    }
    if (updates.length) {
      console.log('-- UPDATE ukážky (prvé 3):');
      updates.slice(0, 3).forEach(r => console.log(`  ${r.eshop} | ${r.produkt?.slice(0, 50)} | je_aktivna=true`));
    }
    console.log('\n[DRY-RUN] Nič nebolo zapísané.');
    return;
  }

  // INSERT v dávkach
  let insertOk = 0, insertErr = 0;
  for (let i = 0; i < inserts.length; i += BATCH) {
    const batch = inserts.slice(i, i + BATCH);
    const { error } = await supabase.from('zlavy').insert(batch);
    if (error) {
      console.error(`INSERT batch ${Math.floor(i/BATCH)+1} chyba:`, error.message);
      insertErr += batch.length;
    } else {
      insertOk += batch.length;
    }
  }

  // UPDATE po jednom (bez unique indexu na odkaz_url)
  let updateOk = 0, updateErr = 0;
  for (const r of updates) {
    const { id, ...data } = r;
    const { error } = await supabase.from('zlavy')
      .update({ je_aktivna: true, platna_do: data.platna_do,
                nova_cena: data.nova_cena, povodna_cena: data.povodna_cena,
                zlavnene_percento: data.zlavnene_percento,
                ...(data.varianty ? { varianty: data.varianty } : {}) })
      .eq('id', id);
    if (error) { console.error(`UPDATE id=${id} chyba:`, error.message); updateErr++; }
    else updateOk++;
    if ((updateOk + updateErr) % 100 === 0) process.stdout.write('.');
  }
  if (updates.length) process.stdout.write('\n');

  console.log(`\n✓ INSERT: ${insertOk} OK, ${insertErr} chýb`);
  console.log(`✓ UPDATE: ${updateOk} OK, ${updateErr} chýb`);
  console.log('\nSync dokončený.');
}

main().catch(err => { console.error(err); process.exit(1); });
