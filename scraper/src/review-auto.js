// Automatická kontrola produktov v čakárni (scraper_produkty, status = 'new').
//
// Každý produkt sa postupne overí a ak prejde VŠETKÝMI kontrolami,
// nastaví sa mu status = 'approved' (admin ho potom jedným klikom publikuje).
// Produkty, ktoré nesplnia kritériá, dostanú status = 'rejected'.
// Produkty s chýbajúcimi údajmi (neznáme pohlavie parfumu, chýba kategória…)
// ostanú 'new' — čakajú na ručnú opravu, príp. na ai-review.js.
//
// Spustenie:
//   node src/review-auto.js                     # všetky e-shopy
//   node src/review-auto.js --eshop Notino      # len jeden e-shop
//   node src/review-auto.js --dry-run           # len vypíš, nič nezapisuj
//   npm run review:auto
//   npm run review:auto-dry

import 'dotenv/config';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { jeVyluceny } from './filters.js';
import { nacitajVsetkyVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';
import { HLAVNE, ZNAME_PODKATEGORIE } from './taxonomia.js';
import { maOtazku } from './neiste.js';

// Minimálna zľava (%) pre schválenie — univerzálne pre všetky e-shopy.
export const MIN_ZLAVA_PERC = 40;

// Zľava nad týmto percentom je takmer iste chyba v cene (napr. scraper vzal zlé číslo z karty) → neschváli sa,
// ostane „Nové" na ručnú kontrolu.
export const MAX_ZLAVA_PERC = 90;

// Platné Talirové kategórie (lowercase kľúče z HLAVNE)
const PLATNE_KATEGORIE = new Set(HLAVNE.map(([kluc, nazov]) => [kluc, nazov.toLowerCase()]). flatMap(([k, n]) => [k, n]));

// ── Pomocné funkcie ──────────────────────────────────────────────────────────

/** platna_do je vrátane: skončila až deň po ňom. */
export function platnostSkoncila(r, teraz = new Date()) {
  return !!r.platna_do && String(r.platna_do).slice(0, 10) < teraz.toLocaleDateString('sv-SE');
}

function norm(s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Určí typ parfumu z názvu produktu (EDP / EDT / EDC / Telová vôňa).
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

// Určí pohlavie parfumu z názvu produktu.
const DAMSKE_KW  = ['pour femme', 'for women', 'for her', 'femme', ' woman', ' women', "l'eau", 'lady', 'miss ', 'mademoiselle', 'mon paris', 'mon guerlain', 'la vie est belle', 'chance', ' rose', 'florale', 'floral', 'petite', 'bloom', 'daisy', 'flowerbomb', 'olympea', 'valentina', 'idole', 'libre', 'joy by', 'chloe', 'chloé', 'carolina herrera - good girl'];
const PANSKE_KW  = ['pour homme', 'for men', 'for him', 'homme', ' man ', ' men ', 'gentleman', 'monsieur', 'victor', 'sauvage', 'bleu de', 'terre d', 'l\'homme', 'the one', 'the most', 'intenso', 'uomo', 'aqua di gio', 'acqua di gio', 'eros', ' invictus', 'paco homme', '1 million', '212 men', 'adventus', 'boss bottled'];
const UNISEX_KW  = ['unisex', 'both', 'neutral', 'uni ', 'mixte', 'molecule', 'molécule', 'un jardin', 'jo malone', 'le labo', 'byredo', 'maison margiela'];

function detectPohlavie(nazov) {
  const n = norm(nazov);
  if (UNISEX_KW.some(kw => n.includes(kw))) return 'Unisex';
  if (DAMSKE_KW.some(kw => n.includes(kw)))  return 'Dámske';
  if (PANSKE_KW.some(kw => n.includes(kw)))  return 'Pánske';
  return null;
}

// Vráti true ak produkt vyzerá byť parfum (a nie kozmetika).
const KOZMETIKA_KW = ['sérum', 'serum', 'krém', 'krem', 'pleťov', 'toner', 'micelár',
  'čistiaci', 'maska ', 'peeling', 'spf ', 'hydratačn', 'anti-aging', 'retinol', 'hyaluron'];

function jeKozmetika(nazov) {
  const n = (nazov || '').toLowerCase();
  return KOZMETIKA_KW.some(kw => n.includes(kw));
}

function jeParfum(r) {
  const kat = (r.kategoria || '').toLowerCase();
  const n   = (r.produkt   || '').toLowerCase();
  return kat === 'parfémy' || kat.includes('parfum') || kat.includes('parfém') ||
    n.includes('eau de toilette') || n.includes('eau de parfum') || n.includes('eau de cologne');
}

// Slug → Brand pre Notino/Vivantis URL
const SLUG_OVERRIDES = { 'opi': 'OPI', 'rms-beauty': 'RMS Beauty', 'nyx': 'NYX', 'ysl': 'YSL', 'dkny': 'DKNY', 'elf': 'e.l.f.', 'mac': 'MAC', 'spf': null };
function slugNaBrand(slug) {
  if (!slug) return null;
  if (SLUG_OVERRIDES[slug] !== undefined) return SLUG_OVERRIDES[slug];
  return slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}
function extractBrandZUrl(url) {
  if (!url) return null;
  try {
    const path = new URL(url).pathname;
    const cast = path.split('/').filter(Boolean);
    if (cast.length >= 2 && !cast[0].includes('.')) return slugNaBrand(cast[0]);
  } catch {}
  return null;
}

// ── Načítanie ────────────────────────────────────────────────────────────────

async function nacitajNove(supabase, eshop) {
  const DAVKA = 1000;
  let vsetky = [];
  for (let od = 0; ; od += DAVKA) {
    let q = supabase.from('scraper_produkty')
      .select('id, eshop, produkt, kategoria, podkategoria, typ_parfumu, odkaz_url, status, zlavnene_percento, potrebuje_kategoriu, platna_do, stitky')
      .eq('status', 'new')
      .order('id', { ascending: true })
      .range(od, od + DAVKA - 1);
    if (eshop) q = q.eq('eshop', eshop);
    const { data, error } = await q;
    if (error) throw error;
    vsetky = vsetky.concat(data || []);
    if (!data || data.length < DAVKA) break;
  }
  return vsetky;
}

// ── Štítky (prečo produkt ostal v „Nové") ───────────────────────────────────
// Stĺpec scraper_produkty.stitky (migrácia 20261213_stitky). Admin ich ukazuje na kartách v Skeneri.
export const STITKY_DOVODOV = {
  zlava_pod_minimum: 'zľava pod 40 %',
  zlava_nad_maximum: 'podozrivo veľká zľava',
  platnost_skoncila: 'platnosť skončila',
  chyba_kategoria: 'chýba kategória',
  chyba_podkategoria: 'chýba podkategória',
  kategoria_navrh: 'kategória na potvrdenie',
  neplatna_kategoria: 'neznáma kategória',
  'neznáme_pohlavie': 'chýba pohlavie',
};
let stitkyChybaju = false;
/** Update so štítkami; bez migrácie sa štítky vynechajú a zápis prebehne bez nich. */
export async function updateSoStitkami(supabase, patch, id) {
  const bez = ({ stitky, ...zvysok }) => zvysok;
  if (stitkyChybaju) { const p = bez(patch); return Object.keys(p).length ? supabase.from('scraper_produkty').update(p).eq('id', id) : { error: null }; }
  const res = await supabase.from('scraper_produkty').update(patch).eq('id', id);
  if (res.error && /stitky/i.test(res.error.message || '')) { stitkyChybaju = true; return updateSoStitkami(supabase, patch, id); }
  return res;
}

// ── Hlavná logika ────────────────────────────────────────────────────────────

/**
 * Automatická kontrola jedného produktu.
 *
 * @returns {{ akcia: 'approve'|'reject'|'skip', patch: object, dovod: string }}
 */
export function skontrolujProdukt(r, blocklist = new Map()) {
  const patch = {};

  // 1. Základné vylúčenia (zvieratá, audioknihy, predpony…)
  if (jeVyluceny({ produkt: r.produkt, kategoria: r.kategoria || '' })) {
    return { akcia: 'reject', patch: {}, dovod: 'vyluceny_filter' };
  }

  // 2. Brand blocklist pre e-shop (admin → Filtre značiek). Zachytí aj produkty,
  //    ktoré prišli do čakárne skôr, než bola značka vylúčená.
  if (jeVylucenaZnacka({ produkt: r.produkt }, blocklist.get(r.eshop) || [])) {
    return { akcia: 'reject', patch: {}, dovod: 'vylucena_znacka' };
  }

  // 2b. Poistka: nič pod MIN_ZLAVA_PERC % sa neschváli (ani keď scraper bežal s nižším prahom).
  //     Chýbajúce % = nedá sa overiť → ostane 'new' na ručnú kontrolu.
  if (r.zlavnene_percento == null || Number(r.zlavnene_percento) < MIN_ZLAVA_PERC) {
    return { akcia: 'skip', patch: {}, dovod: 'zlava_pod_minimum' };
  }

  // 2c. Poistka: zľava nad MAX_ZLAVA_PERC % je takmer iste chyba v cene → ručná kontrola.
  if (Number(r.zlavnene_percento) > MAX_ZLAVA_PERC) {
    return { akcia: 'skip', patch: {}, dovod: 'zlava_nad_maximum' };
  }

  // 2d. Skončená zľava sa neschváli.
  if (platnostSkoncila(r)) {
    return { akcia: 'skip', patch: {}, dovod: 'platnost_skoncila' };
  }

  // 3. Musí mať kategóriu a musí byť z Talirovej taxonomie
  if (!r.kategoria) {
    return { akcia: 'skip', patch: {}, dovod: 'chyba_kategoria' };
  }
  if (!PLATNE_KATEGORIE.has(r.kategoria.toLowerCase())) {
    return { akcia: 'skip', patch: {}, dovod: 'neplatna_kategoria' };
  }

  // 3b. Návrh od AI, ktorý ešte nikto nepotvrdil → ručne (admin ukazuje „Návrh: …“)
  if (r.potrebuje_kategoriu === true) {
    return { akcia: 'skip', patch: {}, dovod: 'kategoria_navrh' };
  }

  // 4. Pre parfémy doplníme typ_parfumu (ak chýba)
  if (jeParfum(r) && !jeKozmetika(r.produkt) && !r.typ_parfumu) {
    const typ = detectTypParfumu(r.produkt);
    if (typ) patch.typ_parfumu = typ;
  }

  // 5. Pre parfémy doplníme podkategóriu = pohlavie (ak chýba)
  if (jeParfum(r) && !jeKozmetika(r.produkt) && !r.podkategoria) {
    const pohlavie = detectPohlavie(r.produkt);
    if (pohlavie) {
      patch.podkategoria = pohlavie;
    } else {
      // Pohlavie neznáme — ponechaj na AI/manuálnu kontrolu
      return { akcia: 'skip', patch, dovod: 'neznáme_pohlavie' };
    }
  }

  // 6. Podkategória musí byť z taxonómie (bez nej produkt nenájdeš vo filtri na webe; 2026-12-14 Britax len „Deti“)
  const pod = (patch.podkategoria || r.podkategoria || '').toLowerCase();
  const zname = ZNAME_PODKATEGORIE[r.kategoria.toLowerCase()];
  if (!pod || (zname && !zname.includes(pod))) {
    return { akcia: 'skip', patch, dovod: 'chyba_podkategoria' };
  }

  // 7. Schváli
  return { akcia: 'approve', patch, dovod: 'ok' };
}

// ── Export ───────────────────────────────────────────────────────────────────

export async function reviewAuto({
  supabase,
  eshop = null,
  dryRun = false,
  log = console.log,
  vyluceneZnacky = null, // Map eshop → značky; null = načítaj z DB
} = {}) {
  if (!supabase) {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      log('  review-auto preskočené (chýba SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)');
      return { approved: 0, rejected: 0, skipped: 0 };
    }
    supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }

  const riadky = (await nacitajNove(supabase, eshop)).filter(r => !maOtazku(r));   // s otázkou rozhodne rozhodca
  if (riadky.length === 0) {
    log('review-auto: nič na kontrolu.');
    return { approved: 0, rejected: 0, skipped: 0 };
  }

  log(`\n${'='.repeat(60)}`);
  log(`REVIEW-AUTO${dryRun ? ' [DRY-RUN]' : ''}${eshop ? ` — ${eshop}` : ' — všetky e-shopy'}`);
  log(`Produktov na kontrolu: ${riadky.length}`);
  log('='.repeat(60));

  const blocklist = vyluceneZnacky || await nacitajVsetkyVyluceneZnacky({ supabase, log });

  const stats = { approved: 0, rejected: 0, skipped: 0 };
  const skippedDovody = {};

  for (const r of riadky) {
    const { akcia, patch, dovod } = skontrolujProdukt(r, blocklist);

    if (akcia === 'approve') {
      log(`  ✓ APPROVE  [${(r.eshop || '').padEnd(12)}] ${r.produkt.substring(0, 55)}${Object.keys(patch).length ? ' +' + Object.keys(patch).join(',') : ''}`);
      if (!dryRun) {
        const { error } = await updateSoStitkami(supabase, { ...patch, status: 'approved', stitky: [] }, r.id);
        if (error) log(`    WARN: ${error.message}`);
      }
      stats.approved++;
    } else if (akcia === 'reject') {
      log(`  ✗ REJECT   [${(r.eshop || '').padEnd(12)}] ${r.produkt.substring(0, 55)} (${dovod})`);
      if (!dryRun) {
        const { error } = await updateSoStitkami(supabase, { status: 'rejected', stitky: [] }, r.id);
        if (error) log(`    WARN: ${error.message}`);
      }
      stats.rejected++;
    } else {
      log(`  — SKIP     [${(r.eshop || '').padEnd(12)}] ${r.produkt.substring(0, 55)} (${dovod})`);
      if (!dryRun) await updateSoStitkami(supabase, { ...patch, stitky: [STITKY_DOVODOV[dovod] || dovod] }, r.id);
      skippedDovody[dovod] = (skippedDovody[dovod] || 0) + 1;
      stats.skipped++;
    }
  }

  log(`\nSÚHRN:`);
  log(`  ✓ Schválené:  ${stats.approved}`);
  log(`  ✗ Zamietnuté: ${stats.rejected}`);
  log(`  — Preskočené: ${stats.skipped}`);
  if (Object.keys(skippedDovody).length > 0) {
    log('  Dôvody preskočenia:');
    for (const [d, n] of Object.entries(skippedDovody)) log(`    ${d}: ${n}`);
  }
  if (dryRun) log('\n[DRY-RUN: žiadne zmeny v DB]');

  return stats;
}

// ── CLI ──────────────────────────────────────────────────────────────────────

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const ei = a.indexOf('--eshop');
  reviewAuto({
    eshop: ei >= 0 ? a[ei + 1] : null,
    dryRun: a.includes('--dry-run'),
  }).catch(e => { console.error(e); process.exit(1); });
}
