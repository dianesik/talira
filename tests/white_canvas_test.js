/* Regresny test #3: cisto biely canvas + borderless prechod hero -> vyhladavanie
   1. --farba-pozadia a body pozadie su plne #ffffff (nie #fef6fa)
   2. hero gradient konci presne na #ffffff 100% a ma stop #f5f5f7 na 98%
   3. .hero-sekcia NEMA border-bottom (prechod do bieleho filteru je bez linky)
   4. vyhladavaci obal (.filter-panel / .filter-obal / .search-box)
      NEMA border-top a filter-panel je plne biely
   5. nav je stale #111111 == prvy stop gradientu
   6. kontrast hero textu stale >= 4.5:1 vo vsetkych 4 scenaroch
   7. v subore nezostalo pouzitie starej ruzovej #fef6fa
*/
const fs = require('fs');
const html = fs.readFileSync(process.argv[2], 'utf8');
let ok = 0, fail = 0;
const ok_ = (n, c, d) => { if (c) { ok++; console.log('    OK   ' + n); } else { fail++; console.log('    FAIL ' + n + (d ? ' -> ' + d : '')); } };

const BASE = 16;
const hex2rgb = h => { h = h.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/* POZOR: .replace('.', ...) sa NESMI zavolat dva krat - druhy raz by
   znova uchytil bodku v uz escape-nutej sekvencii "\." a regex by znicil. */
const esc = sel => sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rule = sel => { const m = html.match(new RegExp(esc(sel) + ' \\{([\\s\\S]*?)\\}')); return m ? m[1] : ''; };
function gradAt(stops, pct) {
  pct = Math.max(0, Math.min(100, pct));
  if (pct <= stops[0].p) return stops[0].rgb;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1];
    if (pct >= a.p && pct <= b.p) { const t = b.p === a.p ? 0 : (pct - a.p) / (b.p - a.p); return [0, 1, 2].map(k => Math.round(a.rgb[k] + (b.rgb[k] - a.rgb[k]) * t)); }
  }
  return stops[stops.length - 1].rgb;
}

