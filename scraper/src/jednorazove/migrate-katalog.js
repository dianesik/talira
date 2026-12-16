/**
 * Jednorazový migračný script — populuje produkty_katalog z existujúcich zlavy záznámov.
 *
 * Čo robí:
 *   1. Načíta všetky produkty zo zlavy (deduplikované podľa odkaz_url)
 *   2. Pokúsi sa priradiť brand podľa parfum_znacky_filter
 *   3. Vloží do produkty_katalog (je_schvaleny=true, je_aktivny podľa je_aktivna)
 *   4. Vloží iniciálny cenový snapshot do ceny_snapshots
 *   5. Aktualizuje zlavy.produkt_id FK
 *
 * Bezpečné spustiť viackrát — všetky operácie sú idempotentné.
 *
 * Spustenie:
 *   cd C:\Users\user\Desktop\talira\scraper
 *   node src/jednorazove/migrate-katalog.js
 *   node src/jednorazove/migrate-katalog.js --dry-run   (iba zobrazí čo by urobil)
 */

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const DRY_RUN = process.argv.includes('--dry-run');
const BATCH = 100;

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// --- Pomocné funkcie ---

function extractBrand(nazov, brands) {
  if (!nazov) return null;
  const lower = nazov.toLowerCase();
  // Dlhšie brandy majú prednosť (napr. "Giorgio Armani" pred "Armani")
  const sorted = [...brands].sort((a, b) => b.length - a.length);
  // 1. Začína názvom brandu (najspoľahlivejšie)
  for (const brand of sorted) {
    if (lower.startsWith(brand.toLowerCase() + ' ') || lower.startsWith(brand.toLowerCase() + '-')) return brand;
  }
  // 2. Brand je celé slovo (word-boundary) — zabraňuje "Kiss" matchovať "Kissy"
  for (const brand of sorted) {
    const escaped = brand.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp('\\b' + escaped + '\\b').test(lower)) return brand;
  }
  return null;
}

function chunk(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
  return chunks;
}

// --- Hlavná logika ---

