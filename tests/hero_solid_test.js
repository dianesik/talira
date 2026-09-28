/* Regresny test #2: tuhe UI plochy + easing gradient v overene-eshopy.html
   1. .btn-spat: ZIADNA transparentnost (rgba / opacity / backdrop-filter),
      plna tma farba, kontrast >= 4.5:1
   2. .vyhoda-pill: plna #18181b, ziadna transparentnost, text >= 4.5:1
   3. hero gradient == PRESNE zadana 10-stop easing krivka
   4. nav solidne #111111 == prvy stop (ziadny seam), ziadna linka
   5. ziadny rgba ani opacity v hero UI (text aj plochy)
   6. vsetky hero texty >= 4.5:1 pre 4 scenare (desktop 3+4, mobile 5+6 riadkov)
*/
const fs = require('fs');
const html = fs.readFileSync(process.argv[2], 'utf8');
let ok = 0, fail = 0;
const ok_ = (n, c, d) => { if (c) { ok++; console.log('    OK   ' + n); } else { fail++; console.log('    FAIL ' + n + (d ? ' -> ' + d : '')); } };

const BASE = 16;
const hex2rgb = h => { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function gradAt(stops, pct) {
  pct = Math.max(0, Math.min(100, pct));
  if (pct <= stops[0].p) return stops[0].rgb;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1];
    if (pct >= a.p && pct <= b.p) { const t = b.p === a.p ? 0 : (pct - a.p) / (b.p - a.p); return [0, 1, 2].map(k => Math.round(a.rgb[k] + (b.rgb[k] - a.rgb[k]) * t)); }
  }
  return stops[stops.length - 1].rgb;
}
const rule = sel => { const m = html.match(new RegExp(sel.replace('.', '\\.') + ' \\{([\\s\\S]*?)\\}')); return m ? m[1] : ''; };

