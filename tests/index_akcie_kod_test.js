/* index.html - akcie e-shopov: kód kupónu sa nesmie vykresliť DVAKRAT.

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

   Spustenie: node tests/index_akcie_kod_test.js <cesta/index.html>
*/
const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync(process.argv[2], 'utf8');
const m = html.match(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g) || [];
const main = m.map(s => s.replace(/^[\s\S]*?<script[^>]*>/, '').replace(/<\/script>\s*$/, ''))
  .find(s => /aplikujFiltre/.test(s));
if (!main) { console.error('CHYBA: nenašiel sa hlavný inline skript'); process.exit(2); }

let ok = 0, fail = 0;
const ok_ = (n, c, d) => { if (c) { ok++; console.log('    OK   ' + n); } else { fail++; console.log('    FAIL ' + n + (d ? ' -> ' + d : '')); } };

/* --- sandbox: potrebujeme len ciste funkcie, ziadny DOM --- */
const sandbox = {
  console: { log() {}, warn() {}, error() {} },
  setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {},
  Date, Math, JSON, String, Number, Boolean, Array, Object, RegExp, parseInt, parseFloat, isNaN,
  document: { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null, body: { classList: { add() {}, remove() {} } }, addEventListener() {} },
  window: { addEventListener() {}, location: { search: '', href: 'http://x/index.html' }, history: { replaceState() {} } },
  URL, URLSearchParams,
  supabase: { createClient: () => ({ from: () => ({ select: () => ({ then: r => r({ data: [], error: null }) }) }) }) },
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(main, sandbox, { filename: 'index_main.js' });

const rozdel = sandbox.rozdelZlavaPreZobrazenie;
ok_('funkcia rozdelZlavaPreZobrazenie existuje (jeden zdroj pravdy pre kartu aj modal)', typeof rozdel === 'function', 'typ: ' + typeof rozdel);
if (typeof rozdel !== 'function') { console.log('\n  === VYSLEDOK: ' + ok + ' OK / ' + fail + ' FAIL ==='); process.exit(1); }

const render = z => rozdel(z);
const hasKod = s => /🏷️\s*K[oó]d:/u.test(s);
const badgeOf = html_ => { const m = html_.match(/<span class="zlava-percento"[^>]*>([\s\S]*?)<\/span>/); return m ? m[1].trim() : ''; };
const chipOf = html_ => { const m = html_.match(/<span class="akcia-kod-chip"[^>]*>([\s\S]*?)<\/span>/); return m ? m[1].trim() : ''; };
/* Viditeľný text = bez značiek a bez atribútov. title="..." je tooltip, nie je viditeľný,
   takže sa do počtu duplikátov nezapočítava. */
const viditelnyText = html_ => html_.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

console.log('\n  --- 1. kód kupónu sa vykreslí IBA raz (pôvodná duplicita) ---');
{
  const r = render('kód RINEK15');
  ok_('pre "kód RINEK15" nie je žiadny horný odznak (žiadna duplicita)', r.badge === '', 'badge: "' + r.badge + '"');
  ok_('pre "kód RINEK15" je kód v spodnej pilulke', r.kod === 'RINEK15', 'kod: "' + r.kod + '"');
}
{
  const r = render('Kód: RINEK15');
  ok_('pre "Kód: RINEK15" nie je horný odznak', r.badge === '', 'badge: "' + r.badge + '"');
  ok_('pre "Kód: RINEK15" je kód "RINEK15"', r.kod === 'RINEK15', 'kod: "' + r.kod + '"');
}
{
  const r = render('kod: SPRAVENY');
  ok_('pre "kod: SPRAVENY" je kód "SPRAVENY"', r.kod === 'SPRAVENY', 'kod: "' + r.kod + '"');
  ok_('pre "kod: SPRAVENY" nie je horný odznak', r.badge === '', 'badge: "' + r.badge + '"');
}

console.log('\n  --- 2. pilulka NIKDY neobsahuje slovo "kód" dvakrát ---');
for (const v of ['kód RINEK15', 'Kód: RINEK15', 'kod SPRAVENY', 'KÓD: ZLAVA20', 'kód: LETO2024']) {
  const r = render(v);
  const pilulka = '🏷️ Kód: ' + (r.kod || '');
  const duplicitne = /K[oó]d:\s*(k[oó]d|k[oó]d:)/iu.test(pilulka);
  ok_('"' + v + '" -> "' + pilulka + '" bez zdvoreneho slova kód', !duplicitne, pilulka);
  ok_('"' + v + '" kód nezačína slovom kód', r.kod && !/^k[oó]d\b/iu.test(r.kod), 'kod: "' + r.kod + '"');
}

console.log('\n  --- 3. percentuálna zľava ide do HORNÉHO odznaku ---');
for (const [v, ocak] of [['-15%', '-15%'], ['Až -50%', 'Až -50%'], ['-30%', '-30%']]) {
  const r = render(v);
  ok_('"' + v + '" -> badge "' + r.badge + '"', r.badge === ocak, 'ocakávané: ' + ocak + ', dostal: "' + r.badge + '"');
  ok_('"' + v + '" nemá kódovú pilulku (nie je to kód)', r.kod === '', 'kod: "' + r.kod + '"');
}

console.log('\n  --- 4. peňažná zľava ide do HORNÉHO odznaku ---');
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
  ok_('badge sa nerovná kódu (žiadna duplicita)', r.badge !== r.kod && !r.badge.includes(r.kod), 'badge="' + r.badge + '" kod="' + r.kod + '"');
}
{
  const r = render('Zľava 20 € kód LETO');
  ok_('badge = "Zľava 20 €"', r.badge === 'Zľava 20 €', 'badge: "' + r.badge + '"');
  ok_('kód = "LETO"', r.kod === 'LETO', 'kod: "' + r.kod + '"');
}

