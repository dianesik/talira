// Striedanie značiek Notina: každý beh začne tými, ktoré boli na rade najdávnejšie.
// Stav je v logs/notino-znacky.json: { značka: { kedy: ISO čas, adresy: ['mugler', 'thierry-mugler'] } }.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZNACKY } from './config.notino.js';

const SUBOR = fileURLToPath(new URL('../logs/notino-znacky.json', import.meta.url));

export function nacitajStav(subor = SUBOR) {
  try { return JSON.parse(readFileSync(subor, 'utf8')) || {}; } catch { return {}; }
}

/** Najprv značky, ktoré ešte neboli, potom od najstaršej. */
export const zoradZnacky = (znacky, stav) =>
  [...znacky].sort((a, b) => (stav[a]?.kedy || '').localeCompare(stav[b]?.kedy || ''));

/** Prvá časť adresy produktu: /thierry-mugler/angel/p-1/ → 'thierry-mugler' */
export const adresaZnacky = url => String(url || '').replace(/^https?:\/\/[^/]+/, '').split('/')[1] || '';

/** Zapíše, že značka je celá prejdená. */
export function oznacHotovu(znacka, urls, { subor = SUBOR, teraz = new Date() } = {}) {
  const stav = nacitajStav(subor);
  stav[znacka] = { kedy: teraz.toISOString(), adresy: [...new Set([znacka, ...urls.map(adresaZnacky)])] };
  mkdirSync(dirname(subor), { recursive: true });
  writeFileSync(subor, JSON.stringify(stav, null, 1));
}

/**
 * Pre archiváciu nevidených (deaktivuj-nevidene.js): true = značka produktu v behu od `od` nebola na rade,
 * takže sa nedá povedať, že zľava zmizla. Jej cenu stráži denný recheck.
 */
export function mimoPoradia(od, { stav = nacitajStav(), znacky = ZNACKY } = {}) {
  return z => {
    const a = adresaZnacky(z.odkaz_url);
    const znacka = znacky.find(x => x === a || stav[x]?.adresy?.includes(a));
    return !!znacka && !((stav[znacka]?.kedy || '') >= od);
  };
}
