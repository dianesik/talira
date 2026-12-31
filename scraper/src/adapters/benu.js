// BENU lekáreň (benulekaren.sk) — čisté funkcie (testy v scraper/test/benu.test.js).
// Výpis /novorocne-zlavy?page=N alebo /akcie?page=N, produkty v .product-box každej stranky.
// Detail stranka ma JSON-LD Product schema s cenou, pvodnou cenou, znackou, dostupnostou a platnostou akcie.
//
// Pvodna cena: JSON-LD offers.priceSpecification.price (pri StrikethroughPrice).
// Zľava sa pocita z povodnej ceny (docs/scrapery.md: pvodna cena musi byt vacsia ako aktualna).
// Multi-buy akcie (1+1, 2+1, 3+1…) sa deteguju z nazvu produktu a textu stranky:
//   effektívna zľava = voľné / (kúpené + voľné) * 100  (1+1 = 50%, 2+1 = 33%, 3+1 = 25%)
//   efektívna cena za kus = cena * kúpené / (kúpené + voľné)

import * as cheerio from 'cheerio';
import { cenaZTextu, druhLieku, jeNaPredpis, zaradenie, zlavaPerc } from '../lekaren-liek.js';

const text = s => String(s || '').replace(/\s+/g, ' ').trim();

export const ESHOP = 'Benu Lekáreň';
export const VYPIS_URL = 'https://www.benulekaren.sk/novorocne-zlavy';

// Detekuje viacnásobné akcie typu "1+1 ZADARMO", "2+1 ZADARMO", "100 + 7 tabliet ZADARMO"
// Vracia { typ, poznamka, pct } kde pct je efektívna zľava v %.
function detectMultiBuy(text) {
  const m = text.match(/(\d+)\s*\+\s*(\d+)\s*(?:kusov?|tabliet?|ks|ks\.)?\s*ZADARMO/i);
  if (!m) return null;
  const buy = parseInt(m[1], 10);
  const free = parseInt(m[2], 10);
  if (!buy || !free) return null;
  const pct = Math.floor((free / (buy + free)) * 100);
  return { typ: 'bonus', poznamka: `${buy}+${free} ZADARMO`, pct };
}

/** { karty, strany } z výpisu, alebo null keď to výpis nie je. */
export function extrahujVypis(html) {
  const $ = cheerio.load(String(html || ''));
  const bodyText = text($('body').text());
  if (!$('.product-box.product-box--main.product-box--base').length) return null;

  const karty = $('.product-box.product-box--main.product-box--base').map((_, el) => {
    const $k = $(el);
    const link = $k.find('a[href]').first();
    const href = link.attr('href') || null;
    const fullUrl = href && href.startsWith('http') ? href : (href ? `https://www.benulekaren.sk${href}` : null);
    const nazov = text(link.text()) || text($k.find('h1, h2, h3, .product-name, .nazov').first().text()) || '';

    // Skusíme vytiahnut ceny z textu produktu (alebo z JSON-LD na detaili)
    const kText = text($k.text());
    const ceny = [...kText.matchAll(/(\d[\d\s]*(?:,\d{1,2})?)\s*€/g)].map(m => cenaZTextu(m[0])).filter(Boolean);
    let nova = ceny.length > 0 ? Math.min(...ceny) : null;  // najnizsia cena v karte = aktualna
    const povodna = ceny.length > 1 ? Math.max(...ceny) : null; // najviac = pvodna

    // Detekcia multi-buy akcie v nazve/textu produktu
    const mb = detectMultiBuy(kText) || detectMultiBuy(nazov);
    let akciaTyp = null;
    let akciaPoznamka = null;
    let zlava = zlavaPerc(nova, povodna);

    if (mb) {
      akciaTyp = mb.typ;
      akciaPoznamka = mb.poznamka;
      zlava = mb.pct;
      // Efektívna cena za kus pri n+1 akcii: cena * n / (n+1)
      if (nova) {
        const buy = parseInt(akciaPoznamka.split('+')[0], 10);
        const free = parseInt(akciaPoznamka.split('+')[1].split(' ')[0], 10);
        nova = Math.round(nova * buy / (buy + free) * 100) / 100;
      }
    }

    return {
      url: fullUrl,
      nazov,
      obrazok_url: $k.find('img').attr('src') || null,
      nova,
      povodna,
      zlavnene_percento: zlava,
      akcia_typ: akciaTyp,
      akcia_poznamka: akciaPoznamka,
    };
  }).get().filter(k => k.url);

  // Paginacia: ?page=2, ?page=3 ... najdi najviac stranu
  const strany = Math.max(1, ...[String(html).matchAll(/[?&]page=(\d+)/g)].map(m => Number(m[1])));
  return { karty, strany };
}