async function main() {
  console.log(`\n=== migrate-katalog.js ${DRY_RUN ? '[DRY-RUN]' : ''} ===\n`);

  // 1. Načítaj všetky brandy z parfum_znacky_filter
  const { data: brandRows, error: errBrands } = await supabase
    .from('parfum_znacky_filter')
    .select('znacka');
  if (errBrands) throw errBrands;
  const brands = (brandRows || []).map(r => r.znacka).filter(Boolean);
  console.log(`Načítaných ${brands.length} brandov z parfum_znacky_filter`);

  // 2. Načítaj všetky zlavy (deduplikované podľa odkaz_url — najnovší záznam vyhráva)
  const { data: zlavy, error: errZlavy } = await supabase
    .from('zlavy')
    .select('id, eshop, odkaz_url, produkt, nova_cena, povodna_cena, zlavnene_percento, kategoria, podkategoria, typ_parfumu, obrazok_url, je_aktivna, eshop_akcia_id, created_at')
    .not('odkaz_url', 'is', null)
    .order('created_at', { ascending: false });
  if (errZlavy) throw errZlavy;
  console.log(`Načítaných ${zlavy.length} záznamov zo zlavy`);

  // Deduplicuj podľa odkaz_url (prvý výskyt = najnovší kvôli order DESC)
  const seen = new Set();
  const unique = [];
  for (const r of zlavy) {
    if (!seen.has(r.odkaz_url)) {
      seen.add(r.odkaz_url);
      unique.push(r);
    }
  }
  console.log(`Po deduplikácii: ${unique.length} unikátnych produktov\n`);

  // 3. Skontroluj ktoré odkaz_url už sú v katalógu (po dávkach — IN query má limit URL dĺžky)
  const urls = unique.map(r => r.odkaz_url);
  const existingRaw = [];
  for (const batch of chunk(urls, 50)) {
    const { data, error } = await supabase
      .from('produkty_katalog')
      .select('odkaz_url')
      .in('odkaz_url', batch);
    if (error) throw error;
    if (data) existingRaw.push(...data);
  }
  const existingUrls = new Set(existingRaw.map(r => r.odkaz_url));
  const toInsert = unique.filter(r => !existingUrls.has(r.odkaz_url));
  console.log(`Už v katalógu: ${existingUrls.size}`);
  console.log(`Na vloženie: ${toInsert.length}\n`);

  // 4. Vlož do produkty_katalog
  let vlozenych = 0;
  if (toInsert.length > 0) {
    const katalogRows = toInsert.map(r => ({
      eshop:        r.eshop,
      odkaz_url:    r.odkaz_url,
      nazov:        r.produkt,
      brand:        extractBrand(r.produkt, brands),
      kategoria:    r.kategoria,
      podkategoria: r.podkategoria || null,
      typ_parfumu:  r.typ_parfumu  || null,
      pohlavie:     null,
      obrazok_url:  r.obrazok_url,
      je_schvaleny: true,
      je_aktivny:   r.je_aktivna ?? false,
    }));

    if (DRY_RUN) {
      console.log(`[DRY-RUN] Vložil by ${katalogRows.length} riadkov do produkty_katalog`);
      console.log('  Príklad:', JSON.stringify(katalogRows[0], null, 2));
    } else {
      for (const batch of chunk(katalogRows, BATCH)) {
        const { error: errIns } = await supabase
          .from('produkty_katalog')
          .insert(batch);
        if (errIns) {
          console.error(`  CHYBA pri vkladaní dávky: ${errIns.message}`);
        } else {
          vlozenych += batch.length;
          process.stdout.write(`  Vložené: ${vlozenych}/${toInsert.length}\r`);
        }
      }
      console.log(`\nVložených do produkty_katalog: ${vlozenych}`);
    }
  }

  // 5. Načítaj celý katalóg (vrátane práve vložených) pre ďalšie kroky
  const katalogRaw = [];
  for (const batch of chunk(urls, 50)) {
    const { data, error } = await supabase
      .from('produkty_katalog')
      .select('id, odkaz_url')
      .in('odkaz_url', batch);
    if (error) throw error;
    if (data) katalogRaw.push(...data);
  }
  const katalogMap = new Map(katalogRaw.map(k => [k.odkaz_url, k.id]));

  // 6. Vlož iniciálne ceny_snapshots (jeden za produkt, dátum = dnes)
  const today = new Date().toISOString().split('T')[0];
  const snapshotCandidates = unique
    .filter(r => katalogMap.has(r.odkaz_url) && r.nova_cena != null);

  // Skontroluj ktoré snapshotty už existujú pre dnešok (po dávkach)
  const katalogIds = snapshotCandidates.map(r => katalogMap.get(r.odkaz_url)).filter(Boolean);
  const existSnapRaw = [];
  for (const batch of chunk(katalogIds, 50)) {
    const { data } = await supabase
      .from('ceny_snapshots')
      .select('produkt_id')
      .in('produkt_id', batch)
      .eq('datum', today);
    if (data) existSnapRaw.push(...data);
  }
  const existSnapIds = new Set(existSnapRaw.map(s => s.produkt_id));
  const toSnapshot = snapshotCandidates.filter(r => !existSnapIds.has(katalogMap.get(r.odkaz_url)));

  console.log(`\nInitiálne snapshots — na vloženie: ${toSnapshot.length}`);
  let snapshots = 0;

  if (!DRY_RUN && toSnapshot.length > 0) {
    const snapRows = toSnapshot.map(r => ({
      produkt_id:        katalogMap.get(r.odkaz_url),
      eshop:             r.eshop,
      datum:             today,
      cena:              r.nova_cena,
      povodna_cena:      r.povodna_cena,
      zlavnene_percento: r.zlavnene_percento || 0,
      kupon_kod:         null,
      cena_po_kupone:    null,
      eshop_akcia_id:    r.eshop_akcia_id || null,
    }));

    for (const batch of chunk(snapRows, BATCH)) {
      const { error: errSnap } = await supabase
        .from('ceny_snapshots')
        .upsert(batch, { onConflict: 'produkt_id,datum' });
      if (errSnap) console.error(`  CHYBA snapshots: ${errSnap.message}`);
      else {
        snapshots += batch.length;
        process.stdout.write(`  Snapshots: ${snapshots}/${toSnapshot.length}\r`);
      }
    }
    console.log(`\nVložených do ceny_snapshots: ${snapshots}`);
  } else if (DRY_RUN) {
    console.log(`[DRY-RUN] Vložil by ${toSnapshot.length} snapshots`);
  }

  // 7. Aktualizuj zlavy.produkt_id FK
  const { data: zlavyBezFK, error: errFK } = await supabase
    .from('zlavy')
    .select('id, odkaz_url')
    .is('produkt_id', null)
    .not('odkaz_url', 'is', null);
  if (errFK) throw errFK;

  const naNaplnenie = (zlavyBezFK || []).filter(r => katalogMap.has(r.odkaz_url));
  console.log(`\nzlavy bez produkt_id: ${(zlavyBezFK || []).length}, z toho s nájdeným katalogom: ${naNaplnenie.length}`);

  if (!DRY_RUN && naNaplnenie.length > 0) {
    let updated = 0;
    for (const batch of chunk(naNaplnenie, BATCH)) {
      await Promise.all(batch.map(r =>
        supabase.from('zlavy')
          .update({ produkt_id: katalogMap.get(r.odkaz_url) })
          .eq('id', r.id)
      ));
      updated += batch.length;
      process.stdout.write(`  Aktualizované: ${updated}/${naNaplnenie.length}\r`);
    }
    console.log(`\nAktualizovaných zlavy.produkt_id: ${updated}`);
  } else if (DRY_RUN) {
    console.log(`[DRY-RUN] Aktualizoval by ${naNaplnenie.length} riadkov v zlavy.produkt_id`);
  }

  console.log('\n=== Hotovo ===');
  console.log(`  produkty_katalog: +${vlozenych} nových`);
  console.log(`  ceny_snapshots:   +${snapshots} snapshots`);
  console.log(`  zlavy.produkt_id: naplnené`);
}

main().catch(err => {
  console.error('\nFATAL:', err.message);
  process.exit(1);
});
