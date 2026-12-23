// About You (aboutyou.sk) — čisté funkcie (testy v scraper/test/aboutyou.test.js).
// Výpisy sú SSR, každý má 30 kariet <li data-testid="productTileTracker-ID">.
import * as cheerio from 'cheerio';

export const ESHOP = 'About You';
export const ZAKLAD_URL = 'https://www.aboutyou.sk';

/** „1 139,00 €“ → 1139; bez ceny null. */
export function cena(text) {
  const m = String(text || '').replace(/[\s  ]/g, '').match(/(\d[\d.]*,\d{2})€/);
  return m ? parseFloat(m[1].replace(/\./g, '').replace(',', '.')) : null;
}

/** Zľava v celých percentách nadol (39,7 % nie je 40 %). */
export const zlava = (nova, zaklad) =>
  nova > 0 && zaklad > nova ? Math.floor((1 - nova / zaklad) * 100 + 1e-6) : 0;

const POHLAVIE = { zeny: 'ženy', muzi: 'muži', deti: 'deti' };

/** Pohlavie a druh z adresy výpisu: /c/muzi/vypredaj/bundy/zimne-bundy-101315 */
export function kategoriaZUrl(url) {
  const casti = new URL(url, ZAKLAD_URL).pathname.split('/').filter(Boolean).slice(1).map(c => c.replace(/-\d+$/, ''));
  const i = casti.indexOf('vypredaj');
  const druh = casti.slice(i >= 0 ? i + 1 : 1).map(c => c.replace(/-/g, ' '));
  return { pohlavie: POHLAVIE[casti[0]] || null, druh: druh.join(' / ') || null };
}

/** Produkty z HTML výpisu. */
export function extrahujKarty(html) {
  const $ = cheerio.load(html);
  const karty = [];
  $('li[data-testid^="productTileTracker-"]').each((_, li) => {
    const k = $(li);
    const t = id => k.find(`[data-testid="${id}"]`).first();
    const href = k.find('a[href^="/p/"]').first().attr('href');
    const cenaText = t('finalPrice').text();
    const nova = cena(cenaText);
    if (!href || !nova) return;
    const povodna = cena(t('originalPrice').text());
    const min30 = cena(t('lowestProductPrice30D').text());
    const img = t('productImageView').attr('src') || null;
    const velkosti = t('SizesContainer').text().match(/Dostupné veľkosti:\s*(.+)/)?.[1];
    karty.push({
      id: k.attr('data-testid').replace('productTileTracker-', ''),
      znacka: t('brandName').text().trim(),
      nazov: t('productName').text().trim(),
      url: new URL(href.split('?')[0], ZAKLAD_URL).href,
      obrazok: img && /^https:\/\/cdn\.aboutstatic\.com\//.test(img) ? img : null,
      cena: nova,
      od: /(^|\s)od\s/i.test(cenaText),          // „od 17,45 €“: cena platí len pre niektoré veľkosti
      povodna,
      min30,
      zlavaPovodna: zlava(nova, povodna),
      // bez 30-dňovej ceny sa skutočná zľava nedá overiť → 0; základ nikdy nie je vyšší než pôvodná cena
      zlava30: min30 ? zlava(nova, povodna ? Math.min(min30, povodna) : min30) : 0,
      velkosti: velkosti ? velkosti.split(',').map(v => v.trim()).filter(Boolean) : [],
    });
  });
  return karty;
}
