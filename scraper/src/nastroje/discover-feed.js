#!/usr/bin/env node
// Zisti, či eshop poskytuje inventory feed (Heureka XML, Google Shopping, sitemap).
// Použitie: node src/nastroje/discover-feed.js <domena>
// Príklad:  node src/nastroje/discover-feed.js vivantis.sk
//           node src/nastroje/discover-feed.js alza.sk

const domain = process.argv[2];
if (!domain) {
  console.error('Použitie: node src/nastroje/discover-feed.js <domena>');
  process.exit(1);
}

const BASE = domain.startsWith('http') ? domain : `https://${domain}`;

// User-Agents na testovanie
const UA_NORMAL    = 'Mozilla/5.0 (compatible; Talira-FeedBot/1.0)';
const UA_HEUREKA   = 'HeurekaBot/2.0 (+http://www.heureka.sk/)';
const UA_GOOGLEBOT = 'Googlebot/2.1 (+http://www.google.com/bot.html)';

// Kandidáti na feed URL-ky
const FEED_CANDIDATES = [
  '/heureka.xml',
  '/heureka.xml.gz',
  '/feed/heureka.xml',
  '/feed/heureka',
  '/feeds/heureka.xml',
  '/export/heureka.xml',
  '/export/produkty.xml',
  '/xml/heureka.xml',
  '/google-shopping.xml',
  '/feeds/google-shopping.xml',
  '/feed.xml',
];

const SITEMAP_CANDIDATES = [
  '/sitemap.xml',
  '/sitemap_index.xml',
  '/sitemap/products.xml',
  '/download/sitemap.xml',
];

