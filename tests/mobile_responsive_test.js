/* Mobilna responzivita a touch UX pre index.html - staticky regresny test
   Kazdy test ma popisat SPATANIE (vizuálne/CSS zjav), nie implementation detail.

   1. breakpointy: 768 / 640 / 600 / 480 v spodnom poradi
   2. hlavicka: logo max-height 45px, nav-pilulka kompaktna
   3. hero: padding, H1 1.65-1.8rem, search 100% + min-height 48px, font-size 16px (iOS zoom)
   4. kategorie: horizontalny swipe (nowrap, flex-start, overflow-x auto, skryty scrollbar)
   5. gridy: eshop akcie 1 stlpec, produkty 2 stlpce gap 12px
   6. bottom sheet: backdrop align-items flex-end, okno border-radius hore, slideUp
   7. krizik 44x44px minimalny dotyk
   8. dotyk: touch-action, -webkit-tap-highlight-color
   9. integrita: viewport meta, overflow-x bez rozbitia sticky
   10. neregresie: sticky pozicie, existujuce triedy
  11. obrazky produktov: fixna vyska 165px, biele pozadie, contain+center,
      a namiesto mrtveho via.placeholder.com inline SVG fallback + onerror
*/
const fs = require('fs');

const FILE = process.argv[2];
if (!FILE) { console.error('Pouzitie: node mobile_responsive_test.js <index.html>'); process.exit(2); }
const html = fs.readFileSync(FILE, 'utf8');
const css = (html.match(/<style>([\s\S]*?)<\/style>/) || [, ''])[1];

let ok = 0, fail = 0;
const ok_ = (n, c, d) => {
  if (c) { ok++; console.log('    OK   ' + n); }
  else { fail++; console.log('    FAIL ' + n + (d ? '  -> ' + d : '')); }
};

// Vyhladanie bloku @media s danym max-width a vsetkych jeho deklaracii
function mediaBlock(width) {
  const re = new RegExp('@media\\s*\\(max-width:\\s*' + width + 'px\\)\\s*\\{');
  const i = css.search(re);
  if (i < 0) return '';
  let depth = 0, j = css.indexOf('{', i);
  const start = j;
  for (; j < css.length; j++) {
    if (css[j] === '{') depth++;
    else if (css[j] === '}') { depth--; if (depth === 0) return css.slice(start + 1, j); }
  }
  return '';
}

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Selektor moze byt predchadzany: zaciatkom CSS, '}' (predchadzajuce pravidlo),
// ',' (selectorova zoznamova skupina), ';' (za inline predchadzajucim pravidlom)
// alebo '*/' (koniec CSS komentaru). Bez '*/' by sa pravidla za komentarom
// nenašli a test by ticho vracal null -> false FAIL.
const PRE = '(?:^|[},;*/])';

// Vsetky tela blokov pre dany selektor v danom scope.
// POZOR na '}': telo sa musi končit LOOKAHEAD-om (?=\}), nie '}':
//   inak by regex zjedol aj uzatvaraciu krátku vetvu a NASLEDUJUCE
//   pravidlo by uz nenaslo svoj PRE delimiter (a ticho by sa vynechalo).
// (?<![\w-]) navyše vyluci zhodu v longer slove (napr. "sub-kategoria" vs ".kategoria").
function blocks(selector, block) {
  const scope = block === undefined ? css : block;
  const re = new RegExp('(?<![\\w-])' + esc(selector) + '\\s*(?:,[^{]*?)?\\{([^}]*)(?=\\})', 'g');
  const out = [];
  let m;
  while ((m = re.exec(scope)) !== null) out.push(m[1]);
  return out;
}

