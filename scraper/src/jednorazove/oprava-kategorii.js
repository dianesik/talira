// Jednorazová oprava kategórií a podkategórií (2026-12-06)
//   1. kategoria: staré názvy (Parfum, Dekoratívna kozmetika…) -> hlavná kategória z kategorie.js
//   2. podkategoria: jednotne s veľkým začiatočným písmenom (cyklistika -> Cyklistika)
//   3. A3 Sport a Sport Vision: podkategória podľa kategórie e-shopu v URL (/tenisky/…),
//      keď sa s ňou nezhoduje (napr. topánka v „Nohavice“)
// Použitie: node src/jednorazove/oprava-kategorii.js          (len výpis, nič nemení)
//           node src/jednorazove/oprava-kategorii.js --zapis  (zapíše do zlavy aj scraper_produkty)
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createClient } from '@supabase/supabase-js';
import { podkatPodlaUrl } from '../kategoria-z-url.js';

process.loadEnvFile('.env');
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const ZAPIS = process.argv.includes('--zapis');

const okno = {};
vm.runInNewContext(readFileSync(new URL('../../../web/kategorie.js', import.meta.url), 'utf8'), { window: okno, document: { readyState: 'complete', addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } }, console });
const KAT = okno.TaliraKategorie;

const velke = s => s.charAt(0).toUpperCase() + s.slice(1);
const OPRAVY_POD = { 'tv a video príslušenstvo': 'TV a video príslušenstvo', 'holenie a depilace': 'Holenie a depilácia' };
export function upravPodkat(p) {
  if (p == null) return p;
  const t = String(p).trim();
  if (!t) return null;
  return OPRAVY_POD[t.toLowerCase()] || velke(t);
}
export function upravKat(k) {
  if (k == null) return k;
  const h = KAT.hlavna(k);
  return h ? KAT.nazov(h) : String(k).trim();
}

async function vsetky(tabulka) {
  const out = [];
  for (let o = 0; ; o += 1000) {
    const { data, error } = await supabase.from(tabulka).select('id, eshop, kategoria, podkategoria, odkaz_url, produkt').order('id').range(o, o + 999);
    if (error) throw new Error(tabulka + ': ' + error.message);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

for (const tabulka of ['scraper_produkty', 'zlavy']) {
  const riadky = await vsetky(tabulka);
  const zmeny = new Map();   // kľúč = JSON patchu -> zoznam id
  const priklady = [];
  let n = 0;
  for (const r of riadky) {
    const patch = {};
    const k = upravKat(r.kategoria);
    if (k !== r.kategoria) patch.kategoria = k;
    let p = upravPodkat(r.podkategoria);
    if (/^(A3 Sport|Sport Vision)$/.test(r.eshop)) {
      const podlaUrl = podkatPodlaUrl(r.odkaz_url, p);
      if (podlaUrl) { if (priklady.length < 12) priklady.push(`${r.produkt} | ${p} -> ${podlaUrl}`); p = podlaUrl; }
    }
    if (p !== r.podkategoria) patch.podkategoria = p;
    if (!Object.keys(patch).length) continue;
    n++;
    const kluc = JSON.stringify(patch);
    if (!zmeny.has(kluc)) zmeny.set(kluc, []);
    zmeny.get(kluc).push(r.id);
  }
  console.log(`\n=== ${tabulka}: ${n} z ${riadky.length} riadkov na úpravu (${zmeny.size} rôznych zmien)`);
  priklady.forEach(x => console.log('  ' + x));
  if (!ZAPIS) continue;
  for (const [kluc, idcka] of zmeny) {
    for (let i = 0; i < idcka.length; i += 200) {
      const { error } = await supabase.from(tabulka).update(JSON.parse(kluc)).in('id', idcka.slice(i, i + 200));
      if (error) throw new Error(`${tabulka} ${kluc}: ${error.message}`);
    }
  }
  console.log('  zapísané.');
}
