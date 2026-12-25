// Prečo je zľava v archíve (zlavy.archiv_dovod, migrácia 20261213_stitky):
//   rucne    — Diana v admine (scraper ju sám nevráti)
//   recheck  — recheck: nedostupné, kód neplatí, zľava klesla
//   nevidene — scraper ju v úspešnom behu nenašiel
//   stare    — 10+ dní ju nikto nevidel (archivuj-stare.js)
//   skoncene — uplynula platnosť (archivuj-skoncene.js)
//   cena     — scraper ju videl so zľavou pod 40 % (po-behu.js)
// Bez migrácie sa dôvod vynechá a zápis prebehne bez neho.
let bezDovodu = false;
const bez = ({ archiv_dovod, ...p }) => p;

/** filter = q => q.eq('id', 5) alebo q => q.in('id', [...]) */
export async function updateZlavy(supabase, patch, filter) {
  if (bezDovodu) return filter(supabase.from('zlavy').update(bez(patch)));
  const res = await filter(supabase.from('zlavy').update(patch));
  if (res.error && /archiv_dovod/i.test(res.error.message || '')) {
    bezDovodu = true;
    return filter(supabase.from('zlavy').update(bez(patch)));
  }
  return res;
}