async function tryFetch(url, ua, timeout = 8000) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': ua, 'Accept': 'text/xml,application/xml,*/*' },
      signal: ctrl.signal,
      redirect: 'follow',
    });
    clearTimeout(tid);
    const text = r.status < 400 ? await r.text().catch(() => '') : '';
    return { status: r.status, text, url };
  } catch (e) {
    clearTimeout(tid);
    return { status: 0, error: e.message, text: '', url };
  }
}

function detectType(text) {
  if (!text) return null;
  const t = text.slice(0, 2000).toLowerCase();
  if (t.includes('<shop>') || t.includes('<shopitem>')) return 'Heureka XML';
  if (t.includes('<rss') || t.includes('<channel>')) return 'RSS';
  if (t.includes('google') && t.includes('<item>')) return 'Google Shopping';
  if (t.includes('<?xml') && t.includes('<urlset')) return 'Sitemap XML';
  if (t.includes('<?xml') && t.includes('<sitemapindex')) return 'Sitemap Index';
  if (t.includes('<?xml')) return 'XML (neznámy formát)';
  if (t.startsWith('productid') || t.includes('","')) return 'CSV';
  return null;
}

function countItems(text, type) {
  if (!type) return null;
  if (type === 'Heureka XML') {
    const m = text.match(/<SHOPITEM>/gi);
    return m ? m.length : null;
  }
  if (type && type.includes('Sitemap')) {
    const m = text.match(/<url>/gi) || text.match(/<sitemap>/gi);
    return m ? m.length : null;
  }
  return null;
}

async function checkRobots() {
  const r = await tryFetch(`${BASE}/robots.txt`, UA_NORMAL, 5000);
  if (r.status !== 200) return null;
  return r.text;
}

async function main() {
  console.log(`\n🔍 Hľadám feed pre: ${BASE}\n`);

  // 1. robots.txt
  console.log('── robots.txt ──');
  const robots = await checkRobots();
  if (robots) {
    const feedLines = robots.split('\n').filter(l =>
      /export|feed|heureka|shopping|sitemap/i.test(l)
    );
    if (feedLines.length > 0) {
      console.log('  Relevantné pravidlá:');
      feedLines.forEach(l => console.log(`    ${l.trim()}`));
    } else {
      console.log('  Žiadne zmienky o feedoch');
    }
  } else {
    console.log('  Nedostupný alebo chyba');
  }

  // 2. Feed kandidáti
  console.log('\n── Feed URL-ky ──');
  let feedNajdeny = null;
  let sitemapNajdeny = null;

  for (const path of FEED_CANDIDATES) {
    const url = `${BASE}${path}`;
    process.stdout.write(`  ${path.padEnd(35)}`);

    // Najprv normálna UA
    const r1 = await tryFetch(url, UA_NORMAL);
    if (r1.status === 200) {
      const typ = detectType(r1.text);
      const pocet = countItems(r1.text, typ);
      const info = typ ? ` → ${typ}${pocet ? ` (${pocet} položiek)` : ''}` : '';
      console.log(`  ✅ 200${info}`);
      if (!feedNajdeny) feedNajdeny = { url, ua: 'normálna', typ, text: r1.text };
      continue;
      continue;
    }

    if (r1.status === 403 || r1.status === 401) {
      // Skús HeurekaBot UA
      const r2 = await tryFetch(url, UA_HEUREKA);
      if (r2.status === 200) {
        const typ = detectType(r2.text);
        const pocet = countItems(r2.text, typ);
        const info = typ ? ` → ${typ}${pocet ? ` (${pocet} položiek)` : ''}` : '';
        console.log(`  ⚠️  ${r1.status} (normálna) | ✅ 200 s HeurekaBot UA${info}`);
        if (!feedNajdeny) feedNajdeny = { url, ua: 'HeurekaBot', typ, text: r2.text };
        continue;
      }
      console.log(`  ⛔ ${r1.status} (aj HeurekaBot: ${r2.status})`);
      continue;
    }

    if (r1.status === 404) {
      console.log(`  — 404`);
      continue;
    }

    console.log(`  ${r1.status || `chyba: ${r1.error?.slice(0, 40)}`}`);
  }

  // 3. Sitemap
  console.log('\n── Sitemap ──');
  for (const path of SITEMAP_CANDIDATES) {
    const url = `${BASE}${path}`;
    const r = await tryFetch(url, UA_NORMAL);
    if (r.status === 200) {
      const typ = detectType(r.text);
      const pocet = countItems(r.text, typ);
      console.log(`  ✅ ${path} → ${typ || 'neznámy'}${pocet ? ` (${pocet} URL)` : ''}`);
      if (!sitemapNajdeny) sitemapNajdeny = { url, pocet };;
    }
  }

  // 4. Záver
  console.log('\n── Odporúčanie ──');
  if (feedNajdeny) {
    console.log(`  ✅ FEED NÁJDENÝ: ${feedNajdeny.url}`);
    console.log(`     UA: ${feedNajdeny.ua}, Formát: ${feedNajdeny.typ}`);
    console.log(`\n  → Napíš feed-parser scraper (adapters/${domain.replace(/\./g, '-')}-feed.js)`);
    console.log(`  → Žiadny Playwright potrebný`);
    console.log('\n  Prvých 500 znakov feedu:');
    console.log('  ' + feedNajdeny.text.slice(0, 500).replace(/\n/g, '\n  '));
  } else if (sitemapNajdeny) {
    console.log(`  📄 SITEMAP NÁJDENÝ: ${sitemapNajdeny.url} (${sitemapNajdeny.pocet ?? '?'} URL)`);
    console.log('');
    console.log('  → Hybridný scraper:');
    console.log('     1. Stiahni sitemap, filtruj produktové URL-ky');
    console.log('     2. Fetch každej URL cez plain HTTP (bez Playwright)');
    console.log('     3. Extrahuj JSON-LD / meta ceny z HTML');
    console.log('     4. Upsert do scraper_produkty cez store.js');
  } else {
    console.log('  ❌ Nič nenájdené');
    console.log('  → Implementuj Playwright listing scraper');
  }
  console.log('');
}

main().catch(e => { console.error(e); process.exit(1); });
