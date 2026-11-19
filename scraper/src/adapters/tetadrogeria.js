import { parsePrice } from '../normalize.js';

const ZAKLAD_URL = 'https://www.tetadrogerie.sk';

// HTML entity v názvoch ("Clean &amp; Fresh" → "Clean & Fresh")
export function dekodujEntity(s) {
  return String(s ?? '')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

// Obrázok z karty v zozname: aj lazy-load (data-src), aj cesta bez "../" alebo absolútna.
function _obrazokZKarty(block) {
  const m = block.match(/<img[^>]+(?:data-src|data-original|src)="([^"]*prilohy\/[^"]+)"/i);
  if (!m) return null;
  const rel = m[1].replace(/^(?:\.\.\/|\/)+/, '');
  return /^https?:\/\//i.test(m[1]) ? m[1] : `${ZAKLAD_URL}/${rel}`;
}

// Obrázok z detailu produktu (záloha, keď karta v zozname fotku nemá): og:image alebo prvý obrázok z /prilohy/.
export function extrahujObrazokZDetailu(html) {
  const og = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i)
    || html.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/i);
  if (og && /prilohy\//i.test(og[1])) return /^https?:\/\//i.test(og[1]) ? og[1] : `${ZAKLAD_URL}/${og[1].replace(/^(?:\.\.\/|\/)+/, '')}`;
  return _obrazokZKarty(html);
}

// Extrahuje URL produktov z listing stranky tetadrogeria.sk
export function extrahujUrlZListingu(html) {
  const urls = new Set();

  // Produktove URL: /produkty/Kategoria-/DXXXXXX-Nazov-produktu/
  const r = /href="(\/produkty\/[^"]+\/D\d+[^"]*\/)"/g;
  for (const m of html.matchAll(r)) {
    urls.add(ZAKLAD_URL + m[1]);
  }

  return [...urls];
}

// Extrahuje produkty priamo z listingoveho HTML.
// Vracia pole { produkt, url, obrazok_url, povodna_cena, nova_cena, zlavnene_percento }
export function extrahujProduktyZListingu(html) {
  // Pokus o JSON-LD (tento web ho pravdepodobne nepouziva v listingu)
  const ldProducts = _extrahujJsonLdProdukty(html);
  if (ldProducts.length > 0) return ldProducts;

  // Fallback: regex parsovanie kart dlazdice
  return _extrahujKarty(html);
}

function _extrahujJsonLdProdukty(html) {
  const produkty = [];
  let pos = 0;
  while (true) {
    const start = html.indexOf('application/ld+json', pos);
    if (start === -1) break;
    const cStart = html.indexOf('>', start) + 1;
    const cEnd = html.indexOf('</script>', cStart);
    if (cEnd === -1) break;
    pos = cEnd;
    try {
      const parsed = JSON.parse(html.slice(cStart, cEnd));
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item['@type'] === 'ItemList' && item.itemListElement) {
          for (const el of item.itemListElement) {
            const p = el.item || el;
            const r = _ldItemNaProdukt(p);
            if (r) produkty.push(r);
          }
        } else if (item['@type'] === 'Product') {
          const r = _ldItemNaProdukt(item);
          if (r) produkty.push(r);
        }
      }
    } catch { /* dalsi blok */ }
  }
  return produkty;
}

function _ldItemNaProdukt(ld) {
  if (!ld || !ld.offers) return null;
  const offers = Array.isArray(ld.offers) ? ld.offers : [ld.offers];
  const offer = offers.find(o => o.price != null) || offers[0];
  if (!offer) return null;

  const nova_cena = Math.round(parseFloat(offer.price) * 100) / 100;
  const priceSpec = Array.isArray(offer.priceSpecification)
    ? offer.priceSpecification : (offer.priceSpecification ? [offer.priceSpecification] : []);
  const strikeSpec = priceSpec.find(s =>
    s.priceType?.includes('StrikethroughPrice') || s.priceType?.includes('ListPrice')
  );
  const povodna_cena = strikeSpec
    ? Math.round(parseFloat(strikeSpec.price) * 100) / 100
    : null;

  if (!nova_cena || nova_cena <= 0) return null;
  if (!povodna_cena || povodna_cena <= nova_cena) return null;

  const zlavnene_percento = Math.floor(((povodna_cena - nova_cena) / povodna_cena) * 100);
  const name = ld.name ? dekodujEntity(ld.name) : null;
  if (!name) return null;

  const rawImg = Array.isArray(ld.image) ? ld.image[0] : ld.image;
  const obrazok_url = typeof rawImg === 'string' ? rawImg : null;
  const url = ld.url || offer.url || null;

  return { produkt: name, url, obrazok_url, povodna_cena, nova_cena, zlavnene_percento };
}

