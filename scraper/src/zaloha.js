// Týždenná záloha obsahu databázy (zľavy, Skener, akcie, nastavenia, história cien…).
//
//   node src/zaloha.js              uloží zálohu, nechá posledných ZALOHY_POCET (8)
//   node src/zaloha.js --dry-run    len spočíta riadky, nič neukladá
//
// Kam: ZALOHY_DIR v .env, inak priečinok `talira-zalohy` vedľa repozitára (mimo gitu).
// Účty používateľov (profily, wishlist, spätná väzba…) sa NEzálohujú: zásady ochrany údajov
// sľubujú, že po zrušení účtu zmiznú aj zo záloh poskytovateľa — vlastná záloha by to porušila.
// Obnova: súbor je gzip JSON { meta, tabulky: { nazov: [riadky] } }, vkladá sa cez upsert.

import 'dotenv/config';
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const KOREN = resolve(dirname(fileURLToPath(import.meta.url)), '..');   // scraper/

export const TABULKY = [
  'zlavy', 'zlavy_historia', 'ceny_historia', 'eshop_akcie', 'eshopy', 'eshop_recenzie', 'nastavenia',
  'scraper_produkty', 'nocny_plan', 'parfum_znacky_filter', 'podkategorie_pravidla',
  'eshop_vylucene_znacky', 'kozmetika_vylucene_znacky', 'sport_vylucene_znacky',
  'produkty_katalog', 'kanonicky_produkty', 'sparovane_produkty', 'ceny_snapshots',
];
const VZOR = /^zaloha-\d{4}-\d{2}-\d{2}(_\d{4})?\.json\.gz$/;

/** Ktoré staré zálohy zmazať, aby ostalo posledných `nechat`. */
export function naZmazanie(subory, nechat = 8) {
  return subory.filter(s => VZOR.test(s)).sort().reverse().slice(nechat);
}

async function stiahniTabulku(sb, t) {
  const riadky = [];
  // stabilné poradie pri stránkovaní: podľa id, ak ho tabuľka nemá, bez poradia
  let poradie = 'id';
  for (let od = 0; ; od += 1000) {
    let q = sb.from(t).select('*').range(od, od + 999);
    if (poradie) q = q.order(poradie);
    let { data, error } = await q;
    if (error && poradie && od === 0) { poradie = null; od -= 1000; continue; }
    if (error) throw new Error(`${t}: ${error.message}`);
    riadky.push(...data);
    if (data.length < 1000) return riadky;
  }
}

export async function zaloha({ dryRun = false, log = console.log, env = process.env } = {}) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('chýba SUPABASE_URL alebo SUPABASE_SERVICE_ROLE_KEY');
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const tabulky = {};
  let spolu = 0;
  for (const t of TABULKY) {
    try {
      tabulky[t] = await stiahniTabulku(sb, t);
      spolu += tabulky[t].length;
      log(`  ${t}: ${tabulky[t].length}`);
    } catch (e) {
      // chýbajúca tabuľka nemá zhodiť celú zálohu, ale musí byť vidieť
      log(`  WARN ${e.message}`);
    }
  }
  if (!tabulky.zlavy?.length) throw new Error('tabuľka zlavy je prázdna alebo nečitateľná — záloha sa neukladá');

  const priecinok = resolve(env.ZALOHY_DIR || join(KOREN, '..', '..', 'talira-zalohy'));
  const d = new Date(), p = n => String(n).padStart(2, '0');
  const nazov = `zaloha-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.json.gz`;
  if (dryRun) { log(`ZÁLOHA [DRY-RUN]: ${spolu} riadkov z ${Object.keys(tabulky).length} tabuliek, uložila by sa do ${join(priecinok, nazov)}`); return { spolu }; }

  mkdirSync(priecinok, { recursive: true });
  const obsah = gzipSync(JSON.stringify({ meta: { vytvorene: d.toISOString(), tabulky: Object.fromEntries(Object.entries(tabulky).map(([k, v]) => [k, v.length])) }, tabulky }));
  writeFileSync(join(priecinok, nazov), obsah);
  const stare = naZmazanie(readdirSync(priecinok), Number(env.ZALOHY_POCET) || 8);
  for (const s of stare) unlinkSync(join(priecinok, s));
  log(`ZÁLOHA: ${spolu} riadkov z ${Object.keys(tabulky).length} tabuliek, ${(obsah.length / 1048576).toFixed(1)} MB → ${join(priecinok, nazov)}${stare.length ? `, zmazané staré: ${stare.length}` : ''}`);
  return { spolu, subor: join(priecinok, nazov) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  zaloha({ dryRun: process.argv.includes('--dry-run') })
    .then(() => process.exit(0))
    .catch(e => { console.error(`ZÁLOHA ZLYHALA: ${e.message}`); process.exit(1); });
}
