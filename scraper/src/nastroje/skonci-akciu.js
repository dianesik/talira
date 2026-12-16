// Skončí časovo obmedzenú akciu (napr. Black Friday kód BF v Sport Vision):
// nastaví platna_do na zadaný dátum pre aktívne zľavy daného e-shopu s daným kupónom.
// Web (index.html) skryje zľavy s platna_do < dnes, takže po dátume zmiznú samy.
//
//   node src/nastroje/skonci-akciu.js --eshop "Sport Vision" --kupon BF --do 2026-11-30            (len výpis)
//   node src/nastroje/skonci-akciu.js --eshop "Sport Vision" --kupon BF --do 2026-11-30 --potvrd   (zapíše)
//
// Mení len stĺpec platna_do (nie je_aktivna), takže sa dá vrátiť späť opätovným spustením s iným dátumom.

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const a = process.argv.slice(2);
const arg = n => { const i = a.lastIndexOf(n); return i >= 0 ? a[i + 1] : null; };
const eshop = arg('--eshop');
const kupon = arg('--kupon');
const doDatumu = arg('--do');
const potvrd = a.includes('--potvrd');

if (!eshop || !kupon || !/^\d{4}-\d{2}-\d{2}$/.test(doDatumu || '')) {
  console.error('Použitie: node src/nastroje/skonci-akciu.js --eshop "Sport Vision" --kupon BF --do RRRR-MM-DD [--potvrd]');
  process.exit(1);
}
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Chyba: chýba SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY v scraper/.env');
  process.exit(1);
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

let ids = [];
for (let od = 0; ; od += 1000) {
  const { data, error } = await supabase.from('zlavy').select('id, platna_do')
    .eq('eshop', eshop).eq('kupon_kod', kupon).eq('je_aktivna', true)
    .or(`platna_do.is.null,platna_do.gt.${doDatumu}`)
    .order('id').range(od, od + 999);
  if (error) { console.error('Chyba čítania:', error.message); process.exit(1); }
  ids = ids.concat((data || []).map(r => r.id));
  if (!data || data.length < 1000) break;
}
console.log(`${eshop}, kupón ${kupon}: ${ids.length} aktívnych zliav s platnosťou po ${doDatumu}.`);
if (!potvrd) { console.log('(len výpis — pridaj --potvrd na zápis)'); process.exit(0); }

let chyby = 0;
for (let i = 0; i < ids.length; i += 200) {
  const { error } = await supabase.from('zlavy').update({ platna_do: doDatumu }).in('id', ids.slice(i, i + 200));
  if (error) { console.error('Chyba zápisu:', error.message); chyby++; }
}
console.log(chyby ? `Hotovo s ${chyby} chybnými dávkami.` : `Hotovo: platna_do = ${doDatumu} pre ${ids.length} zliav.`);
process.exit(chyby ? 1 : 0);
