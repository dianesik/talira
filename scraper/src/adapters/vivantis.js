import { parsePrice } from '../normalize.js';

// Extrahuje URL produktov z listing stranky.
export function extrahujUrlZListingu(html, categoryUrl) {
  const path = categoryUrl.replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*/, '');
  const escapedPath = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // [^"?#]+ allows slashes so nested paths like /parfumy/subcat/product.html are matched
  // Niektoré kategórie (Líčenie) majú produkty priamo v nadradenom adresári: /kozmetika/<nazov>.html
  const rodic = path.replace(/[^/]+\/$/, '');
  const escapedRodic = rodic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const vzor = rodic.length > 1 && rodic !== path
    ? `(?:${escapedPath}[^"?#]+|${escapedRodic}[^/"?#]+)`
    : `${escapedPath}[^"?#]+`;
  const regex = new RegExp(`href="(${vzor}\\.html)"`, 'g');
  const urls = [...html.matchAll(regex)].map(m => `https://www.vivantis.sk${m[1]}`);
  return [...new Set(urls)];
}

// Parsi detail stranku produktu.
// Vracia null ak produkt nema RRP alebo ziadna varianta nema aspon 1% zlavu.
export function extrahujDetail(html, url) {
  // 1. JSON-LD — najdi Product (prechádza všetky ld+json bloky, napr. BreadcrumbList môže byť prvý)
  let ld = null;
  let searchFrom = 0;
  while (true) {
    const ldStart = html.indexOf('application/ld+json', searchFrom);
    if (ldStart === -1) break;
    const contentStart = html.indexOf('>', ldStart) + 1;
    const contentEnd = html.indexOf('</script>', contentStart);
    if (contentEnd === -1) break;
    try {
      const parsed = JSON.parse(html.slice(contentStart, contentEnd));
      const candidate = Array.isArray(parsed)
        ? parsed.find(d => d['@type'] === 'Product')
        : (parsed['@type'] === 'Product' ? parsed : null);
      if (candidate) { ld = candidate; break; }
    } catch { /* skus dalsi blok */ }
    searchFrom = contentEnd;
  }

  if (!ld || !ld.offers) return null;

  // 2. Cistý text stranky (HTML tagy preč, &nbsp; → medzera)
  const textPlain = html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#160;/g, ' ')
    .replace(/[ \t]+/g, ' ');

  // Preskoc ukoncene produkty (predaj bol ukončený / sale ended)
  if (/predaj bol ukon[cč]en[ýy]|predaj ukon[cč]en[ýy]/i.test(textPlain)) return null;

  // 3. Kupon kod z textu stranky (plati pre vsetky varianty)
  const kuponMatch =
    textPlain.match(/s\s+kódom\s+"([A-Z0-9]{3,20})"/i) ||
    textPlain.match(/kódom\s+([A-Z]{2,}[A-Z0-9]{1,18})\b/i);
  const kupon_kod = kuponMatch ? kuponMatch[1].toUpperCase() : null;

  // 4. InStock varianty z JSON-LD
  const offers = Array.isArray(ld.offers) ? ld.offers : [ld.offers];
  const dostupne = offers.filter(o => o.availability?.includes('InStock') && o.price != null);
  if (dostupne.length === 0) return null;

  // 5. Prioritny pristup: StrikethroughPrice per-varianta v JSON-LD.
  //    Pouzivane ked Vivantis explicitne oznaci zlavu pre danu velkost.
  //    Medzi vsetkymi variantami s vlastnym RRP vyberieme tu s najvyssou zlavou.
  let bestDeal = null;
  let hladatFallback = true;

  for (const o of dostupne) {
    const priceSpec = Array.isArray(o.priceSpecification)
      ? o.priceSpecification
      : (o.priceSpecification ? [o.priceSpecification] : []);

    const strikeSpec = priceSpec.find(s =>
      s.priceType?.includes('StrikethroughPrice') || s.priceType?.includes('ListPrice')
    );
    if (!strikeSpec) continue;

    hladatFallback = false; // aspon jedna varianta ma vlastne RRP v JSON-LD

    const variantaRrp = Math.round(parseFloat(strikeSpec.price) * 100) / 100;
    const nova_cena   = Math.round(parseFloat(o.price) * 100) / 100;
    if (!variantaRrp || nova_cena <= 0 || nova_cena >= variantaRrp) continue;

    const zlavnenePercento = Math.floor(((variantaRrp - nova_cena) / variantaRrp) * 100);

    const saleSpec = priceSpec.find(s =>
      s.priceType?.includes('SalePrice') && parseFloat(s.price) < nova_cena
    );
    const cena_po_kupone  = saleSpec ? Math.round(parseFloat(saleSpec.price) * 100) / 100 : null;
    const kupon_zlava_perc = cena_po_kupone
      ? Math.round(((nova_cena - cena_po_kupone) / nova_cena) * 100) : null;

    if (!bestDeal || zlavnenePercento > bestDeal.zlavnenePercento) {
      bestDeal = { rrp: variantaRrp, nova_cena, zlavnenePercento, cena_po_kupone, kupon_zlava_perc };
    }
  }

  // 6. Fallback: ziadna varianta nema StrikethroughPrice v JSON-LD.
  //    Miesto najlacnejsieho offera pouzijeme CENU A RRP SPOLU z textu stranky —
  //    oboje plati pre rovnaku (default) variantu zobrazenú pri nacitani stranky.
  //    Vzor: "41,50 € Odporúčaná maloobchodná cena 49,50 €"
  if (hladatFallback) {
    // Cena moze byt aj bez desatiny ("89 €"), s desatinou ("41,50 €"), s tisicovou medzerou ("1 234 €")
    const cenaRrpMatch = textPlain.match(
      /(\d{1,4}(?:\s\d{3})*(?:,\d{2})?)\s*€\s+Odporúčaná maloobchodná cena\s+(\d{1,4}(?:\s\d{3})*(?:,\d{2})?)\s*€/i
    );
    if (cenaRrpMatch) {
      const nova_cena = parsePrice(cenaRrpMatch[1] + ' €');
      const pageRrp   = parsePrice(cenaRrpMatch[2] + ' €');

      if (nova_cena && pageRrp && nova_cena > 0 && nova_cena < pageRrp) {
        // Najdi zodpovedajuci offer v JSON-LD pre kuponovu cenu
        const matchOffer = dostupne.find(o => Math.abs(parseFloat(o.price) - nova_cena) < 0.02);
        let cena_po_kupone  = null;
        let kupon_zlava_perc = null;
        if (matchOffer) {
          const priceSpec = Array.isArray(matchOffer.priceSpecification)
            ? matchOffer.priceSpecification
            : (matchOffer.priceSpecification ? [matchOffer.priceSpecification] : []);
          const saleSpec = priceSpec.find(s =>
            s.priceType?.includes('SalePrice') && parseFloat(s.price) < nova_cena
          );
          cena_po_kupone  = saleSpec ? Math.round(parseFloat(saleSpec.price) * 100) / 100 : null;
          kupon_zlava_perc = cena_po_kupone
            ? Math.round(((nova_cena - cena_po_kupone) / nova_cena) * 100) : null;
        }

        bestDeal = {
          rrp: pageRrp,
          nova_cena,
          zlavnenePercento: Math.floor(((pageRrp - nova_cena) / pageRrp) * 100),
          cena_po_kupone,
          kupon_zlava_perc,
        };
      }
    }
  }

  if (!bestDeal) return null;

  // 7. Meno produktu a znacka
  const brand = typeof ld.brand === 'object' ? (ld.brand?.name || null) : (ld.brand || null);
  const name  = ld.name || null;
  if (!name) return null;
  const produkt = brand ? `${brand} - ${name}` : name;

  // 8. Obrazok
  const rawImage  = Array.isArray(ld.image) ? ld.image[0] : ld.image;
  const obrazok_url = typeof rawImage === 'string' ? rawImage : null;

  return {
    produkt,
    brand,
    url,
    obrazok_url,
    povodna_cena:      bestDeal.rrp,
    nova_cena:         bestDeal.nova_cena,
    zlavnene_percento: bestDeal.zlavnenePercento,
    kupon_kod,
    kupon_zlava_perc:  bestDeal.kupon_zlava_perc,
    cena_po_kupone:    bestDeal.cena_po_kupone,
  };
}