/* === 1. TUHE SPATNE TLACIDLO === */
console.log('\n  --- 1. .btn-spat musi byt 100% tma ---');
const bs = rule('.btn-spat');
ok_('CSS najdene', !!bs);
const bsBg = (bs.match(/background(?:-color)?:\s*([^;]+);/) || [])[1] || '';
ok_('pozadie je plna hex farba (nie rgba)', /^#[0-9a-fA-F]{3,6}$/.test(bsBg.trim()), 'background: ' + bsBg);
ok_('ziadny rgba v .btn-spat', !/rgba?\(/.test(bs), (bs.match(/rgba?\([^)]*\)/g) || []).join(' '));
ok_('ziadny opacity v .btn-spat', !/opacity\s*:/.test(bs), (bs.match(/opacity\s*:[^;]+/) || [])[0]);
ok_('ziadny backdrop-filter (spôsobuje rozmazanie)', !/backdrop-filter/.test(bs), 'najdene');
const bsColor = (bs.match(/(?<!-)\bcolor:\s*(#[0-9a-fA-F]{3,6})/) || [])[1] || '';
ok_('text je plna farba', /^#[0-9a-fA-F]{3,6}$/.test(bsColor), 'color: ' + bsColor);
ok_('border je plna farba (nie rgba)', !/border[^;]*rgba/.test(bs), (bs.match(/border[^;]*rgba[^;]*/) || [])[0]);
if (bsBg && bsColor) {
  const cr = contrast(hex2rgb(bsColor), hex2rgb(bsBg));
  ok_('kontrast tlacidla >= 4.5:1', cr >= 4.5, cr.toFixed(2) + ':1');
}
/* hover: zakazujeme priehladnost na PLOCE (background/color/border).
   box-shadow s alpha NIE JE priehladna plocha - to je normalny tien. */
const bsh = rule('.btn-spat:hover');
const surfRgba = css => (css.match(/(background|color|border)[a-z-]*:\s*[^;]*rgba?\([^)]*\)/gi) || []);
ok_('hover plocha je tuha (bez rgba v background/color/border)', !!bsh && surfRgba(bsh).length === 0, bsh ? surfRgba(bsh).join(' ') : 'chyba');
ok_('hover nema opacity ani backdrop-filter', !!bsh && !/opacity\s*:/.test(bsh) && !/backdrop-filter/.test(bsh));

/* === 2. TUHE PILLE === */
console.log('\n  --- 2. .vyhoda-pill musi byt 100% tma ===');
const vp = rule('.vyhoda-pill');
ok_('CSS najdene', !!vp);
const vpBg = (vp.match(/background(?:-color)?:\s*([^;]+);/) || [])[1] || '';
ok_('pozadie je plna #18181b', vpBg.trim().toLowerCase() === '#18181b', 'background: ' + vpBg);
ok_('ziadny rgba v .vyhoda-pill', !/rgba?\(/.test(vp), (vp.match(/rgba?\([^)]*\)/g) || []).join(' '));
ok_('ziadny opacity v .vyhoda-pill', !/opacity\s*:/.test(vp));
const vpColor = (vp.match(/(?<!-)\bcolor:\s*(#[0-9a-fA-F]{3,6})/) || [])[1] || '';
ok_('text je plna farba', /^#[0-9a-fA-F]{3,6}$/.test(vpColor), 'color: ' + vpColor);
if (vpBg && vpColor) {
  const cr = contrast(hex2rgb(vpColor), hex2rgb(vpBg));
  ok_('kontrast pillu >= 4.5:1', cr >= 4.5, cr.toFixed(2) + ':1');
}

/* === 3. EASING GRADIENT === */
console.log('\n  --- 3. hero gradient = zadana 10-stop easing krivka ---');
const EXPECTED = ['#111111:0', '#111111:25', '#141416:40', '#1d1d22:52', '#2d2d34:63', '#45454e:73', '#6a6a75:82', '#9b9ba6:89', '#cfcfd6:95', '#f5f5f7:98', '#ffffff:100'];
const hero = rule('.hero-sekcia');
const got = [...hero.matchAll(/(#[0-9a-fA-F]{6})\s+(\d+)%/g)].map(m => m[1].toLowerCase() + ':' + parseInt(m[2]));
ok_('pocet stopov je 11 (10 stopov prechodu + zaciatocny)', got.length === EXPECTED.length, 'ma ' + got.length);
ok_('stopy presne zodpovedaju zadanej krivke', JSON.stringify(got) === JSON.stringify(EXPECTED), 'pocakivane ' + EXPECTED.join(',') + ' | dostal ' + got.join(','));
const stops = got.map(s => { const [h, p] = s.split(':'); return { hex: h, p: +p, rgb: hex2rgb(h) }; });
ok_('prvy stop je #111111 (zhoda s navom)', stops[0] && stops[0].hex === '#111111', stops[0] && stops[0].hex);
ok_('posledny stop je #ffffff @100% (pozadie stranky)', stops[stops.length - 1] && stops[stops.length - 1].hex === '#ffffff' && stops[stops.length - 1].p === 100);
/* gradient musi vyplnovat CELU vysku, nie len spodok -> prvy ramp zacina nizko */
ok_('prechod sa zacne v hornych 30% (nestaci plochy spodok)', stops.findIndex(s => s.hex !== '#111111') <= 2, 'prvy != #111111 na ' + stops.findIndex(s => s.hex !== '#111111') + '%');

/* === 4. NAV === */
console.log('\n  --- 4. nav plne #111111, bez linky ===');
const nav = rule('.hlavicka');
const navBg = (nav.match(/background(?:-color)?:\s*(#[0-9a-fA-F]{6})/) || [])[1] || '';
ok_('nav je plne #111111', navBg.toLowerCase() === '#111111', 'nav: ' + navBg);
ok_('nav farba == prvy stop gradientu', navBg.toLowerCase() === stops[0].hex);
ok_('nav nema border-bottom linku', !/border-bottom/.test(nav), (nav.match(/border-bottom:[^;]+/) || [])[0]);
ok_('nav je sticky top 0', /position:\s*sticky/.test(nav) && /top:\s*0/.test(nav));

/* === 5. ZIADNA TRANSPARENTNOST V HERO UI === */
console.log('\n  --- 5. hero UI bez priehladnosti (text aj plochy) ---');
const heroSelectors = ['.hero-nadpis', '.hero-popis', '.vyhoda-pill', '.stat-cislo', '.stat-label', '.btn-spat'];
let rgbaLeft = [];
for (const s of heroSelectors) {
  const r = rule(s);
  const hits = (r.match(/rgba?\([^)]*\)/g) || []).concat((r.match(/(?<![\w-])opacity\s*:[^;]+/g) || []));
  if (hits.length) rgbaLeft.push(s + ' -> ' + hits.join(' '));
}
ok_('ziadny rgba/opacity v hero textoch a plochach', rgbaLeft.length === 0, rgbaLeft.join(' | '));

/* === 6. KONTRAST === */
console.log('\n  --- 6. kontrast hero textu, 4 scenare ---');
function layout(vpName, lines, padTop, padBottom) {
  const h1fs = vpName === 'mobile' ? 1.5 * BASE : 2.1 * BASE;
  const pillH = Math.round(0.85 * BASE * 1.2) + 14, rows = vpName === 'mobile' ? 2 : 1, gap = vpName === 'mobile' ? 12 : 0;
  const b = []; let y = padTop;
  const add = (n, f, t) => b.push({ n, f, t });
  let a = y; y += h1fs * 1.2; add('h1', a, y); y += 12;
  let c = y; y += 1.05 * BASE * 1.6 * lines; add('popis', c, y); y += 20;
  y += 20; let d = y; y += pillH * rows + gap * (rows - 1); add('pill', d, y);
  y += 28; let e = y; y += 1.8 * BASE + 4 + 0.78 * BASE * 1.2; add('stat-label', e, y);
  return { blocks: b, total: y + padBottom };
}
const TEXTDEF = {
  'h1': [(rule('.hero-nadpis').match(/(?<!-)\bcolor:\s*(#[0-9a-fA-F]{6})/) || [])[1], 3],
  'popis': [(rule('.hero-popis').match(/(?<!-)\bcolor:\s*(#[0-9a-fA-F]{6})/) || [])[1], 4.5],
  'pill': [vpColor, 4.5],
  'stat-label': [(rule('.stat-label').match(/(?<!-)\bcolor:\s*(#[0-9a-fA-F]{6})/) || [])[1], 4.5],
};
for (const [k, v] of Object.entries(TEXTDEF)) ok_(`.${k} ma plnu hex farbu textu`, !!v[0], 'nenasielena');
const padD = (hero.match(/padding:\s*\d+px\s+\d+px\s+(\d+)px/) || [])[1];
const mobBlk = html.match(/@media \(max-width: 768px\) \{([\s\S]*?)\n        \}/);
const padM = mobBlk && (mobBlk[1].match(/\.hero-sekcia \{ padding: \d+px \d+px (\d+)px/) || [])[1];
ok_('desktop padding-bottom aspoň 120px', padD && +padD >= 120, padD ? padD + 'px' : 'nenasielene');
ok_('mobile padding-bottom aspoň 140px', padM && +padM >= 140, padM ? padM + 'px' : 'nenasielene');
for (const [vpName, lines, padTop, dpb, mpb] of [['desktop', 3, 45, +padD, +padD], ['desktop', 4, 45, +padD, +padD], ['mobile', 5, 30, +padM, +padM], ['mobile', 6, 30, +padM, +padM]]) {
  const L = layout(vpName, lines, padTop, vpName === 'desktop' ? dpb : mpb);
  let worst = 99, wn = '';
  for (const b of L.blocks) {
    const [col, min] = TEXTDEF[b.n];
    if (!col) continue;
    for (const pct of [b.f / L.total * 100, b.t / L.total * 100]) {
      const cr = contrast(hex2rgb(col), gradAt(stops, pct));
      if (cr < worst) { worst = cr; wn = b.n; }
    }
  }
  ok_(`kontrast ${vpName} / ${lines} riadkov >= 4.5:1`, worst >= 4.5, worst.toFixed(2) + ':1 na ' + wn);
}
console.log('\n  === VYSLEDOK: ' + ok + ' OK / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);
