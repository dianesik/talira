// Jednorazový skript — normalizuje kategóriu 'Parfum' → 'Parfémy' v oboch tabuľkách.
// Spusti: node src/jednorazove/fix-kategoria.js
// Spusti: node src/jednorazove/fix-kategoria.js --dry-run

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const DRY_RUN = process.argv.includes('--dry-run');
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function fixKategoria() {
  console.log(`\nFIX KATEGÓRIA: 'Parfum' → 'Parfémy'${DRY_RUN ? ' [DRY-RUN]' : ''}\n`);

  // 1. scraper_produkty
  const { data: sp, error: errSP } = await supabase
    .from('scraper_produkty')
    .select('id, produkt, eshop')
    .eq('kategoria', 'Parfum');
  if (errSP) { console.error(errSP.message); process.exit(1); }

  console.log(`scraper_produkty s kategória='Parfum': ${sp.length}`);
  for (const p of sp) {
    console.log(`  → ${p.eshop} | ${p.produkt.substring(0, 65)}`);
    if (!DRY_RUN) {
      await supabase.from('scraper_produkty').update({ kategoria: 'Parfémy' }).eq('id', p.id);
    }
  }

  // 2. zlavy
  const { data: zl, error: errZ } = await supabase
    .from('zlavy')
    .select('id, produkt, eshop')
    .eq('kategoria', 'Parfum');
  if (errZ) { console.error(errZ.message); process.exit(1); }

  console.log(`\nzlavy s kategória='Parfum': ${zl.length}`);
  for (const p of zl) {
    console.log(`  → ${p.eshop} | ${p.produkt.substring(0, 65)}`);
    if (!DRY_RUN) {
      await supabase.from('zlavy').update({ kategoria: 'Parfémy' }).eq('id', p.id);
    }
  }

  console.log(`\nSÚHRN:`);
  console.log(`  scraper_produkty opravené: ${sp.length}`);
  console.log(`  zlavy opravené:            ${zl.length}`);
  if (DRY_RUN) console.log('\n[DRY-RUN: žiadne zmeny]');
}

fixKategoria().catch(e => { console.error(e); process.exit(1); });
