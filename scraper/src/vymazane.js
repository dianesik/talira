// Produkty, ktoré Diana zmazala v admine, sa už nesmú vrátiť. Admin po zmazaní zapíše do tabuľky
// `nastavenia` riadok s kľúčom „vymazane:<odkaz>“; scrapery taký odkaz preskočia.
export const PREDPONA = 'vymazane:';

/** @returns {Promise<Set<string>>} odkazy zmazaných produktov; pri chybe prázdna množina */
export async function nacitajVymazane(supabase, log = console.log) {
  const out = new Set();
  try {
    for (let od = 0; ; od += 1000) {
      const { data, error } = await supabase.from('nastavenia').select('kluc')
        .like('kluc', `${PREDPONA}%`).order('kluc').range(od, od + 999);
      if (error) throw error;
      for (const r of data || []) out.add(r.kluc.slice(PREDPONA.length));
      if (!data || data.length < 1000) break;
    }
  } catch (e) {
    log(`  WARN: zoznam zmazaných produktov sa nenačítal: ${e.message}`);
  }
  return out;
}

export function jeVymazany(r, vymazane) {
  return [r.odkaz_url, r.alza_url, r.notino_url, r.url].some(u => u && vymazane.has(u));
}
