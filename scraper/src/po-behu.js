// SPOLOČNÝ POSTUP PO BEHU SCRAPERA — rovnaký pre všetky e-shopy (pravidlá: docs/scrapery.md).
//
// Po uložení produktov do Skenera (scraper_produkty) prejde každý e-shop tými istými krokmi:
//   1. zlúčenie variantov        (zluc-staging.js)        — rôzne odtiene / veľkosti → jedna karta
//   2. zaradenie do kategórie    (kategorizuj-staging.js) — AI + pevné pravidlá, len nezaradené
//   3. automatické schválenie    (review-auto.js)         — Nové → Čaká na publikovanie, inak štítok s dôvodom
//   4. AI pohlavie parfémov      (ai-review.js)
//   5. kontrola kvality          (kontrola-kvality.js)    — sporné späť do Nové so štítkom
//   6. obnova webu               (obnovWeb nižšie)        — zverejneným produktom, ktoré scraper videl,
//                                                           obnoví cenu na webe; platnú zľavu vráti z archívu
//   7. auto-publikovanie         (publikuj-auto.js)       — len pri AUTO_PUBLISH=1, inak nič
// Volá ho store.js (createStore) aj sport-scraper.js. Nový scraper ho dostane cez createStore()
// alebo ho zavolá sám na konci: await spracujPoBehu({ supabase, eshop, od: zaciatokBehu }).
//
// Ručne:  node src/po-behu.js --eshop Alza [--od 2026-12-13] [--len-web] [--dry-run]

import 'dotenv/config';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { zlucStaging, overZlucenieAi } from './zluc-staging.js';
import { kategorizujStaging, nastavPriklady } from './kategorizuj-staging.js';
import { nacitajNeiste, nacitajOdpovede } from './neiste.js';
import { reviewAuto, MIN_ZLAVA_PERC, MAX_ZLAVA_PERC } from './review-auto.js';
import { aiReview } from './ai-review.js';
import { kontrolaKvality } from './kontrola-kvality.js';
import { publikujAuto } from './publikuj-auto.js';
import { rozhodniZvysok } from './rozhodni.js';
import { sPoradim } from './zamok.js';

/** Cena, ktorú zákazník zaplatí, a zľava z nej (s kódom, ak ho produkt má). */
export function cenaNaWeb(sp) {
  let cena = sp.kupon_kod && sp.cena_po_kupone != null ? Number(sp.cena_po_kupone) : Number(sp.nova_cena);
  let povodna = Number(sp.povodna_cena);
  // Spojené varianty (odtiene, veľkosti balenia): web ukazuje najlacnejší zľavnený variant, rovnako
  // ako admin (skCenyZVariantov). Variant tejto karty má práve scrapnutú cenu, ostatné posledné známe.
  if (Array.isArray(sp.varianty) && sp.varianty.length > 1) {
    const v = sp.varianty.map(x => (x.url && x.url === sp.odkaz_url && cena > 0) ? { ...x, nova: cena, stara: povodna || x.stara } : x);
    const zlavnene = v.filter(x => Number(x.nova) > 0 && Number(x.stara) > Number(x.nova));
    if (zlavnene.length) {
      const n = zlavnene.reduce((a, b) => (Number(b.nova) < Number(a.nova) ? b : a));
      cena = Number(n.nova); povodna = Number(n.stara);
    }
  }
  if (!(cena > 0) || !(povodna > 0)) return null;
  return { cena, povodna, zlava: Math.round((1 - cena / povodna) * 100) };
}

/** Farba (A3 Sport, Sport Vision) zo Skenera na web; bez stĺpca farba (migrácia 20261214_farba) nerobí nič. */
export async function prenesFarbu({ supabase, eshop, od, log = console.log }) {
  let sp;
  try {
    sp = await nacitajVsetko(() => supabase.from('scraper_produkty').select('id, odkaz_url, farba')
      .eq('eshop', eshop).eq('status', 'published').gte('naposledy_scrapnute', od).not('farba', 'is', null).order('id'));
  } catch (e) { if (/farba/.test(e.message || '')) return 0; throw e; }
  let n = 0;
  for (let i = 0; i < sp.length; i += 40) {
    const kus = sp.slice(i, i + 40);
    const { data, error } = await supabase.from('zlavy').select('id, odkaz_url, farba').eq('eshop', eshop).in('odkaz_url', kus.map(r => r.odkaz_url));
    if (error) { if (/farba/.test(error.message)) return n; throw error; }
    for (const z of data || []) {
      const f = kus.find(r => r.odkaz_url === z.odkaz_url)?.farba;
      if (!f || f === z.farba) continue;
      const { error: e2 } = await supabase.from('zlavy').update({ farba: f }).eq('id', z.id);
      if (!e2) n++;
    }
  }
  if (n) log(`farba na webe (${eshop}): doplnená pri ${n} zľavách`);
  return n;
}

