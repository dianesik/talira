// ==UserScript==
// @name         Benu Lekáreň Zberač zliav (Talira)
// @namespace    talira-benu
// @version      1.2
// @description  Zber zliav aj 1+1, 2+1, 3+1 akcií priamo z načítanej stránky (bez fetch), export benu_*.csv pre Taliru
// @match        https://www.benulekaren.sk/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// ==/UserScript==

(() => {
  'use strict';

  // === NASTAVENIA ===
  const END_PAGE = 50;          // Max strana (Benu reálne drží ~50 strán na 1 filter)
  const MIN_DISCOUNT = 40;      // Talira berie zľavy od 40 %
  const DELAY_MIN = 4500;       // 4,5 – 8,5 s pauza medzi stranami
  const DELAY_MAX = 8500;
  const LONG_BREAK_EVERY = 20;  // Každých 20 strán dlhšia pauza
  const LONG_BREAK_MIN = 25000;
  const LONG_BREAK_MAX = 35000;

  const KEY_DEALS = 'talira_benu_deals_v1';
  const KEY_RUNNING = 'talira_benu_running';
  const KEY_COUNT = 'talira_benu_pages_count';

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

  const isRunning = () => GM_getValue(KEY_RUNNING, false);
  const setRunning = (val) => GM_setValue(KEY_RUNNING, Boolean(val));

  const loadDeals = () => {
    try { return new Map(JSON.parse(GM_getValue(KEY_DEALS, '[]'))); }
    catch { return new Map(); }
  };
  const saveDeals = (map) => GM_setValue(KEY_DEALS, JSON.stringify([...map.entries()]));

  const getCurrentPage = () => {
    const p = parseInt(new URL(location.href).searchParams.get('page') || '1', 10);
    return Number.isFinite(p) && p > 0 ? p : 1;
  };

  const buildUrlWithPage = (page) => {
    const u = new URL(location.href);
    if (page === 1) u.searchParams.delete('page');
    else u.searchParams.set('page', String(page));
    return u.href;
  };

  const parsePrice = (str) => {
    if (typeof str === 'number') return str;
    if (!str) return null;
    const clean = String(str).replace(/[\s\u00a0]/g, '').replace(',', '.');
    const m = clean.match(/\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  };

  const betterImage = (src) =>
    (src || '').replace(/\/s(128|180|200|240)\//, '/s360/').split(' ')[0];

  // Detekuje viacnásobné akcie typu "1+1 ZADARMO", "2+1 ZADARMO", "100 + 7 tabliet ZADARMO"
  // Vracia { typ, poznamka, pct } kde pct je efektívna zľava v % (voľné / (kúpené + voľné)).
  function detectMultiBuy(text) {
    const m = text.match(/(\d+)\s*\+\s*(\d+)\s*(?:kusov?|tabliet?|ks|ks\.)?\s*ZADARMO/i);
    if (!m) return null;
    const buy = parseInt(m[1], 10);
    const free = parseInt(m[2], 10);
    if (!buy || !free) return null;
    const pct = Math.floor((free / (buy + free)) * 100);
    return {
      typ: 'bonus',
      poznamka: `${buy}+${free} ZADARMO`,
      pct,
    };
  }

  function extractFromDOM(doc) {
    const found = [];
    for (const box of doc.querySelectorAll('.product-box.product-box--main.product-box--base')) {
      const link = box.querySelector('a[href]');
      if (!link) continue;
      const href = link.getAttribute('href') || '';
      const fullUrl = href.startsWith('http') ? href : `https://www.benulekaren.sk${href}`;
      const nazov = (link.textContent || '').trim();
      if (!nazov) continue;

      const text = box.textContent || '';
      const ceny = [...text.matchAll(/(\d[\d\s\u00a0]*(?:,\d{1,2})?)\s*€/g)]
        .map((m) => parsePrice(m[1]))
        .filter((p) => p && p > 0);
      const nova = ceny.length > 0 ? Math.min(...ceny) : null;  // najnizsia cena v karte = aktualna
      const povodna = ceny.length > 1 ? Math.max(...ceny) : null; // najviac = pvodna

      let discountPct = 0;
      let akciaTyp = null;
      let akciaPoznamka = null;

      // Najskús Multi-buy akciu (1+1, 2+1, 3+1…)
      const mb = detectMultiBuy(text);
      if (mb) {
        akciaTyp = mb.typ;
        akciaPoznamka = mb.poznamka;
        discountPct = mb.pct;
        // Efektívna cena za kus pri n+1 akcii: cena * n / (n+1)
        if (nova) {
          const buy = parseInt(akciaPoznamka.split('+')[0], 10);
          const free = parseInt(akciaPoznamka.split('+')[1].split(' ')[0], 10);
          nova = Math.round(nova * buy / (buy + free) * 100) / 100;
        }
      } else {
        // Bežná percentová zľava
        const discMatch = text.match(/Zľava\s+(\d{1,2})\s*%/i);
        if (discMatch) discountPct = parseInt(discMatch[1], 10);
        else if (nova && povodna && povodna > nova) {
          discountPct = Math.round(((povodna - nova) / povodna) * 100);
        }
      }

      const img = box.querySelector('img');
      const imgSrc = [
        img?.currentSrc,
        img?.getAttribute('src'),
        img?.getAttribute('data-src'),
        (img?.getAttribute('srcset') || '').split(',').pop(),
      ]
        .map((s) => (s || '').trim().split(' ')[0])
        .find((s) => /benulekaren\.sk/.test(s)) || '';

      found.push({
        id: fullUrl,
        title: nazov,
        currentPrice: nova,
        oldPrice: povodna,
        discountPct,
        url: fullUrl,
        image: betterImage(imgSrc),
        akciaTyp,
        akciaPoznamka,
      });
    }
    return found;
  }

  function extractCurrentPage() {
    // Benu vyrenderuje produkty priamo v HTML, staci DOM
    return extractFromDOM(document);
  }

  function downloadCSV(suffix = '') {
    const deals = loadDeals();
    const list = [...deals.values()]
      .filter((x) => x.discountPct >= MIN_DISCOUNT && x.oldPrice)
      .sort((a, b) => b.discountPct - a.discountPct || ((b.oldPrice || 0) - b.currentPrice) - ((a.oldPrice || 0) - a.currentPrice));

    const header = ['Zlava_%', 'Povodna_cena_EUR', 'Nova_cena_EUR', 'Usetris_EUR', 'Nazov', 'URL', 'Obrazok_URL', 'Akcia_typ', 'Akcia_poznamka'];
    const rows = list.map((x) => [
      x.discountPct,
      String(x.oldPrice).replace('.', ','),
      String(x.currentPrice).replace('.', ','),
      (x.oldPrice - x.currentPrice).toFixed(2).replace('.', ','),
      `"${x.title.replace(/"/g, '""')}"`,
      x.url,
      x.image || '',
      x.akciaTyp || '',
      x.akciaPoznamka || '',
    ]);

    const csv = '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `benu_${new Date().toISOString().slice(0, 10)}${suffix}.csv`;
    a.click();
    updateUI(`Stiahnuté CSV (${list.length} zliav)`);
  }

  function findNextButton(currentPage) {
    const nextNum = currentPage + 1;
    const selectors = [
      `a[href*="page=${nextNum}"]`,
      `a[href*="?page=${nextNum}"]`,
      `a[href*="&page=${nextNum}"]`,
      '[rel="next"]',
      '[data-role="next-page"]',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && !el.disabled && el.getAttribute('aria-disabled') !== 'true') return el;
    }
    return null;
  }

  async function humanScroll() {
    const steps = rand(2, 4);
    const totalH = document.documentElement.scrollHeight - window.innerHeight;
    for (let i = 1; i <= steps; i++) {
      if (!isRunning()) return;
      const targetY = Math.min(totalH, Math.round((totalH / steps) * i) + rand(-80, 80));
      window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
      await sleep(rand(500, 1000));
    }
  }

  // === MINI OVLÁDACÍ PANEL ===
  let uiStatus, uiStats, uiToggle;
  function createUI() {
    if (document.getElementById('talira-panel')) return;
    const box = document.createElement('div');
    box.id = 'talira-panel';
    box.style.cssText = [
      'position:fixed', 'right:16px', 'bottom:16px', 'z-index:999999',
      'background:#111', 'color:#fff', 'border:1px solid #333', 'border-radius:10px',
      'padding:12px 14px', 'font:12px/1.4 system-ui,sans-serif', 'width:240px',
      'box-shadow:0 8px 24px rgba(0,0,0,.35)',
    ].join(';');

    box.innerHTML = `
      <div style="font-weight:700;margin-bottom:6px;display:flex;justify-content:space-between;">
        <span>Benu Zberač (≥${MIN_DISCOUNT}%)</span>
        <span id="tl-page">Str. ${getCurrentPage()}</span>
      </div>
      <div id="tl-stats" style="color:#bbb;margin-bottom:6px;"></div>
      <div id="tl-status" style="color:#fff;margin-bottom:10px;min-height:17px;">Pripravený</div>
      <div style="display:flex;gap:6px;">
        <button id="tl-toggle" style="flex:1;padding:6px;border:none;border-radius:6px;background:#fff;color:#111;font-weight:600;cursor:pointer;">Štart</button>
        <button id="tl-csv" style="padding:6px 9px;border:1px solid #555;border-radius:6px;background:#222;color:#fff;cursor:pointer;">CSV</button>
        <button id="tl-reset" style="padding:6px 9px;border:1px solid #555;border-radius:6px;background:#222;color:#fff;cursor:pointer;" title="Vymazať pamäť">✕</button>
      </div>
    `;
    document.body.appendChild(box);

    uiStatus = box.querySelector('#tl-status');
    uiStats = box.querySelector('#tl-stats');
    uiToggle = box.querySelector('#tl-toggle');

    uiToggle.onclick = () => {
      if (isRunning()) {
        setRunning(false);
        updateUI('Pozastavené');
      } else {
        setRunning(true);
        updateUI('Spúšťam...');
        runStep();
      }
    };

    box.querySelector('#tl-csv').onclick = () => downloadCSV();
    box.querySelector('#tl-reset').onclick = () => {
      setRunning(false);
      GM_deleteValue(KEY_DEALS);
      GM_setValue(KEY_COUNT, 0);
      updateUI('Pamäť vymazaná');
    };

    updateUI(isRunning() ? 'Pokračujem...' : 'Pripravený');
  }

  function updateUI(statusText) {
    const deals = loadDeals();
    const disc = [...deals.values()].filter((x) => x.discountPct >= MIN_DISCOUNT && x.oldPrice).length;
    const pageEl = document.getElementById('tl-page');
    if (pageEl) pageEl.textContent = `Str. ${getCurrentPage()}`;
    if (uiStats) uiStats.textContent = `Spolu: ${deals.size} | Zľavy ≥${MIN_DISCOUNT}%: ${disc}`;
    if (uiStatus && statusText) uiStatus.textContent = statusText;
    if (uiToggle) uiToggle.textContent = isRunning() ? 'Pauza' : 'Štart';
  }

  // === HLAVNÝ CYKLUS ===
  let stepBusy = false;
  async function runStep() {
    if (!isRunning() || stepBusy) return;
    stepBusy = true;

    try {
      const page = getCurrentPage();
      const bodyText = document.body?.innerText || '';

      if (bodyText.includes('Prístup je dočasne obmedzený') || (bodyText.includes('captcha') && !document.querySelector('.product-box'))) {
        setRunning(false);
        updateUI(`BLOK na str. ${page}! Sťahujem CSV...`);
        downloadCSV(`_do_strany_${Math.max(1, page - 1)}`);
        return;
      }

      updateUI(`Načítavam str. ${page}...`);
      await sleep(rand(1500, 2500));
      await humanScroll();
      if (!isRunning()) return;

      const items = extractCurrentPage();
      const deals = loadDeals();
      let added = 0;
      for (const item of items) {
        const prev = deals.get(item.id);
        if (!prev) added++;
        deals.set(item.id, { ...prev, ...item, image: item.image || prev?.image || '' });
      }
      saveDeals(deals);

      const count = GM_getValue(KEY_COUNT, 0) + 1;
      GM_setValue(KEY_COUNT, count);
      updateUI(`Str. ${page}: +${added} nových`);

      if (page >= END_PAGE) {
        setRunning(false);
        updateUI('Dosiahnutý limit strán — CSV');
        downloadCSV('_komplet');
        return;
      }

      const nextPage = page + 1;
      const nextBtn = findNextButton(page);

      // Skús kliknutie na "ďalšiu stránku"
      if (nextBtn) {
        const waitMs = (count % LONG_BREAK_EVERY === 0)
          ? rand(LONG_BREAK_MIN, LONG_BREAK_MAX)
          : rand(DELAY_MIN, DELAY_MAX);

        updateUI(count % LONG_BREAK_EVERY === 0
          ? `Dlhšia pauza ${Math.round(waitMs / 1000)}s → str. ${nextPage}`
          : `Čakám ${(waitMs / 1000).toFixed(1)}s → str. ${nextPage}`);
        await sleep(waitMs);
        if (!isRunning()) return;

        const beforeUrl = location.href;
        try {
          nextBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {}
        await sleep(rand(500, 1000));
        if (!isRunning()) return;

        nextBtn.click();

        // Čakaj na zmenu URL (SPA preklad)
        for (let i = 0; i < 16; i++) {
          await sleep(500);
          if (!isRunning()) return;
          if (location.href !== beforeUrl) {
            await sleep(rand(1500, 2500));
            stepBusy = false;
            runStep();
            return;
          }
        }

        // Klik nezmenil URL – skús priamu navigáciu
        updateUI(`Klik nezabral, idem priamo na str. ${nextPage}...`);
      } else {
        updateUI(`Žiadne tlačidlo ďalej, idem priamo na str. ${nextPage}...`);
      }

      // Priama navigácia na ďalšiu stranu
      await sleep(rand(1000, 2000));
      if (!isRunning()) return;
      location.href = buildUrlWithPage(nextPage);

      // Čakaj na načítanie novej stránky
      for (let i = 0; i < 20; i++) {
        await sleep(500);
        if (!isRunning()) return;
        if (getCurrentPage() === nextPage) {
          await sleep(rand(1500, 2500));
          stepBusy = false;
          runStep();
          return;
        }
      }

      setRunning(false);
      updateUI('Stránka sa nenačítala — zastavené');
    } catch (e) {
      console.error('Benu zberač chyba:', e);
      setRunning(false);
      updateUI(`Chyba: ${e.message}`);
    } finally {
      stepBusy = false;
    }
  }

  window.addEventListener('load', () => {
    createUI();
    if (isRunning()) runStep();
  });
  if (document.readyState === 'complete') {
    createUI();
    if (isRunning()) runStep();
  }
})();
