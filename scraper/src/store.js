import { createClient } from '@supabase/supabase-js';

export function createStore() {
  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  // Lazy-loaded canonical category names
  let _kanonKategorie = null;
  // Lazy-loaded brand allowlist from parfum_znacky_filter
  let _brandFilter = null;

  async function _nacitajBrandFilter() {
    if (_brandFilter !== null) return _brandFilter;
    const { data } = await supabase
      .from('parfum_znacky_filter').select('znacka').eq('je_povolena', true).eq('kategoria', 'parfum');
    _brandFilter = data ? data.map(r => r.znacka) : [];
    return _brandFilter;
  }

  function _jeParfumProdukt(r) {
    const kat = (r.kategoria || '').toLowerCase();
    const n   = (r.produkt   || '').toLowerCase();
    return kat === 'parfémy' || kat.includes('parfum') || kat.includes('parfém') ||
      n.includes('eau de toilette') || n.includes('eau de parfum') || n.includes('eau de cologne');
  }

  async function _nacitajKanonicke() {
    if (_kanonKategorie) return _kanonKategorie;
    const { data } = await supabase
      .from('podkategorie_pravidla').select('kategoria').not('kategoria', 'is', null);
    const seen = new Set();
    _kanonKategorie = [];
    if (data) data.forEach(r => {
      if (r.kategoria && !seen.has(r.kategoria.toLowerCase())) {
        seen.add(r.kategoria.toLowerCase());
        _kanonKategorie.push(r.kategoria);
      }
    });
    return _kanonKategorie;
  }

  function _normalizujKategoriu(val, kanonList) {
    if (!val) return val;
    const low = val.trim().toLowerCase();
    const hit = kanonList.find(k => k.toLowerCase() === low);
    return hit !== undefined ? hit : val;
  }

  return {
    async autoRegistrujZnacky(znacky, kategoria) {
      if (!znacky || znacky.length === 0) return [];
      const { data } = await supabase
        .from('parfum_znacky_filter').select('znacka').eq('kategoria', kategoria);
      const existing = new Set((data || []).map(r => r.znacka));
      const nove = znacky.filter(z => z && !existing.has(z));
      if (nove.length === 0) return [];
      const rows = nove.map(z => ({ znacka: z, je_povolena: false, je_nova: true, kategoria }));
      const { error } = await supabase
        .from('parfum_znacky_filter')
        .upsert(rows, { onConflict: 'znacka,kategoria', ignoreDuplicates: true });
      if (error) throw error;
      return nove;
    },

    async nacitajBrandFilterPre(kategoria) {
      const { data } = await supabase
        .from('parfum_znacky_filter').select('znacka').eq('je_povolena', true).eq('kategoria', kategoria);
      return data ? data.map(r => r.znacka) : [];
    },

    async upsertProdukty(rows) {
      if (!rows || rows.length === 0) return [];

      const [kanonKategorie, brandFilter] = await Promise.all([
        _nacitajKanonicke(),
        _nacitajBrandFilter(),
      ]);

      // Ak caller poskytne platna_do v riadkoch, použi ho; inak +30 dní ako default
      const defaultPlatna = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        .toISOString().split('T')[0];

      const rowsPreFilter = rows.map(r => ({
        ...r,
        platna_do: r.platna_do || defaultPlatna,
        kategoria: _normalizujKategoriu(r.kategoria, kanonKategorie),
      }));

      // Apply brand filter: skip perfume products whose brand is not in the allowlist
      const rowsSDatumom = brandFilter.length === 0 ? rowsPreFilter : rowsPreFilter.filter(r => {
        if (!_jeParfumProdukt(r)) return true;
        const n = (r.produkt || '').toLowerCase();
        return brandFilter.some(z => n.includes(z.toLowerCase()));
      });

      // Schválené/publikované: len obnov dátum + ceny
      let naUpsert   = rowsSDatumom;
      let naObnovenie = [];
      try {
        const urls = [...new Set(rowsSDatumom.map(r => r.alza_url).filter(Boolean))];
        if (urls.length > 0) {
          const { data: existing, error: errSel } = await supabase
            .from('scraper_produkty').select('alza_url, status').in('alza_url', urls);
          if (!errSel && existing) {
            const kontrolovane = new Set(
              existing.filter(e => e.status && e.status !== 'new').map(e => e.alza_url)
            );
            naUpsert    = rowsSDatumom.filter(r => !kontrolovane.has(r.alza_url));
            naObnovenie = rowsSDatumom.filter(r =>  kontrolovane.has(r.alza_url));
          }
        }
      } catch (e) {
        console.warn(`  WARN: overenie zlyhalo (${e.message}). Ukladam vsetky.`);
      }

      for (const row of naObnovenie) {
        const upd = { platna_do: datumPlatna };
        if (row.nova_cena        != null) upd.nova_cena        = row.nova_cena;
        if (row.povodna_cena     != null) upd.povodna_cena     = row.povodna_cena;
        if (row.zlavnene_percento != null) upd.zlavnene_percento = row.zlavnene_percento;
        const { error: errUpd } = await supabase
          .from('scraper_produkty').update(upd).eq('alza_url', row.alza_url);
        if (errUpd) console.warn(`  WARN: obnova zlyhala pre ${row.alza_url}: ${errUpd.message}`);
      }

      if (naUpsert.length === 0) return [];
      const { data, error } = await supabase
        .from('scraper_produkty')
        .upsert(naUpsert, { onConflict: 'alza_url' })
        .select('id, produkt, alza_url');
      if (error) throw error;
      return data || [];
    }
  };
}