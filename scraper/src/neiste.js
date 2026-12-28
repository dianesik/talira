// Produkty, pri ktorých si AI nie je istá kategóriou (Diana 28. 12. 2026):
//   nezverejnia sa a skúsia sa pri ďalšom behu; po MAX_POKUSOV behoch dostanú štítok s otázkou a čakajú v Nových.
//   Keď Diana kategóriu vyplní, produkt sa zverejní a jej odpoveď slúži AI ako príklad (poznamkyPreAi).
// Počítadlo je v tabuľke nastavenia: kľúč „neiste:<id>“, hodnota JSON { n, otazka, povodne }.
export const PREDPONA = 'neiste:';
export const MAX_POKUSOV = 3;
export const STITOK_NEISTE = 'AI si nie je istá kategóriou';
export const STITOK_OTAZKA = 'otázka: kam patrí?';
const MAX_PRIKLADOV = 100;

export const maOtazku = r => (r?.stitky || []).includes(STITOK_OTAZKA);
export const zaradenie = r => `${r?.kategoria || ''}|${r?.podkategoria || ''}`;

/** @returns {Promise<Map<string, object>>} id produktu → záznam; pri chybe prázdna mapa */
export async function nacitajNeiste(supabase, log = console.log) {
  const out = new Map();
  try {
    for (let od = 0; ; od += 1000) {
      const { data, error } = await supabase.from('nastavenia').select('kluc, hodnota')
        .like('kluc', `${PREDPONA}%`).order('kluc').range(od, od + 999);
      if (error) throw error;
      for (const r of data || []) {
        try { out.set(r.kluc.slice(PREDPONA.length), JSON.parse(r.hodnota)); } catch { /* poškodený záznam ignoruj */ }
      }
      if (!data || data.length < 1000) break;
    }
  } catch (e) { log(`  WARN: neisté zaradenia sa nenačítali: ${e.message}`); }
  return out;
}

export async function ulozNeiste(supabase, id, zaznam) {
  const { error } = await supabase.from('nastavenia')
    .upsert([{ kluc: PREDPONA + id, hodnota: JSON.stringify(zaznam) }], { onConflict: 'kluc' });
  return error || null;
}

export async function zmazNeiste(supabase, id) {
  await supabase.from('nastavenia').delete().eq('kluc', PREDPONA + id);
}

/** Dianine odpovede: produkty s otázkou, ktoré sú už zverejnené s kategóriou. */
export async function nacitajOdpovede(supabase, neiste, log = console.log) {
  const ids = [...neiste].filter(([, v]) => v.otazka).map(([id]) => id).slice(-MAX_PRIKLADOV);
  if (!ids.length) return [];
  const { data, error } = await supabase.from('scraper_produkty').select('id, produkt, kategoria, podkategoria')
    .eq('status', 'published').in('id', ids);
  if (error) { log(`  WARN: odpovede na otázky sa nenačítali: ${error.message}`); return []; }
  return (data || []).filter(r => r.kategoria && r.podkategoria);
}
