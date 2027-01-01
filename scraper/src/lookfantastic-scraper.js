// Lookfantastic — výpredaj a sezónne zľavy (asi 60 strán po 25 produktov, bez triedenia podľa zľavy).
// Spoločný beh a prepínače (--dry-run, --limit N, --max-stran N): lekaren-beh.js.

import { ESHOP, VYPISY, extrahujVypis, spracujProdukt } from './adapters/lookfantastic.js';
import { spustiLekaren } from './lekaren-beh.js';

const STROP_STRAN = 150;   // poistka proti nekonečnému stránkovaniu

async function zberVypisu(stiahni, { maxStran }) {
  const mapa = new Map();
  for (const { url, sezonny } of VYPISY) {
    console.log(`  ${url}`);
    for (let n = 1; n <= Math.min(maxStran, STROP_STRAN); n++) {
      const vypis = extrahujVypis(await stiahni(n === 1 ? url : `${url}?pageNumber=${n}`), n);
      if (!vypis && n === 1 && sezonny) { console.log('    sezónna akcia teraz nie je'); break; }
      if (!vypis) { console.error(`CHYBA: strana ${n} sa nedala prečítať, asi sa zmenil web`); return { karty: [...mapa.values()], chyba: true }; }
      for (const k of vypis.karty) mapa.set(k.url, k);
      if (n === 1 || n % 10 === 0 || !vypis.dalsia) console.log(`    strana ${n}: spolu ${mapa.size} produktov`);
      if (!vypis.dalsia) break;
    }
  }
  return { karty: [...mapa.values()], chyba: false };
}

spustiLekaren({ eshop: ESHOP, pauzaMs: 1200, zberVypisu, spracuj: spracujProdukt })
  .catch(e => { console.error(e); process.exit(1); });