console.log('\n  --- 1. biely canvas ---');
const pageBg = ((html.match(/--farba-pozadia:\s*(#[0-9a-fA-F]{6})/) || [])[1] || '').toLowerCase();
ok_('--farba-pozadia je plne #ffffff', pageBg === '#ffffff', 'najdene: ' + (pageBg || 'nic'));
const body = rule('body');
ok_('body pouziva --farba-pozadia', /background-color:\s*var\(--farba-pozadia\)/.test(body), (body.match(/background-color:[^;]+/) || [])[0]);
ok_('body nema vlastnu ružovu nadstavu', !/background(-color)?:\s*#fe/i.test(body));
ok_('ziadna ina definicia tela s inou farbou', (html.match(/body\s*\{[\s\S]*?\}/g) || []).length === 1, 'najdene ' + (html.match(/body\s*\{[\s\S]*?\}/g) || []).length + 'x');

console.log('\n  --- 2. hero gradient konci na bielom ---');
const hero = rule('.hero-sekcia');
const stops = [...hero.matchAll(/(#[0-9a-fA-F]{6})\s+(\d+)%/g)].map(m => ({ hex: m[1].toLowerCase(), p: parseInt(m[2]), rgb: hex2rgb(m[1]) }));
ok_('ma 11 stopov', stops.length === 11, 'ma ' + stops.length);
const last = stops[stops.length - 1];
ok_('posledny stop je #ffffff', last && last.hex === '#ffffff', last && last.hex);
ok_('posledny stop je na 100%', last && last.p === 100, last && String(last.p));
const at98 = stops.find(s => s.p === 98);
ok_('stop na 98% je #f5f5f7', at98 && at98.hex === '#f5f5f7', at98 ? at98.hex : 'chýba');
ok_('prvy stop je stale #111111', stops[0] && stops[0].hex === '#111111', stops[0] && stops[0].hex);
ok_('gradient je monotonny', stops.every((s, i) => i === 0 || lum(s.rgb) >= lum(stops[i - 1].rgb) - 1e-9));

console.log('\n  --- 3. prechod hero -> vyhladavanie bez linky ---');
ok_('.hero-sekcia nema border-bottom', !/border-bottom/.test(hero), (hero.match(/border-bottom:[^;]+/) || [])[0]);
ok_('.hero-sekcia nema border-top', !/border-top/.test(hero), (hero.match(/border-top:[^;]+/) || [])[0]);
ok_('.hero-sekcia nema box-shadow', !/box-shadow/.test(hero), (hero.match(/box-shadow:[^;]+/) || [])[0]);

console.log('\n  --- 4. vyhladavaci obal bez linky hore ---');
const fp = rule('.filter-panel');
ok_('.filter-panel nema border-top', !/border-top/.test(fp), (fp.match(/border-top:[^;]+/) || [])[0]);
ok_('.filter-panel nema border hore v hrubej linky', !/border-top:\s*(?!none)/i.test(fp));
const fb = rule('.filter-obal');
ok_('.filter-obal nema border-top', !/border-top/.test(fb), (fb.match(/border-top:[^;]+/) || [])[0]);
const sb = rule('.search-box');
ok_('.search-box nema border-top', !/border-top/.test(sb), (sb.match(/border-top:[^;]+/) || [])[0]);
const fpBg = ((fp.match(/background(?:-color)?:\s*([^;]+);/) || [])[1] || '').trim().toLowerCase();
ok_('.filter-panel je plne biely (#fff)', fpBg === '#fff' || fpBg === '#ffffff', 'najdene: ' + (fpBg || 'nic'));
/* suvisiace: hladka spojita farba medzi koncom hero a zaciatkom filtra */
ok_('koniec gradientu a filter su rovnake farby', !!last && last.hex === '#ffffff' && (fpBg === '#fff' || fpBg === '#ffffff'), last ? last.hex : 'ziadne stopy');

console.log('\n  --- 5. nav bez zmeny ---');
const nav = rule('.hlavicka');
const navBg = ((nav.match(/background(?:-color)?:\s*(#[0-9a-fA-F]{6})/) || [])[1] || '').toLowerCase();
ok_('nav stale plne #111111', navBg === '#111111', 'nav: ' + (navBg || 'nic'));
ok_('nav == prvy stop gradientu', navBg && stops[0] && navBg === stops[0].hex);
ok_('nav nema border-bottom', !/border-bottom/.test(nav));

console.log('\n  --- 6. kontrast hero textu (gradient je teraz na konci jasnejší) ---');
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
const col = (sel, prop) => { const m = rule(sel).match(new RegExp('(?<!-)\\b' + prop + ':\\s*(#[0-9a-fA-F]{6})')); return m ? m[1].toLowerCase() : null; };
const TEXTDEF = {
  'h1': [col('.hero-nadpis', 'color'), 3],
  'popis': [col('.hero-popis', 'color'), 4.5],
  'pill': [col('.vyhoda-pill', 'color'), 4.5],
  'stat-label': [col('.stat-label', 'color'), 4.5],
};
for (const [k, v] of Object.entries(TEXTDEF)) ok_(`.${k} ma farbu textu`, !!v[0], v[0] || 'nenasielena');
const padD = (hero.match(/padding:\s*\d+px\s+\d+px\s+(\d+)px/) || [])[1];
const mobBlk = html.match(/@media \(max-width: 768px\) \{([\s\S]*?)\n        \}/);
const padM = mobBlk && (mobBlk[1].match(/\.hero-sekcia \{ padding: \d+px \d+px (\d+)px/) || [])[1];
for (const [vpName, lines, padTop, pb] of [['desktop', 3, 45, +padD], ['desktop', 4, 45, +padD], ['mobile', 5, 30, +padM], ['mobile', 6, 30, +padM]]) {
  const L = layout(vpName, lines, padTop, pb);
  let worst = 99, wn = '';
  for (const b of L.blocks) {
    const [c, min] = TEXTDEF[b.n];
    if (!c) continue;
    for (const pct of [b.f / L.total * 100, b.t / L.total * 100]) {
      const cr = contrast(hex2rgb(c), gradAt(stops, pct));
      if (cr < worst) { worst = cr; wn = b.n; }
    }
  }
  ok_(`kontrast ${vpName} / ${lines} riadkov >= 4.5:1`, worst >= 4.5, worst.toFixed(2) + ':1 na ' + wn);
}

console.log('\n  --- 7. stara ruzova #fef6fa je precista ---');
const fef = [...html.matchAll(/#fef6fa/gi)].map(m => html.slice(0, m.index).split('\n').length);
ok_('ziadne pouzitie #fef6fa v subore', fef.length === 0, 'najdene na riadkoch: ' + fef.join(', '));

console.log('\n  === VYSLEDOK: ' + ok + ' OK / ' + fail + ' FAIL ===');
process.exit(fail === 0 ? 0 : 1);
