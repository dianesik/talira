// Lookfantastic (eu.lookfantastic.com, verzia pre EÚ v eurách, doručuje na Slovensko) — čisté funkcie
// (testy v scraper/test/lookfantastic.test.js).
//
// Výpis: <product-card-wrapper data-hp-product="{JSON}">, stránkovanie ?pageNumber=N.
// Detail: cena a odporúčaná cena sú v #product-price, dostupnosť v JSON-LD (Product alebo ProductGroup s variantmi).
//
// Prečiarknutá cena je „Recommended Retail Price“, teda ODPORÚČANÁ cena výrobcu. Preto akcia_typ = 'odporucana'
// (web ukáže „oproti odporúčanej cene“, rovnako ako pri Notine; docs/scrapery.md).
// Triedenie (sortOrder) a filtre (facetFilters) zakazuje robots.txt, preto sa číta celý zoznam.

import * as cheerio from 'cheerio';
import { zlavaPerc } from '../lekaren-liek.js';

export const ESHOP = 'Lookfantastic';
export const BASE = 'https://eu.lookfantastic.com';
/** Zoznamy zliav. Sezónny môže po skončení akcie zmiznúť, to nie je chyba. */
export const VYPISY = [
  { url: `${BASE}/c/offers/sale/` },
  { url: `${BASE}/c/health-beauty/offers/winter-sale/`, sezonny: true },
];

const text = s => String(s || '').replace(/\s+/g, ' ').trim();

/** „1,030.40€“ → 1030.4 (bodka = desatiny, čiarka = tisíce) */
export function cena(s) {
  const m = String(s || '').match(/(\d[\d,]*(?:\.\d+)?)\s*€/);
  const n = m ? Number(m[1].replace(/,/g, '')) : NaN;
  return n > 0 ? n : null;
}

/** Aktuálna a prečiarknutá cena z odseku s cenou. */
function cenyZOdseku($p) {
  const povodna = cena($p.find('.line-through').first().text());
  const $bez = $p.clone();
  $bez.find('.line-through').remove();
  return { nova: cena($bez.text()), povodna };
}

/** { karty, dalsia } z výpisu, alebo null keď stránka nemá žiadne karty. `dalsia` = existuje ďalšia strana. */
export function extrahujVypis(html, strana = 1) {
  const $ = cheerio.load(String(html || ''));
  const $karty = $('product-card-wrapper[data-hp-product]');
  if (!$karty.length) return null;
  const karty = $karty.map((_, el) => {
    const $k = $(el);
    let p;
    try { p = JSON.parse($k.attr('data-hp-product')); } catch { return null; }
    if (!p?.url) return null;
    return {
      url: new URL(p.url, BASE).href,
      nazov: text(p.name),
      znacka: text(p.brand) || null,
      cesta: String(p.category || '').split('/').map(text).filter(Boolean),
      obrazok_url: p.image_url || null,
      ...cenyZOdseku($k.find('.product-item-price p.price').first()),
    };
  }).get();
  return { karty, dalsia: new RegExp(`[?&;]pageNumber=${strana + 1}(?!\\d)`).test(String(html)) };
}

/** Product alebo ProductGroup z JSON-LD → { id, popis, varianty: [{ sku, cena, skladom }] } */
function produktLd($) {
  let vysl = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    let j;
    try { j = JSON.parse($(el).text()); } catch { return; }
    if (vysl || !['Product', 'ProductGroup'].includes(j?.['@type'])) return;
    const produkty = j['@type'] === 'ProductGroup' ? [].concat(j.hasVariant || []) : [j];
    vysl = {
      id: String(j.productGroupID || j.sku || ''),
      popis: text(j.description || produkty[0]?.description),
      varianty: produkty.flatMap(v => [].concat(v.offers || []).map(o => ({
        sku: String(o.sku || v.sku || ''), cena: Number(o.price) || null, skladom: /InStock|LimitedAvailability/.test(String(o.availability || '')),
      }))),
    };
  });
  return vysl;
}

/**
 * Stránka produktu → { nazov, znacka, popis, nova, povodna, dostupny }, alebo null keď sa nedá prečítať.
 * Stránka ukazuje cenu jedného variantu (číslo v adrese). Ostatné môžu byť za plnú cenu, preto sa
 * dostupnosť berie z toho istého variantu, prípadne z variantov za rovnakú cenu.
 */
export function citajDetail(html) {
  const $ = cheerio.load(String(html || ''));
  const ld = produktLd($);
  const { nova, povodna } = cenyZOdseku($('#product-price p').first());
  if (!ld || !ld.varianty.length || !nova) return null;
  const zobrazeny = ld.varianty.filter(v => v.sku === ld.id);
  const rozhodujuce = zobrazeny.length ? zobrazeny : ld.varianty.filter(v => v.cena === nova);
  return {
    nazov: text($('#product-title').first().text()),
    znacka: text($('a.override-pdp-brand').first().text()) || null,
    popis: ld.popis,
    nova,
    povodna: povodna > nova ? povodna : null,
    dostupny: rozhodujuce.some(v => v.skladom),
  };
}

/** Karta z výpisu + stránka produktu → produkt pre lekaren-beh.js, alebo null. */
export function spracujProdukt(karta, html) {
  const d = citajDetail(html);
  const nazov = d && (d.nazov || karta.nazov);
  if (!nazov) return null;
  return {
    url: karta.url,
    produkt: nazov,
    znacka: d.znacka || karta.znacka,
    obrazok_url: karta.obrazok_url,
    nova_cena: d.nova,
    povodna_cena: d.povodna,
    zlavnene_percento: zlavaPerc(d.nova, d.povodna),
    dostupny: d.dostupny,
    cesta: karta.cesta,
    // názvy sú po anglicky, popis pomáha AI pri zaradení do kategórie (na webe sa neukazuje)
    popis: [karta.cesta.at(-1), d.popis.slice(0, 300)].filter(Boolean).join(': '),
    kategoria: null,
    podkategoria: null,
    akcia_typ: 'odporucana',
  };
}

/** Pre recheck.js: { dostupne, cena }; nečitateľná stránka = null, null. */
export function stavDetailu(html) {
  const d = citajDetail(html);
  return d ? { dostupne: d.dostupny, cena: d.nova } : { dostupne: null, cena: null };
}
