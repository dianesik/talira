// Doplní značku do názvov už uložených produktov („Značka - zvyšok“), aby web vedel značku
// oddeliť od názvu pri všetkých e-shopoch (Alza, A3 Sport, Sport Vision, Teta …).
// Notino a Vivantis to majú od e-shopu, tých sa netýka.
//
//   node src/jednorazove/doplnenie-znaciek.js            → len vypíše, čo by zmenil (nič nezapíše)
//   node src/jednorazove/doplnenie-znaciek.js --apply    → zapíše do zlavy aj scraper_produkty
//   --eshop Alza                             → len jeden e-shop

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { sBrandom, rozdelZnacku, nacitajSlovnik } from '../znacka.js';

const APPLY = process.argv.includes('--apply');
const iE = process.argv.indexOf('--eshop');
const LEN_ESHOP = iE >= 0 ? process.argv[iE + 1] : null;
const NECHAJ = new Set(['Notino', 'Vivantis']);
const SPORT = new Set(['A3 Sport', 'Sport Vision']);

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function vsetky(tabulka, filter) {
  let o = [];
  for (let od = 0; ; od += 1000) {
    let q = supabase.from(tabulka).select('id, eshop, produkt').order('id').range(od, od + 999);
    if (filter) q = filter(q);
    const { data, error } = await q;
    if (error) throw error;
    o = o.concat(data || []);
    if (!data || data.length < 1000) break;
  }
  return o;
}

export function novyNazov(r, slovnik) {
  if (!r.produkt || NECHAJ.has(r.eshop)) return r.produkt;
  if (SPORT.has(r.eshop)) {
    // v športe je značka vždy na začiatku; často zdvojená („JORDAN JORDAN …“, „new balance new balance - ct302“)
    const { znacka } = rozdelZnacku(r.produkt.replace(' - ', ' '), { slovnik, hadaj: true });
    return znacka ? sBrandom(r.produkt, { znacka, slovnik }) : r.produkt;
  }
  return sBrandom(r.produkt, { slovnik, hadaj: true });
}

const slovnik = await nacitajSlovnik(supabase);
const statistika = {};
const znacky = {};
for (const tabulka of ['zlavy', 'scraper_produkty']) {
  const riadky = await vsetky(tabulka, q => {
    if (LEN_ESHOP) q = q.eq('eshop', LEN_ESHOP);
    return tabulka === 'scraper_produkty' ? q.neq('status', 'rejected') : q;
  });
  const zmeny = [];
  for (const r of riadky) {
    const n = novyNazov(r, slovnik);
    const s = (statistika[`${tabulka} | ${r.eshop}`] ||= { spolu: 0, zmena: 0, bezZnacky: 0 });
    s.spolu++;
    if (n !== r.produkt) { zmeny.push({ id: r.id, produkt: n, stary: r.produkt }); s.zmena++; }
    const i = n.indexOf(' - ');
    if (i > 0) { const k = `${r.eshop}|${n.slice(0, i)}`; znacky[k] = (znacky[k] || 0) + 1; } else s.bezZnacky++;
  }
  if (!APPLY) {
    console.log(`\n${tabulka}: ukážka zmien`);
    for (const z of zmeny.filter((_, i) => i % Math.max(1, Math.floor(zmeny.length / 25)) === 0).slice(0, 25)) console.log(`  ${z.stary}  →  ${z.produkt}`);
  } else {
    let chyby = 0;
    for (let i = 0; i < zmeny.length; i += 20) {
      const vysl = await Promise.all(zmeny.slice(i, i + 20).map(z => supabase.from(tabulka).update({ produkt: z.produkt }).eq('id', z.id)));
      chyby += vysl.filter(v => v.error).length;
    }
    console.log(`${tabulka}: zapísaných ${zmeny.length - chyby} zmien, chýb ${chyby}`);
  }
}
console.table(statistika);
if (!APPLY) {
  const podlaEshopu = {};
  for (const [k, n] of Object.entries(znacky)) { const [e, z] = k.split('|'); (podlaEshopu[e] ||= []).push([z, n]); }
  for (const [e, l] of Object.entries(podlaEshopu)) {
    l.sort((a, b) => b[1] - a[1]);
    console.log(`\n${e}: ${l.length} značiek. Najčastejšie: ${l.slice(0, 25).map(([z, n]) => `${z} (${n})`).join(', ')}`);
    console.log(`   po 1 produkte (ukážka): ${l.filter(x => x[1] === 1).slice(0, 40).map(x => x[0]).join(', ')}`);
  }
}
