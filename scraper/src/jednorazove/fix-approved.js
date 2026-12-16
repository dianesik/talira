// Jednorazový skript — publikuje všetky produkty so statusom 'approved'.
// Vkladá ich do zlavy (ak tam ešte nie sú) a nastavuje status='published'.
// Spusti: node src/jednorazove/fix-approved.js
// Spusti: node src/jednorazove/fix-approved.js --dry-run

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const DRY_RUN = process.argv.includes('--dry-run');
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function fixApproved() {
  console.log(`\nFIX APPROVED → PUBLISHED${DRY_RUN ? ' [DRY-RUN]' : ''}\n`);

  const { data: produkty, error } = await supabase
    .from('scraper_produkty')
    .select('id, produkt, eshop, kategoria, podkategoria, typ_parfumu, nova_cena, povodna_cena, obrazok_url, odkaz_url, zlavnene_percento, platna_do')
    .eq('status', 'approved');
  if (error) { console.error(error.message); process.exit(1); }

  console.log(`Nájdených approved: ${produkty.length}\n`);

  let vlozene = 0, uzExistuje = 0, chyby = 0;

  for (const sp of produkty) {
    // Skontroluj či je už v zlavy
    let existuje = false;
    if (sp.odkaz_url) {
      const { data: ex } = await supabase.from('zlavy').select('id').eq('odkaz_url', sp.odkaz_url).limit(1);
      existuje = !!(ex && ex.length > 0);
    }

    if (existuje) {
      console.log(`  — UŽ V ZLAVY: ${sp.produkt.substring(0, 65)}`);
      uzExistuje++;
    } else {
      const zlavaRow = {
        produkt: sp.produkt, eshop: sp.eshop,
        kategoria: sp.kategoria || null, podkategoria: sp.podkategoria || null,
        typ_parfumu: sp.typ_parfumu || null,
        nova_cena: sp.nova_cena != null ? sp.nova_cena : null,
        povodna_cena: sp.povodna_cena != null ? sp.povodna_cena : null,
        obrazok_url: sp.obrazok_url || null,
        odkaz_url: sp.odkaz_url || null,
        zlavnene_percento: sp.zlavnene_percento || null,
        platna_do: sp.platna_do || null,
        je_aktivna: true,
      };
      if (!DRY_RUN) {
        const { error: errI } = await supabase.from('zlavy').insert(zlavaRow);
        if (errI) { console.log(`  ✗ CHYBA: ${sp.produkt.substring(0, 50)} — ${errI.message}`); chyby++; continue; }
      }
      console.log(`  ✓ VLOŽENÉ: ${sp.produkt.substring(0, 65)}`);
      vlozene++;
    }

    // Nastav status=published
    if (!DRY_RUN) {
      await supabase.from('scraper_produkty')
        .update({ status: 'published', published_at: new Date().toISOString() })
        .eq('id', sp.id);
    }
  }

  console.log(`\nSÚHRN:`);
  console.log(`  ✓ Vložené do zlavy + published: ${vlozene}`);
  console.log(`  — Už existovalo v zlavy:        ${uzExistuje}`);
  console.log(`  ✗ Chyby:                         ${chyby}`);
  if (DRY_RUN) console.log('\n[DRY-RUN: žiadne zmeny]');
}

fixApproved().catch(e => { console.error(e); process.exit(1); });
