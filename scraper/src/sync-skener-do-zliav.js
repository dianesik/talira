/**
 * sync-skener-do-zliav.js
 * Presunie všetky publikované produkty zo scraper_produkty do zlavy.
 *
 * Logika:
 *   - Nové URL       → INSERT do zlavy + prvý záznam v zlavy_historia
 *   - Existujúce URL → UPDATE; ak sa cena zmenila → záznam v zlavy_historia
 *   - Aktívne zlavy pre daný eshop, ktoré nie sú v novej dávke → deaktivuj (archív)
 *
 * Použitie:
 *   node src/sync-skener-do-zliav.js            (ostrá verzia)
 *   node src/sync-skener-do-zliav.js --dry-run   (iba výpis, nič nepíše)
 *   node src/sync-skener-do-zliav.js --eshop "Sport Vision"
 */

import { config } from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { existsSync } from 'fs';
import { createClient } from '@supabase/supabase-js';
import { naDeaktivaciu, smieAktualizovat } from './sync-pravidla.js';

// Načítaj .env: hľadaj súbor a načítaj prvý nájdený
const __dir = dirname(fileURLToPath(import.meta.url));
const _envPaths = [
  resolve(process.cwd(), '.env'),
  resolve(__dir, '../.env'),
  resolve(__dir, '../../../../../scraper/.env'),
];
const _envFound = _envPaths.find(p => existsSync(p));
if (_envFound) {
  config({ path: _envFound });
  console.log('[dotenv] načítaný z:', _envFound);
} else {
  console.error('[dotenv] .env nenájdený, skúšané cesty:');
  _envPaths.forEach(p => console.error('  ', p));
}

const DRY = process.argv.includes('--dry-run');
const ESHOP_FILTER = (() => {
  const idx = process.argv.indexOf('--eshop');
  return idx !== -1 ? process.argv[idx + 1] || '' : '';
})();
const POVOL_HROMADNE = process.argv.includes('--povol-hromadne');
const OBNOV = process.argv.includes('--obnov');   // zapne aj zľavy, ktoré sú teraz neaktívne
const BATCH = 500;

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY,
);

function toZlavaRow(sp) {
  const novaCtena = (sp.kupon_kod && sp.cena_po_kupone != null)
    ? sp.cena_po_kupone
    : (sp.nova_cena != null ? sp.nova_cena : null);
  const row = {
    produkt:           sp.produkt,
    eshop:             sp.eshop,
    kategoria:         sp.kategoria         || null,
    podkategoria:      sp.podkategoria      || null,
    nova_cena:         novaCtena,
    povodna_cena:      sp.povodna_cena      != null ? sp.povodna_cena : null,
    obrazok_url:       sp.obrazok_url       || null,
    odkaz_url:         sp.odkaz_url         || null,
    zlavnene_percento: sp.zlavnene_percento || null,
    kupon_kod:         sp.kupon_kod         || null,
    typ_parfumu:       sp.typ_parfumu        || null,
    je_aktivna:        true,
    platna_do:         sp.platna_do || sp.platne_do || null,
  };
  if (Array.isArray(sp.varianty) && sp.varianty.length) row.varianty = sp.varianty;
  if (sp.klubova_cena != null) row.klubova_cena = sp.klubova_cena;
  if (sp.akcia_typ)            row.akcia_typ = sp.akcia_typ;
  if (sp.akcia_poznamka)       row.akcia_poznamka = sp.akcia_poznamka;
  // prepojenie s akciou e-shopu (napr. A3 Sport −50 % na druhý kus) a údaje z detailu (migrácia 20261206_pohlavie_ucel)
  if (sp.eshop_akcia_id)       row.eshop_akcia_id = sp.eshop_akcia_id;
  if (Array.isArray(sp.eshop_akcie_ids)) row.eshop_akcie_ids = sp.eshop_akcie_ids;   // viac akcií (migrácia 20261213_viac_akcii)
  if (sp.pohlavie)            row.pohlavie = sp.pohlavie;
  if (sp.ucel)                 row.ucel = sp.ucel;
  if (sp.vek)                  row.vek = sp.vek;
  return row;
}

