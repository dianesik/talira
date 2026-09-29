/* Kontrakt SVETLÉHO dizajnu hero sekcie - pre VŠETKY svetlé stránky
   (index.html aj archiv.html).

   Čo tu chránime:
     1. koncový stop hero gradientu sa rovná --farba-pozadia (#fef6fa) - žiadny
        odskok do bielej #ffffff
     2. hero-hlavicka je priehľadná (žiadne tmavé podloženie)
     3. gradient je monotónne svetlejúci (žiadny skok späť do tmavej farby)
     4. svetlé hero nesmie obsahovať tmavú "overlay" vrstvu
     5. text na hero má dostatočný kontrast voči svetlému pozadiu
        (tu je TMAVÝ text správny - svetlý text na svetlom by bol chyba)
     6. prechod hero → pozadie stránky je neviditeľný

   Regresia, ktorú toto chráni: archiv.html mal koncový stop #ffffff 100%,
   takže mal rovnaký viditeľný odskok do studenej bielej ako index.html.

   Spustenie: node tests/svetly_dizajn_test.js [cesta/korezen-repozitara]
   Stranky sa vyhľadajú automaticky: každá, ktorá má triedu .hero s gradientom.
   Tmavá overene-eshopy.html má inú triedu (.hero-sekcia), takže sem nepatrí
   a test ju nezachytí.
*/
const fs = require('fs');
const path = require('path');

const root = process.argv[2] || path.resolve(__dirname, '..');

const stranky = fs.readdirSync(root)
  .filter(f => f.endsWith('.html'))
  .map(f => path.join(root, f))
  .filter(f => {
    const h = fs.readFileSync(f, 'utf8');
    return /\.hero\s*\{[^}]*gradient/.test(h);
  });

if (!stranky.length) {
  console.error('CHYBA: nenašla sa žiadna stránka s .hero gradientom v ' + root);
  process.exit(2);
}

let ok = 0, fail = 0;
const vsetkyChyby = [];

