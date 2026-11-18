/**
 * Zmaže 257 Vivantis BLACKFRIDAY produktov zo skenera (status=new, created 2026-11-17).
 * Fotky boli zo scrapu chybné (odtiene namiesto hlavnej fotky produktu).
 */
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// Overenie pred zmazaním
const { data: check } = await sb.from('scraper_produkty')
  .select('id', { count: 'exact' })
  .eq('eshop', 'Vivantis')
  .eq('kupon_kod', 'BLACKFRIDAY');

console.log(`Nájdených na zmazanie: ${check?.length ?? 0}`);

const { error } = await sb.from('scraper_produkty')
  .delete()
  .eq('eshop', 'Vivantis')
  .eq('kupon_kod', 'BLACKFRIDAY');

if (error) {
  console.error('CHYBA:', error.message);
  process.exit(1);
}
console.log('✓ Vivantis BLACKFRIDAY produkty zmazané zo skenera');
