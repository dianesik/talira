import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

// Jednotné, zrozumiteľné texty akcií e-shopov (eshop_akcie), 10. 12. 2026.
// Názov = čo dostaneš a ako (bez interných skratiek), zlava_text = hodnota (+ kód, ak treba), info = tykanie, krátke vety.
// Pred zápisom uloží staré texty do scraper/zalohy/. Spustenie: node src/nastroje/texty-akcii.js [--apply]
// Pozor: kódy (NSHALF18, ALZADNI50, 10VIVA) musia ostať v zlava_text – podľa nich index.html ukáže kód
// a akcia-kupon.js nájde akciu. NAY musí mať v názve „Bazár“ (jeNayBazar, nay-bazar-scraper.js).
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const apply = process.argv.includes('--apply');

const TEXTY = {
  1: { // Notino
    nazov_akcie: 'Rozbalená kozmetika a parfémy lacnejšie',
    zlava_text: 'Až -40 % (rozbalené -40 %, poškodený obal -30 %)',
    info: 'Notino predáva lacnejšie kusy, ktoré boli rozbalené (-40 %) alebo majú poškodený obal (-30 %). Samotný produkt je v poriadku.\n'
      + 'Nové kusy pribúdajú každý druhý či tretí deň, zvyčajne po jednom alebo dvoch, a rýchlo sa minú. Oplatí sa pozrieť skoro ráno.\n'
      + 'Zľava sa dá spojiť s kupónmi Notina, takže občas ušetríš aj 50 %.',
    rytmus_obmeny: 'Nové kusy pribúdajú každý druhý alebo tretí deň',
  },
  2: { // Stylevana
    nazov_akcie: 'Kórejská kozmetika za polovicu s kódom',
    zlava_text: '-50 % s kódom NSHALF18',
    info: 'Za polovicu sú všetky produkty na stránke akcie. Kód funguje len po prihlásení do účtu Stylevana.\n'
      + 'Ponuka produktov sa mení každú sobotu a ceny sa môžu zmeniť aj začiatkom týždňa.',
  },
  5: { // Alza
    nazov_akcie: 'Alza dni: vybrané produkty za polovicu s kódom',
    zlava_text: '-50 % s kódom ALZADNI50',
    info: 'Kód platí len na produkty, pri ktorých ho Alza uvádza. Na Talire nájdeš tie, na ktoré platí.',
  },
  13: { // Vivantis
    nazov_akcie: 'Vybraná kozmetika o 10 % lacnejšia s kódom',
    zlava_text: '-10 % navyše s kódom 10VIVA',
    info: 'Kód platí len na produkty, pri ktorých ho Vivantis uvádza, a len do vypredania zásob. Odpočíta sa navyše k zľave, ktorá už je v cene.',
  },
  14: { // A3 Sport
    nazov_akcie: 'Kúp 2 kusy, lacnejší je za polovicu',
    zlava_text: '-50 % na lacnejší z dvoch kusov',
    info: 'Vlož do košíka aspoň dva produkty. Lacnejší z nich zlacnie o polovicu, kód ZLAVA50 sa v košíku uplatní sám.\n'
      + 'Platí takmer na všetko okrem produktov označených CENOVÝ HIT. Nedá sa spojiť s inými kódmi.',
  },
  16: { // NAY
    nazov_akcie: 'Bazár: rozbalené a mierne poškodené spotrebiče lacnejšie',
  },
};

const { data, error } = await sb.from('eshop_akcie').select('*').in('id', Object.keys(TEXTY).map(Number));
if (error) { console.error('CHYBA:', error.message); process.exit(1); }

for (const a of data) {
  for (const [k, v] of Object.entries(TEXTY[a.id])) if (a[k] !== v) console.log(`${a.id} ${a.eshop} · ${k}\n  - ${a[k]}\n  + ${v}`);
}
if (!apply) { console.log('\nSkúšobne. Zapísať: --apply'); process.exit(0); }

mkdirSync(new URL('../../zalohy/', import.meta.url), { recursive: true });
const zaloha = new URL(`../zalohy/eshop_akcie_texty_${Date.now()}.json`, import.meta.url);
writeFileSync(zaloha, JSON.stringify(data, null, 2));
console.log('Záloha:', zaloha.pathname);

for (const a of data) {
  const { error: e } = await sb.from('eshop_akcie').update(TEXTY[a.id]).eq('id', a.id);
  console.log(e ? `CHYBA ${a.id}: ${e.message}` : `✓ ${a.id} ${a.eshop}`);
}