console.log('\n  --- 6. voľný text bez hodnoty a bez kódu ostáva v hornom odznaku ---');
for (const v of ['Všetko zadarmo', 'Black Friday']) {
  const r = render(v);
  ok_('"' + v + '" -> badge "' + v + '"', r.badge === v, 'badge: "' + r.badge + '"');
  ok_('"' + v + '" nemá kódovú pilulku', r.kod === '', 'kod: "' + r.kod + '"');
}

console.log('\n  --- 7. prázdne vstupy nesmú vyhodiť chybu ani nič vykresliť ---');
for (const v of ['', null, undefined, '   ']) {
  let r = null, chyba = null;
  try { r = rozdel(v); } catch (e) { chyba = e.message; }
  ok_('vstup ' + JSON.stringify(v) + ' zvládnutý bez chyby', !chyba, chyba || '');
  if (r) ok_('vstup ' + JSON.stringify(v) + ' nič nevypíše', r.badge === '' && r.kod === '', 'badge="' + r.badge + '" kod="' + r.kod + '"');
}

console.log('\n  --- 8. renderKartaAkcie a otvorModalAkcie pouzivaju TU ISTU funkciu ---');
{
  const src = main;
  const pouzitie = (src.match(/rozdelZlavaPreZobrazenie\s*\(/g) || []).length;
  ok_('rozdelZlavaPreZobrazenie je pouzita vo viacerych miestach (definicia + pouzitie)', pouzitie >= 3, 'najdene pouzitia: ' + pouzitie);
  // renderKartaAkcie nesmie pouzivat surovy zlava_text v badge
  const kartaBody = (src.match(/function renderKartaAkcie[\s\S]*?\n        \}/) || [''])[0];
  ok_('renderKartaAkcie NEPOUZIVA surovy zlava_text.slice v odznaku', !/zlava_text\.slice/.test(kartaBody), 'najdene zlava_text.slice');
  const modalBody = (src.match(/function otvorModalAkcie[\s\S]*?\n        \}/) || [''])[0];
  ok_('otvorModalAkcie nevypisuje surovy a.zlava_text do odznaku', !/zlava-percento[^>]*>\$\{esc\(a\.zlava_text\)\}/.test(modalBody), 'najdene surovy zlava_text v odznaku');
}

console.log('\n  --- 9. renderKartaAkcie: karta s kódom ma LEN jednu bublinu ---');
{
  const akcia = { id: 7, eshop: 'Orieshock', nazov_akcie: 'Orieshock akcia', zlava_text: 'kód RINEK15', platna_do: '2999-01-01', je_aktivna: true };
  if (typeof sandbox.renderKartaAkcie === 'function') {
    const htmlKarty = sandbox.renderKartaAkcie(akcia);
    const badge = badgeOf(htmlKarty), chip = chipOf(htmlKarty);
    ok_('karta: žiadny horný odznak', badge === '', 'badge: "' + badge + '"');
    ok_('karta: jediná pilulka "🏷️ Kód: RINEK15"', chip === '🏷️ Kód: RINEK15', 'chip: "' + chip + '"');
    ok_('karta: RINEK15 sa v VIDITELNOM texte vyskytuje PRESNE raz', (viditelnyText(htmlKarty).match(/RINEK15/g) || []).length === 1, 'viditelne vyskyt: ' + (viditelnyText(htmlKarty).match(/RINEK15/g) || []).length);
    ok_('karta: žiadne zdvorené slovo "kód" vo viditeľnom texte', !/K[oó]d:[\s\S]*K[oó]d:\s*RINEK15/i.test(viditelnyText(htmlKarty)), viditelnyText(htmlKarty));
  } else {
    ok_('renderKartaAkcie je dostupna v sandboxe', false, 'typ: ' + typeof sandbox.renderKartaAkcie);
  }
}
{
  const akcia = { id: 8, eshop: 'Mall', nazov_akcie: 'Mall akcia', zlava_text: 'Až -50%', platna_do: '2999-01-01', je_aktivna: true };
  if (typeof sandbox.renderKartaAkcie === 'function') {
    const htmlKarty = sandbox.renderKartaAkcie(akcia);
    ok_('karta s "Až -50%": badge vycentrovaný, žiadny chip', badgeOf(htmlKarty) === 'Až -50%' && chipOf(htmlKarty) === '', 'badge="' + badgeOf(htmlKarty) + '" chip="' + chipOf(htmlKarty) + '"');
  }
}

console.log('\n  === VYSLEDOK: ' + ok + ' OK / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);
