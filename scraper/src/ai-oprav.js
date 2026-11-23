// AI oprava metadát produktov v čakárni (scraper_produkty, status = 'new').
//
// Spúšťa sa RUČNE pred alebo po scrapingu — užívateľ poskytne kontext akcie
// a AI podľa neho opraví kategórie, podkategórie, typ parfumu, názov produktu,
// a dátum platnosti.
//
// Spustenie:
//   node src/ai-oprav.js --eshop Teta --popis "Black Friday drogéria, kozmetika 30-50%, do 30.11."
//   node src/ai-oprav.js --eshop Teta --popis "..." --datum_do 2024-11-30
//   node src/ai-oprav.js --eshop Teta --popis "..." --dry-run
//   npm run ai-oprav -- --eshop Teta --popis "..."

import 'dotenv/config';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { HLAVNE, ZNAME_PODKATEGORIE } from './taxonomia.js';
import { reviewAuto } from './review-auto.js';

const DAVKA = 25;

// ── Taxonomia (pre validáciu odpovede AI) ─────────────────────────────────────

const PLATNE_KATEGORIE = new Set(HLAVNE.map(([k]) => k));

function overKategoriu(kat) {
  if (!kat) return null;
  const k = kat.trim().toLowerCase();
  return PLATNE_KATEGORIE.has(k) ? k : null;
}

function overPodkategoriu(kat, pod) {
  if (!pod) return null;
  const p = pod.trim().toLowerCase();
  const povolene = ZNAME_PODKATEGORIE[kat] || [];
  return povolene.includes(p) ? p : null;
}

function overTypParfumu(typ) {
  const platne = ['EDP', 'EDT', 'EDC', 'Telová vôňa'];
  if (!typ) return null;
  return platne.includes(typ) ? typ : null;
}

function nazvKategorie(kluc) {
  const h = HLAVNE.find(([k]) => k === kluc);
  return h ? h[1] : kluc;
}

// ── Prompt ───────────────────────────────────────────────────────────────────

function vytvorPrompt(riadky, kontext, datumDo) {
  const taxon = Object.fromEntries(
    HLAVNE.map(([k]) => [k, ZNAME_PODKATEGORIE[k] || []])
  );
  const riadkyStr = JSON.stringify(riadky.map((r, i) => ({
    i,
    produkt: r.produkt,
    kat_aktualna: r.kategoria || null,
    podkat_aktualna: r.podkategoria || null,
  })));

  return [
    'Si systém na opravu metadát produktov pre slovenský zľavový e-shop Talira.',
    'Talira predáva zľavy na ŠIROKÚ škálu produktov — nielen kozmetiku, ale aj domácnosť, jedlo, šport, módu, techniku a zdravie.',
    '',
    `Kontext akcie: ${kontext}`,
    datumDo ? `Dátum platnosti akcie: ${datumDo}` : '',
    '',
    'Príklady zaradenia (pouč sa z nich):',
    '- prací prostriedok, aviváž, umývacie tablety, čistič → domácnosť',
    '- šampón, kondicionér → vlasy',
    '- dezodorant, antiperspirant, holiaci strojček, menštruačné pomôcky → hygiena',
    '- krém, sérum, pleťová maska → pleť',
    '- parfémy, toaletná voda, eau de parfum → parfémy',
    '- doplnky stravy, vitamíny → zdravie',
    '- oblečenie, doplnky → móda',
    '- fitness pomôcky → šport',
    '',
    'Pre každý produkt urč tieto polia (použi VÝHRADNE hodnoty z taxonomie nižšie):',
    '- kategoria: kľúč z taxonomie (napr. "telo"), alebo null ak produkt NAOZAJ nepatrí na Talira',
    '- podkategoria: hodnota z poľa danej kategórie, alebo null',
    '- typ_parfumu: "EDP", "EDT", "EDC", "Telová vôňa" — len pre parfémy, inak null',
    '- produkt_fix: opravený/vyčistený slovenský názov ak je treba (bez kódov, HTML entít, nadbytočných znakov), alebo null ak je OK',
    '- preskoc: true IBA ak produkt absolútne nepatrí na Talira (krmivo pre zvieratá, automobilové doplnky, knihy, hry...)',
    '',
    'Taxonomia (kategória → povolené podkategórie):',
    JSON.stringify(taxon),
    '',
    'Odpovedz IBA platným JSON poľom, jeden objekt na produkt:',
    '[{"i":0,"kategoria":"telo","podkategoria":"telové mlieka a krémy","typ_parfumu":null,"produkt_fix":null,"preskoc":false}]',
    '',
    'Produkty:',
    riadkyStr,
  ].filter(r => r !== null && r !== undefined).join('\n');
}

// ── Gemini ────────────────────────────────────────────────────────────────────

