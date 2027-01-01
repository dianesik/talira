// Po ÚSPEŠNOM nočnom behu: aktívne zľavy e-shopu, ktoré scraper v tomto behu už nenašiel
// (akcia skončila / zľava klesla / produkt zmizol), prejdú do neaktívnych
// (zlavy.je_aktivna = false, produkty_katalog.je_aktivny = false).
// Volá ho nocny-beh.js po všetkých krokoch úlohy; samotné scrapery nič nedeaktivujú.
// Pred archiváciou sa otvorí stránka produktu (recheck.js → overNevidene): zľava, ktorá len vypadla
// zo zoznamu akcií, ale na stránke stále platí, ostáva na webe.

import { readFileSync, existsSync, unlinkSync } from 'node:fs';
import { updateZlavy } from './archiv-dovod.js';

/** Načíta zoznam videných URL pre e-shop zo súboru .jsonl, ktorý zapisuje store.js. */
export function nacitajVidene(cesta, eshop) {
  const videne = new Set();
  if (!cesta || !existsSync(cesta)) return videne;
  for (const r of readFileSync(cesta, 'utf8').split(/\r?\n/)) {
    if (!r) continue;
    try {
      const j = JSON.parse(r);
      if (j.eshop === eshop && j.odkaz_url) videne.add(j.odkaz_url);
    } catch { /* poškodený riadok ignoruj */ }
  }
  return videne;
}

/**
 * Čistá funkcia: vyberie aktívne zľavy na deaktiváciu a rozhodne, či je to bezpečné.
 * Poistka: ak scraper videl podozrivo málo produktov (menej než `minPodiel` aktívnych),
 * nič sa nemení — pravdepodobne beh nedoskenoval web (blokovanie, zmena stránky).
 * @returns {{ naDeaktivaciu: object[], bezpecne: boolean, dovod: string }}
 */
export function vyberNaDeaktivaciu(aktivne, videne, { minPodiel = 0.5, minAktivnych = 10 } = {}) {
  if (videne.size === 0) return { naDeaktivaciu: [], bezpecne: false, dovod: 'scraper v tomto behu nenašiel žiadne produkty' };
  const nevidene = aktivne.filter(z => !videne.has(z.odkaz_url));
  const zostane = aktivne.length - nevidene.length;
  if (aktivne.length >= minAktivnych && zostane < aktivne.length * minPodiel) {
    return {
      naDeaktivaciu: [], bezpecne: false,
      dovod: `poistka: z ${aktivne.length} aktívnych by zostalo len ${zostane} (menej než ${Math.round(minPodiel * 100)} %), nič som nedeaktivovala`,
    };
  }
  return { naDeaktivaciu: nevidene, bezpecne: true, dovod: 'ok' };
}

export const MAX_OVERENI = 100;   // najviac toľko stránok za beh, zvyšok príde na rad pri ďalších

async function nacitajAktivne(supabase, eshop) {
  const vysl = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await supabase.from('zlavy')
      .select('id, odkaz_url, produkt_id, kupon_kod, akcia_typ, nova_cena, povodna_cena, varianty').eq('eshop', eshop).eq('je_aktivna', true)
      .order('id').range(od, od + 999);
    if (error) throw error;
    vysl.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return vysl;
}

/** Deaktivuje nevidené aktívne zľavy e-shopu. `dryRun` len vypíše počet. */
export async function deaktivujNevidene(supabase, eshop, videne, { dryRun = false, lenKod = null, ajTyp = null, over = null, max = MAX_OVERENI, mimo = () => false } = {}) {
  // lenKod: e-shop s viacerými akciami (Alza dni, Mega výpredaj) – úloha posudzuje len zľavy so svojím kódom
  // mimo: zľavy, ktoré v tomto behu neboli na rade (striedanie značiek Notina), sa neposudzujú
  // ajTyp: k nim aj zľavy bez kódu s týmto akcia_typ (1+1)
  const aktivne = (await nacitajAktivne(supabase, eshop)).filter(z => !lenKod || lenKod.test(z.kupon_kod || '') || (ajTyp && !z.kupon_kod && z.akcia_typ === ajTyp)).filter(z => !mimo(z));
  const v = vyberNaDeaktivaciu(aktivne, videne);
  if (!v.bezpecne) return { eshop, deaktivovanych: 0, aktivnych: aktivne.length, videnych: videne.size, dovod: v.dovod, ok: false };
  let ponechanych = 0, neoverenych = 0;
  if (over && v.naDeaktivaciu.length) {
    // nad limit náhodný výber, aby sa pri ďalších behoch dostalo na všetky
    const naRade = v.naDeaktivaciu.length <= max ? v.naDeaktivaciu
      : v.naDeaktivaciu.map(z => [Math.random(), z]).sort((a, b) => a[0] - b[0]).slice(0, max).map(x => x[1]);
    neoverenych = v.naDeaktivaciu.length - naRade.length;
    const vysledky = await over(naRade);
    v.naDeaktivaciu = naRade.filter(z => vysledky.get(z.id)?.akcia === 'archivuj');
    for (const z of naRade) {
      const o = vysledky.get(z.id);
      if (o?.akcia === 'archivuj') continue;
      if (o?.akcia !== 'nechaj') { neoverenych++; continue; }
      ponechanych++;
      if (!dryRun && o.patch) {
        const { error } = await supabase.from('zlavy').update(o.patch).eq('id', z.id);
        if (error) throw error;
      }
    }
  }
  if (!dryRun) {
    for (let i = 0; i < v.naDeaktivaciu.length; i += 200) {
      const davka = v.naDeaktivaciu.slice(i, i + 200);
      const { error } = await updateZlavy(supabase, { je_aktivna: false, archiv_dovod: 'nevidene' }, q => q.in('id', davka.map(z => z.id)));
      if (error) throw error;
      const ids = davka.map(z => z.produkt_id).filter(Boolean);
      if (ids.length) {
        const { error: e2 } = await supabase.from('produkty_katalog').update({ je_aktivny: false }).in('id', ids);
        if (e2) throw e2;
      }
    }
  }
  return { eshop, deaktivovanych: v.naDeaktivaciu.length, aktivnych: aktivne.length, videnych: videne.size, ponechanych, neoverenych, dovod: 'ok', ok: true };
}

export function zmazSubor(cesta) { try { unlinkSync(cesta); } catch {} }
