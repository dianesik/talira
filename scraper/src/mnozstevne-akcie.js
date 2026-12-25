// Množstevné akcie Alzy (1+1, 2+1 zadarmo…): spoznajú sa podľa ikonky na karte produktu.
// Produkt sa pripojí k akcii e-shopu cez eshop_akcie_ids popri iných akciách (napr. Mega výpredaj).
// Produkt s kódom od 40 % si necháva cenu s kódom. Produkt bez takého kódu sa pri 1+1 berie ako zľava 50 %
// (Diana 25. 12. 2026): cena za kus pri kúpe 2 kusov v rovnakej cene, podmienka je v akcia_poznamka.
import { MIN_ZLAVA_PERC } from './review-auto.js';

/** '1+1' z ikonky na karte, inak null. */
export function mnozstevnaZKarty(html) {
  const m = String(html || '').match(/buy-some-get-other-free[^"]*?value=([^"&]*)/i);
  if (!m) return null;
  let typ;
  try { typ = decodeURIComponent(m[1]).replace(/\s+/g, ''); } catch { return null; }
  return /^\d\+\d$/.test(typ) ? typ : null;
}

/**
 * Produkt s cenou za kus podľa množstevnej akcie (1+1 = 50 %), alebo null, ak ju nemá alebo je pod 40 % (2+1 = 33 %).
 * Ráta sa z bežnej ceny bez kódu.
 */
export function cenaZaKus(p) {
  const m = String(p.mnozstevna || '').match(/^(\d)\+(\d)$/);
  if (!m) return null;
  const plati = Number(m[1]), spolu = plati + Number(m[2]);
  if (Math.round((1 - plati / spolu) * 100) < MIN_ZLAVA_PERC) return null;
  const bezna = p.kupon_kod ? p.povodna_cena : p.nova_cena;
  if (!(bezna > 0)) return null;
  return {
    ...p, povodna_cena: bezna, nova_cena: Math.round(bezna * plati / spolu * 100) / 100,
    kupon_kod: null, kupon_zlava_perc: null, cena_po_kupone: null,
    akcia_typ: 'bonus',   // „bonus s podmienkou": web ukáže akcia_poznamka
    akcia_poznamka: `${p.mnozstevna} zadarmo · cena za kus pri kúpe ${spolu} rôznych v rovnakej cene`,
  };
}

/** Zosúladí podmienku pri už uložených záznamoch: `bonusy` = Map(url → poznámka), `sKodom` = url, ktoré majú znova kód od 40 %. */
export async function zapisPodmienky({ supabase, bonusy, sKodom = [], log = console.log }) {
  for (const tabulka of ['scraper_produkty', 'zlavy']) {
    const podlaTextu = new Map();
    for (const [url, text] of bonusy) podlaTextu.set(text, [...(podlaTextu.get(text) || []), url]);
    for (const [text, urls] of podlaTextu) {
      // kód a platnosť z predošlej akcie (napr. Alza dni) už neplatia
      const patch = { akcia_typ: 'bonus', akcia_poznamka: text, kupon_kod: null, platna_do: null,
        ...(tabulka === 'scraper_produkty' ? { kupon_zlava_perc: null, cena_po_kupone: null } : {}) };
      for (let i = 0; i < urls.length; i += 40) {
        const { error } = await supabase.from(tabulka).update(patch).eq('eshop', 'Alza').in('odkaz_url', urls.slice(i, i + 40));
        if (error) log(`  WARN podmienka 1+1 (${tabulka}): ${error.message}`);
      }
    }
    for (let i = 0; i < sKodom.length; i += 40) {
      const { error } = await supabase.from(tabulka).update({ akcia_typ: null, akcia_poznamka: null })
        .eq('eshop', 'Alza').eq('akcia_typ', 'bonus').in('odkaz_url', sKodom.slice(i, i + 40));
      if (error) log(`  WARN zrušenie podmienky 1+1 (${tabulka}): ${error.message}`);
    }
  }
}

/** Nové eshop_akcie_ids, alebo null = bez zmeny. `akcieTypov` = Map(typ → id akcie). */
export function noveAkcie(r, typ, akcieTypov) {
  const stare = (r.eshop_akcie_ids || []).map(Number);
  const mnozstevne = new Set([...akcieTypov.values()].map(Number));
  const chcem = typ && akcieTypov.has(typ) ? Number(akcieTypov.get(typ)) : null;
  const nove = stare.filter(id => !mnozstevne.has(id) || id === chcem);
  if (chcem && !nove.includes(chcem)) nove.push(chcem);
  return nove.join() === stare.join() ? null : nove;
}

