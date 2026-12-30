// Brasty.sk — čisté funkcie (testy v scraper/test/brasty.test.js).
// Výpis /vypredaj je obyčajné HTML, 30 produktov na stranu. Detail má Product JSON-LD (cena, dostupnosť,
// značka) a EAN v texte.
//
// Prečiarknutá cena je „Najnižšia cena, za ktorú sa produkt ponúkal, v posledných 30 dňoch pred zahájením
// akcie/výpredaja“ (bublina pri cene). Keby pri cene toto vysvetlenie nebolo, zľava sa neuzná:
// Talira neberie zľavy z odporúčanej ceny (docs/scrapery.md).

import * as cheerio from 'cheerio';

export const ESHOP = 'Brasty';
export const ZAKLAD_URL = 'https://www.brasty.sk';

const text = s => String(s || '').replace(/\s+/g, ' ').trim();
const zaokruhli = x => Math.round(x * 100) / 100;

/** „1 234,50 €“ → 1234.5; bez ceny null. */
export function cenaZTextu(s) {
  const m = text(s).match(/(\d[\d ]*(?:,\d{1,2})?)\s*€/);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/ /g, '').replace(',', '.'));
  return n > 0 ? n : null;
}

/** Ceny z bloku { nova, povodna }. `povodna` len keď je to najnižšia cena za 30 dní. */
function cenyZBloku($blok, selektorCeny) {
  const jeZa30Dni = /najnižšia cena[\s\S]*30 dňoch/i.test($blok.find('.w-tooltip__inner').text());
  return {
    nova: cenaZTextu($blok.find(selektorCeny).first().text()),
    povodna: jeZa30Dni ? cenaZTextu($blok.find('del').first().text()) : null,
  };
}

/** { produkty, strany, celkom } z HTML výpisu, alebo null keď to výpis nie je. */
export function extrahujVypis(html) {
  const $ = cheerio.load(String(html || ''));
  const celkom = $('body').text().match(/Máte vybrané\s+([\d\s]+?)\s+POLOŽ/i);
  const produkty = $('.c-productbox.js-paging-item').map((_, el) => {
    const $k = $(el);
    const $a = $k.find('a.js-paging-item-link').first();
    const $img = $k.find('.c-productbox__picture img').first();
    const obrazok = $img.attr('src') || null;
    return {
      id: $a.attr('data-id') || null,
      cesta: $a.attr('href') || null,
      nazov: text($a.text()),
      druh: text($k.find('.c-productbox__name p').first().text()),
      cely_nazov: text($img.attr('alt')),      // „Khadlaj Haneen Rosegold Parfémovaný olej pre ženy 20 ml“
      obrazok_url: obrazok ? new URL(obrazok, ZAKLAD_URL).toString() : null,
      sklad: text($k.find('.c-productbox__stock').first().text()),
      ...cenyZBloku($k.find('.c-productbox__prices'), '.c-productbox__price'),
    };
  }).get().filter(p => p.id && p.cesta);
  if (!celkom && !produkty.length) return null;
  const pocet = celkom ? parseInt(celkom[1].replace(/\s/g, ''), 10) : null;
  const strany = Math.max(1, ...[...String(html).matchAll(/[?&;]page=(\d+)/g)].map(m => Number(m[1])));
  return { produkty, strany, celkom: pocet };
}

