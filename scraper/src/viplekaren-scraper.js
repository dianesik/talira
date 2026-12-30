import { ESHOP, VYPIS_URL, extrahujVypis, jeZostupne, spracujProdukt } from './adapters/viplekaren.js';
import { spustiLekaren } from './lekaren-beh.js';
import { MIN_ZLAVA_PERC } from './review-auto.js';
import { zlavaPerc } from './lekaren-liek.js';

// VIP lekáreň — zľavnené produkty (~1 500, 51 strán), zoradené od najväčšej zľavy. Číta sa len po prvú
// stranu, kde už nič nemá 40 % (bežne 3 strany). Spoločný beh a prepínače: lekaren-beh.js.

/** Zľava pri 30-dňovej cene nemôže byť väčšia než vo výpise, takže pod prahom netreba hľadať ďalej. */
async function zberVypisu(stiahni, { maxStran }) {
  const mapa = new Map();
  for (let n = 1, strany = 1; n <= Math.min(strany, maxStran); n++) {
    const vypis = extrahujVypis(await stiahni(n === 1 ? VYPIS_URL : `${VYPIS_URL}page/${n}/`));
    if (!vypis) { console.error(`CHYBA: strana ${n} sa nedala prečítať, asi sa zmenil web`); return { karty: [...mapa.values()], chyba: true }; }
    strany = vypis.strany;
    for (const k of vypis.karty) mapa.set(k.url, k);
    console.log(`  strana ${n}/${strany}: ${vypis.karty.length} produktov`);
    const najviac = Math.max(0, ...vypis.karty.map(k => zlavaPerc(k.nova, k.povodna)));
    if (najviac < MIN_ZLAVA_PERC && jeZostupne(vypis.karty)) break;
  }
  return { karty: [...mapa.values()], chyba: false };
}

spustiLekaren({ eshop: ESHOP, pauzaMs: 1200, zberVypisu, spracuj: spracujProdukt })
  .catch(e => { console.error(e); process.exit(1); });