// Regex-based extrakcia kart — fallback ked nie je JSON-LD
// HTML struktura: <div class="dlazdice [extra-triedy]" data-kod_id="...">
//   <div class="dlazdice_img"><a href="/produkty/Kat/DXXXXXX-Nazov/"><div class="bublinka bg_black">-26%</div><img src="../prilohy/XXX.jpg"></a></div>
//   <div class="dlazdice_nadpis"><a href="..." class="nazov">Nazov produktu</a></div>
//   <div class="cena_wrap"><div><div class="old_price">22,99</div><div class="cena  akciova_cena">16,99</div></div></div>
// </div>
function _extrahujKarty(html) {
  const produkty = [];

  // Rozdelenie na karty podla class="dlazdice
  const cardSplit = html.split(/(?=<div class="dlazdice\b)/i);

  for (const block of cardSplit) {
    if (block.length < 200) continue;

    // Produktova URL: /produkty/Kategoria/DXXXXXX-Nazov/
    const urlM = block.match(/href="(\/produkty\/[^"]+\/D\d+[^"]*\/)"/);
    if (!urlM) continue;
    const url = ZAKLAD_URL + urlM[1];

    // Nazov z class="nazov"
    const nameM = block.match(/class="nazov"[^>]*>([\s\S]+?)<\/a>/);
    if (!nameM) continue;
    const produkt = dekodujEntity(nameM[1].replace(/<[^>]+>/g, ' '));
    if (!produkt) continue;

    // Stara cena: class="old_price" — ciarkou ako desatinny oddelovac, bez €
    const oldPriceM = block.match(/class="old_price"[^>]*>\s*([\d,]+)\s*</);
    if (!oldPriceM) continue;
    const povodna_cena = parseFloat(oldPriceM[1].replace(',', '.'));

    // Nova cena: class="cena  akciova_cena" (dvojmedzera!) — bez €
    const newPriceM = block.match(/class="cena[^"]*akciova_cena[^"]*"[^>]*>\s*([\d,\s]+?)\s*</);
    if (!newPriceM) continue;
    const nova_cena = parseFloat(newPriceM[1].replace(/\s/g, '').replace(',', '.'));

    if (!povodna_cena || !nova_cena || isNaN(povodna_cena) || isNaN(nova_cena)) continue;
    if (nova_cena >= povodna_cena) continue;

    // Percento zlaky z bublinka badge
    let zlavnene_percento;
    const percM = block.match(/class="bublinka[^"]*"[^>]*>\s*-?\s*(\d+)\s*%/);
    if (percM) {
      zlavnene_percento = parseInt(percM[1], 10);
    } else {
      zlavnene_percento = Math.floor(((povodna_cena - nova_cena) / povodna_cena) * 100);
    }
    if (zlavnene_percento <= 0) continue;

    // Obrazok: src="../prilohy/XXX.jpg" → https://www.tetadrogerie.sk/prilohy/XXX.jpg
    const obrazok_url = _obrazokZKarty(block);

    produkty.push({ produkt, url, obrazok_url, povodna_cena, nova_cena, zlavnene_percento });
  }

  return produkty;
}

// Parsuje detail stranku produktu na tetadrogeria.sk
// Pouziva JSON-LD + fallback na HTML
export function extrahujDetail(html, url) {
  // 1. JSON-LD Product
  let ld = null;
  let pos = 0;
  while (true) {
    const start = html.indexOf('application/ld+json', pos);
    if (start === -1) break;
    const cStart = html.indexOf('>', start) + 1;
    const cEnd = html.indexOf('</script>', cStart);
    if (cEnd === -1) break;
    pos = cEnd;
    try {
      const parsed = JSON.parse(html.slice(cStart, cEnd));
      const items = Array.isArray(parsed) ? parsed : [parsed];
      const product = items.find(i => i['@type'] === 'Product');
      if (product) { ld = product; break; }
    } catch { /* dalsi blok */ }
  }

  const textPlain = html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#160;/g, ' ')
    .replace(/[ \t]+/g, ' ');

  let produkt = null;
  let povodna_cena = null;
  let nova_cena = null;
  let obrazok_url = null;

  if (ld) {
    produkt = ld.name ? dekodujEntity(ld.name) : null;
    const rawImg = Array.isArray(ld.image) ? ld.image[0] : ld.image;
    obrazok_url = typeof rawImg === 'string' ? rawImg : null;

    if (ld.offers) {
      const offers = Array.isArray(ld.offers) ? ld.offers : [ld.offers];
      const offer = offers.find(o => o.price != null) || offers[0];
      if (offer) {
        nova_cena = Math.round(parseFloat(offer.price) * 100) / 100;
        const priceSpec = Array.isArray(offer.priceSpecification)
          ? offer.priceSpecification : (offer.priceSpecification ? [offer.priceSpecification] : []);
        const strikeSpec = priceSpec.find(s =>
          s.priceType?.includes('StrikethroughPrice') || s.priceType?.includes('ListPrice')
        );
        if (strikeSpec) {
          povodna_cena = Math.round(parseFloat(strikeSpec.price) * 100) / 100;
        }
      }
    }
  }

  // Fallback na text pre ceny ak JSON-LD ceny chybaju
  if (!nova_cena || !povodna_cena) {
    // Vzor: "Cena: X € Pôvodná cena: Y €"
    const pairM = textPlain.match(/(\d{1,4}(?:\s\d{3})*(?:,\d{2})?)\s*€[^€]{3,80}(\d{1,4}(?:\s\d{3})*(?:,\d{2})?)\s*€/);
    if (pairM) {
      const a = parsePrice(pairM[1] + ' €');
      const b = parsePrice(pairM[2] + ' €');
      if (a && b && a !== b) {
        nova_cena   = nova_cena   || Math.min(a, b);
        povodna_cena = povodna_cena || Math.max(a, b);
      }
    }
  }

  // Fallback na produkt meno
  if (!produkt) {
    const h1 = html.match(/<h1[^>]*>([^<]{3,120})<\/h1>/i);
    produkt = h1 ? h1[1].trim() : null;
  }

  if (!produkt || !nova_cena || !povodna_cena || nova_cena >= povodna_cena) return null;

  const zlavnene_percento = Math.floor(((povodna_cena - nova_cena) / povodna_cena) * 100);
  if (zlavnene_percento <= 0) return null;

  return { produkt, url, obrazok_url, povodna_cena, nova_cena, zlavnene_percento };
}
