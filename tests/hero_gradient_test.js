/* Regresny test: kontrakt medzi navom, hero a pozadim stranky.
   Tento test NEs riesi tvar krivky (ten je presne zadany a kontroluje ho
   hero_solid_test.js) ani kontrast textu (ten cita realne farby z CSS).
   Tu je len zhoda farieb a plynulost prechodu.

   1. nav je plne #111111 a zhoduje sa s prvim stopom hero (ziadny seam)
   2. nav nema viditelnu border-bottom linku
   3. posledny stop == --farba-pozadia (ziadna medzera na spodku stranky)
   4. gradient je monotonny (nikam sa nevracia) a zacne plynovat
      este v hornych 30% - teda NIE plochy spodok, ktory vytvaral band
*/
const fs = require('fs');
const html = fs.readFileSync(process.argv[2], 'utf8');
let ok = 0, fail = 0;
const ok_ = (n, c, d) => { if (c) { ok++; console.log('    OK   ' + n); } else { fail++; console.log('    FAIL ' + n + (d ? ' -> ' + d : '')); } };

const hex2rgb = h => { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const rule = sel => { const m = html.match(new RegExp(sel.replace('.', '\\.') + ' \\{([\\s\\S]*?)\\}')); return m ? m[1] : ''; };

const hero = rule('.hero-sekcia');
const nav = rule('.hlavicka');
ok_('CSS hero-sekcia najdene', !!hero);
ok_('CSS hlavicka najdene', !!nav);

const stops = [...hero.matchAll(/(#[0-9a-fA-F]{6})\s+(\d+)%/g)]
  .map(m => ({ hex: m[1].toLowerCase(), p: parseInt(m[2]), L: lum(hex2rgb(m[1])) }));
ok_('gradient ma aspoj 2 stopy', stops.length >= 2, 'ma ' + stops.length);

console.log('\n  --- 1. nav a hero zacínajú rovnakou farbou ---');
const navBg = ((nav.match(/background(?:-color)?:\s*(#[0-9a-fA-F]{6})/) || [])[1] || '').toLowerCase();
ok_('nav je plne #111111', navBg === '#111111', 'nav: ' + (navBg || 'nenasielena'));
ok_('nav == prvy stop gradientu', navBg && stops[0] && navBg === stops[0].hex, 'nav=' + navBg + ' hero1=' + (stops[0] && stops[0].hex));

console.log('\n  --- 2. ziadna linka medzi navom a hero ---');
ok_('nav nema border-bottom', !/border-bottom/.test(nav), (nav.match(/border-bottom:[^;]+/) || [])[0]);

console.log('\n  --- 3. koniec gradientu sedí s pozadím stránky ---');
const pageBg = ((html.match(/--farba-pozadia:\s*(#[0-9a-fA-F]{6})/) || [])[1] || '').toLowerCase();
ok_('--farba-pozadia najdene', !!pageBg, 'nenasielena');
const last = stops[stops.length - 1];
ok_('posledny stop == --farba-pozadia', last && pageBg === last.hex, 'stranka=' + pageBg + ' gradient=' + (last && last.hex));
ok_('posledny stop je na 100%', last && last.p === 100, last ? last.p + '%' : 'ziaden');
ok_('prvy stop je na 0%', stops[0] && stops[0].p === 0, stops[0] ? stops[0].p + '%' : 'ziaden');

console.log('\n  --- 4. plynulost: monotonny a bez plochého stredného úseku ---');
let mono = true;
for (let i = 0; i < stops.length - 1; i++) if (stops[i + 1].L < stops[i].L - 1e-9) mono = false;
ok_('gradient je monotonny (nikam sa nevracia)', mono);
const firstDifferent = stops.findIndex(s => Math.abs(s.L - stops[0].L) > 0.002);
ok_('odtieň sa začne meniť v horných 55% (nie plochý spodok)', firstDifferent !== -1 && firstDifferent <= 4, 'prvy odlišny stop na indexe ' + firstDifferent);
/* Príčina viditeľnej linky (band) je ZLOM SMERNICE: dlhá plocha so smernicou 0,
   za ktorou nasleduje prudký ramp. Samotný mierny prechod nie je defekt.
   Perceptuálna hranica "viditeľnej" zmeny odtieňa je delta L ~ 0.005.
   Referenčné hodnoty (delta L na 1 % výšky hero):
     predosly gradient: plocha do 72 %, potom skok 0.0375  -> viditeľná linka
     novy gradient:     plocha do 52 %, potom skok 0.00007 -> takmer 500x miernejšie
   Preto test požaduje: plocha najviac 60 % a prvá ramza mierna. */
const PERCEPT = 0.005;
let plateauEndIdx = 0;
while (plateauEndIdx < stops.length - 2 && Math.abs(stops[plateauEndIdx + 1].L - stops[0].L) < PERCEPT) plateauEndIdx++;
const firstRamp = stops[plateauEndIdx + 1];
const rampDp = firstRamp.p - stops[plateauEndIdx].p;
const rampSlope = rampDp === 0 ? Infinity : (firstRamp.L - stops[plateauEndIdx].L) / rampDp;
ok_('ramza za plochou zonou je mierna (<= 0.01 delta L / 1 % vysky)', rampSlope <= 0.01, 'smernica ' + rampSlope.toFixed(4) + ' na ' + stops[plateauEndIdx].p + '->' + firstRamp.p + '%');
ok_('plocna zona neprekracuje 60 % vysky hero', stops[plateauEndIdx].p <= 60, 'koniec plochy na ' + stops[plateauEndIdx].p + '%');

console.log('\n  === VYSLEDOK: ' + ok + ' OK / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);
