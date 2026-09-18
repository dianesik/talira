import * as cheerio from 'cheerio';
import { parsePrice } from '../normalize.js';

const ODKAZ_PRODUKTU = /<a[^>]+href="([^"]+-d(\d+)\.htm)"[^>]*>/gi;

// Rozdeli HTML na segmenty produktovych kariet. Karta zacina pri prvom
// vyskytu produktoveho odkazu (-dID.htm) daneho id a konci pri prvom
// vyskytu odkazu nasledujuceho produktu. Odolne voci hashovanym classom,
// lae citlive na HTML strukturu - over zive.
export function rozdelKarty(html) {
  const znamky = [];
  for (const m of html.matchAll(ODKAZ_PRODUKTU)) {
    znamky.push({ id: m[2], href: m[1], index: m.index });
  }
  const unikatne = [];
  const videno = new Set();
  for (const z of znamky) {
    if (!videno.has(z.id)) {
      videno.add(z.id);
      unikatne.push(z);
    }
  }
  const karty = [];
  for (let i = 0; i < unikatne.length; i++) {
    const z = unikatne[i];
    const koniec = i + 1 < unikatne.length ? unikatne[i + 1].index : html.length;
    karty.push({ id: z.id, href: z.href, html: html.slice(z.index, koniec) });
  }
  return karty;
}

export function extrahujProdukt(segment, eshop = 'Alza') {
  const $ = cheerio.load(segment.html);

  const menoEl = $(`a.name[href*="-d${segment.id}.htm"]`).first();
  const produkt = (menoEl.text() || '').trim() || null;

  const obrazok_url = $('img[src*="image.alza.cz/products"]').first().attr('src') || null;

  const alzaUrl = segment.href.startsWith('http') ? segment.href : `https://www.alza.sk${segment.href}`;

  // Kupony (AlzaDni): data-coupon-code je stabilny atribut.
  const kuponEl = $('[data-coupon-code]').first();
  const kupon_kod = (kuponEl.attr('data-coupon-code') || '').trim().toUpperCase() || null;
  let kupon_zlava_perc = null;
  if (kuponEl.length) {
    const opis =
      (kuponEl.find('.js-coupon-description').text() || kuponEl.text()).match(/z\u013eavu\s+(\d+)\s*%/i);
    if (opis) kupon_zlava_perc = parseInt(opis[1], 10);
  }

  const text = segment.html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();

  // Ceny v karte zoradene vzostupne. Vyradime splatkove sumy
  // ("Od 2,06 € mesačne"), ktore Alza pripina ku karte.
  const ceny = [...new Set(
    (text.match(/\d{1,3}(?:[ .]\d{3})*,\d{2}\s*€(?!\s*(?:mesačne|na mesiac))/gi) || [])
      .map(parsePrice)
  )]
    .filter(p => p !== null)
    .sort((a, b) => a - b);

  if (!produkt || ceny.length === 0) return null;

  // nova_cena = najnizsia realna cena (= cena po kupone, Alza ju takto ukazuje).
  // povodna_cena = cena, z ktorej kupon pocita zlavu (spatne z percenta),
  // inak najvyssia cena v karte.
  const nova_cena = ceny[0];
  let povodna_cena = ceny[ceny.length - 1];
  if (kupon_kod && kupon_zlava_perc) {
    const zaklad = Math.round((nova_cena * 100 / (100 - kupon_zlava_perc)) * 100) / 100;
    const presny = ceny.find(p => Math.abs(p - zaklad) < 0.015);
    if (presny) povodna_cena = presny;
  }

  const dostupnost = /Na sklade/i.test(text);
  const objednavaciKod = (text.match(/Objedn\u00e1vac\u00ed k\u00f3d:\s*(\S+)/i) || [])[1] || null;

  return {
    eshop,
    produkt,
    alza_url: alzaUrl,
    obrazok_url,
    odkaz_url: alzaUrl,
    povodna_cena,
    nova_cena,
    cena_po_kupone: kupon_kod ? nova_cena : null,
    kupon_kod,
    kupon_zlava_perc,
    pocet_kusov: parsiPocetKusov(text),
    dostupnost,
    objednavaciKod
  };
}

// Pocet kusov zo skladovej info na karte Alza.
export function parsiPocetKusov(text) {
  if (/Vypredan|Na objedn\u00e1vku|Nedostupn|na dopln\u011bn/i.test(text)) return 0;
  const presny = text.match(/Posledn[ýé]\s+(\d+)\s*kus/i);
  if (presny) return parseInt(presny[1], 10);
  if (/Posledn[ýé]\s+kus/i.test(text)) return 1;
  const naSklade = text.match(/Na sklade\s*>\s*(\d+)\s*ks/i);
  if (naSklade) return parseInt(naSklade[1], 10);
  return null;
}

export function extrahujZoStranky(html, eshop = 'Alza') {
  return rozdelKarty(html)
    .map(s => extrahujProdukt(s, eshop))
    .filter(Boolean);
}