async function main() {
  console.log(`\n=== sync-skener-do-zliav${DRY ? ' [DRY-RUN]' : ''} ===\n`);

  // 1. Načítaj všetky published produkty zo scraper_produkty (stránkovanie po 1000)
  const produkty = [];
  let page = 0;
  while (true) {
    let query = supabase.from('scraper_produkty')
      .select('*')
      .in('status', ['approved', 'published'])
      .not('odkaz_url', 'is', null)
      .range(page * 1000, (page + 1) * 1000 - 1);
    if (ESHOP_FILTER) query = query.eq('eshop', ESHOP_FILTER);
    const { data, error } = await query;
    if (error) { console.error('Chyba načítania scraper_produkty:', error.message); process.exit(1); }
    produkty.push(...data);
    if (data.length < 1000) break;
    page++;
  }
  console.log(`Nájdených published produktov: ${produkty.length}${ESHOP_FILTER ? ` (${ESHOP_FILTER})` : ''}`);

  if (!produkty.length) { console.log('Nič na sync.'); return; }

  // 2. Načítaj VŠETKY existujúce zlavy (stránkovanie)
  const existujuce = [];
  let zPage = 0;
  while (true) {
    const { data, error } = await supabase.from('zlavy')
      .select('id, odkaz_url, eshop, je_aktivna, nova_cena, povodna_cena, zlavnene_percento')
      .range(zPage * 1000, (zPage + 1) * 1000 - 1);
    if (error) { console.error('Chyba načítania zlavy:', error.message); process.exit(1); }
    existujuce.push(...data);
    if (data.length < 1000) break;
    zPage++;
  }
  const zlavyMap = new Map(existujuce.map(r => [r.odkaz_url, r]));
  console.log(`Produktov v zlavy: ${existujuce.length}\n`);

  // 3. Priprav operácie — zoskup podľa eshopu
  const inserts = [], updates = [], historia = [], deaktivuj = [];

  // Existujúce zlavy podľa eshopu
  const zlavyPodlaEshopu = {};
  for (const r of existujuce) {
    (zlavyPodlaEshopu[r.eshop] = zlavyPodlaEshopu[r.eshop] || []).push(r);
  }

  // Nové produkty podľa eshopu
  const produktyPodlaEshopu = {};
  for (const sp of produkty) {
    if (!sp.odkaz_url) continue;
    (produktyPodlaEshopu[sp.eshop] = produktyPodlaEshopu[sp.eshop] || []).push(sp);
  }

  for (const [eshop, batch] of Object.entries(produktyPodlaEshopu)) {
    const batchUrls = new Set(batch.map(sp => sp.odkaz_url));

    // Deaktivácia: aktívne zlavy pre tento eshop nie v novej dávke → archív (s poistkou)
    const d = naDeaktivaciu(zlavyPodlaEshopu[eshop] || [], batchUrls, { povolHromadne: POVOL_HROMADNE });
    if (d.stop) { console.error(`STOP: ${eshop}: ${d.stop}`); process.exitCode = 2; }
    deaktivuj.push(...d.ids);

    // INSERT / UPDATE + história cien
    for (const sp of batch) {
      const existuje = zlavyMap.get(sp.odkaz_url);
      const row = toZlavaRow(sp);
      if (!existuje) {
        inserts.push(row);
      } else if (smieAktualizovat(existuje, { obnov: OBNOV })) {
        // Zaznamenaj históriu ak sa cena zmenila
        if (Number(existuje.nova_cena) !== Number(row.nova_cena)) {
          historia.push({
            zlavy_id: existuje.id,
            nova_cena: row.nova_cena,
            povodna_cena: row.povodna_cena,
            zlavnene_percento: row.zlavnene_percento,
            je_aktivna: true,
          });
        }
        updates.push({ id: existuje.id, ...row });
      }
    }
  }

  console.log(`Na INSERT: ${inserts.length}`);
  console.log(`Na UPDATE: ${updates.length}`);
  console.log(`Na deaktiváciu (archív): ${deaktivuj.length}`);
  console.log(`Zmeny cien (história): ${historia.length}\n`);

  if (DRY) {
    if (inserts.length) {
      console.log('-- INSERT ukážky (prvé 3):');
      inserts.slice(0, 3).forEach(r => console.log(`  ${r.eshop} | ${r.produkt?.slice(0, 50)} | ${r.nova_cena} €`));
    }
    if (updates.length) {
      console.log('-- UPDATE ukážky (prvé 3):');
      updates.slice(0, 3).forEach(r => console.log(`  ${r.eshop} | ${r.produkt?.slice(0, 50)} | je_aktivna=true`));
    }
    if (deaktivuj.length) console.log(`-- Deaktivácia: ${deaktivuj.length} produktov → archív`);
    if (historia.length)  console.log(`-- História cien: ${historia.length} nových záznamov`);
    console.log('\n[DRY-RUN] Nič nebolo zapísané.');
    return;
  }

  // ── Deaktivácia starých produktov (archív) ──────────────────────────────
  let deaktivujOk = 0, deaktivujErr = 0;
  for (let i = 0; i < deaktivuj.length; i += BATCH) {
    const ids = deaktivuj.slice(i, i + BATCH);
    const { error } = await supabase.from('zlavy').update({ je_aktivna: false }).in('id', ids);
    if (error) { console.error('Deaktivácia chyba:', error.message); deaktivujErr += ids.length; }
    else deaktivujOk += ids.length;
  }

  // ── INSERT v dávkach + prvý záznam histórie ──────────────────────────────
  let insertOk = 0, insertErr = 0;
  for (let i = 0; i < inserts.length; i += BATCH) {
    const batch = inserts.slice(i, i + BATCH);
    const { data: insertedRows, error } = await supabase.from('zlavy')
      .insert(batch).select('id, nova_cena, povodna_cena, zlavnene_percento');
    if (error) {
      console.error(`INSERT batch ${Math.floor(i/BATCH)+1} chyba:`, error.message);
      insertErr += batch.length;
    } else {
      insertOk += batch.length;
      // Prvý záznam histórie pre každý novo vložený produkt
      if (insertedRows?.length) {
        const prvaHistoria = insertedRows.map(r => ({
          zlavy_id: r.id,
          nova_cena: r.nova_cena,
          povodna_cena: r.povodna_cena,
          zlavnene_percento: r.zlavnene_percento,
          je_aktivna: true,
        }));
        await supabase.from('zlavy_historia').insert(prvaHistoria);
      }
    }
  }

  // ── UPDATE existujúcich ──────────────────────────────────────────────────
  let updateOk = 0, updateErr = 0;
  for (const r of updates) {
    const { id, ...data } = r;
    const { error } = await supabase.from('zlavy')
      .update({ je_aktivna: true, platna_do: data.platna_do,
                nova_cena: data.nova_cena, povodna_cena: data.povodna_cena,
                zlavnene_percento: data.zlavnene_percento,
                ...(data.varianty ? { varianty: data.varianty } : {}) })
      .eq('id', id);
    if (error) { console.error(`UPDATE id=${id} chyba:`, error.message); updateErr++; }
    else updateOk++;
    if ((updateOk + updateErr) % 100 === 0) process.stdout.write('.');
  }
  if (updates.length) process.stdout.write('\n');

  // ── Zápis histórie cien pre zmenené ceny ────────────────────────────────
  let historiaOk = 0;
  for (let i = 0; i < historia.length; i += BATCH) {
    const { error } = await supabase.from('zlavy_historia').insert(historia.slice(i, i + BATCH));
    if (!error) historiaOk += Math.min(BATCH, historia.length - i);
  }

  console.log(`\n✓ INSERT:       ${insertOk} OK, ${insertErr} chýb`);
  console.log(`✓ UPDATE:       ${updateOk} OK, ${updateErr} chýb`);
  console.log(`✓ Deaktivácia:  ${deaktivujOk} OK, ${deaktivujErr} chýb`);
  console.log(`✓ História cien: ${historiaOk} nových záznamov`);
  console.log('\nSync dokončený.');
}

main().catch(err => { console.error(err); process.exit(1); });
