/**
 * Jednorazový script — generuje match_key, family_key, variant_klic
 * pre všetky existujúce záznamy v produkty_katalog.
 *
 * Spustenie:
 *   cd C:\Users\user\Desktop\talira\scraper
 *   node src/jednorazove/migrate-match-keys.js --dry-run
 *   node src/jednorazove/migrate-match-keys.js
 */

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { generujMatchKey } from '../matching.js';

const DRY_RUN = process.argv.includes('--dry-run');
const BATCH = 50;

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function chunk(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
  return chunks;
}

async function main() {
  console.log(`\n=== migrate-match-keys.js ${DRY_RUN ? '[DRY-RUN]' : ''} ===\n`);

  // 1. Načítaj všetky produkty z katalógu
  const { data: produkty, error } = await supabase
    .from('produkty_katalog')
    .select('id, nazov, brand, typ_parfumu, kategoria, match_key');
  if (error) throw error;
  console.log(`Načítaných ${produkty.length} produktov z produkty_katalog`);

  // 2. Generuj kľúče pre každý produkt
  const sKlucom = produkty.map(p => {
    const result = generujMatchKey(p.nazov, p.brand);
    return result ? { ...p, ...result, vypocitanyKey: result.matchKey } : null;
  }).filter(Boolean);

  const bezKluca = produkty.length - sKlucom.length;
  console.log(`S vygenerovaným kľúčom: ${sKlucom.length}`);
  console.log(`Bez kľúča (príliš málo info): ${bezKluca}\n`);

  // Ukáž príklady
  console.log('Príklady match_key → family_key (variant):');
  sKlucom.slice(0, 6).forEach(p => {
    const v = p.variantKlic ? ` [${p.variantKlic}]` : '';
    console.log(`  "${p.nazov}"`);
    console.log(`    match: "${p.matchKey}"  family: "${p.familyKey}"${v}`);
  });
  console.log('');

  // 3. Unikátne kľúče a existujúce kanonické záznamy
  const uniqueKeys = [...new Set(sKlucom.map(p => p.vypocitanyKey))];
  console.log(`Unikátnych match_key: ${uniqueKeys.length}`);

  const existKanon = [];
  for (const batch of chunk(uniqueKeys, BATCH)) {
    const { data } = await supabase
      .from('kanonicky_produkty')
      .select('id, match_key')
      .in('match_key', batch);
    if (data) existKanon.push(...data);
  }
  const kanonMap = new Map(existKanon.map(k => [k.match_key, k.id]));
  console.log(`Už existuje v kanonicky_produkty: ${kanonMap.size}`);

  // Skupiny podľa family_key (varianty rovnakého produktu)
  const familySkupiny = new Map();
  for (const p of sKlucom) {
    if (!familySkupiny.has(p.familyKey)) familySkupiny.set(p.familyKey, []);
    familySkupiny.get(p.familyKey).push(p);
  }
  const rodinyVariantov = [...familySkupiny.values()].filter(g => g.length > 1);
  console.log(`\nRodiny s viacerými variantmi: ${rodinyVariantov.length}`);
  if (rodinyVariantov.length > 0) {
    console.log('Príklady:');
    rodinyVariantov.slice(0, 4).forEach(skupina => {
      console.log(`  family: "${skupina[0].familyKey}"`);
      skupina.forEach(p => console.log(`    - "${p.nazov}" [${p.variantKlic || 'bez variantu'}]`));
    });
  }

  // Cross-shop zhody (rovnaký match_key na rôznych eshopoch)
  const matchSkupiny = new Map();
  for (const p of sKlucom) {
    if (!matchSkupiny.has(p.vypocitanyKey)) matchSkupiny.set(p.vypocitanyKey, []);
    matchSkupiny.get(p.vypocitanyKey).push(p);
  }
  const crossShop = [...matchSkupiny.values()].filter(g => g.length > 1);
  console.log(`\nCross-shop zhody (rovnaký produkt na viacerých eshopoch): ${crossShop.length}`);
  if (crossShop.length > 0) {
    crossShop.slice(0, 3).forEach(skupina => {
      console.log(`  key: "${skupina[0].vypocitanyKey}"`);
      skupina.forEach(p => console.log(`    - [${p.id.slice(0,8)}] "${p.nazov}"`));
    });
  }

  if (DRY_RUN) {
    console.log(`\n[DRY-RUN] Vytvoril by ${uniqueKeys.length - kanonMap.size} nových kanonických produktov`);
    console.log(`[DRY-RUN] Aktualizoval by match_key pre ${sKlucom.length} produktov v katalógu`);
    console.log('\n=== Hotovo (dry-run) ===');
    return;
  }

  // 4. Vytvor chýbajúce kanonické záznamy
  const noveKeys = uniqueKeys.filter(k => !kanonMap.has(k));
  let novychKanon = 0;

  if (noveKeys.length > 0) {
    const noveRows = noveKeys.map(key => {
      const p = matchSkupiny.get(key)[0];
      return {
        match_key:    key,
        family_key:   p.familyKey,
        variant_klic: p.variantKlic || null,
        brand:        p.brand       || null,
        nazov:        p.nazov,
        typ_parfumu:  p.typ_parfumu || null,
        kategoria:    p.kategoria   || null,
      };
    });

    for (const batch of chunk(noveRows, BATCH)) {
      const { data: ins, error: errIns } = await supabase
        .from('kanonicky_produkty')
        .upsert(batch, { onConflict: 'match_key' })
        .select('id, match_key');
      if (errIns) {
        console.error(`  CHYBA kanonicky insert: ${errIns.message}`);
      } else {
        (ins || []).forEach(k => kanonMap.set(k.match_key, k.id));
        novychKanon += batch.length;
        process.stdout.write(`  Kanonické: ${novychKanon}/${noveKeys.length}\r`);
      }
    }
    console.log(`\nVytvorených kanonických produktov: ${novychKanon}`);
  }

  // 5. Aktualizuj existujúce kanonické záznamy o family_key + variant_klic
  const naUpdateKanon = sKlucom.filter(p => kanonMap.has(p.vypocitanyKey));
  if (naUpdateKanon.length > 0) {
    for (const batch of chunk(naUpdateKanon, BATCH)) {
      await Promise.all(batch.map(p =>
        supabase
          .from('kanonicky_produkty')
          .update({ family_key: p.familyKey, variant_klic: p.variantKlic || null })
          .eq('id', kanonMap.get(p.vypocitanyKey))
      ));
    }
    console.log(`Aktualizovaných family_key v kanonicky_produkty: ${naUpdateKanon.length}`);
  }

  // 6. Aktualizuj produkty_katalog.match_key + kanonicky_produkt_id
  const naUpdate = sKlucom.filter(p => {
    const kanonId = kanonMap.get(p.vypocitanyKey);
    return kanonId && p.match_key !== p.vypocitanyKey;
  });
  console.log(`\nAktualizujem match_key v katalógu: ${naUpdate.length} produktov`);

  let updated = 0;
  for (const batch of chunk(naUpdate, BATCH)) {
    await Promise.all(batch.map(p => {
      const kanonId = kanonMap.get(p.vypocitanyKey);
      return supabase
        .from('produkty_katalog')
        .update({ match_key: p.vypocitanyKey, kanonicky_produkt_id: kanonId })
        .eq('id', p.id);
    }));
    updated += batch.length;
    process.stdout.write(`  Aktualizované: ${updated}/${naUpdate.length}\r`);
  }
  console.log(`\nAktualizovaných v produkty_katalog: ${updated}`);

  console.log('\n=== Hotovo ===');
  console.log(`  kanonicky_produkty: +${novychKanon} nových`);
  console.log(`  produkty_katalog.match_key: aktualizované`);
  console.log(`  Cross-shop zhody: ${crossShop.length}`);
  console.log(`  Rodiny s variantmi: ${rodinyVariantov.length}`);
}

main().catch(err => {
  console.error('\nFATAL:', err.message);
  process.exit(1);
});
