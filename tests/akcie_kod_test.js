/* Kontrakt zobrazenia zľavy v akciách e-shopov - pre VŠETKY stranky,
   ktoré akcie vykresľujú (index.html aj archiv.html).

   Regresia: pri akcii s zlava_text = "kód RINEK15" sa karta aj modal
   vykreslili dve bubliny s tou istou informáciou:
     horný plný odznak : kód RINEK15…
     spodná prerušovaná  : 🏷️ Kód: RINEK15
   Príčina: badge padal na surový zlava_text (a v modale dokonca vždy),
   kým kód sa generoval znovu v samostatnej pilulke.

   Kontrakt (rozdelZlavaPreZobrazenie - jeden zdroj pravdy pre kartu aj modal):
     - percentuálna / peňažná zľava  -> VÝHRADNE horný odznak
     - kód kupónu                     -> VÝHRADNE spodná pilulka, raz
     - "kód RINEK15"                  -> prefix "kód" sa oreže, ostane "RINEK15"
     - oboje naraz (-50% aj kód)     -> každá informácia raz, nič sa neopakuje
     - ani hodnota ani kód (voľný text)-> horný odznak (duplicita je nemožná)

   Spustenie: node tests/akcie_kod_test.js [cesta/korezen-repozitara]
   Stranky sa automaticky vyhľadajú podľa prítomnosti renderKartaAkcie,
   takže nová strana s akciami dostane pokrytie bez zmeny tohto súboru.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = process.argv[2] || path.resolve(__dirname, '..');

/* nájdi všetky HTML, ktoré vykresľujú akcie e-shopov */
const stranky = fs.readdirSync(root)
  .filter(f => f.endsWith('.html'))
  .map(f => path.join(root, f))
  .filter(f => /function renderKartaAkcie/.test(fs.readFileSync(f, 'utf8')));

if (!stranky.length) {
  console.error('CHYBA: nenašla sa žiadna strana s renderKartaAkcie v ' + root);
  process.exit(2);
}

let ok = 0, fail = 0;
const vsetkyChyby = [];

/* Vytažie inline skript, ktorý definuje logiku akcií (a nie ďalšie malé skripty). */
function hlavnySkript(html) {
  const m = html.match(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/g) || [];
  const bezTagov = s => s.replace(/^[\s\S]*?<script[^>]*>/, '').replace(/<\/script>\s*$/, '');
  return m.map(bezTagov).find(s => /function rozparsujZlavaText/.test(s)) || null;
}

function sandboxPre(main) {
  const sb = {
    console: { log() {}, warn() {}, error() {} },
    setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {},
    Date, Math, JSON, String, Number, Boolean, Array, Object, RegExp, parseInt, parseFloat, isNaN,
    document: { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null, body: { classList: { add() {}, remove() {} } }, addEventListener() {} },
    window: { addEventListener() {}, location: { search: '', href: 'http://x/index.html' }, history: { replaceState() {} } },
    URL, URLSearchParams,
    supabase: { createClient: () => ({ from: () => ({ select: () => ({ then: r => r({ data: [], error: null }) }) }) }) },
  };
  sb.globalThis = sb;
  vm.createContext(sb);
  vm.runInContext(main, sb, { filename: 'main.js' });
  return sb;
}

const badgeOf = h => { const m = h.match(/<span class="zlava-percento"[^>]*>([\s\S]*?)<\/span>/); return m ? m[1].trim() : ''; };
const chipOf = h => { const m = h.match(/<span class="akcia-kod-chip"[^>]*>([\s\S]*?)<\/span>/); return m ? m[1].trim() : ''; };
/* Viditeľný text = bez značiek a bez atribútov. title="..." je tooltip, nie je
   viditeľný, takže sa do počtu duplikátov nezapočítava. */
const viditelnyText = h => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

