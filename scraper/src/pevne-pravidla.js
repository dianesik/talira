// Pevné pravidlá zaradenia: pravidlá z admina (Podkategórie) s PORADÍM 1–9 majú prednosť pred AI.
//   - hľadá sa CELÉ slovo / slovné spojenie v názve aj popise (bez ohľadu na veľké písmená a diakritiku)
//   - kľúčové slovo začínajúce „-“ je výnimka: ak sa nájde, pravidlo neplatí (napr. -puzdro)
// Pravidlá s poradím 10 a viac ostávajú len zálohou, keď AI nič nenavrhne.

export const MAX_PORADIE_PEVNE = 9;
export const jePevne = r => Number(r.poradie) >= 1 && Number(r.poradie) <= MAX_PORADIE_PEVNE;

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ');
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const obsahuje = (text, slovo) => new RegExp(`(^|[^a-z0-9])${esc(slovo)}([^a-z0-9]|$)`).test(text);

/** Prvé pevné pravidlo (podľa poradia), ktoré na text sedí; inak null. */
export function pevnePravidlo(text, pravidla = []) {
  const t = norm(text);
  for (const r of pravidla.filter(jePevne).sort((a, b) => a.poradie - b.poradie)) {
    const slova = (r.keywords || []).map(k => String(k).trim()).filter(Boolean);
    const vynimky = slova.filter(k => k.startsWith('-')).map(k => norm(k.slice(1)));
    if (vynimky.some(v => v && obsahuje(t, v))) continue;
    if (slova.some(k => !k.startsWith('-') && obsahuje(t, norm(k)))) return { kategoria: r.kategoria, podkategoria: r.podkategoria };
  }
  return null;
}
