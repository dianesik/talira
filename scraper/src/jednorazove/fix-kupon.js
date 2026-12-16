// Jednorazový skript — vymaže chybné kupónové kódy z Vivantis produktov.
// Ponechá len kódy začínajúce "VIVA" (napr. VIVA10), ostatné (napr. brand kódy) zmaže.
// Opraví: (1) scraper_produkty, (2) zlavy
// Spusti: node src/jednorazove/fix-kupon.js
// Spusti: node src/jednorazove/fix-kupon.js --dry-run

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const DRY_RUN = process.argv.includes('--dry-run');
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

function jeValidnyKupon(kod) {
  if (!kod) return false;
  const k = kod.toUpperCase();
  return k === '10VIVA' || k.startsWith('10VIVA');
}

async function fixKupon() {
  console.log(`\nFIX KUPÓN KÓDY — VIVANTIS${DRY_RUN ? ' [DRY-RUN]' : ''}\n`);

  // 1. scraper_produkty
  const { data: sp, error: errSP } = await supabase
    .from('scraper_produkty')
    .select('id, produkt, kupon_kod')
    .eq('eshop', 'Vivantis')
    .not('kupon_kod', 'is', null);
  if (errSP) { console.error(errSP.message); process.exit(1); }

  console.log(`Vivantis produkty s kupónom v scraper_produkty: ${sp.length}`);
  let opraveneSP = 0;
  for (const p of sp) {
    if (jeValidnyKupon(p.kupon_kod)) {
      console.log(`  ✓ PONECHANÉ  [${p.kupon_kod}] ${p.produkt.substring(0, 50)}`);
      continue;
    }
    console.log(`  ✗ ZMAZAŤ     [${p.kupon_kod}] ${p.produkt.substring(0, 50)}`);
    if (!DRY_RUN) {
      await supabase.from('scraper_produkty').update({ kupon_kod: null }).eq('id', p.id);
    }
    opraveneSP++;
  }

  console.log(`\nSÚHRN:`);
  console.log(`  scraper_produkty zmazané: ${opraveneSP} / ${sp.length}`);
  if (DRY_RUN) console.log('\n[DRY-RUN: žiadne zmeny]');
}

fixKupon().catch(e => { console.error(e); process.exit(1); });
