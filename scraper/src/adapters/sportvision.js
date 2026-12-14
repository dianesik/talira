// Sport Vision SK — Black Friday listing parser
// Produktové karty sú server-rendered HTML, žiadny JS nie je potrebný.
// Každá stránka: https://www.sportvision.sk/produkty/black-friday/page-N

const ZAKLAD_URL = 'https://www.sportvision.sk';

/**
 * Extrahuje produkty z HTML listingovej stránky Sport Vision BF.
 * Vracia pole { produkt, znacka, url, obrazok_url, povodna_cena, nova_cena,
 *               kupon_zlava_perc, cena_po_kupone, zlavnene_percento }
 * @param {string} html
 * @param {{ lenDospeli?: boolean }} opts  lenDospeli=true → iba pánske/dámske/unisex
 */
export function extrahujProduktyZListingu(html, { lenDospeli = false } = {}) {
  const produkty = [];

  // Každá produktová karta začína: <div class="wrapper-gridthree-view item product-item ...">
  const bloky = html.split(/(?=<div class="wrapper-gridthree-view\b)/);

  for (const blok of bloky) {
    if (blok.length < 200) continue;

    // Skontroluj prítomnosť data-productid (istota že sme v karte)
    if (!blok.includes('data-productid=')) continue;

    const id = _attr(blok, 'data-productid');
    if (!id) continue;

    const produkt = _attr(blok, 'data-productname')?.trim();
    const znacka  = _attr(blok, 'data-productbrand')?.trim();
    if (!produkt || !znacka) continue;

    // Ceny sú čiarkou ako desatinný oddeľovač: "89,99"
    const priceStr     = _attr(blok, 'data-productprice');
    const prevPriceStr = _attr(blok, 'data-productprevprice');

    const nova_cena    = priceStr     ? _parsePrice(priceStr)     : null;
    const povodna_cena = prevPriceStr ? _parsePrice(prevPriceStr) : nova_cena;

    if (!nova_cena || isNaN(nova_cena) || nova_cena <= 0) continue;
    if (!povodna_cena || isNaN(povodna_cena)) continue;

    // BF badge — trieda "bf30", "bf40", "bf50" atd.
    const bfM = blok.match(/class="item text-view black (bf\d+)"/);
    if (!bfM) continue;
    const kupon_zlava_perc = parseInt(bfM[1].replace('bf', ''), 10);
    if (!kupon_zlava_perc || kupon_zlava_perc <= 0 || kupon_zlava_perc > 100) continue;

    // URL produktu — plná alebo relatívna
    const urlM = blok.match(/href="((?:https:\/\/www\.sportvision\.sk)?\/[a-zA-Z0-9_-]+\/\d+[^"#?]+)"/);
    if (!urlM) continue;
    const url = urlM[1].startsWith('http') ? urlM[1] : ZAKLAD_URL + urlM[1];

    // Obrázok: data-original-img má jednoduché úvodzovky na stránke
    const imgM = blok.match(/data-original-img=['"]([^'"]+)['"]/);
    const obrazok_url = imgM ? ZAKLAD_URL + imgM[1] : null;

    // Kategória produktu z data-productcat a breadcrumb
    const kategoria_sv  = _attr(blok, 'data-productcat')?.trim() || null;
    const catBread      = _attr(blok, 'data-productcatbread')?.toLowerCase() || '';

    // Preskočiť detské produkty — kategória aj názov
    const DETSKE_SLOVA = ['deti', 'detsk', 'dojčat', 'dievč', 'chlapc', 'junior', 'kids', 'bábätk', 'kojenec'];
    if (DETSKE_SLOVA.some(w => catBread.includes(w))) continue;
    const produktLower = produkt.toLowerCase();
    if (/ jr[\. ]| jr$| junior[\. ]| junior$| gs | kids | kids$/.test(produktLower)) continue;

    // Voliteľný filter: vylúč produkty explicitne označené ako detské v názve
    // (catBread na hlavnej BF stránke neobsahuje gender → nespolieháme sa naň)
    if (lenDospeli) {
      // Vylúč len ak názov produktu explicitne signalizuje deti/junior
      const DETSKE_NAZOV = /\bjr[\. ]|\bjr$|\bjunior[\. ]|\bjunior$|\bkids\b|\bchild|\bkinder|\bdino\b|\bbaby\b/i;
      if (DETSKE_NAZOV.test(produktLower)) continue;
    }

    // Kupón sa aplikuje na cenu na stránke (nova_cena); niektoré produkty
    // nemajú site-zľavu (povodna_cena === nova_cena) — kupón je celá zľava
    const cena_po_kupone    = Math.round(nova_cena * (1 - kupon_zlava_perc / 100) * 100) / 100;
    const refCena           = povodna_cena > nova_cena ? povodna_cena : nova_cena;
    const zlavnene_percento = refCena > 0
      ? Math.round((1 - cena_po_kupone / refCena) * 100)
      : kupon_zlava_perc;

    if (zlavnene_percento <= 0) continue;

    produkty.push({
      produkt,
      znacka,
      url,
      obrazok_url,
      kategoria_sv,
      povodna_cena,
      nova_cena,
      kupon_zlava_perc,
      cena_po_kupone,
      zlavnene_percento,
    });
  }

  return produkty;
}

/**
 * Extrahuje dostupné veľkosti z HTML detailovej stránky produktu.
 * Vracia pole EU veľkostí (string), len tie ktoré NIE sú disabled (= dostupné).
 * Príklad: ["39", "40", "42.5", "43"]
 */
export function extrahujVelkostiZDetailu(html) {
  const velkosti = [];

  // Každá veľkosť: <li class="ease [disabled]" ...>...<span class="eur-size">42.5</span>...
  const liRegex = /<li([^>]*class="[^"]*ease[^"]*"[^>]*)>([\s\S]*?)<\/li>/g;
  let m;
  while ((m = liRegex.exec(html)) !== null) {
    const liAttrs = m[1];
    const liBody  = m[2];

    // Preskočiť disabled (vypredané)
    if (/class="[^"]*disabled[^"]*"/.test(liAttrs)) continue;

    // EU veľkosť
    const euM = liBody.match(/<span class="eur-size"[^>]*>([^<]+)<\/span>/);
    if (!euM) continue;
    const eu = euM[1].trim();
    if (eu) velkosti.push(eu);
  }

  return [...new Set(velkosti)]; // deduplikácia
}

/**
 * Extrahuje celkový počet stránok z HTML (data-total-pages na tlačidle "Zobraziť ďalšie").
 * Fallback: 1
 */
export function extrahujPocetStran(html) {
  const m = html.match(/data-total-pages="(\d+)"/);
  return m ? parseInt(m[1], 10) : 1;
}

/**
 * Tabuľka „Špecifikácia“ v detaile produktu (A3 Sport aj Sport Vision – rovnaká platforma).
 * Vracia { pohlavie: 'muži'|'ženy'|'unisex'|'deti'|iný text|null, ucel, vek }.
 */
export function specifikacia(html) {
  const s = {};
  for (const [, riadok] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const bunky = [...riadok.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(b => _text(b[1]));
    if (bunky.length >= 2 && bunky[0]) s[bunky[0].toLowerCase()] = bunky[1];
  }
  const farba = s['farba'] ? s['farba'].charAt(0).toLowerCase() + s['farba'].slice(1) : null;
  return { pohlavie: jednotnePohlavie(s['pohlavie']), ucel: s['účel'] || null, vek: s['vek'] || null, farba };
}

// Pohlavie z e-shopu -> jednotná hodnota Taliry („Deti - chlapci“, „Bábätká“… -> deti)
export function jednotnePohlavie(text) {
  const p = (text || '').toLowerCase().trim();
  if (!p) return null;
  if (/^(deti|chlapci|dievčatá|bábätká|mládež|dojčatá)/.test(p)) return 'deti';
  if (p.startsWith('muži') || p.startsWith('pánsk')) return 'muži';
  if (p.startsWith('ženy') || p.startsWith('dámsk')) return 'ženy';
  if (p.startsWith('unisex')) return 'unisex';
  return p;
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function _text(html) {
  return html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
}

function _attr(html, name) {
  // Vráti hodnotu data atribútu (bez entít)
  const pattern = new RegExp(`${name}="([^"]*)"`, 'i');
  const m = html.match(pattern);
  if (!m) return null;
  return m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function _parsePrice(str) {
  if (!str) return null;
  // "89,99" → 89.99,  "1 299,00" → 1299.00
  return parseFloat(str.replace(/\s/g, '').replace(',', '.'));
}