/**
 * Čistá funkcia: čo urobiť so zľavou na webe, keď scraper znova videl zverejnený produkt.
 * @returns {{ akcia: 'nic'|'obnov'|'vrat'|'stiahni', patch?: object }}
 *   obnov = nová cena, vrat = späť z archívu (zľava znova platí), stiahni = zľava klesla pod minimum
 */
export function vyhodnotPreWeb(sp, z) {
  const c = cenaNaWeb(sp);
  if (!c) return { akcia: 'nic' };
  const platna = c.zlava >= MIN_ZLAVA_PERC && c.zlava <= MAX_ZLAVA_PERC;
  if (!platna) {
    return z.je_aktivna
      ? { akcia: 'stiahni', patch: { je_aktivna: false, nova_cena: c.cena, povodna_cena: c.povodna, zlavnene_percento: c.zlava, archiv_dovod: 'cena' } }
      : { akcia: 'nic' };
  }
  const patch = {};
  if (Math.abs(Number(z.nova_cena) - c.cena) > 0.005) patch.nova_cena = c.cena;
  if (Math.abs(Number(z.povodna_cena) - c.povodna) > 0.005) patch.povodna_cena = c.povodna;
  if (Number(z.zlavnene_percento) !== c.zlava) patch.zlavnene_percento = c.zlava;
  if ((z.kupon_kod || null) !== (sp.kupon_kod || null)) patch.kupon_kod = sp.kupon_kod || null;
  // zľava oproti odporúčanej cene musí byť na webe označená (a skutočná nie)
  if ((sp.akcia_typ === 'odporucana') !== (z.akcia_typ === 'odporucana')) patch.akcia_typ = sp.akcia_typ || null;
  if (sp.platna_do && (!z.platna_do || String(z.platna_do).slice(0, 10) < String(sp.platna_do).slice(0, 10))) patch.platna_do = sp.platna_do;
  if (!z.je_aktivna) {
    if (z.archiv_dovod === 'rucne') return { akcia: 'nic' };   // ručne archivovanú nevraciame
    return { akcia: 'vrat', patch: { ...patch, je_aktivna: true, archiv_dovod: null } };
  }
  return Object.keys(patch).length ? { akcia: 'obnov', patch } : { akcia: 'nic' };
}

