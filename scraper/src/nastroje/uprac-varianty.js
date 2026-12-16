// Jednorazovo / na požiadanie: v Skeneri aj na webe nechá len varianty vo veľkej zľave (varianty.js).
//   node src/nastroje/uprac-varianty.js [--eshop Notino] [--dry-run]
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { lenZlavneneVarianty } from '../varianty.js';

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const eshop = args.includes('--eshop') ? args[args.indexOf('--eshop') + 1] : null;
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

for (const tab of ['scraper_produkty', 'zlavy']) {
  let riadky = [];
  for (let i = 0; ; i += 1000) {
    let q = sb.from(tab).select('id, eshop, produkt, odkaz_url, povodna_cena, varianty').not('varianty', 'is', null).range(i, i + 999);
    if (eshop) q = q.eq('eshop', eshop);
    const { data, error } = await q;
    if (error) throw error;
    riadky = riadky.concat(data);
    if (data.length < 1000) break;
  }
  let zmien = 0;
  for (const r of riadky) {
    const nove = lenZlavneneVarianty(r.varianty, r);
    if (same(nove, r.varianty)) continue;
    zmien++;
    console.log(`  ${tab} | ${r.eshop} | ${String(r.produkt).slice(0, 55)} | variantov ${r.varianty.length} → ${nove ? nove.length : 0}`);
    if (!dry) {
      const { error } = await sb.from(tab).update({ varianty: nove }).eq('id', r.id);
      if (error) console.warn(`    WARN ${error.message}`);
    }
  }
  console.log(`${tab}: s variantmi ${riadky.length}, upravených ${zmien}${dry ? ' [DRY-RUN]' : ''}`);
}
