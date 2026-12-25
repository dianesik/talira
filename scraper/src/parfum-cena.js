// Parfumy: na web patria len tie, ktoré stoja menej než 1 € za 1 ml (Diana 2026-12-25): 100 ml pod 100 €, 50 ml pod 50 €.
// Platí pre všetky scrapery (store.js) a znova pred zverejnením (publikuj-auto.js).
// Počíta sa cena, ktorú zákazník zaplatí (s kódom, ak ho produkt má).

const NAZOV_PARFUMU = /(^|[^\p{L}])(edp|edt|edc)([^\p{L}]|$)|eau de (parfum|toilette|cologne)|parfum(ovan|ov)[áa] voda|toaletn[áa] voda|kol[íi]nska voda|extrait de parfum/iu;
const NIE_PARFUM = /sprchov|mydlo|deodorant|antiperspirant|telov[éeýy] (mlieko|kr[ée]m)|šamp[óo]n|difuz[ée]r|svie[čc]k/i;

/** Je to parfum? Podľa kategórie, typu alebo názvu. */
export function jeParfum(r) {
  if (NIE_PARFUM.test(r.produkt || '')) return false;
  if (/^parf[ée]m/i.test(r.kategoria || '')) return true;
  if (/^(EDP|EDT|EDC)$/i.test(r.typ_parfumu || '')) return true;
  return NAZOV_PARFUMU.test(r.produkt || '');
}

/** Objem v ml z textu: „EdP 50 ml“ → 50, „3 × 30 ml“ → 90, „7,5ml“ → 7.5; pri sade platí prvý objem (parfum). */
export function objemMl(text) {
  const m = String(text || '').match(/(?:(\d{1,2})\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*ml(?![\p{L}])/iu);
  if (!m) return null;
  const ml = parseFloat(m[2].replace(',', '.')) * (m[1] ? Number(m[1]) : 1);
  return ml > 0 ? ml : null;
}

const cenaRiadku = r => Number(r.kupon_kod && r.cena_po_kupone != null ? r.cena_po_kupone : r.nova_cena);

/** true = parfum, pri ktorom poznáme objem a 1 ml stojí 1 € alebo viac. */
export function parfumDrahy(r) {
  if (!jeParfum(r)) return false;
  const ml = Number(r.objem_ml) || objemMl(r.produkt);
  return !!ml && cenaRiadku(r) >= ml;
}

/**
 * Pravidlo pri ukladaní: vráti riadok (s variantmi, ktoré prešli), alebo { dovod } keď sa parfum neuloží.
 * Bez známeho objemu sa pravidlo nedá overiť, preto sa taký parfum tiež neuloží.
 */
export function ohranicParfum(r) {
  if (!jeParfum(r)) return { riadok: r };
  const ml = Number(r.objem_ml) || objemMl(r.produkt);
  const varianty = Array.isArray(r.varianty) ? r.varianty : null;
  const objemVariantu = v => objemMl(v.nazov) || ml;
  if (!ml && !varianty?.some(objemVariantu)) return { dovod: 'neznámy objem' };
  if (ml && cenaRiadku(r) >= ml) return { dovod: `1 ml stojí 1 € alebo viac (${cenaRiadku(r)} € / ${ml} ml)` };
  if (!varianty) return { riadok: r };
  return { riadok: { ...r, varianty: varianty.filter(v => !(Number(v.nova) > 0) || (objemVariantu(v) && Number(v.nova) < objemVariantu(v))) } };
}