async function nacitajVsetko(q) {
  const out = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await q().range(od, od + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

/** Krok 6: zverejnené produkty, ktoré scraper videl od `od`, prenesie na web (cena, platnosť, návrat z archívu). */
export async function obnovWeb({ supabase, eshop, od, dryRun = false, log = console.log }) {
  const sp = await nacitajVsetko(() => supabase.from('scraper_produkty')
    .select('id, odkaz_url, nova_cena, povodna_cena, cena_po_kupone, kupon_kod, akcia_typ, platna_do, varianty')
    .eq('eshop', eshop).eq('status', 'published').gte('naposledy_scrapnute', od).not('odkaz_url', 'is', null).order('id'));
  const vysl = { videnych: sp.length, obnovene: 0, vratene: 0, stiahnute: 0 };
  if (!sp.length) { log(`obnova webu (${eshop}): žiadne zverejnené produkty z tohto behu.`); return vysl; }

  let sDovodom = true;
  const zlavy = new Map();
  for (let i = 0; i < sp.length; i += 40) {   // dlhé URL e-shopov: viac naraz by prekročilo limit dĺžky požiadavky
    const urls = sp.slice(i, i + 40).map(r => r.odkaz_url);
    let res = await supabase.from('zlavy').select('id, odkaz_url, produkt_id, je_aktivna, nova_cena, povodna_cena, zlavnene_percento, kupon_kod, akcia_typ, platna_do, archiv_dovod').eq('eshop', eshop).in('odkaz_url', urls);
    if (res.error && /archiv_dovod/.test(res.error.message)) {
      sDovodom = false;
      res = await supabase.from('zlavy').select('id, odkaz_url, produkt_id, je_aktivna, nova_cena, povodna_cena, zlavnene_percento, kupon_kod, akcia_typ, platna_do').eq('eshop', eshop).in('odkaz_url', urls);
    }
    if (res.error) throw res.error;
    (res.data || []).forEach(z => zlavy.set(z.odkaz_url, z));
  }

  for (const r of sp) {
    const z = zlavy.get(r.odkaz_url);
    if (!z) continue;
    // bez migrácie archiv_dovod nevieme, či ju archivovala Diana ručne → do archívu nesiahame
    if (!sDovodom && !z.je_aktivna) continue;
    const v = vyhodnotPreWeb(r, z);
    if (v.akcia === 'nic') continue;
    vysl[{ obnov: 'obnovene', vrat: 'vratene', stiahni: 'stiahnute' }[v.akcia]]++;
    if (dryRun) continue;
    const patch = { ...v.patch };
    if (!sDovodom) delete patch.archiv_dovod;
    const { error } = await supabase.from('zlavy').update(patch).eq('id', z.id);
    if (error) { log(`  WARN web ${r.odkaz_url}: ${error.message}`); continue; }
    if ((v.akcia === 'vrat' || v.akcia === 'stiahni') && z.produkt_id) {
      await supabase.from('produkty_katalog').update({ je_aktivny: v.akcia === 'vrat' }).eq('id', z.produkt_id);
    }
  }
  log(`OBNOVA WEBU (${eshop})${dryRun ? ' [DRY-RUN]' : ''}: videných zverejnených ${vysl.videnych}, nová cena ${vysl.obnovene}, `
    + `vrátené z archívu ${vysl.vratene}, stiahnuté (zľava pod ${MIN_ZLAVA_PERC} %) ${vysl.stiahnute}`);
  return vysl;
}

/**
 * Celý spoločný postup pre jeden e-shop. Chyba v jednom kroku nezastaví ďalšie.
 * @param od  ISO čas začiatku behu scrapera (čo je „z tohto behu")
 */
// Po jednom, aj keď bežia dva e-shopy naraz.
export function spracujPoBehu(volby) {
  return sPoradim('po-behu', () => postup(volby), volby.log);
}

async function postup({
  supabase, eshop, od, napovedy = new Map(),
  zlucit = true, kategorizovat = true, kontrolovat = true, log = console.log,
}) {
  const krok = async (nazov, f) => {
    try { return await f(); } catch (e) { console.warn(`  WARN ${nazov} (${eshop}): ${e.message}`); return null; }
  };
  await krok('príklady pre AI', async () => nastavPriklady(await nacitajOdpovede(supabase, await nacitajNeiste(supabase, log), log)));
  if (zlucit) await krok('zlučovanie variantov', () => zlucStaging({ supabase, eshop, over: process.env.GEMINI_API_KEY ? overZlucenieAi : null }));
  if (kategorizovat) await krok('zaraďovanie do kategórií', () => kategorizujStaging({ supabase, eshop, napovedy }));
  if (kontrolovat) {
    await krok('review-auto', () => reviewAuto({ supabase, eshop }));
    await krok('ai-review', () => aiReview({ supabase, eshop }));
    await krok('kontrola kvality', () => kontrolaKvality({ supabase, eshop, od }));
  }
  if (od) await krok('obnova webu', () => obnovWeb({ supabase, eshop, od, log }));
  if (od) await krok('farba na web', () => prenesFarbu({ supabase, eshop, od, log }));
  if (kontrolovat) await krok('publikuj-auto', () => publikujAuto({ supabase, eshop }));
  if (kontrolovat) await krok('rozhodca', () => rozhodniZvysok({ supabase, eshop, log }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const eshop = arg('--eshop');
  if (!eshop) { console.error('Použitie: node src/po-behu.js --eshop "Alza" [--od 2026-12-13] [--len-web] [--dry-run]'); process.exit(1); }
  const od = new Date(arg('--od', new Date(Date.now() - 864e5).toISOString())).toISOString();
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (a.includes('--len-web') || a.includes('--dry-run')) await obnovWeb({ supabase, eshop, od, dryRun: a.includes('--dry-run') });
  if (a.includes('--len-web')) await prenesFarbu({ supabase, eshop, od });
  else await spracujPoBehu({ supabase, eshop, od });
}
