import { parsePrice } from '../normalize.js';

// Extrahuje URL produktov z listing stranky tetadrogeria.sk
export function extrahujUrlZListingu(html) {
  const urls = new Set();

  // Vzor 1: href na /produkt/ alebo slug s .html koncovkou
  const r1 = /href="(\/[^"#?]+\.html)"/g;
  for (const m of html.matchAll(r1)) {
    const u = m[1];
    // Vyluc navigaciu, kategorie, staticke stranky
    if (/\/(zlava|akcie|kategoria|contact|about|cart|checkout|search|basket|login|register|wishlist|compare)/i.test(u)) continue;
    if (u.split('/').filter(Boolean).length < 2) continue;
    urls.add('https://www.tetadrogeria.sk' + u);
  }

  // Vzor 2: href obsahujuci /p/ alebo /produkt/
  const r2 = /href="(\/(?:p|produkt|product)\/[^"#?]+)"/g;
  for (const m of html.matchAll(r2)) {
    urls.add('https://www.tetadrogeria.sk' + m[1]);
  }

  // Vzor 3: plne URL na ten isty domen
  const r3 = /href="(https:\/\/www\.tetadrogeria\.sk\/[^"#?]+\.html)"/g;
  for (const m of html.matchAll(r3)) {
    const u = m[1];
    if (/\/(zlava|akcie|kategoria|contact|about|cart|checkout|search|basket|login|register|wishlist|compare)/i.test(u)) continue;
    urls.add(u);
  }

  return [...urls];
}

// Extrahuje produkty priamo z listingoveho HTML.
// Vracia pole { produkt, url, obrazok_url, povodna_cena, nova_cena, zlavnene_percento }
// Vyzaduje aspon povodnu a novu cenu; percento vypocita ak chyba.
export function extrahujProduktyZListingu(html) {
  const produkty = [];
  const zakladUrl = 'https://www.tetadrogeria.sk';

  // Cistý text pre orientaciu, ale parsujeme na HTML urovni
  // Hladame opakovane bloky — kazdy produktovy card
  // Vzory pre produkt kart:
  //  <article ...> alebo <div class="...product..."> alebo <li class="...product...">

  // Stratégia: najdeme vsetky "bloky" so zlavu ukazujuce obe ceny
  // Typicky HTML kard obsahuje:
  //   - <a href="/url.html"> s nazvom a obrazkom
  //   - .price-old / .old-price / .regular-price
  //   - .price-new / .price / .special-price / .sale-price
  //   - .discount / .badge / .percent

  // Extrahuj JSON-LD ItemList alebo viacero Product schém (ak su v listingu)
  const ldProducts = _extrahujJsonLdProdukty(html);
  if (ldProducts.length > 0) return ldProducts;

  // Fallback: regex-based card extraction
  // Rozdelime HTML na "karty" hladanim opakovaneho vzoru
  return _extrahujKarty(html, zakladUrl);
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
  const name = ld.name || null;
  if (!name) return null;

  const rawImg = Array.isArray(ld.image) ? ld.image[0] : ld.image;
  const obrazok_url = typeof rawImg === 'string' ? rawImg : null;
  const url = ld.url || offer.url || null;

  return { produkt: name, url, obrazok_url, povodna_cena, nova_cena, zlavnene_percento };
}

// Regex-based extrakcia kart — fallback ked nie je JSON-LD
function _extrahujKarty(html, zakladUrl) {
  const produkty = [];

  // Najdeme produktove karty podla typickych vzorcov pre tento typ eshopu
  // Hladame bloky obsahujuce aspon: href + staru cenu + novu cenu
  // Typicky: <div class="product ...">...</div> alebo <article ...>

  // Rozdelenie podla produkt-class blokov
  const cardSplit = html.split(/(?=<(?:article|div|li)\b[^>]+class="[^"]*(?:product|item|card)[^"]*")/i);

  for (const block of cardSplit) {
    if (block.length < 50) continue;

    // Url produktu
    const urlM = block.match(/href="(\/[^"#?]+(?:\.html|\.htm|\/))"/);
    if (!urlM) continue;
    const url = zakladUrl + urlM[1];

    // Obrazok
    const imgM = block.match(/(?:src|data-src)="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i)
      || block.match(/(?:src|data-src)="(\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);
    const obrazok_url = imgM
      ? (imgM[1].startsWith('http') ? imgM[1] : zakladUrl + imgM[1])
      : null;

    // Nazov produktu — z title atributu alebo alt alebo textu linky
    const nameM = block.match(/(?:title|alt)="([^"]{5,120})"/i)
      || block.match(/<[ah][^>]*>\s*([A-ZÁČĎÉÍĽŇÓŠŤÚÝŽ][^<]{4,100})<\/[ah]>/i);
    const produkt = nameM ? nameM[1].trim() : null;
    if (!produkt) continue;

    // Ceny — hladame pary stara/nova
    const { povodna_cena, nova_cena } = _extrahujCenyZBloku(block);
    if (!povodna_cena || !nova_cena || nova_cena >= povodna_cena) continue;

    // Percento — z badge alebo vypocitame
    let zlavnene_percento = _extrahujPercentoZBloku(block);
    if (!zlavnene_percento) {
      zlavnene_percento = Math.floor(((povodna_cena - nova_cena) / povodna_cena) * 100);
    }
    if (zlavnene_percento <= 0) continue;

    produkty.push({ produkt, url, obrazok_url, povodna_cena, nova_cena, zlavnene_percento });
  }

  return produkty;
}

function _extrahujCenyZBloku(block) {
  // Hladame vzor: kriznuta (stara) cena a normalna (nova) cena
  // Typicke triedy: old-price, price-old, regular-price, was-price, compare-price
  //                 new-price, price-new, special-price, sale-price, current-price

  const textPlain = block
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#160;/g, ' ')
    .replace(/[ \t]+/g, ' ');

  // Vzor: "X € ... Y €" kde X > Y (stara a nova)
  const ceny = [];
  const cenaRe = /(\d{1,4}(?:[\s.]\d{3})*(?:,\d{2})?)\s*€/g;
  for (const m of textPlain.matchAll(cenaRe)) {
    const val = parsePrice(m[1] + ' €');
    if (val && val > 0) ceny.push(val);
  }

  if (ceny.length < 2) return { povodna_cena: null, nova_cena: null };

  // Predpoklada: prva cena vyssia (stara) a druha nizsia (nova)
  // Alebo najvyssia a najnizsie
  const max = Math.max(...ceny);
  const min = Math.min(...ceny);
  if (max === min) return { povodna_cena: null, nova_cena: null };

  // Overime aspon 10% zlavu
  if ((max - min) / max < 0.05) return { povodna_cena: null, nova_cena: null };

  return { povodna_cena: max, nova_cena: min };
}

function _extrahujPercentoZBloku(block) {
  // Vzor: "-40%" alebo "40%" v badge/span
  const m = block.match(/[-–]?\s*(\d{1,3})\s*%/);
  if (m) {
    const p = parseInt(m[1], 10);
    if (p > 0 && p < 100) return p;
  }
  return null;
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
    produkt = ld.name || null;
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