/** Skontroluje ci je radenie zostupne podla zľavy (ak nie, musia sa prejsť vsetky strany). */
export function jeZostupne(karty) {
  const z = karty.filter(k => k.nova && k.povodna).map(k => zlavaPerc(k.nova, k.povodna));
  return z.every((x, i) => !i || x <= z[i - 1] + 1);
}

function produktLd($) {
  let produkt = null, cesta = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).text());
      const items = [].concat(data).flatMap(x => x['@graph'] || [x]);
      for (const j of items) {
        if (j && j['@type'] === 'Product') produkt = j;
        if (j && j['@type'] === 'BreadcrumbList') {
          const p = j.itemListElement.map(x => text(x.item?.name || x.name || '')).slice(1, -1);
          if (p.length > cesta.length) cesta = p;
        }
      }
    } catch { /* iny blok */ }
  });
  return { produkt, cesta };
}

/** Karta z výpisu + stranka produktu -> produkt pre lekaren-beh.js, alebo null. */
export function spracujProdukt(karta, html) {
  const $ = cheerio.load(String(html || ''));
  const { produkt, cesta } = produktLd($);
  if (!produkt) return null;

  const nazov = text($('h1').first().text()) || produkt.name || karta.nazov || '';
  if (!nazov) return null;

  const offers = produkt.offers || {};
  let nova = Number(offers.price) || cenaZTextu($('[itemprop="price"]').first().attr('content') || $('[itemprop="price"]').first().text()) || karta.nova || null;
  if (!nova) return null;

  const uvedena = Number(offers.priceSpecification?.price) || null;
  const povodna = (uvedena && uvedena > nova) ? uvedena : (karta.povodna && karta.povodna > nova ? karta.povodna : null);

  let zlava = zlavaPerc(nova, povodna);
  let akciaTyp = karta.akcia_typ || null;
  let akciaPoznamka = karta.akcia_poznamka || null;

  // Skusíme detegovat multi-buy akciu aj z textu detailnej stranky (ak JSON-LD ju neobsahuje)
  const bodyText = text($('body').text());
  const mb = detectMultiBuy(bodyText) || detectMultiBuy(nazov);
  if (mb) {
    akciaTyp = mb.typ;
    akciaPoznamka = mb.poznamka;
    zlava = mb.pct;
    if (nova) {
      const buy = parseInt(akciaPoznamka.split('+')[0], 10);
      const free = parseInt(akciaPoznamka.split('+')[1].split(' ')[0], 10);
      nova = Math.round(nova * buy / (buy + free) * 100) / 100;
    }
  }

  const stav = String(offers.availability || '');
  const dostupny = !/OutOfStock|SoldOut|Discontinued/i.test(stav);

  const obrazok = produkt.image;
  const obrazok_url = typeof obrazok === 'string' ? obrazok : (obrazok?.url || karta.obrazok_url || null);

  const znacka = produkt.brand?.name || null;
  const popis = text($('[itemprop="description"]').first().text()) || text($('.product-description, .popis').first().text()) || '';
  const ean = produkt.identifier || null;

  return {
    url: karta.url,
    produkt: nazov,
    znacka,
    obrazok_url,
    ean: /^\d{8,14}$/.test(String(ean || '')) ? ean : null,
    nova_cena: nova,
    povodna_cena: zlava ? povodna : null,
    zlavnene_percento: zlava,
    dostupny,
    exspiracia: offers.priceValidUntil || null,
    cesta,
    na_predpis: jeNaPredpis(popis),
    liek: druhLieku({ popis, lekarska: /^lieky/i.test((cesta[0] || '')) }),
    ...zaradenie(cesta, popis),
    ...(akciaTyp ? { akcia_typ: akciaTyp } : {}),
    ...(akciaPoznamka ? { akcia_poznamka: akciaPoznamka } : {}),
  };
}