// Kupónové ceny jednotlivých variantov z JSON-LD: offer.url končí "?c=<kód>",
// SalePrice v priceSpecification = cena po kupóne. Vracia Map(kód lowercase → cena).
export function kuponoveCenyZJsonLd(html) {
  const mapa = new Map();
  let od = 0;
  for (;;) {
    const i = html.indexOf('application/ld+json', od);
    if (i === -1) break;
    const s = html.indexOf('>', i) + 1;
    const e = html.indexOf('</script>', s);
    if (e === -1) break;
    od = e;
    try {
      const parsed = JSON.parse(html.slice(s, e));
      const ld = Array.isArray(parsed) ? parsed.find(d => d['@type'] === 'Product') : parsed;
      if (!ld || ld['@type'] !== 'Product' || !ld.offers) continue;
      for (const o of Array.isArray(ld.offers) ? ld.offers : [ld.offers]) {
        const kod = (o.url || '').match(/[?&]c=([^&#]+)/)?.[1];
        if (!kod) continue;
        const specs = Array.isArray(o.priceSpecification) ? o.priceSpecification : (o.priceSpecification ? [o.priceSpecification] : []);
        const sale = specs.find(x => x.priceType?.includes('SalePrice') && parseFloat(x.price) < parseFloat(o.price));
        if (sale) mapa.set(kod.toLowerCase(), Math.round(parseFloat(sale.price) * 100) / 100);
      }
      break;
    } catch { /* ďalší blok */ }
  }
  return mapa;
}

/** Efektívna zľava (%) voči RRP: väčšia z priamej zľavy a zľavy po kupóne (napr. extra 10 % s kódom 10VIVA). */
export function efektivnaZlavaVivantis(detail) {
  const priama = Number(detail.zlavnene_percento) || 0;
  const rrp = Number(detail.povodna_cena);
  const poKupone = detail.cena_po_kupone && rrp > 0 && detail.cena_po_kupone < rrp
    ? Math.floor(((rrp - detail.cena_po_kupone) / rrp) * 100) : 0;
  return Math.max(priama, poKupone);
}
