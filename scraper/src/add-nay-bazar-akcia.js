import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

// Akcia e-shopu „NAY Bazár“ (rozbalené, zánovné, s kozmetickou chybou, s miernym poškodením).
// Návod je v stĺpci info, zobrazí sa v okne „Ako získať zľavu“ na index.html.
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const info = 'Bazár na NAY sú kusy so zľavou: rozbalené, zánovné, s kozmetickou chybou (napríklad poškriabaný bok alebo pokrčený obal) alebo s miernym poškodením. Cena býva nižšia ako pri novom kuse. '
  + 'Ako ich nájdeš: otvor na NAY konkrétnu kategóriu, napríklad Chladničky, Práčky alebo TV (na hlavnej kategórii filter nefunguje). Vľavo v filtri zaškrtni „Bazár“ a potom si vyber stav tovaru: Rozbalené, Zánovné, S kozmetickou chybou alebo S miernym poškodením. '
  + 'Pri produktoch, ktoré majú bazárový kus, vidíš pod cenou oranžovú cenovku „Bazár od …“. Kusov býva len pár, preto sa oplatí nezdržiavať sa. Pred kúpou si prečítaj, v čom presne je chyba, a pozri si podmienky záruky pri produkte.';

const { data: existing, error: e1 } = await sb.from('eshop_akcie').select('id').eq('eshop', 'NAY').ilike('nazov_akcie', '%Bazár%');
if (e1) { console.error('CHYBA:', e1.message); process.exit(1); }
if (existing?.length) { console.log('Akcia NAY Bazár už existuje (id ' + existing[0].id + '), preskakujem.'); process.exit(0); }

const { data, error } = await sb.from('eshop_akcie').insert({
  eshop: 'NAY',
  nazov_akcie: 'Bazár: rozbalené a zánovné kusy za nižšiu cenu',
  zlava_text: 'Bazárová cena pod novou',
  odkaz_url: 'https://www.nay.sk/chladnicky?param[-8][]=2',
  platna_od: null,
  platna_do: null,
  je_aktivna: true,
  kategorie: ['technika'],
  info,
}).select();

if (error) { console.error('CHYBA:', error.message, error.details); process.exit(1); }
console.log('✓ NAY Bazár pridaný:', JSON.stringify(data, null, 2));
