import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

// Akcia e-shopu „NAY Bazár“ (rozbalené, zánovné, s kozmetickou chybou, s miernym poškodením).
// Návod je v stĺpci info, zobrazí sa v okne „Ako získať zľavu“ na index.html.
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// Stavy a záruky podľa popisu NAY pri kusoch (overené 10. 12. 2026). Zľavy: vzorka 480 kusov, 36 malo 50 % a viac (max 72 %).
// Riadky sa v okne akcie zobrazia pod sebou (white-space: pre-line).
const info = [
  'Ktorý stav sa ti hodí:',
  '• Rozbalené: nepoužité, v perfektnom stave, len otvorený obal. Pokojne aj ako darček. Záruka 24 mesiacov.',
  '• Zánovné: krátko používané, bez poškodenia. Keď chceš kus ako nový, len lacnejšie. Záruka 24 mesiacov.',
  '• S kozmetickou chybou: funguje úplne, len má drobnú vadu na pohľad, napríklad škrabanec. Oplatí sa, ak ti ide o funkciu, nie o vzhľad. Záruka 12 mesiacov.',
  '• S miernym poškodením: funguje, vada je viditeľnejšia. Najväčšie zľavy, napríklad na chatu, do dielne alebo keď je vada vzadu a nikto ju neuvidí. Záruka 12 mesiacov.',
  '',
  'Pri každom kuse je napísané, čo presne mu je. Kusy sú zvyčajne po jednom, rýchlo miznú.',
].join('\n');

const akcia = {
  eshop: 'NAY',
  nazov_akcie: 'Bazár až -50 %: rozbalené, zánovné aj mierne poškodené kusy',
  zlava_text: 'Až -50 % oproti novým kusom',
  // výpis s filtrom stavu tovaru (rozbalené, zánovné, kozmetická chyba, mierne poškodenie);
  // odkazy na všetky podkategórie sú v index.html (NAY_BAZAR), zobrazia sa v okne akcie
  odkaz_url: 'https://www.nay.sk/chladnicky/filter/v:-7:4:3:5:6',
  platna_od: null,
  platna_do: null,
  je_aktivna: true,
  kategorie: ['technika', 'domácnosť'],
  info,
};

// Existujúcu akciu NAY Bazár aktualizuje (id ostáva, produkty sú na ňu prepojené cez eshop_akcia_id), inak ju vytvorí.
const { data: existing, error: e1 } = await sb.from('eshop_akcie').select('id').eq('eshop', 'NAY').ilike('nazov_akcie', '%Bazár%');
if (e1) { console.error('CHYBA:', e1.message); process.exit(1); }
const { data, error } = existing?.length
  ? await sb.from('eshop_akcie').update(akcia).eq('id', existing[0].id).select()
  : await sb.from('eshop_akcie').insert(akcia).select();

if (error) { console.error('CHYBA:', error.message, error.details); process.exit(1); }
console.log('✓ NAY Bazár uložený:', JSON.stringify(data, null, 2));