// Deklaracia vramci selectora, napr. decl('.hlavne-logo', 'height').
// Bez block: vrati prvu hodnotu deklaracie v lubovolnom pravidle pre selektor
// (bud base, alebo override) - pouziva sa na regresne kontroly "nieco zostalo".
// CSS komentare sa pred parsovanim odstrania - inak by deklaracia po komentari
// v bloku nebola nalezena.
function decl(selector, prop, block) {
  const p = new RegExp('(?:^|;)\\s*' + esc(prop) + '\\s*:\\s*([^;]+)');
  for (const raw of blocks(selector, block)) {
    const body = raw.replace(/\/\*[\s\S]*?\*\//g, ' ');
    const pm = body.match(p);
    if (pm) return pm[1].trim();
  }
  return null;
}

const B768 = mediaBlock(768);
const B640 = mediaBlock(640);
const B600 = mediaBlock(600);
const B480 = mediaBlock(480);

console.log('\n  === index.html - mobilna responzivita (staticky) ===');

console.log('\n  -- 1. breakpointy --');
ok_('media query 768px existuje', B768.length > 0);
ok_('media query 640px existuje', B640.length > 0);
ok_('media query 600px existuje', B600.length > 0);
ok_('media query 480px existuje', B480.length > 0);
{
  const pos = [768, 640, 600, 480].map(w => css.search(new RegExp('@media\\s*\\(max-width:\\s*' + w + 'px\\)')));
  const sorted = pos.every((v, i) => v > 0 && (i === 0 || v > pos[i - 1]));
  ok_('breakpointy su v spodnom poradi (mensi nesie posledne slovo)', sorted,
      'poradie: ' + pos.join(', '));
}

console.log('\n  -- 2. hlavicka (logo + nav pilulka) --');
{
  /* Zmena požiadavky: logo na mobile je teraz 60-65px (pôvodne 45px),
     aby lepšie vyniklo v záhlaví. Test bol prehodený na nový kontrakt. */
  const logoMob = decl('.hlavne-logo', 'max-height', B768) || decl('.hlavne-logo', 'height', B768) || '';
  const logoPx = parseInt(logoMob, 10);
  ok_('logo 60-65px na mobile', Number.isFinite(logoPx) && logoPx >= 60 && logoPx <= 65, 'najdene: ' + logoMob);
  const logoDesk = decl('.hlavne-logo', 'height') || decl('.hlavne-logo', 'max-height') || '';
  const logoDeskPx = parseInt(logoDesk, 10);
  ok_('logo na desktope 105-120px (zvacsenie oproti povodnim 82px)', Number.isFinite(logoDeskPx) && logoDeskPx >= 105 && logoDeskPx <= 120, 'najdene: ' + logoDesk);
}
ok_('nav-pilulka kompaktnejsia (padding) vsetky 4 strany', /\d+px\s+\d+px/.test(decl('.nav-pilulka', 'padding', B768) || ''),
      'najdene: ' + decl('.nav-pilulka', 'padding', B768));

console.log('\n  -- 3. hero (padding, H1, search) --');
{
  const p = decl('.hero-obal', 'padding', B768) || '';
  ok_('hero padding 40px 16px 20px 16px (zadanie)', p === '40px 16px 20px 16px', 'najdene: ' + p);
  const f = decl('.hero-nadpis', 'font-size', B768) || '';
  const rem = parseFloat(f);
  ok_('H1 1.65-1.8rem na mobile', /rem$/.test(f) && rem >= 1.65 && rem <= 1.8, 'najdene: ' + f);
  const lh = decl('.hero-nadpis', 'line-height', B768);
  ok_('H1 ma primerany line-height', !!lh && parseFloat(lh) <= 1.3, 'najdene: ' + lh);
  const w = decl('.hero-search', 'width', B768);
  ok_('search sirka 100%', w === '100%', 'najdene: ' + w);
  ok_('search max-width 100% (inak by prekazil v zaklade nastavenych 560px)',
      decl('.hero-search', 'max-width', B768) === '100%', 'najdene: ' + decl('.hero-search', 'max-width', B768));
  const mh = decl('.hero-search', 'min-height', B768);
  ok_('search min-height >= 48px (palec)', mh && parseInt(mh) >= 48, 'najdene: ' + mh);
  const inpFs = decl('.hero-search input', 'font-size', B768);
  ok_('search input font-size 16px (iOS Safari nezvysuje stranku pri focuse)',
      inpFs === '16px', 'najdene: ' + inpFs);
}

console.log('\n  -- 4. kategorie: horizontalny swipe --');
for (const [sel, label] of [['.kategorie', 'kategorie'], ['.sub-kategorie', 'sub-kategorie']]) {
  ok_(label + ' => flex', decl(sel, 'display', B768) === 'flex', 'najdene: ' + decl(sel, 'display', B768));
  ok_(label + ' => nowrap (jeden vodorovny rad)', decl(sel, 'flex-wrap', B768) === 'nowrap', 'najdene: ' + decl(sel, 'flex-wrap', B768));
  ok_(label + ' => overflow-x auto (swipe)', decl(sel, 'overflow-x', B768) === 'auto', 'najdene: ' + decl(sel, 'overflow-x', B768));
  ok_(label + ' => justify-content flex-start (inak je obsah nedostupny)', decl(sel, 'justify-content', B768) === 'flex-start', 'najdene: ' + decl(sel, 'justify-content', B768));
  ok_(label + ' => scrollbar-width none (skryty scrollbar)', decl(sel, 'scrollbar-width', B768) === 'none', 'najdene: ' + decl(sel, 'scrollbar-width', B768));
  ok_(label + ' => webkit-overflow-scrolling touch', decl(sel, '-webkit-overflow-scrolling', B768) === 'touch', 'najdene: ' + decl(sel, '-webkit-overflow-scrolling', B768));
}
ok_('::-webkit-scrollbar display:none (skryty scrollbar v swipe rade)',
      /\.kategorie::?-webkit-scrollbar[^{]*\{[^}]*display:\s*none/.test(css));
ok_('.btn-kategoria flex:0 0 auto (pilka sa v swipe rade neskrci)',
      /^0\s+0\s+auto$/.test(decl('.btn-kategoria', 'flex', B768) || ''), 'najdene: ' + decl('.btn-kategoria', 'flex', B768));
ok_('.btn-kategoria dotykove pad 8px 16px v breakpointe 768',
      decl('.btn-kategoria', 'padding', B768) === '8px 16px', 'najdene: ' + decl('.btn-kategoria', 'padding', B768));

console.log('\n  -- 5. gridy --');
{
  const a = decl('#zoznam-akcii-eshopov', 'grid-template-columns', B600);
  ok_('e-shop akcie 1 stlpec na mobile', a === '1fr', 'najdene: ' + a);
  const z = decl('#zoznam-zliav', 'grid-template-columns', B600);
  ok_('produktove zlavy 2 stlpce', z === 'repeat(2, 1fr)', 'najdene: ' + z);
  ok_('produkty gap 12px', decl('#zoznam-zliav', 'gap', B600) === '12px', 'najdene: ' + decl('#zoznam-zliav', 'gap', B600));
  const gA = decl('#zoznam-akcii-eshopov', 'gap', B600);
  ok_('e-shop akcie gap zmenseny (<=16px, kompaktnejsie na 1 stlpec)', !!gA && parseInt(gA) <= 16, 'najdene: ' + gA);
}
ok_('obrazky v kartach object-fit contain (prehladne pomeru stran)', /\.karta-obrazok[^}]*object-fit:\s*contain/.test(css));

console.log('\n  -- 11. obrazky produktov (jednotny rozmer + fallback) --');
{
  /* SPATANIE: vsetky obrazky produktov vyzera rovnako - rovnaky biely
     obdlznik pod nadpisom, ziadne miniatury ani orezane kusy. */
  const h = decl('.karta-media', 'height');
  const hn = h === null ? NaN : parseFloat(h);
  ok_('.karta-media ma fixnu vysku 160-170px', hn >= 160 && hn <= 170, 'najdene: ' + h);
  ok_('.karta-media biele pozadie', /^#(fff|ffffff)$/i.test(decl('.karta-media', 'background-color') || ''),
      'najdene: ' + decl('.karta-media', 'background-color'));
  ok_('.karta-media vycentruje obsah zvisle aj vodorovne',
      decl('.karta-media', 'align-items') === 'center' && decl('.karta-media', 'justify-content') === 'center',
      'align-items: ' + decl('.karta-media', 'align-items') + ', justify-content: ' + decl('.karta-media', 'justify-content'));
  ok_('.karta-media orezava pretecenie (overflow hidden)', decl('.karta-media', 'overflow') === 'hidden',
      'najdene: ' + decl('.karta-media', 'overflow'));
  ok_('.karta-media padding 8px', (decl('.karta-media', 'padding') || '').replace(/\s+/g, '') === '8px',
      'najdene: ' + decl('.karta-media', 'padding'));
  ok_('.karta-obrazok object-position center (nie bottom)', decl('.karta-obrazok', 'object-position') === 'center',
      'najdene: ' + decl('.karta-obrazok', 'object-position'));
}
{
  /* SPATANIE: ked obrazok chybi alebo sa nedownloaduje, karta namiesto
     prasknutej ikony a prazdneho miesta ukaze decentny placeholder. */
  ok_('zdieľany inline SVG fallback (data URI, bez externych sluzieb)',
      /OBRAZOK_FALLBACK\s*=\s*'data:image\/svg\+xml/.test(html));
  ok_('karta obrazka pouziva fallback helper', /\$\{htmlObrazkaProduktu\(z\)\}/.test(html));
  ok_('obrazok karty ma onerror (rozbite URL nespadne do prazdna)',
      /class="karta-obrazok"[\s\S]{0,160}?onerror=/.test(html));
  /* Cielene na src= aby to nesplodlo popis v komentari ohistorii. */
  ok_('ziadny mrtvy externy placeholder v src (via.placeholder.com)',
      !/\bsrc\s*=\s*["'`][^"'`]*via\.placeholder/.test(html));
}

console.log('\n  -- 6. bottom sheet (max-width 640px) --');
ok_('backdrop align-items flex-end (modal vysunuty zo spodku, nie vycentrovaný)',
      decl('.modal-pozadie', 'align-items', B640) === 'flex-end', 'najdene: ' + decl('.modal-pozadie', 'align-items', B640));
ok_('backdrop padding 0 (sheet cez celu sirku)', decl('.modal-pozadie', 'padding', B640) === '0', 'najdene: ' + decl('.modal-pozadie', 'padding', B640));
{
  const w = decl('.modal-okno', 'width', B640) || decl('.modal-okno', 'max-width', B640);
  ok_('okno 100% sirky', (decl('.modal-okno', 'width', B640) === '100%') || (decl('.modal-okno', 'max-width', B640) === '100%'), 'najdene: ' + w);
  const br = decl('.modal-okno', 'border-radius', B640) || '';
  ok_('okno zaoblenie hore dole (0 0)', /^20px\s+20px\s+0\s+0$/.test(br), 'najdene: ' + br);
  const mh = decl('.modal-okno', 'max-height', B640);
  ok_('okno max-height 85vh', mh === '85vh', 'najdene: ' + mh);
  const an = decl('.modal-okno', 'animation', B640) || '';
  ok_('okno animacia slideUp', /slideUp/.test(an), 'najdene: ' + an);
}
ok_('@keyframes slideUp je definovany', /@keyframes\s+slideUp/.test(css));
ok_('drag handle signalizuje sheet (.modal-okno::before)', /\.modal-okno::before/.test(css));
ok_('prefers-reduced-motion vypina animaciu (pristupnost)',
      /@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(css));

console.log('\n  -- 7. zatvaraci krizik (dotyk 44x44px) --');
{
  const w = decl('.modal-zatvorit', 'width', B640);
  const h = decl('.modal-zatvorit', 'height', B640);
  ok_('krizik sirka >= 44px', w && parseInt(w) >= 44, 'najdene: ' + w);
  ok_('krizik vyska >= 44px', h && parseInt(h) >= 44, 'najdene: ' + h);
  const r = decl('.modal-zatvorit', 'right', B640);
  const t = decl('.modal-zatvorit', 'top', B640);
  ok_('krizik v pravom hornom rohu', !!r && !!t, 'right=' + r + ' top=' + t);
}

console.log('\n  -- 8. dotykove optimalizacie --');
ok_('touch-action: manipulation (odstrani 300ms double-tap delay)', /touch-action:\s*manipulation/.test(css));
ok_('-webkit-tap-highlight-color: transparent (ziadny sivy flash na Androide)', /-webkit-tap-highlight-color:\s*transparent/.test(css));

console.log('\n  -- 9. technicka integrita --');
{
  const vp = html.match(/<meta\s+name="viewport"\s+content="([^"]+)"/i);
  ok_('viewport meta existuje', !!vp);
  if (vp) {
    ok_('viewport width=device-width', /width=device-width/.test(vp[1]), 'najdene: ' + vp[1]);
    ok_('viewport initial-scale=1', /initial-scale\s*=\s*1/.test(vp[1]), 'najdene: ' + vp[1]);
    ok_('viewport nema maximum-scale (pristupnost: nezakazujem zoom)', !/maximum-scale|user-scalable/.test(vp[1]), 'najdene: ' + vp[1]);
  }
}
{
  // Hladame vo VSETKYch html blokoch, nie len v prvom (súbory casto
  // rozdeluju zaklad a responzivnu sekciu do viacerych pravidiel).
  // Hladame vo VSETKYch html blokoch, nie len v prvom (súbory casto
  // rozdeluju zaklad a responzivnu sekciu do viacerych pravidiel).
  // Lookbehind (?<![\w.-]) vyluci zhodu v longer slove (napr. "subhtml").
  const htmlBodies = [...css.matchAll(/(?<![\w.-])html\s*\{([^}]*)\}/g)].map(m => m[1]).join('\n');
  ok_('html ma overflow-x ochranu proti vodorovnemu pretekaniu', /overflow-x/.test(htmlBodies), 'najdene: ' + (htmlBodies || 'ziadny html blok').trim());
  ok_('pouziva clip (nezrusi position:sticky na kategoriach) s hidden ako fallback',
      /overflow-x:\s*clip/.test(htmlBodies) && /overflow-x:\s*hidden/.test(htmlBodies),
      'hidden=' + /overflow-x:\s*hidden/.test(htmlBodies) + ' clip=' + /overflow-x:\s*clip/.test(htmlBodies));
  ok_('html si drzi scroll-behavior: smooth (kotvy)', /scroll-behavior:\s*smooth/.test(htmlBodies), 'najdene v html: ' + /scroll-behavior:\s*smooth/.test(htmlBodies));
  ok_('body NEMA overflow-x: hidden (zrusilo by sticky katalogov)', !/\bbody\s*\{[^}]*overflow-x:\s*hidden/.test(css));
}

console.log('\n  -- 10. neregresie --');
ok_('.kategorie si drzi position: sticky (neprepisane na static)', decl('.kategorie', 'position') === 'sticky', 'najdene: ' + decl('.kategorie', 'position'));
ok_('.sub-kategorie si drzi position: sticky', decl('.sub-kategorie', 'position') === 'sticky', 'najdene: ' + decl('.sub-kategorie', 'position'));
ok_('desktopovy .kategorie top je 44px', decl('.kategorie', 'top') === '44px', 'najdene: ' + decl('.kategorie', 'top'));
ok_('desktopovy .sub-kategorie top je 96px', decl('.sub-kategorie', 'top') === '96px', 'najdene: ' + decl('.sub-kategorie', 'top'));
ok_('sticky top pre .kategorie je v breakpointe 768 nastaveny', decl('.kategorie', 'top', B768) !== null, 'najdene: ' + decl('.kategorie', 'top', B768));
ok_('sticky top pre .sub-kategorie je v breakpointe 768 nastaveny', decl('.sub-kategorie', 'top', B768) !== null, 'najdene: ' + decl('.sub-kategorie', 'top', B768));
ok_('desktopove gridy zostali (minmax 290px pre eshop akcie)', /minmax\(290px,\s*1fr\)/.test(css));
ok_('desktopove gridy zostali (minmax 250px pre produkty)', /minmax\(250px,\s*1fr\)/.test(css));
ok_('.hero radial-gradient zostal nedotknuty', /radial-gradient\(120% 85% at 50% -10%/.test(css));
ok_('body.modal-otvoreny stale blokuje scroll', /body\.modal-otvoreny\s*\{\s*overflow:\s*hidden/.test(css));
ok_('.karta-obrazok filter v breakpointe 768 stale prítomný (biela stranka)', decl('.karta-obrazok', 'filter', B768) === 'none', 'najdene: ' + decl('.karta-obrazok', 'filter', B768));
ok_('.modal-okno ma max-height 90vh na desktope (nezrusiame scroll)', decl('.modal-okno', 'max-height') === '90vh', 'najdene: ' + decl('.modal-okno', 'max-height'));
ok_('.modal-zatvorit ma position absolute na desktope', decl('.modal-zatvorit', 'position') === 'absolute', 'najdene: ' + decl('.modal-zatvorit', 'position'));
ok_('.obsah padding je nastaveny v breakpointe 768', decl('.obsah', 'padding', B768) !== null, 'najdene: ' + decl('.obsah', 'padding', B768));
ok_('subor nema BOM', html.charCodeAt(0) !== 0xFEFF);
ok_('koniec suboru je </html>', html.trim().endsWith('</html>'));

console.log('\n  === VYSLEDOK: ' + ok + ' OK / ' + fail + ' FAIL ===');
process.exit(fail ? 1 : 0);
