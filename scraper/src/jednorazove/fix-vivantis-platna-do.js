/**
 * Jednorazový fix:
 * 1. Nastav platna_do = 2026-11-30 pre všetky aktívne Vivantis produkty v zlavy
 * 2. Vytvor eshop_akcie entry pre 10VIVA kupón ak neexistuje
 * 3. Prepoj 10VIVA produkty v zlavy s eshop_akcia_id
 */
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BF_END = '2026-11-30';

// 1. Oprav platna_do pre všetky aktívne Vivantis v zlavy
const { data: updated, error: err1 } = await sb
  .from('zlavy')
  .update({ platna_do: BF_END })
  .eq('eshop', 'Vivantis')
  .eq('je_aktivna', true)
  .select('id');

if (err1) { console.error('Chyba platna_do update:', err1.message); process.exit(1); }
console.log(`✓ platna_do = ${BF_END} nastavené pre ${updated?.length} Vivantis produktov`);

// 2. Vytvor alebo nájdi eshop_akcie pre 10VIVA
const { data: existAkcia } = await sb.from('eshop_akcie')
  .select('id')
  .eq('eshop', 'Vivantis')
  .eq('zlava_text', 'Kupón 10VIVA')
  .single();

let vivAkciaId = existAkcia?.id;
if (!vivAkciaId) {
  const { data: novaAkcia, error: err2 } = await sb.from('eshop_akcie').insert({
    eshop: 'Vivantis',
    nazov_akcie: 'Kupón 10VIVA',
    zlava_text: 'Kupón 10VIVA',
    odkaz_url: 'https://www.vivantis.sk/',
    je_aktivna: true,
  }).select('id').single();
  if (err2) { console.error('Chyba vytvorenia akcie:', err2.message); process.exit(1); }
  vivAkciaId = novaAkcia.id;
  console.log(`✓ eshop_akcie Vivantis 10VIVA vytvorená (id=${vivAkciaId})`);
} else {
  console.log(`· eshop_akcie 10VIVA už existuje (id=${vivAkciaId})`);
}

// 3. Nájdi zlavy produkty ktoré mali 10VIVA kupón (cez odkaz_url match)
const { data: spSKuponom } = await sb
  .from('scraper_produkty')
  .select('odkaz_url, alza_url')
  .eq('eshop', 'Vivantis')
  .eq('kupon_kod', '10VIVA')
  .eq('status', 'published');

if (!spSKuponom || spSKuponom.length === 0) {
  console.log('· Žiadne 10VIVA produkty na prepojenie.');
} else {
  const urls = [...new Set(spSKuponom.map(r => r.odkaz_url || r.alza_url).filter(Boolean))];
  console.log(`Nájdených ${urls.length} 10VIVA URL na prepojenie...`);

  let linked = 0;
  for (const url of urls) {
    const { error: errL } = await sb
      .from('zlavy')
      .update({ eshop_akcia_id: vivAkciaId })
      .eq('eshop', 'Vivantis')
      .eq('odkaz_url', url)
      .eq('je_aktivna', true)
      .is('eshop_akcia_id', null);
    if (!errL) linked++;
  }
  console.log(`✓ ${linked} produktov prepojených s eshop_akcia_id=${vivAkciaId}`);
}

console.log('\nHotovo.');
