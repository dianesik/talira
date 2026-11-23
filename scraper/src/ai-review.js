// AI-asistovaná kontrola produktov, ktoré review-auto.js nevedel automaticky spracovať.
//
// Príklady využitia:
//   - Parfumy bez určeného pohlavie (Dámske/Pánske/Unisex)
//   - Produkty bez podkategórie
//   - Produkty, ktoré prešli základnou kontrolou ale typ_parfumu chýba
//
// AI (Gemini) sa pýta IBA na chýbajúce polia; schvaľuje rovnako ako review-auto.
//
// Spustenie:
//   node src/ai-review.js                   # všetky e-shopy
//   node src/ai-review.js --eshop Notino    # len jeden e-shop
//   node src/ai-review.js --dry-run         # len vypíš, nič nezapisuj
//   npm run ai-review
//   npm run ai-review:dry

import 'dotenv/config';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { POVOLENE_ZNACKY_PARFUMY } from './filters.js';
import { reviewAuto } from './review-auto.js';

const DAVKA = 30;

function norm(s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function jeParfum(r) {
  const kat = (r.kategoria || '').toLowerCase();
  const n   = (r.produkt   || '').toLowerCase();
  return kat === 'parfémy' || kat.includes('parfum') || kat.includes('parfém') ||
    n.includes('eau de toilette') || n.includes('eau de parfum') || n.includes('eau de cologne');
}

function jeParfumPovolenyBrand(nazov) {
  if (POVOLENE_ZNACKY_PARFUMY.length === 0) return true;
  const n = norm(nazov);
  return POVOLENE_ZNACKY_PARFUMY.some(z => n.includes(norm(z)));
}

const KOZMETIKA_KW = ['sérum', 'serum', 'krém', 'krem', 'pleťov', 'toner', 'micelár',
  'čistiaci', 'maska ', 'peeling', 'spf ', 'hydratačn', 'anti-aging', 'retinol', 'hyaluron'];
function jeKozmetika(nazov) {
  return KOZMETIKA_KW.some(kw => (nazov || '').toLowerCase().includes(kw));
}

// ── Načítanie čakajúcich ─────────────────────────────────────────────────────

async function nacitajNaCekanie(supabase, eshop) {
  const DAVKA_DB = 1000;
  let vsetky = [];
  for (let od = 0; ; od += DAVKA_DB) {
    let q = supabase.from('scraper_produkty')
      .select('id, eshop, produkt, kategoria, podkategoria, typ_parfumu, odkaz_url')
      .eq('status', 'new')
      .order('id', { ascending: true })
      .range(od, od + DAVKA_DB - 1);
    if (eshop) q = q.eq('eshop', eshop);
    const { data, error } = await q;
    if (error) throw error;
    vsetky = vsetky.concat(data || []);
    if (!data || data.length < DAVKA_DB) break;
  }

  // Zaujímajú nás len parfémy bez pohlavie, ktoré majú povolený brand
  return vsetky.filter(r =>
    jeParfum(r) &&
    !jeKozmetika(r.produkt) &&
    !r.podkategoria &&
    jeParfumPovolenyBrand(r.produkt)
  );
}

// ── Gemini AI klasifikácia pohlavie ─────────────────────────────────────────

function vytvorPromptPohlavie(riadky) {
  return [
    'Si odborník na parfémy. Pre každý parfum urči pohlavie: "Dámske", "Pánske" alebo "Unisex".',
    'Ak ťažko povedať, zvoľ "Unisex".',
    'Odpovedaj IBA validným JSON poľom: [{"i":0,"pohlavie":"Dámske"}, ...]',
    'Produkty:',
    JSON.stringify(riadky.map((r, i) => ({ i, produkt: r.produkt }))),
  ].join('\n');
}

async function klasifikujPohlavieGemini(riadky) {
  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const modely = [
    process.env.GEMINI_MODEL,
    'gemini-flash-latest',
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash',
  ].filter(Boolean);

  const prompt = vytvorPromptPohlavie(riadky);
  let posledna;
  for (const nazov of modely) {
    for (let pokus = 0; pokus < 3; pokus++) {
      try {
        const model = genAI.getGenerativeModel({
          model: nazov,
          generationConfig: { responseMimeType: 'application/json', temperature: 0 },
        });
        const res = await model.generateContent(prompt);
        const text = res.response.text().trim().replace(/^```json\s*|\s*```$/g, '');
        const data = JSON.parse(text);
        return Array.isArray(data) ? data : [];
      } catch (e) {
        posledna = e;
        if (!/(503|429|500|502|504)/.test(String(e.message))) break;
        await new Promise(r => setTimeout(r, 3000 * (pokus + 1)));
      }
    }
  }
  throw posledna;
}

const POVOLENE_POHLAVIE = new Set(['dámske', 'pánske', 'unisex']);

// ── Hlavná funkcia ───────────────────────────────────────────────────────────

export async function aiReview({
  supabase,
  eshop = null,
  dryRun = false,
  log = console.log,
  klasifikujPohlavie = klasifikujPohlavieGemini,
} = {}) {
  if (!supabase) {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      log('  ai-review preskočené (chýba SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)');
      return { doplnene: 0, schvalene: 0 };
    }
    supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }

  if (!process.env.GEMINI_API_KEY && klasifikujPohlavie === klasifikujPohlavieGemini) {
    log('  ai-review preskočené (chýba GEMINI_API_KEY)');
    return { doplnene: 0, schvalene: 0 };
  }

  const cakajuce = await nacitajNaCekanie(supabase, eshop);
  if (cakajuce.length === 0) {
    log('ai-review: žiadne parfémy bez pohlavie na spracovanie.');
    return { doplnene: 0, schvalene: 0 };
  }

  log(`\n${'='.repeat(60)}`);
  log(`AI-REVIEW${dryRun ? ' [DRY-RUN]' : ''}${eshop ? ` — ${eshop}` : ' — všetky e-shopy'}`);
  log(`Parfumov bez pohlavie na AI klasifikáciu: ${cakajuce.length}`);
  log('='.repeat(60));

  let doplnene = 0;
  for (let i = 0; i < cakajuce.length; i += DAVKA) {
    const davka = cakajuce.slice(i, i + DAVKA);
    let odpoved = [];
    try {
      odpoved = await klasifikujPohlavie(davka);
    } catch (e) {
      log(`  WARN AI pohlavie zlyhalo (${String(e.message).slice(0, 120)}) — dávka ${Math.floor(i / DAVKA) + 1} preskočená`);
      continue;
    }

    const podlaIndexu = new Map((odpoved || []).map(o => [o.i, o]));
    for (let j = 0; j < davka.length; j++) {
      const r = davka[j];
      const o = podlaIndexu.get(j);
      if (!o || !o.pohlavie || !POVOLENE_POHLAVIE.has(o.pohlavie.toLowerCase())) {
        log(`  ? NEZNÁME  [${(r.eshop || '').padEnd(12)}] ${r.produkt.substring(0, 55)}`);
        continue;
      }

      const pohlavie = o.pohlavie.charAt(0).toUpperCase() + o.pohlavie.slice(1).toLowerCase();
      const kanonPohlavie = pohlavie === 'Pánske' ? 'Pánske' : pohlavie === 'Dámske' ? 'Dámske' : 'Unisex';

      log(`  ✓ AI: ${kanonPohlavie.padEnd(8)} [${(r.eshop || '').padEnd(12)}] ${r.produkt.substring(0, 50)}`);
      if (!dryRun) {
        const { error } = await supabase.from('scraper_produkty')
          .update({ podkategoria: kanonPohlavie })
          .eq('id', r.id);
        if (error) log(`    WARN: ${error.message}`);
        else doplnene++;
      } else {
        doplnene++;
      }
    }
  }

  log(`\nAI doplnilo pohlavie: ${doplnene} / ${cakajuce.length}`);

  // Po doplnení pohlavie spustime review-auto znovu — teraz by prešli
  log('\nSpúšťam review-auto po AI doplnení...');
  const reviewStats = await reviewAuto({ supabase, eshop, dryRun, log });

  if (dryRun) log('\n[DRY-RUN: žiadne zmeny v DB]');
  return { doplnene, schvalene: reviewStats.approved };
}

// ── CLI ──────────────────────────────────────────────────────────────────────

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const ei = a.indexOf('--eshop');
  aiReview({
    eshop: ei >= 0 ? a[ei + 1] : null,
    dryRun: a.includes('--dry-run'),
  }).catch(e => { console.error(e); process.exit(1); });
}
