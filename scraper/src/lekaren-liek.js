// Lieky v lekárňach: oddelenie od doplnkov, kozmetiky a pomôcok (používa lekaren-beh.js).
//
// Lekárne lieky v zoznamoch neoznačujú, rozhoduje sa podľa popisu a kategórie na stránke produktu.
// V pochybnostiach sa produkt berie ako „nejasný“ a drží sa bokom spolu s liekmi: reklama na lieky má
// vlastné pravidlá a na web nesmú ísť, kým sa neoveria.

const text = s => String(s || '').replace(/\s+/g, ' ').trim();

/** Výdaj viazaný na lekársky predpis (také sa nezbierajú vôbec). */
export function jeNaPredpis(popis) {
  const t = text(popis).replace(/nie je viazan\S*/gi, '(voľný výdaj)');
  return /viazan\S* na (lekársky |lek\. ?)?predpis|(výdaj|len|iba|liek) na lekársky predpis/i.test(t);
}

/**
 * @returns {'liek'|'nejasné'|null}  null = určite nie liek (doplnok, kozmetika, pomôcka…)
 * `lekarska` = produkt je v kategórii, kde lekáreň mieša lieky s doplnkami.
 */
export function druhLieku({ popis, lekarska = false }) {
  const t = text(popis).replace(/nie (je|sú) (to )?liek\p{L}*/giu, '');
  const inyDruh = /výživov(ý|é|ého) dopln|dopln(ok|ku) výživy|zdravotníck(a|u|ej) pomôck|kozmetick(ý|á|é) (príprav|výrob)/i.test(t);
  const lieciva = /liečiv(o|a|á)(?!\p{L})|účinná látka lieku|písomn\p{L}+ informáci/iu.test(t);
  if (inyDruh) return lieciva ? 'nejasné' : null;
  if (lieciva || /(?<!\p{L})liek(?!\p{L})/iu.test(t)) return 'liek';
  return lekarska ? 'nejasné' : null;
}

/** Potreby pre zvieratá podľa kategórie („Prípravky proti blchám a kliešťom“ v názve zviera nemajú). */
export const jeVeterinarne = cesta => /veterin|zvierat|blchám|odčerven/i.test((cesta || []).join(' › '));

// [vzor na cestu kategórií, kategória, podkategória]; ostatné zaradí spoločný postup po behu.
const ZARADENIE = [
  [/opaľovan|opaľovac|\bSPF\b|po opaľovaní/i, 'Pleť', 'Opaľovanie'],
  [/masky na tvár|pleťové masky/i, 'Pleť', 'Pleťové masky'],
  [/šampón/i, 'Vlasy', 'Šampóny'],
  [/zubn|ústn/i, 'Hygiena', 'Zubná starostlivosť'],
  [/inkontinen|diagnostick|tehotenské testy|teplomer|tlakomer|obväz|náplast/i, 'Zdravie', 'Lieky a zdravotnícke potreby'],
];

/** Kategória Taliry z cesty na stránke; výživový doplnok sa pozná podľa popisu. */
export function zaradenie(cesta, popis) {
  const c = (cesta || []).join(' › ');
  const r = ZARADENIE.find(([re]) => re.test(c));
  if (r) return { kategoria: r[1], podkategoria: r[2] };
  if (/výživov(ý|é|ého) dopln|dopln(ok|ku) výživy/i.test(text(popis))) return { kategoria: 'Zdravie', podkategoria: 'Doplnky stravy' };
  return { kategoria: null, podkategoria: null };
}

/** Zľava v %, zaokrúhlená nadol (39,7 % nie je 40 %). */
export function zlavaPerc(nova, povodna) {
  return nova > 0 && povodna > nova ? Math.floor((1 - nova / povodna) * 100 + 1e-6) : 0;
}

/** „1 234,50 €“ → 1234.5; bez ceny null. */
export function cenaZTextu(s) {
  const m = text(s).match(/(\d[\d ]*(?:,\d{1,2})?)\s*€/);
  const n = m ? parseFloat(m[1].replace(/ /g, '').replace(',', '.')) : 0;
  return n > 0 ? n : null;
}
