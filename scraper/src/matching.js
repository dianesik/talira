/**
 * Generovanie match key pre porovnanie produktov naprieč eshopmi.
 *
 * Formát kľúča: "brand|corename|typ|objem"  alebo  "brand|corename|typ|odtien"
 *
 * Príklady:
 *   "Chanel No.5 EDP 100ml"              + brand="Chanel"  →  matchKey="chanel|no5|edp|100ml"
 *   "CHANEL N°5 Eau de Parfum 100 ml"    + brand="Chanel"  →  matchKey="chanel|no5|edp|100ml"  ← MATCH
 *   "Dior Sauvage EDT 50ml"              + brand="Dior"    →  matchKey="dior|sauvage|edt|50ml"
 *
 *   familyKey (bez variantu):
 *   "chanel|no5|edp"  →  zoskupuje 50ml + 100ml + 200ml varianty
 *
 *   variantKlic:
 *   "100ml"  alebo  "208 Elegant Brown" (pre kozmetiku s odtieňmi)
 */

// Frázy → kódy typov (dlhšie frázy musia byť skôr — greedy matching)
const TYPY = [
  ['extrait de parfum',  'extrait'],
  ['eau de parfum',      'edp'],
  ['parfumovaná voda',   'edp'],
  ['parfumovana voda',   'edp'],
  ['eau de toilette',    'edt'],
  ['toaletná voda',      'edt'],
  ['toaletna voda',      'edt'],
  ['eau de cologne',     'edc'],
  ['kolínska voda',      'edc'],
  ['kolinska voda',      'edc'],
  ['hair mist',          'hair_mist'],
  ['body mist',          'body_mist'],
  ['body lotion',        'body_lotion'],
  ['telové mlieko',      'body_lotion'],
  ['telove mlieko',      'body_lotion'],
  ['shower gel',         'shower_gel'],
  ['sprchový gél',       'shower_gel'],
  ['sprchovaci gel',     'shower_gel'],
  ['šampón',             'shampoo'],
  ['sampon',             'shampoo'],
  ['kondicionér',        'conditioner'],
  ['kondicionér',        'conditioner'],
];

/**
 * Normalizuje text — diakritika, špeciálne znaky, lowercase.
 * N°5 → No5 (° sa mapuje na 'o', nie na prázdny reťazec)
 */
function _norm(s) {
  return s
    .toLowerCase()
    .replace(/[°º]/g, 'o')
    .replace(/[àáâäãåā]/g, 'a')
    .replace(/[èéêëē]/g, 'e')
    .replace(/[ìíîïī]/g, 'i')
    .replace(/[òóôöõøō]/g, 'o')
    .replace(/[ùúûüū]/g, 'u')
    .replace(/[ňńñ]/g, 'n')
    .replace(/[šśŝ]/g, 's')
    .replace(/[čćĉ]/g, 'c')
    .replace(/[žźẑ]/g, 'z')
    .replace(/[ýÿ]/g, 'y')
    .replace(/[řŗ]/g, 'r')
    .replace(/[ľĺ]/g, 'l')
    .replace(/[ťŧ]/g, 't')
    .replace(/[đ]/g, 'd')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function _extractVolume(text) {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*ml/i);
  if (!m) return null;
  return Math.round(parseFloat(m[1].replace(',', '.'))) + 'ml';
}

function _extractType(normText) {
  for (const [phrase, code] of TYPY) {
    if (normText.includes(_norm(phrase))) return code;
  }
  if (/\bedp\b/.test(normText)) return 'edp';
  if (/\bedt\b/.test(normText)) return 'edt';
  if (/\bedc\b/.test(normText)) return 'edc';
  if (/\bextrait\b/.test(normText)) return 'extrait';
  return null;
}

/**
 * Extrahuje kód odtieňa z konca názvu kozmetiky.
 * Odtieň býva v zátvorkách začínajúcich číslom: "(208 Elegant Brown)", "(01 Nude)"
 * Zátvorkové s textom ako "(Eyeshadow Duochrome)" sa ignorujú.
 */
function _extractShade(text) {
  const m = text.match(/\((\d[^)]*)\)\s*$/);
  return m ? m[1].trim() : null;
}

/**
 * Generuje matching key z názvu produktu a brandu.
 *
 * @param {string} nazov  Plný názov produktu
 * @param {string} brand  Brand (voliteľný, ale silne odporúčaný)
 * @returns {{ matchKey: string, familyKey: string, variantKlic: string|null } | null}
 *   matchKey   = presný identifikátor variantu (s objemom / odtieňom)
 *   familyKey  = identifikátor rodiny produktov (bez objemu / odtieňa)
 *   variantKlic = čo robí tento variant špeciálnym ("100ml", "208 Elegant Brown", alebo null)
 */
export function generujMatchKey(nazov, brand) {
  if (!nazov) return null;

  // Formát "Brand - Produkt opis" → použi len relevantnú časť za " - "
  let nazovSkrateny = nazov;
  const dashIdx = nazov.indexOf(' - ');
  if (dashIdx > 0) {
    const pred = nazov.slice(0, dashIdx).trim();
    const po   = nazov.slice(dashIdx + 3).trim();
    const druhy = po.indexOf(' - ');
    nazovSkrateny = brand && pred.toLowerCase().includes((brand || '').toLowerCase())
      ? (druhy > 0 ? po.slice(0, druhy) : po)
      : nazov;
  }

  // Extrahuj odtieň PRED normalizáciou (zátvorkové sa po norme stratia)
  const shade = _extractShade(nazovSkrateny);
  const nazovBezOdtiena = shade
    ? nazovSkrateny.replace(/\(\d[^)]*\)\s*$/, '').trim()
    : nazovSkrateny;

  const volume = _extractVolume(nazovBezOdtiena);
  let text = _norm(nazovBezOdtiena);
  const type = _extractType(text);

  // Odstráň brand
  if (brand) {
    const brandEsc = _norm(brand).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp('\\b' + brandEsc + '\\b', 'g'), '').trim();
  }

  // Odstráň typ frázy
  for (const [phrase] of TYPY) {
    text = text.replace(_norm(phrase), ' ').trim();
  }

  // Odstráň objem a standalone kódy
  text = text.replace(/\d+\s*ml/gi, ' ').trim();
  text = text.replace(/\b(edp|edt|edc|parfum|extrait)\b/gi, ' ').trim();

  // Core name — zlep medzery, len alfanumerika
  const coreName = text.replace(/\s+/g, '').replace(/[^a-z0-9]/g, '');

  const brandNorm = brand
    ? _norm(brand).replace(/\s+/g, '').replace(/[^a-z0-9]/g, '')
    : null;

  // Family = brand + coreName + type (BEZ objemu a odtieňa)
  const familyParts = [brandNorm, coreName || null, type].filter(Boolean);

  // Variant dimenzia
  const variantKlic = volume || shade || null;
  const variantNorm = volume
    ? volume
    : shade ? _norm(shade).replace(/\s+/g, '').replace(/[^a-z0-9]/g, '') : null;

  // Match key = family + variant (ak existuje)
  const matchParts = variantNorm ? [...familyParts, variantNorm] : [...familyParts];

  if (matchParts.length < 2) return null;

  const matchKey  = matchParts.join('|');
  const familyKey = familyParts.length >= 2 ? familyParts.join('|') : matchKey;

  return { matchKey, familyKey, variantKlic };
}
