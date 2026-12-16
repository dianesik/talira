// fix-brand.js — doplní brand prefix do názvov produktov ("Brand - Produkt")
//
// Pre Notino/Vivantis: extrahuje brand zo sĺugu v URL
//   /hairmate/moby-dick-.../ → "Hairmate"
//   /huda-beauty/.../ → "Huda Beauty"
// Pre Alza: prefix-matching zo zoznamu brandov
//
// Použitie:
//   node src/jednorazove/fix-brand.js --dry-run      # len vypíš čo by sa zmenilo
//   node src/jednorazove/fix-brand.js --apply        # zapíš do DB (scraper_produkty + zlavy)
//   node src/jednorazove/fix-brand.js --apply --len zlavy     # iba tabuľka zlavy
//   node src/jednorazove/fix-brand.js --apply --len scraper   # iba tabuľka scraper_produkty

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { POVOLENE_ZNACKY_PARFUMY } from '../filters.js';

const DRY_RUN = !process.argv.includes('--apply');
const TABULKY = (() => {
  if (process.argv.includes('--len') ) {
    const i = process.argv.indexOf('--len');
    const v = process.argv[i + 1];
    if (v === 'zlavy') return ['zlavy'];
    if (v === 'scraper') return ['scraper_produkty'];
  }
  return ['scraper_produkty', 'zlavy'];
})();

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Chyba: skopíruj scraper/.env.example → scraper/.env a vyplň kľúče.');
  process.exit(1);
}
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// ─── Zoznam brandov pre Alza prefix-matching ─────────────────────────────────
// Zoradené zostupne podľa dĺžky — dlhší brand matchuje prednostne.
const ALZA_BRANDY = [
  ...POVOLENE_ZNACKY_PARFUMY,
  // Kozmetika
  'Huda Beauty', 'RMS Beauty', 'Nude by Nature', 'Australian Bodycare',
  'La Roche-Posay', 'PMD Beauty', 'Eau Thermale Avène',
  'Hairmate', 'Affect', 'Rodial', 'Nudestix', 'Attitude',
  'Bellefontaine', 'Martiderm', 'Fluff', 'Melody Lashes',
  'OPI', 'NUXE', 'Nuxe', 'Vichy', 'Avène', 'Avene',
  'Garnier', 'L\'Oréal', 'L\'Oreal', 'Loreal', 'Nivea', 'Dove',
  'Bioderma', 'Eucerin', 'CeraVe', 'Neutrogena',
  'Estée Lauder', 'Clinique', 'Lancôme', 'MAC Cosmetics',
  'Maybelline', 'NYX', 'Rimmel', 'Revlon', 'Bourjois',
  'Catrice', 'essence', 'GOSH', 'Barry M', 'e.l.f.',
  'Urban Decay', 'Too Faced', 'Charlotte Tilbury',
  'Olay', 'Pond\'s', 'Dove', 'Palmolive', 'Schwarzkopf',
  'Pantene', 'Head & Shoulders', 'Herbal Essences',
  'Redken', 'Wella', 'Kerastase', 'Kérastase', 'Biolage',
  'Silkn', 'Beurer', 'Beautifly', 'Le Wand', 'Iroha',
].sort((a, b) => b.length - a.length);

// Kaptiá sĺugu: "huda-beauty" → "Huda Beauty"
const SLUG_OVERRIDES = {
  'opi': 'OPI',
  'rms-beauty': 'RMS Beauty',
  'rms': 'RMS',
  'nyx': 'NYX',
  'isdin': 'ISDIN',
  'ysl': 'YSL',
  'dkny': 'DKNY',
  'elf': 'e.l.f.',
  'mac': 'MAC',
  'spf': null, // nie je brand
};

function slugNaBrand(slug) {
  if (!slug) return null;
  if (SLUG_OVERRIDES[slug] !== undefined) return SLUG_OVERRIDES[slug];
  return slug
    .split('-')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

// ─── Extrakcia brandy z URL (Notino/Vivantis) ─────────────────────────────────
function extractBrandZUrl(url) {
  if (!url) return null;
  try {
    const path = new URL(url).pathname;
    const cast = path.split('/').filter(Boolean);
    // Notino: /brand-slug/product-slug/  →  cast[0] = brand-slug
    // Vivantis: /kategoria/product.html  →  zvyčajne nie je brand v URL
    if (cast.length >= 2 && !cast[0].includes('.')) {
      return slugNaBrand(cast[0]);
    }
  } catch {}
  return null;
}

// ─── Extrakcia brandy z názvu (Alza) ─────────────────────────────────────────
function extractBrandZNazvu(nazov) {
  if (!nazov) return null;
  const n = nazov.toLowerCase();
  for (const brand of ALZA_BRANDY) {
    const bl = brand.toLowerCase();
    if (n.startsWith(bl + ' ') || n === bl) return brand;
  }
  return null;
}

// ─── Zostaví nový formát "Brand - Produkt" ───────────────────────────────────
function novyNazov(produkt, eshop, url) {
  if (!produkt) return null;
  // Ak už má separátor, nič nerob
  if (produkt.includes(' - ')) return null;

  let brand = null;
  if (eshop === 'Notino') {
    brand = extractBrandZUrl(url);
  } else if (eshop === 'Vivantis') {
    // Vivantis adapter to mal urobiť pri scrapovaní — ak nemá separátor, skúsime URL
    brand = extractBrandZUrl(url);
  } else {
    // Alza — z názvu
    brand = extractBrandZNazvu(produkt);
  }

  if (!brand) return null;
  return `${brand} - ${produkt}`;
}

// ─── Hlavná funkcia ───────────────────────────────────────────────────────────
async function fixBrandy() {
  console.log(`FIX BRAND — ${DRY_RUN ? 'DRY-RUN' : 'APPLY'} | tabuľky: ${TABULKY.join(', ')}`);

  for (const tabulka of TABULKY) {
    console.log(`\n${'─'.repeat(60)}`);
    console.log(`Tabuľka: ${tabulka}`);

    const urlPole = tabulka === 'scraper_produkty' ? 'odkaz_url' : 'odkaz_url';

    const { data, error } = await supabase
      .from(tabulka)
      .select(`id, produkt, eshop, ${urlPole}`)
      .not('produkt', 'like', '% - %');

    if (error) { console.error(`Chyba čítania: ${error.message}`); continue; }
    console.log(`Produktov bez brand prefixu: ${data.length}`);

    let zmenene = 0, preskocene = 0;

    for (const r of data) {
      const novy = novyNazov(r.produkt, r.eshop, r[urlPole]);
      if (!novy) { preskocene++; continue; }

      console.log(`  ${r.id.toString().substring(0, 8)}… ${r.produkt.substring(0, 45)} → ${novy.substring(0, 55)}`);

      if (!DRY_RUN) {
        const { error: errU } = await supabase.from(tabulka).update({ produkt: novy }).eq('id', r.id);
        if (errU) console.error(`    CHYBA: ${errU.message}`);
        else zmenene++;
      } else {
        zmenene++;
      }
    }

    console.log(`  Zmenené: ${zmenene} | Preskočené (brand nenájdený): ${preskocene}`);
  }

  if (DRY_RUN) console.log('\n[DRY-RUN: žiadne zmeny v DB. Spusti s --apply]');
}

fixBrandy().catch(e => { console.error(e); process.exit(1); });
