// Douglas.sk — čisté funkcie (testy v scraper/test/douglas.test.js).
// Stránka /sk/c/sale/05 je SSR: celý výsledok vyhľadávania je v <script id="state-body">
// ako window.__INITIAL_STATE__ = {...}; cesta search.result.{products, pagination}.

export const ESHOP = 'Douglas';
export const ZAKLAD_URL = 'https://www.douglas.sk';

/** Vytiahne objekt __INITIAL_STATE__ (vyváži zátvorky, reťazce s úvodzovkami preskočí). */
export function extrahujStav(html) {
  const m = String(html || '').match(/<script[^>]*id="state-body"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  const s = m[1];
  const z = s.indexOf('{');
  if (z < 0) return null;
  let hlbka = 0, vRetazci = false, escape = false;
  for (let k = z; k < s.length; k++) {
    const c = s[k];
    if (vRetazci) {
      if (escape) escape = false;
      else if (c === '\\') escape = true;
      else if (c === '"') vRetazci = false;
      continue;
    }
    if (c === '"') vRetazci = true;
    else if (c === '{') hlbka++;
    else if (c === '}' && --hlbka === 0) {
      try { return JSON.parse(s.slice(z, k + 1)); } catch { return null; }
    }
  }
  return null;
}

/** { produkty, strany, celkom } zo stránky výpisu, alebo null keď stránka nemá dáta. */
export function extrahujVypis(html) {
  const r = extrahujStav(html)?.search?.result;
  if (!r || !Array.isArray(r.products)) return null;
  return { produkty: r.products, strany: r.pagination?.totalPages ?? null, celkom: r.pagination?.totalResults ?? null };
}

const POHLAVIE = { 'pre ženy': 'dámske', 'pre mužov': 'pánske', unisex: 'unisex' };
// Typ parfumu podľa druhu produktu od Douglasu (rovnaké hodnoty ako ai-oprav.js)
const TYP_PARFUMU = [
  [/^parfumová voda|^parfém|^extrait|^elixír|^parfum/i, 'EDP'],
  [/^toaletná voda/i, 'EDT'],
  [/^kolínska voda/i, 'EDC'],
  [/^telový sprej|^vlasový parfum|^telová vôňa/i, 'Telová vôňa'],
];

/** Pohlavie z textu obrázka: „Parfumová voda pre Pre mužov Armani …“. */
export function pohlavieZAltu(alt) {
  const m = String(alt || '').match(/\bpre (Pre ženy|Pre mužov|Unisex)\b/i);
  return m ? POHLAVIE[m[1].toLowerCase()] : null;
}

/** „Značka - riadok názov variant“, bez opakovania častí, ktoré už v názve sú. */
export function nazovProduktu(p) {
  const znacka = String(p.brand?.name || '').trim();
  // bez názvu produktu (len „100 ml“) aspoň druh: „Angel Schlesser - Parfumová voda 100 ml“
  const druh = !p.brandLine?.name && !p.baseProductName ? p.classifications?.[0]?.name : null;
  const casti = [];
  for (const c of [p.brandLine?.name, p.baseProductName, druh, p.name]) {
    const t = String(c || '').replace(/\bonesize\b/gi, '').trim();
    if (!t) continue;
    const doteraz = casti.join(' ').toLowerCase();
    if (doteraz.includes(t.toLowerCase())) continue;
    // nasledujúca časť už obsahuje predošlú (riadok „B77“ + názov „B77 Just Daily…“)
    if (casti.length && t.toLowerCase().startsWith(casti[casti.length - 1].toLowerCase())) casti.pop();
    casti.push(t);
  }
  const zvysok = casti.join(' ').replace(/\s{2,}/g, ' ').trim();
  return znacka ? (zvysok ? `${znacka} - ${zvysok}` : znacka) : zvysok;
}

const zaokruhli = x => Math.round(x * 100) / 100;

/**
 * Produkt z výpisu → riadok pre scraper. % zľavy voči pôvodnej cene Douglasu (ako pri ostatných e-shopoch);
 * najnižšia cena za 30 dní je v `najnizsia_30d` a % voči nej v `zlava_voci_najnizsej`.
 */
export function spracujProdukt(p) {
  const cena = Number(p?.price?.value);
  const povodna = Number(p?.price?.originalValue);
  if (!p?.url || !Number.isFinite(cena) || cena <= 0) return null;
  const maZlavu = Number.isFinite(povodna) && povodna > cena;
  const najnizsia = Number(p.price.lowestValue);
  const druh = String(p.classifications?.[0]?.name || '').trim();
  const typ = (TYP_PARFUMU.find(([re]) => re.test(druh)) || [])[1] || null;
  const pohlavie = pohlavieZAltu(p.imagesAltText);
  const jeParfum = !!typ;
  return {
    id: String(p.code),
    produkt: nazovProduktu(p),
    znacka: p.brand?.name || null,
    url: ZAKLAD_URL + p.url,
    obrazok_url: p.images?.[0]?.url || null,
    nova_cena: zaokruhli(cena),
    povodna_cena: maZlavu ? zaokruhli(povodna) : null,
    zlavnene_percento: maZlavu ? Math.round((1 - cena / povodna) * 100) : 0,
    najnizsia_30d: Number.isFinite(najnizsia) && najnizsia > 0 ? zaokruhli(najnizsia) : null,
    zlava_voci_najnizsej: Number.isFinite(najnizsia) && najnizsia > cena ? Math.round((1 - cena / najnizsia) * 100) : 0,
    // len skladom: AVAILABLE_IN_FUTURE (na webe „Momentálne nedostupné“) / SOLD_OUT = vypredané;
    // navyše stav skladu nesmie byť outOfStock (poistka, keby Douglas poslal nesúlad)
    dostupny: p.availability?.code === 'AVAILABLE' && p.stock?.stockLevelStatus !== 'outOfStock',
    marketplace: !!p.marketplaceProduct,
    druh,
    popis: [druh, p.imagesAltText].filter(Boolean).join(' | ') || null,
    kategoria: jeParfum ? 'parfémy' : null,
    podkategoria: jeParfum ? pohlavie : null,
    typ_parfumu: typ,
  };
}
