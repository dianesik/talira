// Store pre Notino produkty - pouziva rovnaku tabulku scraper_produkty.
// Upsert podla notino_url (unique constraint v tabulke).
//
// Pravidlo z store.js: upsert respektuje existujuce zaznamy a NEPrepisuje
// rucne kontrolovane zaznamy. Zaznamy so statusom inym ako 'new' (alebo null)
// povazuju za rucne kontrolovane a preskocia sa.

import { createClient } from '@supabase/supabase-js';

const KONFLIKTNY_KLUC = 'notino_url';

export function createStore() {
  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  return {
    async upsertProdukty(rows) {
      if (!rows || rows.length === 0) return [];

      // platna_do = dnes + 7 dni (DATE formát pre Postgres date stĺpec)
      const datumPlatna = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        .toISOString().split('T')[0];

      const cisteRows = rows.map(r => ({ ...r, platna_do: datumPlatna }));

      let rowsNaUlozenie = cisteRows;
      let naObnovenie = []; // schválené/publikované – len obnoviť dátum + ceny

      try {
        // Zisti, ktore URL uz v DB maju status != 'new' (rucne kontrolovane).
        const urls = [...new Set(cisteRows.map(r => r[KONFLIKTNY_KLUC]).filter(Boolean))];
        let kontrolovane = new Set();
        if (urls.length > 0) {
          const { data: existing, error: errSel } = await supabase
            .from('scraper_produkty')
            .select('id, notino_url, status')
            .in(KONFLIKTNY_KLUC, urls);

          if (!errSel && existing) {
            for (const e of existing) {
              if (e.status && e.status !== 'new') kontrolovane.add(e[KONFLIKTNY_KLUC]);
            }
          }
        }

        rowsNaUlozenie = cisteRows.filter(r => !r[KONFLIKTNY_KLUC] || !kontrolovane.has(r[KONFLIKTNY_KLUC]));
        naObnovenie    = cisteRows.filter(r =>  r[KONFLIKTNY_KLUC] &&  kontrolovane.has(r[KONFLIKTNY_KLUC]));

        if (naObnovenie.length > 0) {
          console.log(`  Obnova platna_do + cien pre ${naObnovenie.length} schválených/publikovaných záznamov.`);
        }
      } catch (e) {
        console.warn(`  WARN: nepodarilo sa overit kontrolovane zaznamy (${e.message}). Ukladam vsetky.`);
      }

      // Pre schválené/publikované: len platna_do + ceny (status sa nemení)
      for (const row of naObnovenie) {
        const upd = { platna_do: datumPlatna };
        if (row.nova_cena         != null) upd.nova_cena         = row.nova_cena;
        if (row.povodna_cena      != null) upd.povodna_cena      = row.povodna_cena;
        if (row.zlavnene_percento != null) upd.zlavnene_percento = row.zlavnene_percento;
        const { error: errUpd } = await supabase
          .from('scraper_produkty').update(upd).eq(KONFLIKTNY_KLUC, row[KONFLIKTNY_KLUC]);
        if (errUpd) console.warn(`  WARN: obnova zlyhala pre ${row[KONFLIKTNY_KLUC]}: ${errUpd.message}`);

        // Obnov platna_do + ceny v zlavy, ak sa cena zmenila: append do historia
        if (row.odkaz_url) {
          const { data: zlavaEx } = await supabase.from('zlavy')
            .select('id, nova_cena, cena_historia').eq('odkaz_url', row.odkaz_url).maybeSingle();
          if (zlavaEx) {
            const updZlavy = { platna_do: datumPlatna };
            if (row.nova_cena    != null) updZlavy.nova_cena    = row.nova_cena;
            if (row.povodna_cena != null) updZlavy.povodna_cena = row.povodna_cena;
            // Ak sa cena zmenila, append nový záznam do histórie
            if (row.nova_cena != null && row.nova_cena !== zlavaEx.nova_cena) {
              const hist = Array.isArray(zlavaEx.cena_historia) ? zlavaEx.cena_historia : [];
              hist.push({
                datum:        datumPlatna,
                nova_cena:    row.nova_cena,
                povodna_cena: row.povodna_cena || null,
              });
              updZlavy.cena_historia = hist;
            }
            await supabase.from('zlavy').update(updZlavy).eq('id', zlavaEx.id);
          }
        }
      }

      const { data, error } = await supabase
        .from('scraper_produkty')
        .upsert(rowsNaUlozenie, { onConflict: KONFLIKTNY_KLUC })
        .select('id, produkt, notino_url');

      if (error) {
        if (error.code === '42703' || error.message?.includes(KONFLIKTNY_KLUC)) {
          console.warn(`  WARN: constraint ${KONFLIKTNY_KLUC} chyba. Vkladam bez upsert (mozu vzniknut duplikaty).`);
          const { data: d2, error: e2 } = await supabase
            .from('scraper_produkty')
            .insert(rowsNaUlozenie)
            .select('id, produkt');
          if (e2) throw e2;
          return d2 || [];
        }
        throw error;
      }
      return data || [];
    }
  };
}
