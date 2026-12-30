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

// Douglas občas uvádza nezmyselnú pôvodnú aj najnižšiu cenu naraz (make-up Clinique 30 ml: 48,94 € „z 210 €“).
// Bežné zľavy tu majú 40 až 55 %, vyššiu než toto preto neberieme.
export const MAX_VEROHODNA_ZLAVA = 70;

const zaokruhli = x => Math.round(x * 100) / 100;

/**
 * Produkt z výpisu → riadok pre scraper. „Pôvodná cena“ Douglasu je odporúčaná cena výrobcu (na stránke
 * produktu sa ani neukazuje prečiarknutá) a aktuálna cena býva vyššia než nedávne minimum, preto sa zľava
 * počíta len voči najnižšej cene za 30 dní. Percentá sa zaokrúhľujú nadol (39,7 % nie je 40 %).
 */
export function spracujProdukt(p) {
  const cena = Number(p?.price?.value);
  if (!p?.url || !Number.isFinite(cena) || cena <= 0) return null;
  const najnizsia = Number(p.price.lowestValue);
  // Douglas má pri časti produktov chybnú „najnižšiu cenu“ (napr. 205 € pri tovare s cenou 47,95 €),
  // preto sa porovnáva s nižšou z oboch cien.
  const povodna = Number(p.price.originalValue);
  const zaklad = povodna > 0 ? Math.min(najnizsia, povodna) : najnizsia;
  const maZlavu = Number.isFinite(zaklad) && zaklad > cena && (1 - cena / zaklad) * 100 <= MAX_VEROHODNA_ZLAVA;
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
    povodna_cena: maZlavu ? zaokruhli(zaklad) : null,
    zlavnene_percento: maZlavu ? Math.floor((1 - cena / zaklad) * 100 + 1e-6) : 0,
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