/* --- vytaženie CSS premenných a pravidiel --- */
const premenne = html => {
  const p = {};
  for (const m of html.matchAll(/(--[a-zA-Z0-9-]+)\s*:\s*([^;{}]+);/g)) {
    if (!(m[1] in p)) p[m[1]] = m[2].trim();
  }
  return p;
};
const pravidlo = (html, sel) => {
  const m = html.match(new RegExp('(?:^|\\})\\s*' + sel.replace(/\./g, '\\.') + '\\s*\\{([^}]*)\\}', 'm'));
  return m ? m[1] : '';
};
const resolve = (p, c) => {
  const s = String(c).trim();
  const m = s.match(/^var\(\s*(--[a-zA-Z0-9-]+)\s*\)/);
  return m && p[m[1]] ? p[m[1]].trim() : s;
};
const rgb = c => {
  c = String(c).trim();
  let m = c.match(/^#([0-9a-f]{3})$/i);
  if (m) return [0, 1, 2].map(i => parseInt(m[1][i] + m[1][i], 16));
  m = c.match(/^#([0-9a-f]{6})$/i);
  if (m) return [0, 2, 4].map(i => parseInt(m[1].substr(i, 2), 16));
  m = c.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) return [+m[1], +m[2], +m[3]];
  return null;
};
const lum = c => { const v = rgb(c); return v ? (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255 : null; };
const kontrast = (a, b) => {
  const l1 = lum(a), l2 = lum(b);
  if (l1 === null || l2 === null) return null;
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

/* Rozdelí argumenty gradientu na jednotlivé stopy - zvládne aj var(--x),
   ktorý obsahuje zátvorky (naivné delenie na čiarok by ho roztrhalo). */
const stopyGradientu = bg => {
  const otvor = bg.indexOf('(');
  const zatvor = bg.lastIndexOf(')');
  if (otvor < 0 || zatvor < 0) return [];
  const vnutro = bg.slice(otvor + 1, zatvor);
  const casti = [];
  let hlbka = 0, zaciatok = 0;
  for (let i = 0; i < vnutro.length; i++) {
    const z = vnutro[i];
    if (z === '(') hlbka++;
    else if (z === ')') hlbka--;
    else if (z === ',' && hlbka === 0) { casti.push(vnutro.slice(zaciatok, i)); zaciatok = i + 1; }
  }
  casti.push(vnutro.slice(zaciatok));
  return casti
    .map(c => c.trim())
    .filter(c => c && !/^(at|circle|ellipse|closest-corner|farthest-corner|to|from)/i.test(c))
    .map(c => {
      const m = c.match(/^(.*?)\s+(-?[\d.]+)%$/);
      return m ? { farba: m[1].trim(), poz: parseFloat(m[2]) } : null;
    })
    .filter(Boolean);
};

for (const file of stranky) {
  const nazov = path.basename(file);
  console.log('\n' + '='.repeat(70));
  console.log('  ' + nazov);
  console.log('='.repeat(70));

  const html = fs.readFileSync(file, 'utf8');
  const P = premenne(html);
  const ok_ = (n, c, d) => {
    if (c) { ok++; console.log('    OK   ' + n); }
    else { fail++; vsetkyChyby.push(nazov + ': ' + n + (d ? ' -> ' + d : '')); console.log('    FAIL ' + n + (d ? ' -> ' + d : '')); }
  };

  const hero = pravidlo(html, '.hero');
  const bg = (hero.match(/background\s*:\s*([^;]+)/) || ['', ''])[1].trim();
  const stopy = stopyGradientu(bg).map(s => ({ farba: resolve(P, s.farba), poz: s.poz }));
  const pozadie = P['--farba-pozadia'];
  /* Farby z CSS často prichádzajú ako var(--x). lum()/kontrast() si farbu
     parsujú samy, tu ich teda len vyriešime na konkrétnu hodnotu - nie na
     rozparsované RGB pole, inak by sa farba spracovala dvakrát. */
  const RC = c => resolve(P, c);

  console.log('\n  --- 1. koncovy stop gradientu == --farba-pozadia (#fef6fa), nie #ffffff ---');
  ok_('.hero ma background gradient', /gradient/.test(bg), 'najdene: "' + bg + '"');
  ok_('gradient ma aspon 3 farebne stopy', stopy.length >= 3, 'pocet: ' + stopy.length);
  ok_('--farba-pozadia je definovana', !!pozadie, 'hodnota: ' + pozadie);
  {
    const p = stopy[stopy.length - 1];
    ok_('koncovy stop je na 100%', p && p.poz === 100, 'pozicia: ' + (p && p.poz));
    ok_('koncovy stop sa ROVNA --farba-pozadia (' + pozadie + ')', p && rgb(p.farba) && rgb(p.farba).join(',') === rgb(pozadie).join(','), 'koncovy stop: ' + (p && p.farba) + ' vs pozadie: ' + pozadie);
    ok_('koncovy stop NIE JE biela #ffffff (zdroj odskoku)', !(p && rgb(p.farba) && rgb(p.farba).join(',') === '255,255,255'), 'koncovy stop: ' + (p && p.farba));
    const biele = stopy.filter(s => rgb(s.farba) && rgb(s.farba).join(',') === '255,255,255').map(s => s.poz);
    ok_('v hero gradientu nie je ziadny cisto biely stop okrem 100%', biele.every(v => v === 100), 'biele stopy na poziciach: ' + biele.join(', '));
  }

  console.log('\n  --- 2. hero-hlavicka je priehladna (bez tmaveho podlozenia) ---');
  const hlavicka = pravidlo(html, '.hero-hlavicka');
  ok_('.hero-hlavicka ma background: transparent (alebo vobec ziadny)', /background\s*:\s*transparent/i.test(hlavicka) || !/background/.test(hlavicka), 'najdene: ' + (hlavicka.match(/background[^;]*/) || ['ziadne'])[0]);
  ok_('.hero-hlavicka nepoužíva tmavu #111111', !/#111111/i.test(hlavicka), 'najdene #111111');

  console.log('\n  --- 3. gradient je monotonne svetlejuci (bez skoku do tmavej farby) ---');
  {
    const s = stopy.slice().sort((a, b) => a.poz - b.poz);
    let pokles = null;
    for (let i = 1; i < s.length; i++) {
      if (lum(s[i].farba) < lum(s[i - 1].farba) - 0.002) { pokles = { od: s[i - 1], do: s[i] }; break; }
    }
    ok_('jasnost kazdeho stopu neklesa', !pokles, pokles ? 'pokles: ' + pokles.od.farba + ' -> ' + pokles.do.farba : '');
    ok_('gradient zacina sfarbenou (nie svetlou) farbou', lum(s[0].farba) < 0.9, 'prvy stop: ' + s[0].farba);
    ok_('gradient konci svetlou farbou', lum(s[s.length - 1].farba) > 0.9, 'posledny stop: ' + s[s.length - 1].farba);
  }

  console.log('\n  --- 4. svetly hero nema tmavu overlay vrstvu ---');
  {
    const sekcia = (html.match(/<section class="hero"[\s\S]*?<\/section>/) || [''])[0];
    ok_('v hero sekcii nie je inline style s rgba(0,0,0,...) overlay', !/style\s*=\s*"[^"]*rgba\(\s*0\s*,\s*0\s*,\s*0\s*,/i.test(sekcia), 'najdene tmavy overlay');
    ok_('v hero sekcii nie je element s triedou obsahujucou "overlay"', !/class="[^"]*overlay/i.test(sekcia), 'najdena trieda overlay');
    ok_('v CSS nie je pravidlo .hero s tmavym rgba(0,0,0,..) prekryvom', !/\.hero[^{]*\{[^}]*rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0?\.[1-9]/.test(hero), 'najdene tmavy prekryv');
  }

  console.log('\n  --- 5. kontrast nadpisu na hero je dostatočny ---');
  {
    const nadpis = pravidlo(html, '.hero-nadpis');
    const color = (nadpis.match(/color\s*:\s*([^;]+)/) || ['', ''])[1].trim();
    const k = kontrast(RC(color), RC(pozadie));
    ok_('farba nadpisu je zistena', !!color, 'farba: ' + color);
    ok_('nadpis je TMAVY na svetlom hero (správny dizajn)', color !== '' && lum(RC(color)) !== null && lum(RC(color)) < 0.3, 'farba nadpisu: ' + color);
    ok_('kontrast nadpisu voči pozadiu >= 4.5:1 (AA)', k !== null && k >= 4.5, 'kontrast: ' + (k === null ? 'nezistene' : k.toFixed(2) + ':1'));
    const kTag = pravidlo(html, '.hero-ktag');
    const kTagColor = (kTag.match(/color\s*:\s*([^;]+)/) || ['', ''])[1].trim();
    /* hero-ktag ma vlastnu bielu pilulku, tak kontrast pocitame voci nej. */
    const kTagBg = ((kTag.match(/background\s*:\s*([^;]+)/) || ['', ''])[1].trim() || pozadie);
    const kk = kontrast(RC(kTagColor), RC(kTagBg));
    ok_('kontrast hero tagu voci vlastnemu podlozeniu >= 3:1 (velky text AA)', kk !== null && kk >= 3, 'farba: ' + kTagColor + ' na ' + kTagBg + ' -> ' + (kk === null ? 'nezistene' : kk.toFixed(2) + ':1'));
  }

  console.log('\n  --- 6. hero ma plynuly prechod do pozidia (ziadna hrana) ---');
  {
    ok_('.hero ma overflow: hidden (neprezrieva okraje gradientu)', /overflow\s*:\s*hidden/i.test(hero), 'najdene: ' + (hero.match(/overflow[^;]*/) || ['ziadne'])[0]);
    const heroObal = pravidlo(html, '.hero-obal');
    ok_('.hero-obal nie ma vlastne biele pozadie (neprekriva gradient)', !/background\s*:\s*#(fff|ffffff)/i.test(heroObal), 'najdene biele pozadie na .hero-obal');
    const p = stopy[stopy.length - 1];
    ok_('posledny stop a pozadie stranky su vizualne rovnake (ziadny odskok)', p && pozadie && Math.abs(lum(p.farba) - lum(pozadie)) < 0.005, 'rozdiel jasnosti: ' + (p && pozadie ? Math.abs(lum(p.farba) - lum(pozadie)).toFixed(4) : 'nezistene'));
  }
}

console.log('\n' + '='.repeat(70));
console.log('  pokryté stranky: ' + stranky.map(f => path.basename(f)).join(', '));
if (fail) {
  console.log('\n  ZLYHANIA:');
  vsetlyChyby.forEach(c => console.log('    - ' + c));
}
console.log('  === VYSLEDOK: ' + ok + ' OK / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);