/** Detail produktu: { znacka, nazov, druh, ean, nova, povodna, dostupny }, alebo null keď sa nedá prečítať. */
export function extrahujDetail(html) {
  const $ = cheerio.load(String(html || ''));
  let produkt = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    try { const j = JSON.parse($(el).text()); if (j?.['@type'] === 'Product') produkt = j; } catch { /* iný blok */ }
  });
  const $h1 = $('h1.c-pd-header__title').first();
  if (!produkt?.offers || !$h1.length) return null;
  const ceny = cenyZBloku($('.c-pd-offer__price').first(), 'strong');
  const ean = $('body').text().match(/EAN:\s*(\d{8,14})\b/);
  return {
    znacka: text($h1.find('span').first().text()) || text(produkt.brand?.name) || null,
    nazov: text($h1.find('strong').first().text()),
    druh: text($h1.find('small').first().text()),   // „Parfémovaný olej pre ženy 20 ml“
    ean: ean ? ean[1] : null,
    nova: ceny.nova ?? (Number(produkt.offers.price) || null),   // viditeľná cena; vypredaný produkt ju nemá
    povodna: ceny.povodna,
    dostupny: /InStock$/.test(String(produkt.offers.availability || '')),
  };
}

/** Zľava v %, zaokrúhlená nadol (39,7 % nie je 40 %). */
export function zlavaPerc(nova, povodna) {
  return nova > 0 && povodna > nova ? Math.floor((1 - nova / povodna) * 100 + 1e-6) : 0;
}

// Brasty píše česky „parfémovaná voda“ a „čistý parfém“; na web ide slovenský tvar.
export const poSlovensky = s => String(s || '')
  .replace(/čistý parfém/gi, 'parfum')
  .replace(/parfémovan/g, 'parfumovan').replace(/Parfémovan/g, 'Parfumovan');

// [druh, kategória, typ_parfumu]; ostatné (krémy, šampóny, líčenie, sady…) zaradí spoločný postup po behu.
const DRUHY = [
  [/^parfumovan[áa] voda|^parfum(?![\p{L}])/iu, 'Parfémy', 'EDP'],
  [/^toaletn[áa] voda/i, 'Parfémy', 'EDT'],
  [/^kol[íi]nska voda/i, 'Parfémy', 'EDC'],
  [/^parfumovan[ýy] olej/i, 'Parfémy', null],
  [/^telov[ýy] sprej/i, 'Telo', null],          // podľa pravidla-ai.txt: parfumované spreje na telo = Telo › Hmly a spreje
];

/** Kategória, podkategória a typ parfumu z druhu („parfumovaná voda pre ženy 50 ml“). */
export function zaradenie(druh) {
  const d = poSlovensky(druh).trim();
  const r = DRUHY.find(([re]) => re.test(d));
  if (!r) return { kategoria: null, podkategoria: null, typ_parfumu: null };
  if (r[1] === 'Telo') return { kategoria: 'Telo', podkategoria: 'Hmly a spreje', typ_parfumu: null };
  const podkategoria = /\bpre ženy/i.test(d) ? 'Dámske' : /\bpre mužov/i.test(d) ? 'Pánske' : /\bunisex\b/i.test(d) ? 'Unisex' : null;
  return { kategoria: r[1], podkategoria, typ_parfumu: r[2] };
}

/** Karta z výpisu + detail → produkt pre scraper. Platia údaje z detailu (cena, dostupnosť). */
export function spracujProdukt(karta, detail) {
  if (!karta?.cesta || !detail?.nova || !detail.nazov) return null;
  const druh = poSlovensky(detail.druh);
  const zvysok = text(`${detail.nazov} ${druh}`);
  const zlava = zlavaPerc(detail.nova, detail.povodna);
  return {
    id: karta.id,
    url: new URL(karta.cesta, ZAKLAD_URL).toString(),
    produkt: detail.znacka ? `${detail.znacka} - ${zvysok}` : zvysok,
    znacka: detail.znacka,
    obrazok_url: karta.obrazok_url,
    ean: detail.ean,
    nova_cena: zaokruhli(detail.nova),
    povodna_cena: zlava ? zaokruhli(detail.povodna) : null,
    zlavnene_percento: zlava,
    dostupny: detail.dostupny,
    druh,
    // stĺpec ean v databáze nie je, preto je EAN v popise (na webe sa popis neukazuje)
    popis: [druh, detail.ean ? `EAN ${detail.ean}` : null].filter(Boolean).join(' | ') || null,
    ...zaradenie(druh),
  };
}
