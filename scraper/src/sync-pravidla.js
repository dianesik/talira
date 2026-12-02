// Poistky pre sync-skener-do-zliav.js (čisté funkcie, testované).

const MAX_DEAKTIVACIA_PCT = 30;
const MIN_PRE_POISTKU = 10;

/**
 * Ktoré aktívne zľavy jedného e-shopu vypnúť, lebo nie sú v dávke.
 * Ak by to bola veľká časť ponuky (čiastočná alebo pokazená dávka), nevypne nič a vráti dôvod.
 * @returns {{ ids: number[], stop: string|null }}
 */
export function naDeaktivaciu(existujuce, urlVDavke, { povolHromadne = false } = {}) {
  const aktivne = existujuce.filter(r => r.je_aktivna);
  const ids = aktivne.filter(r => !urlVDavke.has(r.odkaz_url)).map(r => r.id);
  const pct = aktivne.length ? ids.length / aktivne.length * 100 : 0;
  if (!povolHromadne && ids.length >= MIN_PRE_POISTKU && pct > MAX_DEAKTIVACIA_PCT) {
    return { ids: [], stop: `vyplo by sa ${ids.length} z ${aktivne.length} aktívnych zliav — ak je to správne, spusti s --povol-hromadne` };
  }
  return { ids, stop: null };
}

/**
 * Neaktívnu zľavu sync sám nezapína: vypol ju recheck (vypredané, drahšie) alebo admin
 * a v skeneri je stále stará cena.
 */
export function smieAktualizovat(existujuca, { obnov = false } = {}) {
  return obnov || existujuca.je_aktivna !== false;
}
