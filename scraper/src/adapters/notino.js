// Notino.sk scraper adapter
// Listing: Playwright - klika "Zobraziť ďalšie" kym nenacita vsetky produkty
// Detail: plain HTTP fetch + extrakt Apollo cache z <script> tagu (SSR)

import * as cheerio from 'cheerio';

const BASE = 'https://www.notino.sk';

/**
 * Extrahuje vsetky produkty z Apollo cache script tagu na listing stranke.
 * Vrati [{url, price, originalPrice, name, brandName, imageUrl, annotation}]
 */
export function extrahujZListingu(html) {
  // originalPrice/dualPrice/unitPrice su zachytavacie skupiny (mozne null).
  const re = /"url":"(\/[^"]+\/[^"]+\/)","priceInformation":\{"price":(\d+(?:\.\d+)?),"tax":\d+,"originalPrice":(null|\d+(?:\.\d+)?),"dualPrice":(null|\{[^}]*\}),"unitPrice":(null|\{[^}]*\})\},"imageUrl":"([^"]+)","name":"([^"]+)","subName":"([^"]*)","brandName":"([^"]+)","annotation":"([^"]*)"/g;
  const results = [];
  for (const m of html.matchAll(re)) {
    results.push({
      url: m[1],
      price: parseFloat(m[2]),
      originalPrice: m[3] === 'null' ? null : parseFloat(m[3]),
      imageUrl: m[6],
      name: m[7],
      subName: m[8],
      brandName: m[9],
      annotation: m[10]
    });
  }
  return results;
}

/**
 * Extrahuje ceny z detail stranky produktu.
 * @param {string} html
 * @param {string} [produktUrl] - cesta produktu napr. "/lancome/advanced-genifique/" (volitelne, zlepsi presnost)
 * @returns {{ price, originalPrice, percentDiscount } | null}
 */
