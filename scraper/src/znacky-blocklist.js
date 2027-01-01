// Jednotný brand filter (blocklist) pre všetky scrapery.
//
// Tabuľka `eshop_vylucene_znacky` (eshop, znacka) — scraper uloží VŠETKO,
// okrem produktov, ktorých značka je v zozname vylúčených pre daný e-shop.
// Spravuje sa v admin paneli → Filtre značiek.
//
// Načítanie je len čítanie z DB, takže funguje aj pri --dry-run (ak sú v .env
// SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY). Bez env vráti prázdny zoznam.

import { createClient } from '@supabase/supabase-js';

export const TABULKA_VYLUCENE = 'eshop_vylucene_znacky';

/** Názvy e-shopov presne tak, ako ich scrapery zapisujú do stĺpca `eshop`. */
export const ESHOPY_S_FILTROM = ['Notino', 'Vivantis', 'Teta Drogéria', 'Sport Vision', 'A3 Sport', 'Alza', 'Pilulka', 'Douglas', 'Medikament', 'VIP Lekáreň', 'Allegro', 'Benu Lekáreň', 'Lookfantastic'];

/** Normalizácia: bez diakritiky, lowercase, zjednotené medzery. */
export function normZnacka(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Zhoda celého slova — "Dove" nezachytí "Dovezené", "Nike" nezachytí "Nikel".
function obsahujeSlovo(text, znacka) {
  if (!text || !znacka) return false;
  return new RegExp(`(^|[^a-z0-9])${escapeRe(znacka)}([^a-z0-9]|$)`).test(text);
}

/**
 * Je produkt vylúčený blocklistom?
 * Ak má produkt vlastné pole `znacka`, porovnáva sa to; inak sa hľadá v názve produktu.
 * @param {{ znacka?: string, produkt?: string }} p
 * @param {string[]} vylucene  už normalizované značky (z nacitajVyluceneZnacky)
 */
export function jeVylucenaZnacka({ znacka = '', produkt = '' } = {}, vylucene = []) {
  if (!vylucene || vylucene.length === 0) return false;
  // Značka: z poľa znacka, inak z názvu „Značka - …“. Bez nej sa hľadá len na ZAČIATKU názvu –
  // inak by krátka značka „On“ vylúčila „Vans Slip-On“ alebo „Puma Always On“.
  const i = String(produkt || '').indexOf(' - ');
  const z = normZnacka(znacka || (i > 0 ? produkt.slice(0, i) : ''));
  const n = normZnacka(produkt);
  return vylucene.some(v => (z ? (z === v || obsahujeSlovo(z, v)) : (n === v || n.startsWith(v + ' '))));
}

function _klient(supabase) {
  if (supabase) return supabase;
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/**
 * Načíta vylúčené značky pre jeden e-shop.
 * @returns {Promise<string[]>} normalizované značky (prázdne pole pri chybe / bez env)
 */
export async function nacitajVyluceneZnacky(eshop, { supabase, log = console.log } = {}) {
  const sb = _klient(supabase);
  if (!sb) {
    log(`  WARN: chýbajú SUPABASE env — blocklist značiek (${eshop}) sa nenačíta, filter je vypnutý`);
    return [];
  }
  try {
    const { data, error } = await sb.from(TABULKA_VYLUCENE).select('znacka').eq('eshop', eshop);
    if (error) { log(`  WARN: ${TABULKA_VYLUCENE} (${eshop}): ${error.message}`); return []; }
    return [...new Set((data || []).map(r => normZnacka(r.znacka)).filter(Boolean))];
  } catch (e) {
    log(`  WARN: blocklist značiek (${eshop}): ${e.message}`);
    return [];
  }
}

/**
 * Načíta blocklisty všetkých e-shopov naraz.
 * @returns {Promise<Map<string, string[]>>} eshop → normalizované značky
 */
export async function nacitajVsetkyVyluceneZnacky({ supabase, log = console.log } = {}) {
  const mapa = new Map();
  const sb = _klient(supabase);
  if (!sb) return mapa;
  try {
    const { data, error } = await sb.from(TABULKA_VYLUCENE).select('eshop, znacka');
    if (error) { log(`  WARN: ${TABULKA_VYLUCENE}: ${error.message}`); return mapa; }
    for (const r of Array.isArray(data) ? data : []) {
      const z = normZnacka(r.znacka);
      if (!r.eshop || !z) continue;
      if (!mapa.has(r.eshop)) mapa.set(r.eshop, []);
      mapa.get(r.eshop).push(z);
    }
  } catch (e) {
    log(`  WARN: blocklist značiek: ${e.message}`);
  }
  return mapa;
}
