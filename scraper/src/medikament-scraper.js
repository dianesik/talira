import { ESHOP, PAUZA_MS, VYPIS_URL, extrahujVypis, spracujProdukt } from './adapters/medikament.js';
import { spustiLekaren } from './lekaren-beh.js';

// Medikament — výpis /zlavy (~250 produktov, 16 strán). Medzi požiadavkami je minúta, ako žiada robots.txt,
// takže celý beh trvá asi 20 minút, hoci otvorí len okolo 20 stránok. Radiť podľa zľavy sa nedá.
// Spoločný beh a prepínače: lekaren-beh.js.

async function zberVypisu(stiahni, { maxStran }) {
  const mapa = new Map();
  for (let n = 1, strany = 1; n <= Math.min(strany, maxStran); n++) {
    const vypis = extrahujVypis(await stiahni(n === 1 ? VYPIS_URL : `${VYPIS_URL}?order_by=popular&order_way=desc&p=${n}`));
    if (!vypis || (n === 1 && vypis.celkom && !vypis.karty.length)) {
      console.error(`CHYBA: strana ${n} sa nedala prečítať, asi sa zmenil web`);
      return { karty: [...mapa.values()], chyba: true };
    }
    strany = vypis.strany;
    for (const k of vypis.karty) mapa.set(k.url, k);
    console.log(`  strana ${n}/${strany}: spolu ${mapa.size} z ${vypis.celkom}`);
  }
  return { karty: [...mapa.values()], chyba: false };
}

spustiLekaren({ eshop: ESHOP, pauzaMs: PAUZA_MS, zberVypisu, spracuj: spracujProdukt })
  .catch(e => { console.error(e); process.exit(1); });
