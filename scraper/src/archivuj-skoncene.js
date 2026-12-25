// Archív skončených zliav: aktívna zľava, ktorej platnosť (platna_do, vrátane) už uplynula, prejde do archívu.
// Beží pred recheckom (nocny-beh.js), aby skončené zľavy nespustili jeho poistku „podozrivo veľa na stiahnutie“.
// Keď ju scraper neskôr nájde v novej akcii, po-behu.js ju vráti na web.
//
//   node src/archivuj-skoncene.js [--eshop Alza] [--dry-run]

import 'dotenv/config';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { updateZlavy } from './archiv-dovod.js';

const dnesIso = () => new Date().toLocaleDateString('sv-SE');

export async function archivujSkoncene(sb, { eshop = null, dryRun = false, dnes = dnesIso(), log = console.log } = {}) {
  const skoncene = [];
  for (let od = 0; ; od += 1000) {
    let q = sb.from('zlavy').select('id, eshop, produkt_id').eq('je_aktivna', true).lt('platna_do', dnes);
    if (eshop) q = q.eq('eshop', eshop);
    const { data, error } = await q.order('id').range(od, od + 999);
    if (error) throw error;
    skoncene.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const poEshopoch = {};
  for (const z of skoncene) poEshopoch[z.eshop] = (poEshopoch[z.eshop] || 0) + 1;
  if (!dryRun) {
    for (let i = 0; i < skoncene.length; i += 200) {
      const davka = skoncene.slice(i, i + 200);
      // podmienka na dátum aj tu: zľavu, ktorú medzitým predĺžil scraper, nearchivovať
      const { error } = await updateZlavy(sb, { je_aktivna: false, archiv_dovod: 'skoncene' }, q => q.in('id', davka.map(z => z.id)).lt('platna_do', dnes));
      if (error) throw error;
      const ids = davka.map(z => z.produkt_id).filter(Boolean);
      if (ids.length) {
        const { error: e2 } = await sb.from('produkty_katalog').update({ je_aktivny: false }).in('id', ids);
        if (e2) throw e2;
      }
    }
  }
  log(`ARCHÍV SKONČENÝCH (platnosť do včera a skôr): ${skoncene.length}${dryRun ? ' [DRY-RUN]' : ''}`
    + Object.entries(poEshopoch).map(([e, n]) => `\n  ${e}: ${n}`).join(''));
  return { archivovanych: skoncene.length, poEshopoch };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const e = a.indexOf('--eshop');
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  archivujSkoncene(sb, { eshop: e >= 0 ? a[e + 1] : null, dryRun: a.includes('--dry-run') })
    .catch(err => { console.error('archív skončených zlyhal:', err.message || err); process.exit(1); });
}
