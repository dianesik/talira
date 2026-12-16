// Revízia schválených produktov — zamieta produkty s brandmi ktoré už nie sú v allowliste.
// Spusti: node src/jednorazove/revizuj-schvalene.js
// Spusti: node src/jednorazove/revizuj-schvalene.js --dry-run   (len výpis, žiadne zmeny)

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const DRY_RUN = process.argv.includes('--dry-run');
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

function norm(s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

async function revizujSchvalene() {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`REVÍZIA SCHVÁLENÝCH${DRY_RUN ? ' [DRY-RUN]' : ''}`);
  console.log('='.repeat(60));

  // Načítaj aktuálne povolené brandy
  const { data: brandyData, error: errB } = await supabase
    .from('parfum_znacky_filter')
    .select('znacka')
    .eq('je_povolena', true);
  if (errB) { console.error('Chyba brandov:', errB.message); process.exit(1); }
  const povolene = brandyData.map(r => norm(r.znacka));
  console.log(`Povolených brandov: ${povolene.length}`);

  const KOZMETIKA_KW = ['sérum', 'serum', 'krém', 'krem', 'pleťov', 'toner', 'micelár',
    'čistiaci', 'maska ', 'peeling', 'spf ', 'hydratačn', 'anti-aging', 'retinol', 'hyaluron'];

  function jeParfumProdukt(nazov) {
    const n = (nazov || '').toLowerCase();
    if (KOZMETIKA_KW.some(kw => n.includes(kw))) return false;
    return true;
  }

  function jePovoleny(nazov) {
    if (povolene.length === 0) return true;
    const n = norm(nazov);
    return povolene.some(z => n.includes(z));
  }

  // Nájdi schválené/publikované parfémy
  const { data: schvalene, error: errS } = await supabase
    .from('scraper_produkty')
    .select('id, produkt, eshop, kategoria, odkaz_url')
    .in('status', ['published', 'approved'])
    .or('kategoria.ilike.%parfum%,kategoria.ilike.%parfém%');
  if (errS) { console.error('Chyba načítania:', errS.message); process.exit(1); }

  console.log(`Schválených parfumov na kontrolu: ${schvalene.length}`);

  let zamietnute = 0;
  for (const p of schvalene) {
    if (!jeParfumProdukt(p.produkt)) {
      console.log(`  — Preskočené (kozmetika): ${p.produkt.substring(0, 65)}`);
      continue;
    }
    if (jePovoleny(p.produkt)) continue;

    console.log(`  ✗ ZAMIETNUŤ: ${p.produkt.substring(0, 65)}`);
    if (!DRY_RUN) {
      // Deaktivuj v zlavy
      if (p.odkaz_url) {
        await supabase.from('zlavy').update({ je_aktivna: false }).eq('odkaz_url', p.odkaz_url);
      }
      // Označ ako zamietnuté
      await supabase.from('scraper_produkty').update({ status: 'rejected' }).eq('id', p.id);
    }
    zamietnute++;
  }

  // Nájdi aj nové parfémy s nepovolenými brandmi
  const { data: nove, error: errN } = await supabase
    .from('scraper_produkty')
    .select('id, produkt')
    .eq('status', 'new')
    .or('kategoria.ilike.%parfum%,kategoria.ilike.%parfém%');
  if (errN) { console.error('Chyba načítania nových:', errN.message); process.exit(1); }

  let zamietnuteNove = 0;
  for (const p of nove) {
    if (!jeParfumProdukt(p.produkt)) continue;
    if (jePovoleny(p.produkt)) continue;
    console.log(`  ✗ ZAMIETNUŤ (nové): ${p.produkt.substring(0, 65)}`);
    if (!DRY_RUN) {
      await supabase.from('scraper_produkty').update({ status: 'rejected' }).eq('id', p.id);
    }
    zamietnuteNove++;
  }

  console.log(`\nSÚHRN:`);
  console.log(`  ✗ Schválené zamietnuté:  ${zamietnute}`);
  console.log(`  ✗ Nové zamietnuté:       ${zamietnuteNove}`);
  if (DRY_RUN) console.log('\n[DRY-RUN: žiadne zmeny]');
}

revizujSchvalene().catch(e => { console.error(e); process.exit(1); });
