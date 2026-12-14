// Varianty produktu (odtiene, veľkosti balenia…): na web patria len tie, ktoré sú samy vo veľkej zľave.
// Diana 2026-12-14: „keď je iba jeden variant vo veľkej zľave, nech ostatné tam nie sú“ (Notino Smashbox:
// odtieň Dark −69 %, ďalších 14 odtieňov za plnú cenu). Pravidlo platí pre všetky scrapery (docs/scrapery.md).
import { MIN_ZLAVA_PERC } from './review-auto.js';

const num = x => (x == null || x === '' ? null : Number(x));

/**
 * Nechá len varianty so zľavou aspoň `min` %. Variant bez vlastnej pôvodnej ceny sa porovná s pôvodnou
 * cenou produktu (odtiene mávajú rovnakú odporúčanú cenu). Varianty bez cien (napr. veľkosti oblečenia)
 * sa nechajú tak, lebo sa nedajú posúdiť.
 * @returns {Array|null} null = variantov netreba (ostal žiadny alebo len ten, na ktorý vedie odkaz produktu)
 */
export function lenZlavneneVarianty(varianty, { povodna_cena, odkaz_url } = {}, min = MIN_ZLAVA_PERC) {
  if (!Array.isArray(varianty) || !varianty.length) return varianty ?? null;
  const ref = num(povodna_cena);
  const sCenou = varianty.filter(v => num(v.nova) > 0);
  if (!sCenou.length) return varianty;
  const ok = varianty.filter(v => {
    const nova = num(v.nova);
    if (!(nova > 0)) return false;
    const stara = num(v.stara) > nova ? num(v.stara) : ref;
    return stara > 0 && Math.round((1 - nova / stara) * 100) >= min;
  });
  if (!ok.length) return null;
  if (ok.length === 1 && (!ok[0].url || ok[0].url === odkaz_url)) return null;
  return ok;
}
