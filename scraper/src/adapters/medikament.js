// Medikament (medikament.sk) — čisté funkcie (testy v scraper/test/medikament.test.js).
// Obyčajné HTML (Laravel Livewire). Výpis /zlavy má 16 produktov na stranu, počet je v dátach stránky.
//
// robots.txt žiada 60 sekúnd medzi požiadavkami (Crawl-delay: 60), scraper aj recheck to dodržiavajú.
//
// Základ zľavy: lekáreň píše „Pôvodná cena“ a k nej „Najnižšia cena za posledných 30 dní bola …“. Táto druhá
// zahŕňa už aj terajšiu zľavu, preto býva rovná terajšej cene a zľavu nepotvrdí ani nevyvráti. Keď je
// vyššia než terajšia cena, ráta sa od nej (od nižšej z oboch); keď je rovnaká, od pôvodnej ceny e-shopu.
// Keď bol produkt za posledných 30 dní lacnejší než teraz alebo údaj chýba, zľava sa neuzná.

import * as cheerio from 'cheerio';
import { cenaZTextu, druhLieku, jeNaPredpis, zaradenie, zlavaPerc } from '../lekaren-liek.js';

export const ESHOP = 'Medikament';
export const VYPIS_URL = 'https://www.medikament.sk/zlavy';
export const PAUZA_MS = 60_000;

const text = s => String(s || '').replace(/\s+/g, ' ').trim();

/** { karty, strany, celkom } z výpisu, alebo null keď to výpis nie je. */
export function extrahujVypis(html) {
  const s = String(html || '').replace(/&quot;/g, '"');
  const celkom = s.match(/"found":(\d+)/);
  if (!celkom) return null;
  const $ = cheerio.load(String(html));
  const karty = $('[wire\\:key^="product-item-"]').map((_, el) => {
    const $k = $(el);
    return {
      url: $k.find('a.product-img').attr('href') || null,
      nazov: text($k.find('h3.product-title').first().text()),
      obrazok_url: $k.find('a.product-img img').attr('src') || null,
      nova: cenaZTextu($k.find('.product-price').first().text()),
      povodna: cenaZTextu($k.find('.product-old-price').first().text()),
    };
  }).get().filter(k => k.url);
  const strany = s.match(/"total_pages":(\d+)/);
  return { karty, strany: strany ? Number(strany[1]) : 1, celkom: Number(celkom[1]) };
}

/** Liekové formy v názve: v kategórii „Akcia“ sa inak nedá zistiť, či ide o liek. */
const FORMA_LIEKU = /(?<!\p{L})(tbl|tabl\p{L}*|cps|kaps\p{L}*|kvapky|sirup|pastilky|čapíky|globuly|orálny|nosový|\d+([.,]\d+)?\s*mg)(?!\p{L})/iu;

/** Karta z výpisu + stránka produktu → produkt pre lekaren-beh.js, alebo null keď sa stránka nedá prečítať. */
export function spracujProdukt(karta, html) {
  const $ = cheerio.load(String(html || ''));
  let produkt = null, cesta = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const j = JSON.parse($(el).text());
      if (j['@type'] === 'Product') produkt = j;
      if (j['@type'] === 'BreadcrumbList') cesta = j.itemListElement.map(x => text(x.item?.name || x.name));
    } catch { /* iný blok */ }
  });
  const nova = Number(produkt?.offers?.price) || null;
  if (!nova || !produkt.name) return null;
  const uvedena = cenaZTextu($('[wire\\:name="catalog.product.price-preview"] .product-old-price').first().text());
  const za30 = cenaZTextu(text($('body').text()).match(/Najnižšia cena za posledných 30 dní bola\s*([\d ,]+€)/)?.[1]);
  const povodna = !uvedena || !za30 || za30 < nova ? null : za30 > nova ? Math.min(uvedena, za30) : uvedena;
  const zlava = zlavaPerc(nova, povodna);
  const popis = text($('#collapse-description, #collapse-feature').text());
  const nazov = text(produkt.name);
  return {
    url: karta.url,
    produkt: nazov,
    znacka: text(produkt.brand?.name) || null,
    obrazok_url: karta.obrazok_url || produkt.image || null,
    ean: null,
    nova_cena: nova,
    povodna_cena: zlava ? povodna : null,
    zlavnene_percento: zlava,
    dostupny: /InStock$/.test(String(produkt.offers.availability || '')),
    exspiracia: cesta.includes('Expirácie') ? 'skrátená' : null,
    cesta,
    na_predpis: jeNaPredpis(popis),
    liek: druhLieku({ popis, lekarska: FORMA_LIEKU.test(nazov) }),
    ...zaradenie([...cesta, nazov], popis),
  };
}
