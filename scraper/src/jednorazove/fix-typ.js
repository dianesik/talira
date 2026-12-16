// Jednorazový skript — doplní typ_parfumu (EDP/EDT/EDC) pre parfémy kde chýba.
// Opraví: (1) nové produkty v scraper_produkty, (2) publikované v zlavy.
// Spusti: node src/jednorazove/fix-typ.js
// Spusti: node src/jednorazove/fix-typ.js --dry-run

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const DRY_RUN = process.argv.includes('--dry-run');
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const KOZMETIKA_KW = ['sérum', 'serum', 'krém', 'krem', 'pleťov', 'toner', 'micelár',
  'čistiaci', 'maska ', 'peeling', 'spf ', 'hydratačn', 'anti-aging', 'retinol', 'hyaluron'];

function jeKozmetika(nazov) {
  const n = (nazov || '').toLowerCase();
  return KOZMETIKA_KW.some(kw => n.includes(kw));
}

function detectTypParfumu(nazov) {
  const n = (nazov || '').toLowerCase();
  if (
    n.includes('eau de parfum') || /\bedp\b/.test(n) ||
    n.includes('parfumová voda') || n.includes('extrait de parfum') ||
    n.includes('pure parfum') || n.includes('parfum spray') ||
    n.includes('parfum intense') || n.includes('parfumovaná voda') ||
    n.includes('parfumový extrakt') || n.includes('parfumovaný extrakt') ||
    /[-–]\s*parfém\s*$/.test(n) || n.endsWith(' parfém')
  ) return 'EDP';
  if (
    n.includes('eau de toilette') || /\bedt\b/.test(n) ||
    n.includes('toaletná voda') || n.includes('toilette spray')
  ) return 'EDT';
  if (
    n.includes('eau de cologne') || /\bedc\b/.test(n) ||
    n.includes('kolínska voda') ||
    (n.includes('cologne') && !n.includes('eau de'))
  ) return 'EDC';
  if (
    n.includes('telová vôňa') || n.includes('telová hmla') ||
    n.includes('body lotion') || n.includes('body cream') ||
    n.includes('body splash') || n.includes('body mist') || n.includes('body spray') ||
    n.includes('sprchový gél') || n.includes('shower gel')
  ) return 'Telová vôňa';
  return null;
}

async function fixTyp() {
  console.log(`\nFIX TYP PARFUMU${DRY_RUN ? ' [DRY-RUN]' : ''}\n`);

  // 1. Všetky parfémy v scraper_produkty bez typ_parfumu (new, approved, published)
  const { data: nove, error: errN } = await supabase
    .from('scraper_produkty')
    .select('id, produkt, status')
    .eq('kategoria', 'Parfémy')
    .is('typ_parfumu', null);
  if (errN) { console.error(errN.message); process.exit(1); }

  console.log(`Parfémy v scraper_produkty bez typu: ${nove.length}`);
  let opraveneNove = 0, neznameNove = 0;
  for (const p of nove) {
    if (jeKozmetika(p.produkt)) { console.log(`  — kozmetika, preskočená: ${p.produkt.substring(0, 55)}`); continue; }
    const typ = detectTypParfumu(p.produkt);
    if (!typ) { console.log(`  ? neznámy typ: ${p.produkt.substring(0, 65)}`); neznameNove++; continue; }
    if (!DRY_RUN) {
      await supabase.from('scraper_produkty').update({ typ_parfumu: typ }).eq('id', p.id);
    }
    console.log(`  ✓ ${typ.padEnd(14)} [${p.status}] | ${p.produkt.substring(0, 50)}`);
    opraveneNove++;
  }

  // 2. Publikované v zlavy
  const { data: zlavy, error: errZ } = await supabase
    .from('zlavy')
    .select('id, produkt')
    .eq('kategoria', 'Parfémy')
    .eq('je_aktivna', true)
    .is('typ_parfumu', null);
  if (errZ) { console.error(errZ.message); process.exit(1); }

  console.log(`\nPublikované parfémy v zlavy bez typu: ${zlavy.length}`);
  let opraveneZlavy = 0, neznameZlavy = 0;
  for (const p of zlavy) {
    if (jeKozmetika(p.produkt)) { console.log(`  — kozmetika, preskočená: ${p.produkt.substring(0, 55)}`); continue; }
    const typ = detectTypParfumu(p.produkt);
    if (!typ) { console.log(`  ? neznámy typ: ${p.produkt.substring(0, 65)}`); neznameZlavy++; continue; }
    if (!DRY_RUN) {
      await supabase.from('zlavy').update({ typ_parfumu: typ }).eq('id', p.id);
    }
    console.log(`  ✓ ${typ.padEnd(14)} | ${p.produkt.substring(0, 55)}`);
    opraveneZlavy++;
  }

  console.log(`\nSÚHRN:`);
  console.log(`  scraper_produkty:     ${opraveneNove} / ${nove.length} (${neznameNove} neznámych)`);
  console.log(`  Zlavy opravené:       ${opraveneZlavy} / ${zlavy.length} (${neznameZlavy} neznámych)`);
  if (DRY_RUN) console.log('\n[DRY-RUN: žiadne zmeny]');
}

fixTyp().catch(e => { console.error(e); process.exit(1); });
