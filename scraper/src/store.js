import { createClient } from '@supabase/supabase-js';

export function createStore() {
  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  return {
    async upsertProdukty(rows) {
      const { data, error } = await supabase
        .from('scraper_produkty')
        .upsert(rows, { onConflict: 'alza_url' })
        .select('id, produkt, alza_url');
      if (error) throw error;
      return data || [];
    }
  };
}