for (const file of stranky) {
  const nazov = path.basename(file);
  console.log('\n' + '='.repeat(70));
  console.log('  ' + nazov);
  console.log('='.repeat(70));

  const html = fs.readFileSync(file, 'utf8');
  const ok_ = (n, c, d) => {
    if (c) { ok++; console.log('    OK   ' + n); }
    else { fail++; vsetkyChyby.push(nazov + ': ' + n + (d ? ' -> ' + d : '')); console.log('    FAIL ' + n + (d ? ' -> ' + d : '')); }
  };

  const main = hlavnySkript(html);
  if (!main) { ok_('najdeny inline skript s rozparsujZlavaText', false, 'ziaden'); continue; }
  ok_('najdeny inline skript s rozparsujZlavaText', true, '');

  let sb = null;
  try { sb = sandboxPre(main); ok_('inline skript sa spusti bez chyby', true, ''); }
  catch (e) { ok_('inline skript sa spusti bez chyby', false, e.message); continue; }

  const rozdel = sb.rozdelZlavaPreZobrazenie;
  ok_('funkcia rozdelZlavaPreZobrazenie existuje (jeden zdroj pravdy pre kartu aj modal)', typeof rozdel === 'function', 'typ: ' + typeof rozdel);
  if (typeof rozdel !== 'function') continue;
  ok_('funkcia orezPredponuKod existuje', typeof sb.orezPredponuKod === 'function', 'typ: ' + typeof sb.orezPredponuKod);
  const render = z => rozdel(z);

  console.log('\n  --- 1. kód kupónu sa vykreslí IBA raz (pôvodná duplicita) ---');
  for (const v of ['kód RINEK15', 'Kód: RINEK15', 'kod: SPRAVENY']) {
    const r = render(v);
    ok_('"' + v + '" nemá horný odznak (žiadna duplicita)', r.badge === '', 'badge: "' + r.badge + '"');
    ok_('"' + v + '" kód je v spodnej pilulke', r.kod !== '', 'kod: "' + r.kod + '"');
  }

  console.log('\n  --- 2. pilulka NIKDY neobsahuje slovo "kód" dvakrát ---');
  for (const v of ['kód RINEK15', 'Kód: RINEK15', 'kod SPRAVENY', 'KÓD: ZLAVA20', 'kód: LETO2024']) {
    const r = render(v);
    const pilulka = '🏷️ Kód: ' + (r.kod || '');
    ok_('"' + v + '" -> "' + pilulka + '" bez zdvoreneho slova kód', !/K[oó]d:\s*(k[oó]d|k[oó]d:)/iu.test(pilulka), pilulka);
    ok_('"' + v + '" kód nezačína slovom kód', r.kod && !/^k[oó]d\b/iu.test(r.kod), 'kod: "' + r.kod + '"');
  }

  console.log('\n  --- 3. percentuálna zľava do HORNÉHO odznaku ---');
  for (const [v, ocak] of [['-15%', '-15%'], ['Až -50%', 'Až -50%'], ['-30%', '-30%']]) {
    const r = render(v);
    ok_('"' + v + '" -> badge "' + r.badge + '"', r.badge === ocak, 'ocakávané: ' + ocak + ', dostal: "' + r.badge + '"');
    ok_('"' + v + '" nemá kódovú pilulku', r.kod === '', 'kod: "' + r.kod + '"');
  }

  console.log('\n  --- 4. peňažná zľava do HORNÉHO odznaku ---');
  for (const [v, ocak] of [['Zľava 20 €', 'Zľava 20 €'], ['20 €', '20 €'], ['-20 €', '-20 €']]) {
    const r = render(v);
    ok_('"' + v + '" -> badge "' + r.badge + '"', r.badge === ocak, 'ocakávané: ' + ocak + ', dostal: "' + r.badge + '"');
    ok_('"' + v + '" nemá kódovú pilulku', r.kod === '', 'kod: "' + r.kod + '"');
  }

  console.log('\n  --- 5. hodnota aj kód naraz: každá informácia RAZ ---');
  {
    const r = render('Až -50% kód RINEK15');
    ok_('badge = "Až -50%"', r.badge === 'Až -50%', 'badge: "' + r.badge + '"');
    ok_('kód = "RINEK15"', r.kod === 'RINEK15', 'kod: "' + r.kod + '"');
    ok_('badge sa nerovná kódu', r.badge !== r.kod && !r.badge.includes(r.kod), 'badge="' + r.badge + '" kod="' + r.kod + '"');
  }

  console.log('\n  --- 6. voľný text bez hodnoty a bez kódu ostáva v hornom odznaku ---');
  for (const v of ['Všetko zadarmo', 'Black Friday']) {
    const r = render(v);
    ok_('"' + v + '" -> badge "' + v + '"', r.badge === v, 'badge: "' + r.badge + '"');
    ok_('"' + v + '" nemá kódovú pilulku', r.kod === '', 'kod: "' + r.kod + '"');
  }

  console.log('\n  --- 7. prázdne vstupy bez chyby a bez výpisu ---');
  for (const v of ['', null, undefined, '   ']) {
    let r = null, chyba = null;
    try { r = rozdel(v); } catch (e) { chyba = e.message; }
    ok_('vstup ' + JSON.stringify(v) + ' zvládnutý bez chyby', !chyba, chyba || '');
    if (r) ok_('vstup ' + JSON.stringify(v) + ' nič nevypíše', r.badge === '' && r.kod === '', 'badge="' + r.badge + '" kod="' + r.kod + '"');
  }

  console.log('\n  --- 8. oba rendery používajú TÚ ISTEU funkciu (žiadny surový zlava_text) ---');
  const pouzitia = (main.match(/rozdelZlavaPreZobrazenie\s*\(/g) || []).length;
  ok_('rozdelZlavaPreZobrazenie je definovaná a použitá vo viacerých miestach', pouzitia >= 3, 'najdené použitia: ' + pouzitia);
  const kartaBody = (main.match(/function renderKartaAkcie[\s\S]*?\n        \}/) || [''])[0];
  ok_('renderKartaAkcie NEPOUŽÍVA surový zlava_text.slice v odznaku', !/zlava_text\.slice/.test(kartaBody), 'najdené zlava_text.slice');
  const modalBody = (main.match(/function otvorModalAkcie[\s\S]*?\n        \}/) || [''])[0];
  ok_('otvorModalAkcie nevypisuje surový a.zlava_text do odznaku', !/zlava-percento[^>]*>\$\{esc\(a\.zlava_text\)\}/.test(modalBody), 'najdený surový zlava_text v odznaku');

  console.log('\n  --- 9. renderKartaAkcie: karta s kódom má LEN jednu bublinu ---');
  if (typeof sb.renderKartaAkcie === 'function') {
    const hKarta = sb.renderKartaAkcie({ id: 7, eshop: 'Eshop', nazov_akcie: 'Akcia', zlava_text: 'kód RINEK15', platna_do: '2000-01-01', je_aktivna: true });
    ok_('karta: žiadny horný odznak', badgeOf(hKarta) === '', 'badge: "' + badgeOf(hKarta) + '"');
    ok_('karta: jediná pilulka "🏷️ Kód: RINEK15"', chipOf(hKarta) === '🏷️ Kód: RINEK15', 'chip: "' + chipOf(hKarta) + '"');
    ok_('karta: RINEK15 sa v VIDITELNOM texte vyskytuje PRESNE raz', (viditelnyText(hKarta).match(/RINEK15/g) || []).length === 1, 'vyskyt: ' + (viditelnyText(hKarta).match(/RINEK15/g) || []).length);
    const hZlava = sb.renderKartaAkcie({ id: 8, eshop: 'Eshop', nazov_akcie: 'Akcia', zlava_text: 'Až -50%', platna_do: '2000-01-01', je_aktivna: true });
    ok_('karta s "Až -50%": badge vycentrovaný, žiadny chip', badgeOf(hZlava) === 'Až -50%' && chipOf(hZlava) === '', 'badge="' + badgeOf(hZlava) + '" chip="' + chipOf(hZlava) + '"');
  } else {
    ok_('renderKartaAkcie je dostupná v sandboxe', false, 'typ: ' + typeof sb.renderKartaAkcie);
  }
}

console.log('\n' + '='.repeat(70));
console.log('  pokryté stranky: ' + stranky.map(f => path.basename(f)).join(', '));
if (fail) {
  console.log('\n  ZLYHANIA:');
  vsetkyChyby.forEach(c => console.log('    - ' + c));
}
console.log('  === VYSLEDOK: ' + ok + ' OK / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);
