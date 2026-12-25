// Akcia e-shopu pre kupónový kód (napr. Vivantis 10VIVA = extra 10 % „do vypredania zásob"):
// nájde záznam v eshop_akcie (podľa e-shopu a textu zľavy), alebo ho vytvorí, aby sa produkty
// s kupónom dali prepojiť cez eshop_akcia_id (rovnako ako Alza dni).

/**
 * @returns {Promise<{id:number, platna_od:string|null, platna_do:string|null}|null>} null pri chybe
 */
export async function zaistiAkciuKupon({
  supabase, eshop, kupon, nazov = `Kupón ${kupon}`, zlavaText = `Kupón ${kupon}`, odkazUrl = null, info = null, log = console.log,
}) {
  const { data, error } = await supabase.from('eshop_akcie').select('*').eq('eshop', eshop);
  if (error) { log(`  WARN akcia ${kupon}: ${error.message}`); return null; }
  const hlada = kupon.toLowerCase();
  const kandidati = (data || []).filter(a =>
    String(a.zlava_text || '').toLowerCase().includes(hlada) || String(a.nazov_akcie || '').toLowerCase().includes(hlada))
    .sort((a, b) => (Number(!!b.je_aktivna) - Number(!!a.je_aktivna)) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const existujuca = kandidati[0];

  if (existujuca) {
    const patch = {};
    if (!existujuca.je_aktivna) patch.je_aktivna = true;
    if (odkazUrl && existujuca.odkaz_url !== odkazUrl) patch.odkaz_url = odkazUrl;
    if (info && existujuca.info !== info) patch.info = info;
    if (Object.keys(patch).length) {
      const { error: e2 } = await supabase.from('eshop_akcie').update(patch).eq('id', existujuca.id);
      if (e2) { log(`  WARN akcia ${kupon} (úprava): ${e2.message}`); return null; }
      log(`  Akcia „${existujuca.nazov_akcie}" (id ${existujuca.id}) upravená: ${Object.keys(patch).join(', ')}`);
    }
    return { id: existujuca.id, platna_od: existujuca.platna_od ?? null, platna_do: existujuca.platna_do ?? null };
  }

  const nova = { eshop, nazov_akcie: nazov, zlava_text: zlavaText, odkaz_url: odkazUrl, info, platna_od: null, platna_do: null, je_aktivna: true, kategorie: [] };
  const { data: vlozena, error: e3 } = await supabase.from('eshop_akcie').insert(nova).select('id, platna_od, platna_do');
  if (e3 || !vlozena?.[0]) { log(`  WARN akcia ${kupon} (vytvorenie): ${e3?.message || 'bez odpovede'}`); return null; }
  log(`  Vytvorená akcia e-shopu „${nazov}" (id ${vlozena[0].id}).`);
  return vlozena[0];
}
