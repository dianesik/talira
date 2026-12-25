// Pravidlá pre Alza „Mega výpredaj": kódy, podkategórie, akcia e-shopu a varianty starších kariet.
// Samotný zber robí alza-mega-scraper.js.

/** Kód berieme, ak je v ňom ako celé číslo niektoré z `cisla` (VYPREDAJ40SK → 40; VYPREDAJ140 nie). */
export function kodVyhovuje(kod, cisla) {
  return (String(kod || '').match(/\d+/g) || []).some(n => cisla.includes(Number(n)));
}

/** Podkategórie z HTML event stránky: /<cesta>/mega-vypredaj/<id>-e<N>.htm */
export function najdiKategorie(html, nazvyPodlaId = {}) {
  const mapa = new Map();
  for (const m of String(html || '').matchAll(/href="(?:https:\/\/www\.alza\.sk)?(\/(?:([^"]*?)\/)?mega-vypredaj\/(\d+)-e\d+\.htm)/gi)) {
    const [, cesta, cast, id] = m;
    if (mapa.has(id)) continue;
    const zCesty = (cast || '').split('/').filter(Boolean)
      .map(s => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ')).join(' / ');
    mapa.set(id, { nazov: nazvyPodlaId[id] || zCesty || `Mega výpredaj ${id}`, url: `https://www.alza.sk${cesta}` });
  }
  return [...mapa.values()];
}

/** Nájde akciu v eshop_akcie podľa názvu alebo ju vytvorí; známy termín nastaví. Vráti { id, platna_od, platna_do } alebo null. */
export async function zaistiMegaAkciu({ supabase, termin = null, nazov, odkazUrl, log = console.log }) {
  const { data, error } = await supabase.from('eshop_akcie').select('*').eq('eshop', 'Alza');
  if (error) { log(`  WARN akcia ${nazov}: ${error.message}`); return null; }
  const a = (data || []).filter(x => String(x.nazov_akcie || '').trim().toLowerCase() === nazov.toLowerCase())
    .sort((x, y) => Number(y.id) - Number(x.id))[0];
  if (a) {
    const patch = { je_aktivna: true, ...(termin || {}) };
    if (Object.entries(patch).some(([k, v]) => a[k] !== v)) {
      const { error: e2 } = await supabase.from('eshop_akcie').update(patch).eq('id', a.id);
      if (e2) { log(`  WARN akcia ${nazov} (úprava): ${e2.message}`); return null; }
    }
    return { id: a.id, platna_od: patch.platna_od ?? a.platna_od, platna_do: patch.platna_do ?? a.platna_do };
  }
  const { data: nova, error: e3 } = await supabase.from('eshop_akcie').insert({
    eshop: 'Alza', nazov_akcie: nazov, zlava_text: 'až -50 % s kódom pri produkte', odkaz_url: odkazUrl,
    platna_od: termin?.platna_od ?? null, platna_do: termin?.platna_do ?? null, je_aktivna: true, kategorie: [],
  }).select('id, platna_od, platna_do');
  if (e3 || !nova?.[0]) { log(`  WARN akcia ${nazov} (vytvorenie): ${e3?.message || 'bez odpovede'}`); return null; }
  log(`  Vytvorená akcia e-shopu „${nazov}" (id ${nova[0].id}).`);
  return nova[0];
}

/**
 * Karta spojená z viacerých variantov má ceny z minulej akcie. Podľa toho, čo tento beh videl:
 *   - hlavný produkt videný → ostanú len videné varianty s novou cenou,
 *   - hlavný nevidený       → videné varianty sa z karty uvoľnia, aby mohli vytvoriť vlastnú.
 * @param videne Map(url → { nova, stara })
 * @returns nové pole variantov, null (žiadne), alebo undefined = bez zmeny
 */
export function obnovVarianty(r, videne) {
  if (!Array.isArray(r.varianty) || !r.varianty.length) return undefined;
  if (!videne.has(r.odkaz_url)) {
    const zvysok = r.varianty.filter(v => !videne.has(v.url));
    return zvysok.length === r.varianty.length ? undefined : (zvysok.length > 1 ? zvysok : null);
  }
  const nove = r.varianty.filter(v => videne.has(v.url)).map(v => ({ ...v, ...videne.get(v.url) }));
  return nove.length > 1 ? nove : null;
}

/** obnovVarianty pre všetky už skontrolované karty Alzy (Skener, pri videných aj web). */
export async function zosuladVarianty({ supabase, videne, log = console.log }) {
  let n = 0;
  for (let od = 0; ; od += 1000) {
    const { data, error } = await supabase.from('scraper_produkty').select('id, odkaz_url, varianty')
      .eq('eshop', 'Alza').neq('status', 'new').order('id').range(od, od + 999);
    if (error) { log(`  WARN varianty: ${error.message}`); return n; }
    for (const r of data || []) {
      const varianty = obnovVarianty(r, videne);
      if (varianty === undefined) continue;
      const { error: e1 } = await supabase.from('scraper_produkty').update({ varianty }).eq('id', r.id);
      const { error: e2 } = videne.has(r.odkaz_url)
        ? await supabase.from('zlavy').update({ varianty }).eq('eshop', 'Alza').eq('odkaz_url', r.odkaz_url) : {};
      if (e1 || e2) log(`  WARN varianty ${r.odkaz_url}: ${(e1 || e2).message}`); else n++;
    }
    if (!data || data.length < 1000) break;
  }
  log(`  Varianty zosúladené s touto akciou: ${n} kariet`);
  return n;
}
