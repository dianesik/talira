// Jednorazový skript — nastaví podkategóriu (pohlavie) pre konkrétne parfémy
// ktoré detectPodkategoria nevedela určiť automaticky.
// Spusti: node src/jednorazove/fix-pohlavie.js
// Po spustení review-auto.js ich publikuje.

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// Mapa: časť názvu → pohlavie (case-insensitive)
const OPRAVY = [
  // Dámske
  { obsahuje: '24 Faubourg',               podkategoria: 'Dámske' },
  { obsahuje: 'Donna Born In Roma',        podkategoria: 'Dámske' },
  { obsahuje: 'Burberry Goddess',          podkategoria: 'Dámske' },
  { obsahuje: 'Jil Sander - No 4',         podkategoria: 'Dámske' },
  { obsahuje: 'Her Majesty The Oud',       podkategoria: 'Dámske' },
  { obsahuje: 'Dolce Peony',               podkategoria: 'Dámske' },
  { obsahuje: 'Feminite Du Bois',          podkategoria: 'Dámske' },
  { obsahuje: 'Aqua Allegoria Orange',     podkategoria: 'Dámske' },
  { obsahuje: 'Yara Elixir',               podkategoria: 'Dámske' },
  { obsahuje: 'Be Delicious Orchard',      podkategoria: 'Dámske' },
  { obsahuje: 'Ariana Grande - Ari',       podkategoria: 'Dámske' },
  { obsahuje: "Fleurs D`Oranger",          podkategoria: 'Dámske' },
  { obsahuje: "Fleurs D'Oranger",          podkategoria: 'Dámske' },
  { obsahuje: 'Ginza Datura',              podkategoria: 'Dámske' },
  { obsahuje: 'Boss Ma Vie',               podkategoria: 'Dámske' },
  { obsahuje: 'Ginza Intense',             podkategoria: 'Dámske' },
  { obsahuje: 'Dolce & Gabbana - Devotion',podkategoria: 'Dámske' },
  { obsahuje: 'Ginza Night',               podkategoria: 'Dámske' },
  { obsahuje: 'La Petite Robe Noire',      podkategoria: 'Dámske' },
  { obsahuje: 'Narciso Rodriguez - All Of Me', podkategoria: 'Dámske' },
  { obsahuje: 'Seductive Red',             podkategoria: 'Dámske' },
  { obsahuje: 'Ansaam Gold',               podkategoria: 'Dámske' },
  { obsahuje: 'Hayaati Florence',          podkategoria: 'Dámske' },
  { obsahuje: 'Ishq Al Shuyukh Silver',    podkategoria: 'Dámske' },
  { obsahuje: 'Lattafa - Eclaire',         podkategoria: 'Dámske' },
  { obsahuje: 'Lattafa - Zikra',           podkategoria: 'Dámske' },
  { obsahuje: 'Laylati',                   podkategoria: 'Dámske' },

  // Pánske
  { obsahuje: 'Tony Iommi Monkey',         podkategoria: 'Pánske' },
  { obsahuje: 'Boss Bottled Infinite',     podkategoria: 'Pánske' },
  { obsahuje: 'Winners Trophy Gold',       podkategoria: 'Pánske' },

  // Unisex
  { obsahuje: 'Costa Azzurra',             podkategoria: 'Unisex' },
  { obsahuje: 'Un Jardin',                 podkategoria: 'Unisex' },
  { obsahuje: 'Eau de Basilic Pourpre',    podkategoria: 'Unisex' },
  { obsahuje: 'Parole D',                  podkategoria: 'Unisex' },
  { obsahuje: 'Aqua Allegoria Nerolia',    podkategoria: 'Unisex' },
  { obsahuje: 'Blu Mediterraneo',          podkategoria: 'Unisex' },
  { obsahuje: "Molécule C",                podkategoria: 'Unisex' },
  { obsahuje: 'Khamrah Qahwa',             podkategoria: 'Unisex' },
  { obsahuje: '24 Carat White Gold',       podkategoria: 'Unisex' },
  { obsahuje: 'Hurriya',                   podkategoria: 'Unisex' },
  { obsahuje: 'Phenominal Quatorze',       podkategoria: 'Unisex' },
  { obsahuje: 'Factory Edition Ultra',     podkategoria: 'Unisex' },
  { obsahuje: 'Aqua Paradisi',             podkategoria: 'Unisex' },
];

async function fixPohlavie() {
  console.log('Načítavam nové parfémy bez pohlavie...');
  const { data, error } = await supabase
    .from('scraper_produkty')
    .select('id, produkt, podkategoria')
    .eq('status', 'new')
    .eq('kategoria', 'Parfémy')
    .is('podkategoria', null);

  if (error) { console.error(error.message); process.exit(1); }
  console.log(`Nájdených ${data.length} parfumov bez pohlavie.\n`);

  let opravene = 0;
  for (const p of data) {
    const nazov = p.produkt || '';
    const nazovLow = nazov.toLowerCase();
    const oprava = OPRAVY.find(o => nazovLow.includes(o.obsahuje.toLowerCase()));
    if (!oprava) {
      console.log(`  ? neznáme: ${nazov.substring(0, 60)}`);
      continue;
    }
    const { error: errU } = await supabase
      .from('scraper_produkty')
      .update({ podkategoria: oprava.podkategoria })
      .eq('id', p.id);
    if (errU) {
      console.log(`  ! chyba (${p.id}): ${errU.message}`);
    } else {
      console.log(`  ✓ ${oprava.podkategoria.padEnd(8)} | ${nazov.substring(0, 55)}`);
      opravene++;
    }
  }

  console.log(`\nOpravených: ${opravene}/${data.length}`);
  console.log('Teraz spusti: npm run review:auto');
}

fixPohlavie().catch(e => { console.error(e); process.exit(1); });
