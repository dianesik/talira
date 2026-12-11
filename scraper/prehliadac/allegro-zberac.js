// Allegro zberač zliav — vlož celý do konzoly prehliadača (F12 → Console) na stránke výpisu Allegra
// (napr. ponuky predajcu Mall). Prechádza strany, na konci stiahne allegro_RRRR-MM-DD.csv
// do Stiahnutých súborov. Potom v priečinku scraper/ spusti:  node src/import-csv.js
// (import si sám nájde najnovší allegro_*.csv v Stiahnutých súboroch a uloží ho do Taliry ako e-shop Allegro).
//
// Pôvodne od Gemini; doplnené: obrázky, zľavy od 40 %, aktualizácia cien, formát pre import do Taliry.

(async () => {
  // === NASTAVENIA ===
  const START_PAGE = 1;
  const END_PAGE = 100;       // Allegro reálne drží max 100 strán na 1 filter
  const MIN_DISCOUNT = 40;    // Talira berie zľavy od 40 %
  const DELAY_MIN = 4000;     // 4 - 7,5 s medzi stranami
  const DELAY_MAX = 7500;
  const LONG_BREAK_EVERY = 20; // každých 20 strán dlhšia pauza
  const LONG_BREAK_MS = 25000;
  const STORAGE_KEY = 'allegro_deals_v3'; // nová verzia formátu (obrázky) — nemieša sa so starými dátami

  // Načítanie prípadnej predošlej zálohy z localStorage (v rovnakom okne)
  window._mallDeals = new Map(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'));
  window._mallStop = false;
  window._mallNextPage = START_PAGE;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const randDelay = () => Math.floor(Math.random() * (DELAY_MAX - DELAY_MIN + 1)) + DELAY_MIN;
  const saveCache = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...window._mallDeals.entries()])); } catch {}
  };

  const parsePrice = (str) => {
    if (typeof str === 'number') return str;
    if (!str) return null;
    const clean = String(str).replace(/[\s ]/g, '').replace(',', '.');
    const m = clean.match(/\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  };

  // Obrázky Allegra sú na *.allegroimg.com — nájde prvú takú adresu v objekte ponuky (do hĺbky 4).
  function findImage(node, depth = 0) {
    if (!node || depth > 4) return '';
    if (typeof node === 'string') return /allegroimg\.com/.test(node) ? node : '';
    if (typeof node !== 'object') return '';
    for (const k of ['mainThumbnail', 'thumbnail', 'image', 'images', 'photos', 'url']) {
      const hit = node[k] != null ? findImage(node[k], depth + 1) : '';
      if (hit) return hit;
    }
    for (const k in node) {
      const hit = findImage(node[k], depth + 1);
      if (hit) return hit;
    }
    return '';
  }
  // Väčší náhľad namiesto malej miniatúry (s128/s180 → s360).
  const betterImage = (src) => (src || '').replace(/\/s(128|180|200|240)\//, '/s360/').split(' ')[0];

  function extractFromJSON(doc) {
    const found = [];
    const scripts = doc.querySelectorAll('script[type="application/json"], script[data-serialize-box-id]');
    for (const s of scripts) {
      const txt = s.textContent;
      if (!txt || !txt.includes('"price"')) continue;
      let data;
      try { data = JSON.parse(txt); } catch { continue; }
      const stack = [data];
      while (stack.length) {
        const node = stack.pop();
        if (!node || typeof node !== 'object') continue;
        if (Array.isArray(node)) { for (const el of node) stack.push(el); continue; }

        const url = node.url || '';
        const name = typeof node.name === 'string' ? node.name : node.title?.text;
        const curPrice = parsePrice(node.price?.normal?.amount) ?? parsePrice(node.sellingMode?.price?.amount);

        if (name && curPrice && (url.includes('/ponuka/') || url.includes('/produkt/') || url.includes('/oferta/'))) {
          const oldPrice =
            parsePrice(node.price?.lowest?.amount) ??
            parsePrice(node.price?.previous?.amount) ??
            parsePrice(node.price?.original?.amount) ??
            parsePrice(node.price?.crossed?.amount) ??
            parsePrice(node.sellingMode?.fixedPrice?.amount);

          let discountPct = 0;
          if (oldPrice && oldPrice > curPrice) {
            discountPct = Math.round(((oldPrice - curPrice) / oldPrice) * 100);
          } else if (node.badges) {
            const bm = JSON.stringify(node.badges).match(/-(\d{1,2})\s*%/);
            if (bm) discountPct = parseInt(bm[1], 10);
          }

          const fullUrl = (url.startsWith('http') ? url : `https://allegro.sk${url}`).split('?')[0];
          found.push({
            id: String(node.id || fullUrl),
            title: name.trim(),
            currentPrice: curPrice,
            oldPrice: oldPrice && oldPrice > curPrice ? oldPrice : null,
            discountPct,
            url: fullUrl,
            image: betterImage(findImage(node)),
          });
          continue;
        }
        for (const k in node) if (node[k] && typeof node[k] === 'object') stack.push(node[k]);
      }
    }
    return found;
  }

  function extractFromDOM(doc) {
    const found = [];
    for (const art of doc.querySelectorAll('article')) {
      const linkEl = art.querySelector('h2 a, a[href*="/ponuka/"], a[href*="/produkt/"]');
      if (!linkEl) continue;
      const title = (art.querySelector('h2')?.textContent || linkEl.textContent || '').trim();
      const href = linkEl.getAttribute('href') || '';
      const fullUrl = (href.startsWith('http') ? href : `https://allegro.sk${href}`).split('?')[0];

      const text = art.textContent || '';
      const discMatch = text.match(/(?:-|−)\s*(\d{1,2})\s*%/);
      const badgeDisc = discMatch ? parseInt(discMatch[1], 10) : 0;

      const cleanedText = text
        .replace(/doručenie[^€]*€/gi, '')
        .replace(/\d+[.,]\d{2}\s*€\s*\/\s*\w+/gi, '');
      const prices = [...cleanedText.matchAll(/(\d[\d\s ]*[.,]\d{2})\s*€/g)]
        .map((m) => parsePrice(m[1]))
        .filter((p) => p && p > 0);
      if (!prices.length) continue;

      let currentPrice = prices[prices.length - 1], oldPrice = null, discountPct = badgeDisc;
      if (badgeDisc > 0 && prices.length >= 2) {
        for (const hi of prices) {
          for (const lo of prices) {
            if (hi > lo && Math.abs(Math.round(((hi - lo) / hi) * 100) - badgeDisc) <= 2) {
              oldPrice = hi; currentPrice = lo; discountPct = Math.round(((hi - lo) / hi) * 100);
            }
          }
        }
      }
      // Obrázok: v HTML stiahnutom cez fetch býva lazy-load adresa v data-src / srcset.
      const img = art.querySelector('img');
      const imgSrc = [img?.getAttribute('src'), img?.getAttribute('data-src'), (img?.getAttribute('srcset') || '').split(',').pop()]
        .map((s) => (s || '').trim().split(' ')[0])
        .find((s) => /allegroimg\.com/.test(s)) || '';
      found.push({ id: fullUrl, title, currentPrice, oldPrice, discountPct, url: fullUrl, image: betterImage(imgSrc) });
    }
    return found;
  }

  window.clearMallCache = () => {
    window._mallDeals.clear();
    localStorage.removeItem(STORAGE_KEY);
    console.log('Cache vyčistená.');
  };

  // CSV pre import do Taliry (node src/import-csv.js). Názov súboru musí začínať "allegro_".
  window.downloadMallCSV = (suffix = '') => {
    const list = [...window._mallDeals.values()]
      .filter((x) => x.discountPct >= MIN_DISCOUNT && x.oldPrice)
      .sort((a, b) => b.discountPct - a.discountPct || ((b.oldPrice || 0) - b.currentPrice) - ((a.oldPrice || 0) - a.currentPrice));

    const header = ['Zlava_%', 'Povodna_cena_EUR', 'Nova_cena_EUR', 'Usetris_EUR', 'Nazov', 'URL', 'Obrazok_URL'];
    const rows = list.map((x) => [
      x.discountPct,
      String(x.oldPrice).replace('.', ','),
      String(x.currentPrice).replace('.', ','),
      (x.oldPrice - x.currentPrice).toFixed(2).replace('.', ','),
      `"${x.title.replace(/"/g, '""')}"`,
      x.url,
      x.image || '',
    ]);

    const csv = '﻿' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `allegro_${new Date().toISOString().slice(0, 10)}${suffix}.csv`;
    a.click();
    const bezObrazka = list.filter((x) => !x.image).length;
    console.log(`Stiahnuté CSV (${list.length} zliav od ${MIN_DISCOUNT} %${bezObrazka ? `, ${bezObrazka} bez obrázka` : ''}).`);
    console.log('Ďalší krok: v priečinku scraper/ spusti  node src/import-csv.js');
  };

  window.runMallScraper = async (fromPage = window._mallNextPage) => {
    window._mallStop = false;
    let emptyStreak = 0;

    for (let page = fromPage; page <= END_PAGE; page++) {
      if (window._mallStop) {
        console.warn(`Zastavené na strane ${page}. Pokračovanie: runMallScraper(${page})`);
        return;
      }

      const url = new URL(window.location.href);
      if (page === 1) url.searchParams.delete('p');
      else url.searchParams.set('p', String(page));

      try {
        const res = await fetch(url.toString(), { credentials: 'include' });
        const html = await res.text();

        const isBlocked =
          res.status === 403 ||
          res.status === 429 ||
          html.includes('Prístup je dočasne obmedzený') ||
          (html.includes('captcha-delivery.com') && !html.includes('<article'));

        if (isBlocked) {
          window._mallNextPage = page;
          console.error(`BLOK na strane ${page} (HTTP ${res.status}). Sťahujem doterajšie dáta...`);
          window.downloadMallCSV(`_do_strany_${page - 1}`);
          console.log(`Po zmene IP pokračuj príkazom: runMallScraper(${page})  (dáta ostávajú v pamäti)`);
          return;
        }

        if (res.status === 404) {
          console.warn(`Strana ${page} -> 404 (koniec výpisu).`);
          break;
        }

        const doc = new DOMParser().parseFromString(html, 'text/html');
        let items = extractFromJSON(doc);
        if (!items.length) items = extractFromDOM(doc);

        let added = 0;
        for (const item of items) {
          const prev = window._mallDeals.get(item.id);
          if (!prev) added++;
          // Pri opakovanom zbere obnoví cenu; obrázok si ponechá, ak nový chýba.
          window._mallDeals.set(item.id, { ...prev, ...item, image: item.image || prev?.image || '' });
        }
        saveCache();
        window._mallNextPage = page + 1;

        const disc = [...window._mallDeals.values()].filter((x) => x.discountPct >= MIN_DISCOUNT).length;
        console.log(`Strana ${page}/${END_PAGE} | +${added} nových | zliav od ${MIN_DISCOUNT} %: ${disc}`);

        if (items.length === 0 || added === 0) {
          if (++emptyStreak >= 3) break;
        } else {
          emptyStreak = 0;
        }

        if (page % LONG_BREAK_EVERY === 0 && page < END_PAGE) {
          console.log(`Prestávka ${LONG_BREAK_MS / 1000}s kvôli ochrane...`);
          await sleep(LONG_BREAK_MS);
        } else {
          await sleep(randDelay());
        }
      } catch (err) {
        window._mallNextPage = page;
        console.error(`Chyba na strane ${page}:`, err);
        window.downloadMallCSV(`_zaloha_strana_${page - 1}`);
        return;
      }
    }

    window.downloadMallCSV('_komplet');
  };

  console.log('Štartujem (pomalý režim)... | Stop: window._mallStop = true | CSV: downloadMallCSV()');
  await window.runMallScraper(START_PAGE);
})();
