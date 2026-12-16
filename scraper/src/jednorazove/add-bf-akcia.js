import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const { data: existing } = await sb.from('eshop_akcie')
  .select('id')
  .eq('eshop', 'Vivantis')
  .ilike('nazov_akcie', '%Black Friday%');

if (existing && existing.length > 0) {
  console.log('Akcia Vivantis Black Friday už existuje, preskakujem.');
  process.exit(0);
}

const { data, error } = await sb.from('eshop_akcie').insert({
  eshop: 'Vivantis',
  nazov_akcie: 'Black Friday',
  zlava_text: 'Kupón BLACKFRIDAY',
  odkaz_url: 'https://www.vivantis.sk/black-friday-akcia/',
  platna_od: '2026-11-17',
  platna_do: '2026-11-30',
  je_aktivna: true,
}).select();

if (error) {
  console.error('CHYBA:', error.message, error.details);
  process.exit(1);
}
console.log('✓ Vivantis Black Friday akcia pridaná:', JSON.stringify(data, null, 2));
