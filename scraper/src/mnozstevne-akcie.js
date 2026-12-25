// Množstevné akcie Alzy (1+1, 2+1 zadarmo…): spoznajú sa podľa ikonky na karte produktu.
// Produkt sa pripojí k akcii e-shopu cez eshop_akcie_ids popri iných akciách (napr. Mega výpredaj).
// Cena sa nemení: zadarmo je najlacnejší kus v košíku, takže cena za kus závisí od druhého produktu.

/** '1+1' z ikonky na karte, inak null. */
export function mnozstevnaZKarty(html) {
  const m = String(html || '').match(/buy-some-get-other-free[^"]*?value=([^"&]*)/i);
  if (!m) return null;
  let typ;
  try { typ = decodeURIComponent(m[1]).replace(/\s+/g, ''); } catch { return null; }
  return /^\d\+\d$/.test(typ) ? typ : null;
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
