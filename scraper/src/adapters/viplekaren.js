// VIP lekáreň (viplekaren.sk) — čisté funkcie (testy v scraper/test/viplekaren.test.js).
// WooCommerce, obyčajné HTML. Výpis /zlavnene-produkty/ je zoradený od najväčšej zľavy, 30 na stranu.
//
// Prečiarknutá „pôvodná cena“ vo výpise býva nadsadená. Na stránke produktu je „Najnižšia cena produktu
// za 30 dní pred zľavou“ a zľava sa ráta od nej (od nižšej z oboch). 30. 12. 2026: ACC LONG −51 % vo výpise,
// v skutočnosti −14 %. Bez tejto ceny sa zľava neuzná (docs/scrapery.md).

import * as cheerio from 'cheerio';
import { cenaZTextu, druhLieku, jeNaPredpis, zaradenie, zlavaPerc } from '../lekaren-liek.js';

export const ESHOP = 'VIP Lekáreň';
export const VYPIS_URL = 'https://www.viplekaren.sk/zlavnene-produkty/';

const text = s => String(s || '').replace(/\s+/g, ' ').trim();

/** { karty, strany } z výpisu, alebo null keď to výpis nie je. */
export function extrahujVypis(html) {
  const $ = cheerio.load(String(html || ''));
  if (!/\d+\s+produkt/.test(text($('body').text())) || !$('ul.products').length) return null;
  const karty = $('ul.products li.vip-card').map((_, el) => {
    const $k = $(el);
    return {
      url: $k.find('h2 a').attr('href') || null,
      nazov: text($k.find('h2').text()),
      obrazok_url: $k.find('.vip-card-img img').attr('src') || null,
      nova: cenaZTextu($k.find('.price ins').first().text()),        // produkt s viacerými balením ins/del nemá
      povodna: cenaZTextu($k.find('.price del').first().text()),
    };
  }).get().filter(k => k.url);
  const strany = Math.max(1, ...[...String(html).matchAll(/zlavnene-produkty\/page\/(\d+)/g)].map(m => Number(m[1])));
  return { karty, strany };
}

/** Ide strana naozaj od najväčšej zľavy? (Keby lekáreň radenie zmenila, treba prejsť všetky strany.) */
export function jeZostupne(karty) {
  const z = karty.filter(k => k.nova && k.povodna).map(k => zlavaPerc(k.nova, k.povodna));
  return z.every((x, i) => !i || x <= z[i - 1] + 1);
}

function produktLd($) {
  let produkt = null, cesta = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      for (const j of [].concat(JSON.parse($(el).text())).flatMap(x => x['@graph'] || x)) {
        if (j['@type'] === 'Product') produkt = j;
        // prvá položka je úvod, posledná samotný produkt; druhý blok (Rank Math) má názov priamo v položke
        if (j['@type'] === 'BreadcrumbList') {
          const p = j.itemListElement.map(x => text(x.item?.name || x.name)).slice(1, -1);
          if (p.length > cesta.length) cesta = p;
        }
      }
    } catch { /* iný blok */ }
  });
  return { produkt, cesta };
}

/** Karta z výpisu + stránka produktu → produkt pre lekaren-beh.js, alebo null keď sa stránka nedá prečítať. */
export function spracujProdukt(karta, html) {
  const $ = cheerio.load(String(html || ''));
  const { produkt, cesta } = produktLd($);
  const $s = $('.vip-product-summary').first();
  const nazov = text($s.find('h1').text());
  const nova = cenaZTextu($s.find('p.price ins').first().text()) || cenaZTextu($s.find('p.price').first().text());
  if (!produkt || !nazov || !nova) return null;
  const uvedena = cenaZTextu($s.find('p.price del').first().text());
  const za30 = cenaZTextu($('.lowest-price-history').first().text());
  const povodna = uvedena && za30 ? Math.min(uvedena, za30) : null;
  const zlava = zlavaPerc(nova, povodna);
  const popis = text($('#tab-description').text());
  return {
    url: karta.url,
    produkt: nazov,
    znacka: null,
    obrazok_url: produkt.image?.url || (typeof produkt.image === 'string' ? produkt.image : null) || karta.obrazok_url,
    ean: /^\d{8,14}$/.test(produkt.gtin || '') ? produkt.gtin : null,
    nova_cena: nova,
    povodna_cena: zlava ? povodna : null,
    zlavnene_percento: zlava,
    dostupny: $s.find('.stock.in-stock').length > 0,
    exspiracia: $s.find('.vip-expiry time').attr('datetime') || null,
    cesta,
    na_predpis: jeNaPredpis(popis),
    liek: druhLieku({ popis, lekarska: /^lieky/i.test(cesta[0] || '') }),
    ...zaradenie(cesta, popis),
  };
}
