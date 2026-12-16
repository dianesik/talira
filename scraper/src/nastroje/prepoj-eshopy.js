// Prepojí ten istý produkt v rôznych e-shopoch (napr. A3 Sport a Sport Vision) cez zlavy.skupina_id –
// rovnako ako ručné „Prepojiť produkt“ v admine. Spája sa podľa kódu výrobcu (kod_vyrobcu).
// Web potom ukáže jednu kartu s najlepšou cenou a v detaile aj ostatné e-shopy.
//
//   node src/nastroje/prepoj-eshopy.js            → len vypíše (nič nezapíše)
//   node src/nastroje/prepoj-eshopy.js --apply    → doplní zlavy.kod_vyrobcu zo skenera a nastaví skupina_id
//
// Nové publikovania prepája admin sám (admin.html → _prepojPodlaKodu).

import 'dotenv/config';
import { randomUUID } from 'crypto';
import { createClient } from '@supabase/supabase-js';

const APPLY = process.argv.includes('--apply');
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const kluc = k => String(k || '').trim().toUpperCase();

async function vsetky(tabulka, stlpce, filter) {
  let o = [];
  for (let od = 0; ; od += 1000) {
    let q = sb.from(tabulka).select(stlpce).order('id').range(od, od + 999);
    if (filter) q = filter(q);
    const { data, error } = await q;
    if (error) throw error;
    o = o.concat(data || []);
    if (!data || data.length < 1000) break;
  }
  return o;
}

async function davkovo(zmeny, fn) {
  let chyby = 0;
  for (let i = 0; i < zmeny.length; i += 20) {
    const v = await Promise.all(zmeny.slice(i, i + 20).map(fn));
    chyby += v.filter(x => x.error).length;
  }
  return chyby;
}

// 1. kod_vyrobcu do zliav (admin ho doteraz pri publikovaní neprenášal)
const sken = await vsetky('scraper_produkty', 'odkaz_url, kod_vyrobcu', q => q.not('kod_vyrobcu', 'is', null));
const kodPodlaUrl = new Map(sken.filter(r => r.odkaz_url).map(r => [r.odkaz_url, r.kod_vyrobcu]));
const zlavy = await vsetky('zlavy', 'id, eshop, produkt, odkaz_url, kod_vyrobcu, skupina_id, je_aktivna, nova_cena');
const doplnKod = zlavy.filter(z => !z.kod_vyrobcu && kodPodlaUrl.has(z.odkaz_url));
for (const z of doplnKod) z.kod_vyrobcu = kodPodlaUrl.get(z.odkaz_url);
console.log(`Zľavy bez kódu výrobcu, ktoré ho dostanú zo skenera: ${doplnKod.length}`);
if (APPLY) console.log(`  chýb: ${await davkovo(doplnKod, z => sb.from('zlavy').update({ kod_vyrobcu: z.kod_vyrobcu }).eq('id', z.id))}`);

// 2. skupiny: rovnaký kód vo viac ako jednom e-shope
const skupiny = new Map();
for (const z of zlavy) {
  const k = kluc(z.kod_vyrobcu);
  if (!k || k.length < 4) continue;
  if (!skupiny.has(k)) skupiny.set(k, []);
  skupiny.get(k).push(z);
}
const nastav = [];
let pocetSkupin = 0;
for (const [k, clenovia] of skupiny) {
  if (new Set(clenovia.map(c => c.eshop)).size < 2) continue;
  pocetSkupin++;
  const id = clenovia.find(c => c.skupina_id)?.skupina_id || randomUUID();
  for (const c of clenovia) if (!c.skupina_id) nastav.push({ id: c.id, skupina_id: id });
  if (pocetSkupin <= 8) console.log(`  ${k}: ${clenovia.map(c => `${c.eshop} ${c.nova_cena} €${c.je_aktivna ? '' : ' (neaktívna)'}`).join(' | ')}  – ${clenovia[0].produkt}`);
}
console.log(`Skupín (rovnaký produkt vo viacerých e-shopoch): ${pocetSkupin}, zliav na prepojenie: ${nastav.length}`);
if (APPLY) console.log(`  chýb: ${await davkovo(nastav, n => sb.from('zlavy').update({ skupina_id: n.skupina_id }).eq('id', n.id))}`);
if (!APPLY) console.log('\n(len výpis – zapíš s --apply)');
