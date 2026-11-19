// Konfigurácia vylúčení — edituj podľa potreby, zmeny sa prejavia pri ďalšom spustení.
// Platí pre oba scrapery (Alza aj Notino).

// ─── Klúčové slová v názve produktu (case-insensitive, stačí časť slova) ───────
export const VYLUCENE_SLOVA = [
  'audiokniha', 'komiks', 'manga',
];

// ─── Potreby pre zvieratá (krmivo, pamlsky, stelivo…) — Talira ich nechce ───────
// Platí pre všetky e-shopy. Kontroluje sa názov produktu (case-insensitive, bez diakritiky).
// Vzory sú regulárne výrazy; pridaj ďalšie podľa potreby.
export const VYLUCENE_ZVIERATA = [
  /(?<![\p{L}])(?:pre (?:psov|psa|mačky|macky|mačku|mačiatka|šteňatá|stenata|zvieratá|zvierata|domáce zvieratá|hlodavce|vtáky|ryby))(?![\p{L}])/u,
  /(?<![\p{L}])(?:psov|psí|psia|psie|mačiek|mačací|mačacie|zvierat|zvieratá)(?![\p{L}])/u,
  /(?<![\p{L}])(?:krmivo|granule|kapsičky|kapsicky|pamlsky|stelivo|obojok|vodítko)(?![\p{L}])/u,
  /(?<![\p{L}])(?:whiskas|pedigree|felix|sheba|purina|brit care|perfect fit|dreamies|kitekat|chappi|cesar|friskies|gourmet|gourmer|dentastix|hill'?s|royal canin|acana|orijen|josera|eukanuba|catsan)(?![\p{L}])/u,
];

// ─── Predpony názvu (Alza formátuje ako "Kategória: Produkt") ────────────────
// Príklad: "Kniha: Harry Potter" → vylúčené kvôli predpone "Kniha:"
export const VYLUCENE_PREDPONY = [
  'Kniha:', 'CD:', 'DVD:', 'Vinyl:', 'Blu-ray:', 'Film:',
  'Softvér:', 'Počítačová hra:', 'Konzolová hra:', 'Hra na PC:',
  'Hra na Xbox:', 'Hra na PlayStation:',
];

// ─── Kategórie pre Alza discovery (vynechajú sa celé kategórie) ─────────────
// Porovnáva sa s názvom kategórie (case-insensitive, stačí obsahovať).
export const VYLUCENE_KATEGORIE_ALZA = [
  'Knihy', 'Hudba', 'Filmy', 'Hry', 'Softvér', 'Počítačové hry',
];

// ─── Značky pre Notino (vynechajú sa všetky produkty tej značky) ────────────
// Príklad: ['Farmasi', 'Avon']
export const VYLUCENE_ZNACKY_NOTINO = [];

// ─── Povolené značky pre kategóriu Parfémy ───────────────────────────────────
// Ak je zoznam neprázdny, produkty z tejto kategórie sa uložia LEN ak ich názov
// obsahuje aspoň jednu z týchto značiek (case-insensitive).
// Arabské a neznáme značky (Lattafa, Al Haramain, Rasasi…) sa tým automaticky vynechajú.
// Nechaj prázdne [] ak chceš povoliť všetky značky.
export const POVOLENE_ZNACKY_PARFUMY = [
  // ─── Luxusné ─────────────────────────────────────────────────────────────
  'Chanel', 'Dior', 'Christian Dior', 'Hermès', 'Guerlain', 'Tom Ford',
  'Jo Malone', 'Byredo', 'Maison Margiela', 'Diptyque', 'Le Labo',
  'Acqua di Parma', 'Creed', "Penhaligon's", 'Clive Christian',
  // ─── Designer ─────────────────────────────────────────────────────────────
  'Yves Saint Laurent', 'YSL', 'Saint Laurent',
  'Givenchy', 'Lancôme', 'Paco Rabanne', 'Rabanne',
  'Carolina Herrera', 'Versace', 'Dolce & Gabbana', 'Dolce&Gabbana',
  'Giorgio Armani', 'Armani', 'Hugo Boss', 'BOSS',
  'Burberry', 'Calvin Klein', 'Marc Jacobs',
  'Viktor & Rolf', 'Viktor&Rolf', 'Mugler', 'Thierry Mugler',
  'Jean Paul Gaultier', 'Issey Miyake', 'Kenzo', 'Lacoste',
  'Ralph Lauren', 'Polo Ralph Lauren',
  'Narciso Rodriguez', 'Valentino', 'Gucci', 'Loewe',
  'Balenciaga', 'Alexander McQueen', 'Bottega Veneta',
  'Coach', 'Michael Kors', 'DKNY', 'Donna Karan',
  'Davidoff', 'Joop', 'Montblanc', 'Trussardi',
  'Escada', 'Lolita Lempicka', 'Nina Ricci',
  'Cacharel', 'Mexx', 'Azzaro', 'Boucheron',
  'Cartier', 'Bulgari', 'Bvlgari', 'Chopard',
  'Salvatore Ferragamo', 'Ferragamo',
  'Dolce', 'Gabbana',
  // ─── Niche / Prémiové ─────────────────────────────────────────────────────
  'Juliette Has a Gun', 'Atelier Cologne', 'Memo Paris',
  'Mancera', 'Montale', 'Nishane', 'Initio',
  // ─── SK/CZ obľúbené ───────────────────────────────────────────────────────
  'Antonio Banderas', 'David Beckham', 'Beckham',
  'Britney Spears', 'Paris Hilton',
];

// ─────────────────────────────────────────────────────────────────────────────

// ─── Automatické priradenie podkategórie podľa kľúčových slov v názve ───────
// Edituj podľa potreby — poradie rozhoduje (prvý match vyhráva).
// Každé pravidlo: { keywords: [...], podkategoria: '...' }
export const PODKATEGORIE_MAP = [
  // Parfémy
  { keywords: ['parfum', 'parfém', 'eau de toilette', 'eau de parfum', 'eau de cologne', 'edt ', 'edp ', 'cologne', 'toilette', 'parfumovaná voda'], podkategoria: 'Parfémy' },
  // Pleťová kozmetika
  { keywords: ['pleťový krém', 'pleťová maska', 'sérum', 'anti-aging', 'anti-wrinkle', 'hydratačný krém', 'nočný krém', 'denný krém', 'očný krém', 'toner', 'micelárna'], podkategoria: 'Pleťová kozmetika' },
  // Telová kozmetika
  { keywords: ['telové mlieko', 'telový krém', 'telový olej', 'sprchový gél', 'sprchový krém', 'kúpeľová soľ', 'kúpeľová pena', 'tělové'], podkategoria: 'Telová kozmetika' },
  // Vlasová kozmetika
  { keywords: ['šampón', 'kondicionér', 'vlasová maska', 'vlasový olej', 'vlasový sérum', 'na vlasy', 'pre vlasy', 'šampón'], podkategoria: 'Vlasová kozmetika' },
  // Dekoratívna kozmetika
  { keywords: ['rúž', 'rtěnka', 'make-up', 'foundation', 'tónovaný', 'maskara', 'lak na nechty', 'očné tiene', 'eyeliner', 'concealer', 'bronzer', 'rozjasňovač', 'blush'], podkategoria: 'Dekoratívna kozmetika' },
  // Dezodoranty
  { keywords: ['dezodorant', 'deodorant', 'antiperspirant'], podkategoria: 'Dezodoranty' },
  // Starostlivosť o telo — doplnky
  { keywords: ['masážny olej', 'masážny krém', 'kúpeľový olej'], podkategoria: 'Masáže a kúpele' },
];

/**
 * Podľa názvu produktu vráti odhadnutú podkategóriu (alebo null).
 * Pre fallback bez DB (iba string).
 * @param {string} nazov
 * @param {Array<{keywords: string[], podkategoria: string, kategoria?: string}>} [pravidla]
 * @returns {string|null}
 */
export function priradPodkategoriu(nazov = '', pravidla = null) {
  const zdroj = Array.isArray(pravidla) && pravidla.length > 0 ? pravidla : PODKATEGORIE_MAP;
  const n = nazov.toLowerCase();
  for (const { keywords, podkategoria } of zdroj) {
    if (Array.isArray(keywords) && keywords.some(kw => n.includes(kw.toLowerCase()))) return podkategoria;
  }
  return null;
}

/**
 * Podľa názvu produktu vráti { kategoria, podkategoria } z DB pravidiel.
 * Ak pravidlo obsahuje kategoria, overriduje URL-derivovanú kategóriu.
 * @param {string} nazov
 * @param {Array<{keywords: string[], podkategoria: string, kategoria?: string}>} pravidla
 * @returns {{ kategoria: string|null, podkategoria: string|null }}
 */
export function priradZPravidiel(nazov = '', pravidla) {
  if (!Array.isArray(pravidla) || pravidla.length === 0) return { kategoria: null, podkategoria: null };
  const n = nazov.toLowerCase();
  for (const { keywords, podkategoria, kategoria } of pravidla) {
    if (Array.isArray(keywords) && keywords.some(kw => n.includes(kw.toLowerCase()))) {
      return { kategoria: kategoria || null, podkategoria };
    }
  }
  return { kategoria: null, podkategoria: null };
}

// ─────────────────────────────────────────────────────────────────────────────

/** Potreby pre psov / mačky / iné zvieratá (podľa názvu). */
export function jeProduktPreZvierata(nazov = '') {
  const n = String(nazov).toLowerCase();
  return VYLUCENE_ZVIERATA.some(re => re.test(n));
}

/**
 * Vráti true ak má byť produkt vylúčený.
 * @param {{ produkt?: string, kategoria?: string, znacka?: string }} p
 */
export function jeVyluceny({ produkt = '', kategoria = '', znacka = '' } = {}) {
  const n = produkt.toLowerCase();

  for (const slovo of VYLUCENE_SLOVA) {
    if (n.includes(slovo.toLowerCase())) return true;
  }
  if (jeProduktPreZvierata(produkt)) return true;
  for (const predpona of VYLUCENE_PREDPONY) {
    if (produkt.startsWith(predpona)) return true;
  }
  if (znacka && VYLUCENE_ZNACKY_NOTINO.some(z => z.toLowerCase() === znacka.toLowerCase())) {
    return true;
  }
  // Ak je kategória Parfémy (alebo produkt znie ako parfum) a máme allowlist,
  // skontroluj či je značka v zozname povolených
  if (POVOLENE_ZNACKY_PARFUMY.length > 0) {
    const nazovKat = kategoria.toLowerCase();
    const jeParfum = nazovKat.includes('parfum') || nazovKat.includes('parfém') || nazovKat === 'parfémy' ||
      n.includes('eau de toilette') || n.includes('eau de parfum') || n.includes('eau de cologne');
    if (jeParfum) {
      const zahrnuty = POVOLENE_ZNACKY_PARFUMY.some(z => {
        const zl = z.toLowerCase();
        return n.includes(zl) || (znacka && znacka.toLowerCase().includes(zl));
      });
      if (!zahrnuty) return true;
    }
  }
  return false;
}

/**
 * Vráti true ak je produkt povolený v danej parfumovej kategórii (podľa allowlistu).
 * Môžeš použiť aj samostatne, napr. pri filtrovaní zo Supabase.
 */
function norm(s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function jeParfumPovoleny(nazov = '') {
  if (POVOLENE_ZNACKY_PARFUMY.length === 0) return true;
  const n = norm(nazov);
  return POVOLENE_ZNACKY_PARFUMY.some(z => n.includes(norm(z)));
}

/**
 * Vráti true ak má byť celá Alza kategória preskočená.
 * @param {string} nazovKategorie
 */
export function jeVylucenaKategoriaAlza(nazovKategorie = '') {
  const k = nazovKategorie.toLowerCase();
  return VYLUCENE_KATEGORIE_ALZA.some(kat => k.includes(kat.toLowerCase()));
}