export function extrahujCenyZDetailu(html, produktUrl) {
  const $ = cheerio.load(html);

  // --- Zdroj 0: hlavná cena, ktorú vidí zákazník ---
  // Produkt s viacerými veľkosťami má v dátach pre vyhľadávače ako prvú inú veľkosť, než akú stránka
  // ukazuje (MOOD gél: 4,20 € za 400 ml namiesto 3,50 € za 200 ml, 28. 12. 2026).
  const viditelna = cenaZTextu($('[data-testid="pd-price"]').first().text());
  if (viditelna) return { price: viditelna, originalPrice: null, percentDiscount: null };

  let price = null;
  let originalPrice = null;
  let priceFoundViaUrl = false;

  // --- Zdroj 1: Apollo cache ankorovany URL-om produktu ---
  // Najspolahlivejsi — priamo nachadza priceInformation pre tento konkretny produkt.
  // Pokryva oba formy originalPrice ktore Notino pouzival: priame cislo aj objekt __typename.
  if (produktUrl) {
    const marker = `"url":"${produktUrl}"`;
    $('script').each((_, el) => {
      const txt = $(el).html() || '';
      if (txt.length < 5000 || !txt.includes(marker)) return;

      const idx = txt.indexOf(marker);
      const chunk = txt.slice(idx, idx + 800);

      // Format A: originalPrice je priame cislo alebo null (listing-style cache)
      const mA = chunk.match(/"price":(\d+(?:\.\d+)?),"tax":\d+,"originalPrice":(null|\d+(?:\.\d+)?)[,}]/);
      if (mA) {
        price = parseFloat(mA[1]);
        originalPrice = mA[2] === 'null' ? null : parseFloat(mA[2]);
        priceFoundViaUrl = true;
        return false;
      }

      // Format B: originalPrice je objekt {"__typename":"OriginalPrice","value":X}
      const mB = chunk.match(/"price":(\d+(?:\.\d+)?),"tax":\d+,"originalPrice":(null|\{"__typename":"OriginalPrice","value":(\d+(?:\.\d+)?))/);
      if (mB) {
        price = parseFloat(mB[1]);
        originalPrice = mB[2] === 'null' ? null : (mB[3] ? parseFloat(mB[3]) : null);
        priceFoundViaUrl = true;
        return false;
      }
    });
  }

  // --- Zdroj 2: JSON-LD structured data (<script type="application/ld+json">) ---
  if (!price) {
    $('script[type="application/ld+json"]').each((_, el) => {
      try {
        const ld = JSON.parse($(el).html() || '{}');
        const nodes = Array.isArray(ld['@graph']) ? ld['@graph'] : [ld];
        for (const node of nodes) {
          if (node['@type'] !== 'Product' || !node.offers) continue;
          const offer = Array.isArray(node.offers) ? node.offers[0] : node.offers;
          if (offer?.price) { price = parseFloat(offer.price); return false; }
        }
      } catch {}
    });
  }

  // --- Zdroj 3: og:price:amount meta tag (povodny pristup, dnes casto chyba) ---
  if (!price) {
    const ogStr = $('meta[property="og:price:amount"]').attr('content');
    if (ogStr) price = parseFloat(ogStr);
  }

  if (!price) return null;

  // --- originalPrice: ak nebola najdena URL-ankorovanym pristupom, hladame podla ceny ---
  if (!priceFoundViaUrl) {
    $('script').each((_, el) => {
      const txt = $(el).html() || '';
      if (!txt.includes('"originalPrice"') || txt.length < 10000) return;

      // Anchored: priceInformation obsahujuci presne tuto cenu (hlavny produkt).
      // Ak original je null, hlavny produkt nema zlavu — spravne zastavit.
      const priceEsc = price.toString().replace('.', '\\.');
      const anchoredRe = new RegExp(
        `"price":${priceEsc},"tax":\\d+,"originalPrice":(null|\\{"__typename":"OriginalPrice","value":(\\d+(?:\\.\\d+)?)\\})`,
        'g'
      );
      let anchored = false;
      for (const m of txt.matchAll(anchoredRe)) {
        anchored = true;
        if (m[2]) {
          const v = parseFloat(m[2]);
          if (v > price) originalPrice = v;
        }
        return false;
      }
      if (anchored) return false;

      // Fallback: prave jedna hodnota > price — inak nejednoznacne (moze byt odporucanie).
      const re = /"originalPrice":\{"__typename":"OriginalPrice","value":(\d+(?:\.\d+)?)/g;
      const kandidati = [];
      for (const m of txt.matchAll(re)) {
        const v = parseFloat(m[1]);
        if (v > price) kandidati.push(v);
      }
      if (kandidati.length === 1) originalPrice = kandidati[0];
      return false;
    });
  }

  let percentDiscount = null;
  if (originalPrice && originalPrice > price) {
    percentDiscount = Math.round((1 - price / originalPrice) * 100);
  }

  return { price, originalPrice, percentDiscount };
}

/**
 * Extrakt metadat produktu z detail stranky.
 * Vrati { name, brandName, imageUrl, annotation, url } alebo null.
 */
/** Objem balenia (ml), ku ktorému patrí daná cena; pri zhode ceny platí menší objem. Nenájdené = null. */
export function objemZNotina(html, cena) {
  const objemy = [...String(html || '').matchAll(/"parameters":\{"__typename":"Parameters","amount":(\d+(?:\.\d+)?),"package":[^,]*,"unit":"ml"\},"price":\{"__typename":"Price","value":(\d+(?:\.\d+)?)/g)]
    .filter(m => Math.abs(Number(m[2]) - Number(cena)) < 0.005).map(m => Number(m[1])).filter(ml => ml > 0);
  return objemy.length ? Math.min(...objemy) : null;
}

export function extrahujMetaZDetailu(html, produktUrl) {
  const $ = cheerio.load(html);

  // Nazov z <title> alebo og:title
  const ogTitle = $('meta[property="og:title"]').attr('content') || '';
  const title = $('title').text() || '';
  const imageUrl = $('meta[property="og:image"]').attr('content') || '';

  // Znacka z Apollo cache
  let brandName = '';
  $('script').each((_, el) => {
    const txt = $(el).html() || '';
    const m = txt.match(/"Brand:\d+":\{"__typename":"Brand","id":"\d+","name":"([^"]+)"/);
    if (m) { brandName = m[1]; return false; }
  });

  // Nazov produktu = ogTitle bez ' | notino.sk'
  const name = ogTitle.replace(/\s*\|\s*notino\.sk\s*$/i, '').replace(new RegExp(`^${brandName}\\s*`, 'i'), '').trim() || title;

  return {
    url: produktUrl,
    name: name || ogTitle,
    brandName,
    imageUrl,
    annotation: ''
  };
}

/** "1 234,50 €" → 1234.5; nenájdené = null */
function cenaZTextu(s) {
  const m = String(s || '').replace(/\s/g, '').match(/(\d+)[,.](\d{2})/);
  return m ? parseFloat(`${m[1]}.${m[2]}`) : null;
}

/**
 * Skutočná zľava zo stránky: preškrtnutá cena + „Ušetríte X %“.
 * „O X % výhodnejšie“ je porovnanie s odporúčanou cenou dodávateľa, nie zľava → null.
 * @returns {{ pct: number|null, povodna: number|null }}
 */
export function zlavaZHtmlNotino(html) {
  const obal = cheerio.load(String(html || ''))('[data-testid="originalPriceDiscountWrapper"]').first();
  const m = obal.text().match(/Ušetríte\s*(\d+)\s*%/i);
  if (!m) return { pct: null, povodna: null };
  return { pct: parseInt(m[1], 10), povodna: cenaZTextu(obal.find('[data-testid="originalPriceWrapper"]').first().text()) };
}

/**
 * „O X % výhodnejšie“: porovnanie s cenou, ktorú odporúča dodávateľ (Diana 31. 12. 2026: chce aj tieto).
 * Na webe musí byť pri nich „oproti odporúčanej cene“ (akcia_typ = 'odporucana').
 * Rovnaká veta pri najvyššej cene za dva roky (HistoricalMax) sa neuznáva, ten popis by nebol pravdivý.
 * @returns {{ pct: number|null, povodna: number|null }}
 */
export function odporucanaZHtmlNotino(html) {
  const nic = { pct: null, povodna: null };
  const s = String(html || '');
  const obal = cheerio.load(s)('[data-testid="originalPriceDiscountWrapper"]').first();
  const m = obal.text().match(/O\s*(\d+)\s*%\s*výhodnejšie/i);
  const povodna = m && cenaZTextu(obal.find('[data-testid="originalPriceWrapper"]').first().text());
  if (!povodna) return nic;
  const typy = [...s.matchAll(/"originalPrice":\{"__typename":"OriginalPrice","value":(\d+(?:\.\d+)?)[^}]*"type":"(\w+)"/g)]
    .filter(t => Math.abs(Number(t[1]) - povodna) < 0.005).map(t => t[2]);
  if (!typy.length || !typy.every(t => t === 'Recommended' || t === 'Converted')) return nic;
  return { pct: parseInt(m[1], 10), povodna };
}

/**
 * Vráti signál nedostupnosti produktu alebo null, ak je produkt dostupný.
 * Text "Predaj bol ukončený" je v prekladovom slovníku KAŽDEJ stránky Notina
 * ("pd.availability.disabled"), preto sa hľadá len VIDITEĽNÝ element (>text<)
 * alebo stav v Apollo cache. Spoločné pre scraper aj recheck.
 */
export function signalNedostupnostiNotino(html) {
  const s = String(html || '');
  const mState = s.match(/"state"\s*:\s*"(CannotBeBought|Discontinued|SaleEnded)"/);
  if (mState) return `state:${mState[1]}`;
  const mText = s.match(/>\s*predaj (?:bol )?ukon[cč]en[ýy]\s*</i);
  if (mText) {
    const okolie = s.slice(Math.max(0, mText.index - 90), mText.index + 90).replace(/\s+/g, ' ');
    return `text:predaj ukončený …${okolie}…`;
  }
  return null;
}
