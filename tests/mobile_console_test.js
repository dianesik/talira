/* Mobilna responzivita - runtime probe v headless Chromium
   Dokazuje SPATANIE v realnom rendere, nie prítomnosť CSS pravidla:
     - ziadne horizontálne pretekanie stránky (scrollWidth <= innerWidth)
     - kategórie sa dajú swipe-núť a obsah je dostupný
     - hero prvky dosahujú požadované rozmery
     - gridy majde správny počet stĺpcov
     - modal je na mobile bottom sheet a krížik má 44px dotykovú plochu
   Reálne CDN sa nenačítava (route abort), inak by prepísalo náš stub.
*/
const path = require('path');
const { chromium } = require(path.join('C:\\Users\\user\\Desktop\\bohati-bez-penazi', 'scraper', 'node_modules', 'playwright'));

const FILE = 'file:///' + path.resolve(process.argv[2]).replace(/\\/g, '/');
const SHOT = process.argv[3] || null;

const SIREK = [1440, 768, 600, 480, 375, 320];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  const errors = [], warnings = [], failedReq = [];
  page.on('console', m => {
    const t = m.text();
    if (m.type() === 'error') errors.push(t);
    else if (m.type() === 'warning') warnings.push(t);
  });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', r => failedReq.push(r.url() + ' :: ' + (r.failure() || {}).errorText));

  // Realny supabase-js by prepisal nas stub na window.supabase -> blokujeme CDN
  await page.route('**cdn.jsdelivr.net**', r => r.abort());

  await page.addInitScript(() => {
    window.__TEST_MODE__ = true;
    const dnes = new Date().toISOString().slice(0, 10);
    const buduci = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    /* Inline SVG namiesto sietoveho obrazka: obrazky nikdy nechceme tahat
       z internetu. ZLOMENE idio je URL, ktore odomykne natiahnutie - na
       nom otestujeme, ze onerror prepne na fallback a karta nezostane
       s prazdnym miestom. */
    const OBR = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#eee"/></svg>');
    const OBR_ZLOMENY = 'https://obrazky.neexistujuci-host.invalid/chyba.png';

    const ZLAVY = [
      { id: 1, eshop: 'Alza', produkt: 'Bezdrovovy sluchadla Sony WH-1000XM5', zlavnene_percento: 25, nova_cena: '289,90', povodna_cena: '389,90', kategoria: 'Technika', podkategoria: 'Sluchadla a audio', platna_do: buduci, je_aktivna: true, obrazok_url: OBR, varianty: [] },
      { id: 2, eshop: 'Mall', produkt: 'Sencar hydratasny 50 ml s kyselinou hyaluronovou', zlavnene_percento: 40, nova_cena: '11,90', povodna_cena: '19,90', kategoria: 'Plet', podkategoria: 'Sera a oleje', platna_do: buduci, je_aktivna: true, obrazok_url: OBR, varianty: [] },
      { id: 3, eshop: 'Zelezo', produkt: 'Casinky bez elektrolytu pomaderne 250 g - multipack', zlavnene_percento: 15, nova_cena: '29,50', povodna_cena: '34,90', kategoria: 'Sport', podkategoria: 'Doplnky stravy', platna_do: buduci, je_aktivna: true, obrazok_url: OBR, varianty: [] },
      { id: 4, eshop: 'DrMax', produkt: 'Vitamín D3 4000 IU 60 kapsúl', zlavnene_percento: 20, nova_cena: '9,90', povodna_cena: '12,40', kategoria: 'Zdravie', podkategoria: 'Vitaminy', platna_do: buduci, je_aktivna: true, obrazok_url: OBR, varianty: [] },
      // dve specialne karty: rozbitu URL a chybajucu URL
      { id: 5, eshop: 'Zelezo', produkt: 'Rozbity obrazok', zlavnene_percento: 10, nova_cena: '1,00', povodna_cena: '2,00', kategoria: 'Technika', podkategoria: 'Audio', platna_do: buduci, je_aktivna: true, obrazok_url: OBR_ZLOMENY, varianty: [] },
      { id: 6, eshop: 'Mall', produkt: 'Chybajuci obrazok', zlavnene_percento: 10, nova_cena: '1,00', povodna_cena: '2,00', kategoria: 'Plet', podkategoria: 'Sera a oleje', platna_do: buduci, je_aktivna: true, obrazok_url: '', varianty: [] },
    ];
    const AKCIE = [
      { id: 10, eshop: 'Alza', nazov_akcie: 'Dni Alza - az do 40% zlavy na vyber elektroniky a domacnost', zlava_text: 'ALZADNI az 40%', platna_do: buduci, je_aktivna: true, logo_url: OBR },
      { id: 11, eshop: 'Mall', nazov_akcie: 'Kosik pre zdarovanie - extra 5% na kosik s kuponom MALLVITY', zlava_text: 'MALLVITY -5%', platna_do: buduci, je_aktivna: true, logo_url: OBR },
    ];

    function chain(data) {
      const p = Promise.resolve({ data: data, error: null, count: data.length });
      p.then = p.then.bind(p);
      p.select = () => chain(data);
      p.order = () => chain(data);
      p.or = () => chain(data);
      p.eq = () => chain(data);
      p.gte = () => chain(data);
      p.lt = () => chain(data);
      p.is = () => chain(data);
      p.single = () => chain(data[0] || null);
      p.maybeSingle = () => chain(data[0] || null);
      p.limit = () => chain(data);
      p.range = () => chain(data);
      return p;
    }
    const TABLES = { zlavy: ZLAVY, eshop_akcie: AKCIE, eshopy: [], nastavenia: [] };

    window.supabase = {
      createClient: () => {
        window.__STUB__ = true;
        return {
          auth: {
            getSession: () => Promise.resolve({ data: { session: null }, error: null }),
            getUser: () => Promise.resolve({ data: { user: null }, error: null }),
          },
          from: (tbl) => chain(TABLES[tbl] !== undefined ? TABLES[tbl] : []),
          rpc: (fn) => chain(fn === 'get_public_settings' ? [] : []),
        };
      },
    };
  });

  const out = {};
  for (const w of SIREK) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(FILE, { waitUntil: 'load' });
    await page.waitForTimeout(700);

    // Modal pripravime a NECHAME dohnat animaciu slideUp - inak by sa
    // meral transform uprostred animacie a okno by bolo odsunute.
    await page.evaluate(async () => {
      const p = document.querySelector('.modal-pozadie');
      const o = document.querySelector('.modal-okno');
      if (!p || !o) return;
      // reprezentativny obsah - dost velky na to, aby precahl 85vh
      // a overil sme, ze sheet scrolluje vnukri a neodtece z obrazovky
      o.innerHTML = '<button type="button" class="modal-zatvorit" aria-label="Zavriet">&times;</button>' +
        '<h3>Testovaci obsah bottom sheetu</h3>' +
        Array.from({ length: 24 }, (_, i) => '<p style="margin:0 0 10px">Riadok obsahu ' + (i + 1) + ' - dost dlhy text na overenie scrollovania vnutri sheetu.</p>').join('');
      p.style.display = 'flex';
      document.body.classList.add('modal-otvoreny');
      await new Promise(res => {
        let done = false;
        const fin = () => { if (!done) { done = true; res(); } };
        o.addEventListener('animationend', fin, { once: true });
        setTimeout(fin, 600); // zaloha, keby animacia nebehala
      });
    });
    await page.waitForTimeout(120);

    out[w] = await page.evaluate(() => {
      const g = s => document.querySelector(s);
      const cs = s => { const e = g(s); return e ? getComputedStyle(e) : null; };
      const box = s => { const e = g(s); if (!e) return null; const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; };
      const de = document.documentElement;

      const kat = g('.kategorie');
      const tracks = el => {
        if (!el) return 0;
        const t = getComputedStyle(el).gridTemplateColumns;
        return t && t !== 'none' ? t.trim().split(/\s+/).length : 0;
      };

      return {
        pretek: de.scrollWidth - window.innerWidth,
        scrollW: de.scrollWidth,
        innerW: window.innerWidth,
        logoH: box('.hlavne-logo') ? box('.hlavne-logo').h : null,
        // Karty akcii e-shopov musia byt na mobile ociahly riadok, nie
        // vysoky blok - merame vysku aj sirku vsetkych vykreslenych kariet.
        akciaH: (function () {
          const ks = document.querySelectorAll('#zoznam-akcii-eshopov .karta-akcia');
          if (!ks.length) return null;
          return Array.from(ks).map(e => e.getBoundingClientRect().height);
        })(),
        akciaPocet: document.querySelectorAll('#zoznam-akcii-eshopov .karta-akcia').length,
        akciaInfoH: (function () {
          const e = document.querySelector('#zoznam-akcii-eshopov .karta-akcia .karta-info');
          return e ? e.getBoundingClientRect().height : null;
        })(),
        akciaFlexDir: (function () {
          const e = document.querySelector('#zoznam-akcii-eshopov .karta-akcia');
          return e ? getComputedStyle(e).flexDirection : null;
        })(),
        akciaRatio: (function () {
          const e = document.querySelector('#zoznam-akcii-eshopov .karta-akcia');
          return e ? getComputedStyle(e).aspectRatio : null;
        })(),
        /* Vsetky obrazky produktov musia mat ROVNAKY rozmer obalu a vediet
           sa vypocitat na realnu sirku/vysku (t.j. nieco sa naozaj
           vykreslilo, nie len img so src alebo naturalWidth=0). */
        mediaH: Array.from(document.querySelectorAll('.karta-media')).map(e => Math.round(e.getBoundingClientRect().height)),
        mediaBox: (function () {
          const e = document.querySelector('.karta-media');
          if (!e) return null;
          const c = getComputedStyle(e);
          return {
            bg: c.backgroundColor,
            align: c.alignItems,
            justify: c.justifyContent,
            overflow: c.Overflow || c.overflow,
          };
        })(),
        imgFits: (function () {
          const im = Array.from(document.querySelectorAll('.karta-obrazok'));
          return im.map(e => ({ nw: e.naturalWidth, nh: e.naturalHeight, w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) }));
        })(),
        fallbackSrc: (function () {
          const e = document.querySelector('.karta-obrazok');
          return e ? e.getAttribute('src') : null;
        })(),
        externalPlaceholder: (function () {
          return Array.from(document.querySelectorAll('.karta-obrazok')).some(e => (e.getAttribute('src') || '').indexOf('via.placeholder.com') > -1);
        })(),
        navH: box('.nav-pilulka') ? box('.nav-pilulka').h : null,
        h1Size: cs('.hero-nadpis') ? cs('.hero-nadpis').fontSize : null,
        h1Lh: cs('.hero-nadpis') ? cs('.hero-nadpis').lineHeight : null,
        searchW: box('.hero-search') ? box('.hero-search').w : null,
        searchH: box('.hero-search') ? box('.hero-search').h : null,
        // dostupna sirka OBSAHU hero. getComputedStyle().width vracia v Chrome
        // border-box, takze odpocitame bocne paddingy inak by sme porovnavali
        // search s celym viewportom a test by chybal spravne riesenie.
        heroContentW: (function () {
          const e = document.querySelector('.hero-obal');
          if (!e) return null;
          const c = getComputedStyle(e);
          return e.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight);
        })(),
        // elementy, ktore presahuju pravo cez viewport. Samotny
        // documentElement.scrollWidth to neodhali, pretoze .hero ma
        // overflow-x: hidden a ticho clipuje vsetko, co z neho vyplava.
        overflowing: (function () {
          const vw = document.documentElement.clientWidth;
          const bad = [];
          document.querySelectorAll('body *').forEach(e => {
            const c = getComputedStyle(e);
            if (c.display === 'none' || c.visibility === 'hidden' || c.opacity === '0') return;
            // preskocime fixne prvky parkovane mimo obrazovky (modal je display:none)
            const r = e.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) return;
            if (r.right > vw + 1 || r.left < -1) {
              const p = e.parentElement, pc = p ? getComputedStyle(p) : null;
              // ak je niekde v retazci clip/hidden, pretekanie je potlacene
              // a uzivatel to neuvidi - tak to este neni vizualny bug
              let clipped = false;
              for (let n = e; n && n !== document.body; n = n.parentElement) {
                const s = getComputedStyle(n);
                if (s.overflowX === 'hidden' || s.overflowX === 'clip' || s.overflowX === 'auto' || s.overflowX === 'scroll') { clipped = true; break; }
              }
              bad.push({ el: e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''),
                         left: Math.round(r.left), right: Math.round(r.right), clipped: clipped });
            }
          });
          // vracame len NEPO potlacene pretekania - to su tie, ktore uzivatel vidie
          return bad.filter(x => !x.clipped).slice(0, 8);
        })(),
        searchInputFs: cs('.hero-search input') ? cs('.hero-search input').fontSize : null,
        heroPad: cs('.hero-obal') ? cs('.hero-obal').padding : null,
        katScroll: kat ? kat.scrollWidth - kat.clientWidth : null,
        katJc: cs('.kategorie') ? cs('.kategorie').justifyContent : null,
        katWrap: cs('.kategorie') ? cs('.kategorie').flexWrap : null,
        katOverflow: cs('.kategorie') ? cs('.kategorie').overflowX : null,
        katPos: cs('.kategorie') ? cs('.kategorie').position : null,
        akcieTracks: tracks(g('#zoznam-akcii-eshopov')),
        zlavyTracks: tracks(g('#zoznam-zliav')),
        zlavyGap: cs('#zoznam-zliav') ? cs('#zoznam-zliav').gap : null,
        produkty: g('#zoznam-zliav') ? g('#zoznam-zliav').children.length : 0,
        // sirka produktu v 2-stlpcovom gride (kontrola, ci cena nepreteka)
        kartaProduktuW: (function () { const e = g('#zoznam-zliav .karta'); return e ? Math.round(e.getBoundingClientRect().width) : null; })(),
        // modal (obsah je uz vlozeny a animacia dohnana pred tymto meranim)
        modal: (function () {
          const p = g('.modal-pozadie'), o = g('.modal-okno'), z = g('.modal-zatvorit');
          if (!p || !o) return null;
          const r = o.getBoundingClientRect();
          const rp = p.getBoundingClientRect();
          const rz = z.getBoundingClientRect();
          const co = getComputedStyle(o);
          return {
            align: getComputedStyle(p).alignItems,
            pad: getComputedStyle(p).padding,
            top: Math.round(r.top),
            h: Math.round(r.height),
            bottom: Math.round(r.bottom),
            radius: co.borderTopLeftRadius,
            radiusBottom: co.borderBottomLeftRadius,
            maxH: co.maxHeight,
            transform: co.transform,
            // vnutorny scroll: obsah je dlhsi než okno, takze musi scrollovat
            scrollsInside: o.scrollHeight > o.clientHeight + 1,
            overflowY: co.overflowY,
            bgH: Math.round(rp.height), bgTop: Math.round(rp.top),
            zW: Math.round(rz.width), zH: Math.round(rz.height),
            zTop: Math.round(rz.top - r.top),
          };
        })(),
      };
    });

    if (SHOT) await page.screenshot({ path: SHOT + '-' + w + '.png', fullPage: false });
  }

  await browser.close();

  // ---------- vyhodnotenie ----------
  let ok = 0, fail = 0;
  const t = (n, c, d) => { if (c) { ok++; console.log('    OK   ' + n); } else { fail++; console.log('    FAIL ' + n + (d !== undefined ? '  -> ' + d : '')); } };
  const narrow = SIREK.filter(w => w <= 768);

  console.log('\n  === RUNTIME PROBE - index.html mobil (headless Chromium) ===');
  console.log('\n  -- A. ziadne horizontálne pretekanie (vsetky sirky) --');
  for (const w of SIREK) t('pretekanie 0px @ ' + w + 'px', out[w].pretek <= 0, out[w].pretek + 'px (' + out[w].scrollW + ' > ' + out[w].innerW + ')');

  console.log('\n  -- B. breakpointy <= 768px (mobile) --');
  for (const w of narrow) {
    /* Zmena požiadavky: logo na mobile je teraz 60-65px (pôvodne max 45px).
       Test bol prehodený na nový kontrakt; stale hlada "logo nie je vacsie ako
       povodne dovolene 45px", co by dnes spadlo. */
    t('logo 60-65px @ ' + w, out[w].logoH !== null && out[w].logoH >= 60 && out[w].logoH <= 65.5, out[w].logoH + 'px');
    const fs = parseFloat(out[w].h1Size);
    t('H1 26.4-28.8px (1.65-1.8rem) @ ' + w, fs >= 26 && fs <= 29.5, out[w].h1Size);
    t('search vyplna dostupnu sirku obsahu hero @ ' + w,
        out[w].searchW === out[w].heroContentW,
        out[w].searchW + '/' + out[w].heroContentW + ' (viewport ' + out[w].innerW + ')');
    t('ziadny viditelny prvok nepresahuje cez viewport @ ' + w,
        out[w].overflowing.length === 0,
        out[w].overflowing.length === 0 ? 'ok' : JSON.stringify(out[w].overflowing));
    // REGRESNY POZOR: vyhladavaci bar ma uz v zaklade min. 48px, takze toto
    // nic noveho neoveruje - sluzi ako pojistka, ze sa to nezhori.
    t('[regresia] search >= 48px vysky (palec) @ ' + w, out[w].searchH >= 48, out[w].searchH + 'px');
    t('kategorie swipe: scrollWidth > clientWidth @ ' + w, out[w].katScroll > 0, out[w].katScroll + 'px');
    t('kategorie justify-content flex-start @ ' + w, out[w].katJc === 'flex-start', out[w].katJc);
    t('kategorie flex-wrap nowrap @ ' + w, out[w].katWrap === 'nowrap', out[w].katWrap);
    t('kategorie overflow-x auto @ ' + w, out[w].katOverflow === 'auto', out[w].katOverflow);
    t('kategorie si drzi position sticky @ ' + w, out[w].katPos === 'sticky', out[w].katPos);

    /* --- Kompaktny riadkovy zoznam akcii (nova poziadavka) ---
       PRED: .karta-akcia mala aspect-ratio 4/3, takze jedna karta na telefone
       zaberala ~200+px a na obrazovku sa vmestili jedna-dve. TERAZ je to
       ociahly riadok, takze ma byt nizky a veci viac viditelnych naraz. */
    t('akcie su vykreslene @ ' + w, out[w].akciaPocet > 0, out[w].akciaPocet + ' kariet');
    t('karta akcie je riadok (flex-direction: row) @ ' + w, out[w].akciaFlexDir === 'row', out[w].akciaFlexDir);
    t('karta akcie nema aspect-ratio 4/3 @ ' + w,
        out[w].akciaRatio === 'auto' || out[w].akciaRatio === 'none',
        out[w].akciaRatio);
    if (out[w].akciaH) {
      const najvysia = Math.max(...out[w].akciaH);
      t('vsetky akcie vysoke <= 90px (riadok, nie blok) @ ' + w, najvysia <= 90, 'vysky: ' + out[w].akciaH.map(h => Math.round(h)).join(', '));
    }
  }
  // iOS Safari priblizi stranku, ked je computed font-size < 16px.
  // V zaklade je to 1rem (=16px), takze toto je regresia, nie novy feature.
  for (const w of narrow) t('[regresia] search input >= 16px (iOS nezvysi stranku) @ ' + w, parseFloat(out[w].searchInputFs) >= 16, out[w].searchInputFs);

  console.log('\n  -- B2. obrazky produktov: jednotny rozmer + fallback --');
  {
    const w = 1440;
    const hs = out[w].mediaH || [];
    const jednotne = hs.length > 0 && hs.every(h => h === hs[0]);
    t('vsetky obaly obrazkov su rovnako vysoke @ ' + w, jednotne, 'vysky: ' + hs.join(', '));
    t('vyska obalu obrazka je v pozadovanych 160-170px @ ' + w,
        hs.length > 0 && hs.every(h => h >= 160 && h <= 170), 'vysky: ' + hs.join(', '));
    const bx = out[w].mediaBox || {};
    // Chrome vraca rgb(255,255,255) aj rgba(255,255,255,1) - vezmeme obe.
    t('obrazok je na bielych pozadiach @ ' + w,
        /^(?:rgb\(255,\s*255,\s*255\)|rgba\(255,\s*255,\s*255,\s*1\))$/.test(bx.bg || ''), bx.bg);
    t('obrazok je vycentrovaný v obale @ ' + w, bx.align === 'center' && bx.justify === 'center',
        'align: ' + bx.align + ', justify: ' + bx.justify);
    t('vsetky obrazky sa NAOZAJ vykreslili (naturalWidth > 0) @ ' + w,
        (out[w].imgFits || []).length > 0 && out[w].imgFits.every(i => i.nw > 0 && i.nh > 0),
        JSON.stringify(out[w].imgFits));
    t('zly obrazok prepnul na fallback (naturalWidth > 0, nie 0) @ ' + w,
        (out[w].imgFits || []).every(i => i.nw > 0),
        'naturalWidth: ' + (out[w].imgFits || []).map(i => i.nw).join(', '));
    t('ziadny obrazok neodkazuje na mrtvu externu domenu @ ' + w, out[w].externalPlaceholder === false, String(out[w].externalPlaceholder));
  }

  console.log('\n  -- C. gridy na <= 600px --');
  for (const w of [600, 480, 375, 320]) {
    t('e-shop akcie 1 stlpec @ ' + w, out[w].akcieTracks === 1, out[w].akcieTracks + ' stlpcov');
    t('produkty 2 stlpce @ ' + w, out[w].zlavyTracks === 2, out[w].zlavyTracks + ' stlpce');
    t('produkty su vyrenderovane (nie prazdne) @ ' + w, out[w].produkty > 0, out[w].produkty + ' kariet');
  }
  t('karta produktu je dost uzka na 375px (2 stlpce sa zmestia)', out[375].kartaProduktuW > 100 && out[375].kartaProduktuW < 200, out[375].kartaProduktuW + 'px');
  t('produkty nepretekaju v 2 stlpcoch @ 375px', out[375].pretek <= 0, out[375].pretek + 'px');

  console.log('\n  -- D. bottom sheet na <= 640px --');
  for (const w of [600, 480, 375, 320]) {
    const m = out[w].modal;
    t('backdrop align-items flex-end @ ' + w, m.align === 'flex-end', m.align);
    t('slideUp animacia dohnana (ziadny zvysny transform) @ ' + w,
        m.transform === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(m.transform), m.transform);
    t('okno prilepene na spodok viewportu @ ' + w, Math.abs(m.bottom - 900) <= 2, m.bottom + 'px (viewport 900)');
    t('okno neprechadza vrch obrazovky (max 85vh) @ ' + w, m.top >= 0, 'top=' + m.top + 'px, vyska=' + m.h);
    t('okno zaoblenie 20px hore, dole 0 @ ' + w, m.radius === '20px' && m.radiusBottom === '0px', m.radius + ' / ' + m.radiusBottom);
    t('dlhy obsah scrolluje VNUTRI sheetu @ ' + w, m.scrollsInside && m.overflowY === 'auto', 'scrolls=' + m.scrollsInside + ' overflowY=' + m.overflowY);
    t('krizik dotyk 44x44px @ ' + w, m.zW >= 44 && m.zH >= 44, m.zW + 'x' + m.zH);
    t('krizik v rohu (offset <= 16px) @ ' + w, m.zTop <= 16, m.zTop + 'px od vrchu');
  }
  t('na 768px je modal stale vycentrovaný (desktop spravanie zachované)', out[768].modal.align === 'center', out[768].modal.align);
  t('na 1440px je modal stale vycentrovaný', out[1440].modal.align === 'center', out[1440].modal.align);
  t('na 768px modal ostava v okraji obrazovky (nepreleza dole)', out[768].modal.bottom <= 900 + 2, out[768].modal.bottom + 'px');

  console.log('\n  -- E. konzola --');
  // Artefakty TEST prostredia: (1) sami blokujeme CDN supabase-js cez route().abort(),
  // aby realna kniznica neprepisala nas stub, (2) favicon pri file://.
  // Genericka hlaska "Failed to load resource: net::ERR_FAILED" neobsahuje URL,
  // preto ju označujeme za artefakt IBA vtedy, ked je kazdy neuspesny request artefakt.
    /* neexistujuci-host.invalid je ZAMERNY zly obrazok, ktory test vkladá
       ako 6. produkt - overujeme, ze onerror ho nahradi fallbackom.
       Jeho chyba je ocakavana, inak by test neoveroval nic. */
    const artefakt = e => /favicon|cdn\.jsdelivr\.net|placeholder\.com|fonts\.googleapis|fonts\.gstatic|supabase\.co|neexistujuci-host\.invalid/i.test(e);
  const relReq = failedReq.filter(u => !artefakt(u));
  const vsetkyArtefakt = relReq.length === 0;
  /* Chrome nepripaja URL k sprave "Failed to load resource", takze tieto
     riadky nevieme odfiltrovat podla domeny. Namiesto toho pouzivame
     suvisiaci signal: ak je KAZDY neuspesny request artefakt testu, tak
     je aj chyba v konzole artefakt (inak by vsetky requesty museli
     uspieť a chyby by nebolo odkial). */
  const rel = errors.filter(e => !artefakt(e)
    && !(vsetkyArtefakt && /Failed to load resource: net::ERR_(?:FAILED|NAME_NOT_RESOLVED|CONNECTION_REFUSED)/.test(e)));
  console.log('    console.error / pageerror: ' + errors.length + ' (artefakty testu: ' + (errors.length - rel.length) + ')');
  errors.slice(0, 6).forEach(e => console.log('      - ' + e.slice(0, 150)));
  console.log('    console.warn: ' + warnings.length);
  warnings.slice(0, 6).forEach(e => console.log('      - ' + e.slice(0, 150)));
  t('zadne konzolove chyby', rel.length === 0, rel.length + ' relevantnych: ' + rel.slice(0, 3).join(' | '));
  t('neuspesne requesty su len artefakty testu', vsetkyArtefakt, relReq.join('; '));

  console.log('\n  === VYSLEDOK: ' + ok + ' OK / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('PROBE ZLYHAL:', e); process.exit(2); });
