// Výsledok behu pre „Denník scraperov“ v admine. Ukladá sa do nocny_behy.sprava ako riadky so začiatkom „» “
// (ostatné riadky sú problémy a upozornenia), takže netreba novú migráciu.
export const ZNAK = '» ';

/** Kontrola cien: zo súhrnov recheck.js spraví jeden riadok na e-shop. */
export function zhrnutieRechecku(riadky) {
  const out = [];
  for (const r of riadky) {
    const m = r.match(/RECHECK SÚHRN \((.+?)\): skontrolovaných (\d+), stiahnutých (\d+), aktualizovaných (\d+)/);
    if (m) out.push(`${ZNAK}${m[1]}: overených ${m[2]}, stiahnutých ${m[3]}, zmenená cena ${m[4]}`);
  }
  return out;
}

/** Zber nových: počty z databázy, rovnaké pre každý e-shop. */
export async function zhrnutieZberu(sb, eshop, od) {
  const pocet = async f => {
    const { count, error } = await f(sb.from('scraper_produkty').select('*', { count: 'exact', head: true }).eq('eshop', eshop));
    if (error) throw error;
    return count ?? 0;
  };
  const [najdene, nove, zverejnene, caka, vNovych] = await Promise.all([
    pocet(q => q.gte('naposledy_scrapnute', od)),
    pocet(q => q.gte('created_at', od)),
    pocet(q => q.gte('published_at', od)),
    pocet(q => q.eq('status', 'approved')),
    pocet(q => q.eq('status', 'new')),
  ]);
  return [`${ZNAK}nájdených ${najdene}, z toho nových ${nove}, zverejnených ${zverejnene}`,
    `${ZNAK}ostáva: v Nových ${vNovych}, čaká na publikovanie ${caka}`];
}