const nazovAkcie = typ => `${typ} zadarmo`;
const JE_MNOZSTEVNA = /^(\d\+\d) zadarmo$/;

/** Akcie pre nájdené typy (chýbajúce vytvorí). Pri úplnom behu vypne tie, ktoré Alza už nemá. */
async function zaistiAkcie({ supabase, typy, uplny, odkazUrl, log }) {
  const { data, error } = await supabase.from('eshop_akcie').select('id, nazov_akcie, je_aktivna').eq('eshop', 'Alza');
  if (error) throw error;
  const mapa = new Map();
  for (const a of data || []) {
    const typ = String(a.nazov_akcie || '').trim().match(JE_MNOZSTEVNA)?.[1];
    if (!typ) continue;
    mapa.set(typ, a.id);
    const ma = typy.has(typ);
    if ((ma && a.je_aktivna === false) || (!ma && uplny && a.je_aktivna !== false)) {
      const { error: e } = await supabase.from('eshop_akcie').update({ je_aktivna: ma }).eq('id', a.id);
      if (e) throw e;
      log(`  Akcia „${a.nazov_akcie}" ${ma ? 'znova zapnutá' : 'vypnutá (na Alze už nie je)'}.`);
    }
  }
  for (const typ of typy) {
    if (mapa.has(typ)) continue;
    const { data: nova, error: e } = await supabase.from('eshop_akcie').insert({
      eshop: 'Alza', nazov_akcie: nazovAkcie(typ), zlava_text: nazovAkcie(typ), odkaz_url: odkazUrl,
      info: 'Pridaj do košíka rôzne produkty z ponuky, najlacnejší máš zadarmo. Platí len na produkty, pri ktorých Alza akciu uvádza. Či sa dá spojiť aj so zľavovým kódom, ukáže košík.',
      platna_od: null, platna_do: null, je_aktivna: true, kategorie: [],
    }).select('id');
    if (e || !nova?.[0]) throw new Error(e?.message || 'akcia sa nevytvorila');
    mapa.set(typ, nova[0].id);
    log(`  Vytvorená akcia e-shopu „${nazovAkcie(typ)}" (id ${nova[0].id}).`);
  }
  return mapa;
}

/**
 * Pripojí (alebo odpojí) množstevné akcie produktom Alzy v Skeneri aj na webe.
 * @param videne Map(url → '1+1' | null); produktov, ktoré v mape nie sú, sa nedotkne
 */
export async function prepojMnozstevne({ supabase, videne, uplny = false, odkazUrl = 'https://www.alza.sk/beauty/18852918.htm', log = console.log }) {
  const vysl = { scraper_produkty: 0, zlavy: 0 };
  try {
    const akcieTypov = await zaistiAkcie({ supabase, typy: new Set([...videne.values()].filter(Boolean)), uplny, odkazUrl, log });
    if (!akcieTypov.size) return vysl;
    for (const tabulka of ['scraper_produkty', 'zlavy']) {
      const riadky = [];
      for (let od = 0; ; od += 1000) {
        const { data, error } = await supabase.from(tabulka).select('id, odkaz_url, eshop_akcie_ids').eq('eshop', 'Alza').order('id').range(od, od + 999);
        if (error) throw error;
        riadky.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      for (const r of riadky) {
        if (!videne.has(r.odkaz_url)) continue;
        const ids = noveAkcie(r, videne.get(r.odkaz_url), akcieTypov);
        if (!ids) continue;
        const { error } = await supabase.from(tabulka).update({ eshop_akcie_ids: ids }).eq('id', r.id);
        if (error) log(`  WARN množstevná akcia ${r.odkaz_url}: ${error.message}`); else vysl[tabulka]++;
      }
    }
    log(`  Množstevné akcie (${[...akcieTypov.keys()].join(', ')}): zmenené prepojenie v Skeneri ${vysl.scraper_produkty}, na webe ${vysl.zlavy}`);
  } catch (e) { log(`  WARN množstevné akcie: ${e.message}`); }
  return vysl;
}