async function klasifikujGemini(riadky, kontext, datumDo) {
  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const modely = [process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'].filter(Boolean);
  const prompt = vytvorPrompt(riadky, kontext, datumDo);
  let posledna;
  for (const nazov of modely) {
    for (let pokus = 0; pokus < 3; pokus++) {
      try {
        const model = genAI.getGenerativeModel({
          model: nazov,
          generationConfig: { responseMimeType: 'application/json', temperature: 0 },
        });
        const res  = await model.generateContent(prompt);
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

// ── Načítanie ─────────────────────────────────────────────────────────────────

async function nacitajNove(supabase, eshop) {
  const DAVKA_LOAD = 1000;
  let vsetky = [];
  for (let od = 0; ; od += DAVKA_LOAD) {
    let q = supabase.from('scraper_produkty')
      .select('id, eshop, produkt, kategoria, podkategoria, typ_parfumu, platna_do')
      .eq('status', 'new')
      .order('id', { ascending: true })
      .range(od, od + DAVKA_LOAD - 1);
    if (eshop) q = q.eq('eshop', eshop);
    const { data, error } = await q;
    if (error) throw error;
    vsetky = vsetky.concat(data || []);
    if (!data || data.length < DAVKA_LOAD) break;
  }
  return vsetky;
}

// ── Hlavná funkcia ────────────────────────────────────────────────────────────

export async function aiOprav({
  supabase,
  eshop = null,
  popis,          // povinný: kontext akcie
  datumDo = null, // voliteľný: 'YYYY-MM-DD'
  dryRun = false,
  log = console.log,
} = {}) {
  if (!popis) throw new Error('ai-oprav: chýba --popis (kontext akcie)');

  if (!supabase) {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      log('  ai-oprav preskočené (chýba SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)');
      return { opravene: 0, preskocene: 0, chyby: 0 };
    }
    supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }

  if (!process.env.GEMINI_API_KEY) {
    log('  ai-oprav preskočené (chýba GEMINI_API_KEY)');
    return { opravene: 0, preskocene: 0, chyby: 0 };
  }

  const riadky = await nacitajNove(supabase, eshop);
  if (riadky.length === 0) {
    log('ai-oprav: nič na opravu.');
    return { opravene: 0, preskocene: 0, chyby: 0 };
  }

  log(`\n${'='.repeat(60)}`);
  log(`AI-OPRAV${dryRun ? ' [DRY-RUN]' : ''}${eshop ? ` — ${eshop}` : ' — všetky e-shopy'}`);
  log(`Kontext: ${popis}`);
  if (datumDo) log(`Dátum platnosti: ${datumDo}`);
  log(`Produktov: ${riadky.length}`);
  log('='.repeat(60));

  const stats = { opravene: 0, preskocene: 0, chyby: 0 };

  for (let i = 0; i < riadky.length; i += DAVKA) {
    const davka = riadky.slice(i, i + DAVKA);
    let odpovede = [];
    try {
      odpovede = await klasifikujGemini(davka, popis, datumDo);
    } catch (e) {
      log(`  WARN: Gemini dávka ${Math.floor(i / DAVKA) + 1} zlyhala: ${e.message}`);
      stats.chyby += davka.length;
      continue;
    }

    const podlaIndexu = new Map((odpovede || []).map(o => [o.i, o]));

    for (let j = 0; j < davka.length; j++) {
      const r = davka[j];
      const o = podlaIndexu.get(j);

      if (!o || o.preskoc) {
        log(`  — SKIP     [${(r.eshop || '').padEnd(12)}] ${r.produkt.substring(0, 55)} (bez zmeny)`);
        stats.preskocene++;
        continue;
      }

      const kat = overKategoriu(o.kategoria);
      const pod = kat ? overPodkategoriu(kat, o.podkategoria) : null;
      const typ = overTypParfumu(o.typ_parfumu);

      const patch = {};
      if (kat && kat !== (r.kategoria || '').toLowerCase())   patch.kategoria    = nazvKategorie(kat);
      else if (kat)                                           patch.kategoria    = nazvKategorie(kat);
      if (pod !== undefined && pod !== null)                  patch.podkategoria = pod;
      else if (r.podkategoria)                               {}  // ponechaj existujúcu
      if (typ)                                               patch.typ_parfumu  = typ;
      if (o.produkt_fix && o.produkt_fix !== r.produkt)     patch.produkt      = o.produkt_fix.trim();
      if (datumDo)                                           patch.platna_do    = datumDo;
      if (kat)                                               patch.potrebuje_kategoriu = false;

      if (Object.keys(patch).length === 0) {
        log(`  — SKIP     [${(r.eshop || '').padEnd(12)}] ${r.produkt.substring(0, 55)} (žiadna zmena)`);
        stats.preskocene++;
        continue;
      }

      const zmeny = Object.entries(patch)
        .filter(([k]) => k !== 'potrebuje_kategoriu' && k !== 'platna_do')
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
      log(`  ✎ OPRAV    [${(r.eshop || '').padEnd(12)}] ${r.produkt.substring(0, 50)} → ${zmeny}`);

      if (!dryRun) {
        const { error } = await supabase.from('scraper_produkty').update(patch).eq('id', r.id);
        if (error) { log(`    WARN: ${error.message}`); stats.chyby++; continue; }
      }
      stats.opravene++;
    }
  }

  log(`\nSÚHRN:`);
  log(`  ✎ Opravené:   ${stats.opravene}`);
  log(`  — Preskočené: ${stats.preskocene}`);
  if (stats.chyby > 0) log(`  ! Chyby:       ${stats.chyby}`);

  // Po oprave spusti reviewAuto znovu — opravené produkty by mali prejsť
  if (!dryRun && stats.opravene > 0) {
    log('\nSpúšťam reviewAuto po oprave...');
    try {
      await reviewAuto({ supabase, eshop, log });
    } catch (e) {
      log(`  WARN reviewAuto po oprave: ${e.message}`);
    }
  }

  if (dryRun) log('\n[DRY-RUN: žiadne zmeny v DB]');
  return stats;
}

// ── CLI ───────────────────────────────────────────────────────────────────────

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const get  = flag => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; };

  const eshop   = get('--eshop');
  const popis   = get('--popis');
  const datumDo = get('--datum_do');
  const dryRun  = args.includes('--dry-run');

  if (!popis) {
    console.error('Chyba: chýba --popis "kontext akcie"');
    console.error('Príklad: node src/ai-oprav.js --eshop Teta --popis "Black Friday drogéria, do 30.11." --datum_do 2024-11-30');
    process.exit(1);
  }

  aiOprav({ eshop, popis, datumDo, dryRun }).catch(e => { console.error(e); process.exit(1); });
}
