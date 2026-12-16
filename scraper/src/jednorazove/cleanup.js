// Vymaze zo scraper_produkty vsetky zaznamy, ktore NEMAJU kupon_kod = 'ALZADNI50'.
// Spusti: node src/jednorazove/cleanup.js
// Pridaj --dry-run pre nahlad bez mazania.

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const dryRun = process.argv.includes('--dry-run');

async function main() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Chyba: chyba .env s SUPABASE_URL a SUPABASE_SERVICE_ROLE_KEY');
    process.exit(1);
  }

  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  // Nahlad - kolko zaznamov bude vymazanych
  const { count, error: errCount } = await sb
    .from('scraper_produkty')
    .select('*', { count: 'exact', head: true })
    .or('kupon_kod.is.null,kupon_kod.neq.ALZADNI50');

  if (errCount) {
    console.error('Chyba pri citani:', errCount.message);
    process.exit(1);
  }

  console.log(`Zaznamov na vymazanie (nie su ALZADNI50): ${count}`);

  if (count === 0) {
    console.log('Nic na mazanie.');
    return;
  }

  if (dryRun) {
    console.log('(dry-run: nic nevymazane)');
    return;
  }

  // Vymaz priamo cez filter - bez nacitavania ID
  const { error: errDel } = await sb
    .from('scraper_produkty')
    .delete()
    .or('kupon_kod.is.null,kupon_kod.neq.ALZADNI50');

  if (errDel) {
    console.error('Chyba pri mazani:', errDel.message);
    process.exit(1);
  }

  console.log(`Hotovo. Vymazanych ~${count} zaznamov. V DB zostali iba ALZADNI50 produkty.`);
}

main().catch(e => { console.error(e); process.exit(1); });
