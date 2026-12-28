// Automatické zaradenie produktov v čakárni (scraper_produkty, status = 'new') do kategórie a podkategórie.
//
// Spúšťa sa AUTOMATICKY po skončení každého scrapera (store.js, hneď po zlučovaní variantov),
// alebo ručne:   npm run kategorizuj        (všetky e-shopy)
//                npm run kategorizuj:dry    (len vypíše, nič nezapíše)
//                node src/kategorizuj-staging.js --eshop Notino --bez-ai
//
// Postup pre každý produkt, ktorý ešte nemá podkategóriu:
//   1. AI (Gemini, kľúč GEMINI_API_KEY v .env) — vyberá VÝHRADNE zo zoznamu kategórií a podkategórií
//      Talira (taxonomia.js + podkategórie z pravidiel v DB).
//   2. Záloha: pravidlá z tabuľky podkategorie_pravidla (admin → Podkategórie), ak AI nič nenavrhla.
// Zaradenie sa zapíše rovno (potrebuje_kategoriu = false, v admine bez štítku „Návrh");
// podkategória sa ukladá s veľkým začiatočným písmenom. Človek ju môže kedykoľvek upraviť v admine.
// Produkty, ktoré už podkategóriu majú (Alza, Notino, Vivantis…), sa nemenia.

import 'dotenv/config';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { priradZPravidiel } from './filters.js';
import { pevnePravidlo, jePevne } from './pevne-pravidla.js';
import { HLAVNE, ZNAME_PODKATEGORIE } from './taxonomia.js';
import { maOtazku } from './neiste.js';

const DAVKA_AI = 30;
const male = s => String(s || '').trim().toLowerCase();
const velkePismeno = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const nazovHlavnej = kluc => (HLAVNE.find(h => h[0] === kluc) || [kluc, kluc])[1];

/** Povolené podkategórie pre hlavnú kategóriu: známe z kategorie.js + tie, čo majú pravidlá v DB. */
export function povolenaTaxonomia(pravidla = []) {
  const t = {};
  for (const [kluc] of HLAVNE) t[kluc] = new Set(ZNAME_PODKATEGORIE[kluc] || []);
  for (const r of pravidla || []) {
    const k = male(r.kategoria);
    if (t[k] && r.podkategoria) t[k].add(male(r.podkategoria));
  }
  return t;
}

/** Overí odpoveď AI: kategória musí byť v zozname, podkategória v zozname danej kategórie (inak null). */
export function overNavrh(navrh, taxonomia) {
  if (!navrh) return null;
  const kat = male(navrh.kategoria);
  if (!taxonomia[kat]) return null;
  const pod = male(navrh.podkategoria);
  return { kategoria: kat, podkategoria: pod && taxonomia[kat].has(pod) ? pod : null };
}

// Dianine odpovede na otázky „kam patrí?“ (neiste.js); nastaví ich po-behu.js na začiatku.
let priklady = [];
export function nastavPriklady(riadky = []) {
  priklady = riadky.map(r => `- „${r.produkt}“ → ${r.kategoria} › ${r.podkategoria}`);
}

/** Ručne dopĺňané poznámky z scraper/pravidla-ai.txt a Dianine odpovede. */
export function poznamkyPreAi() {
  try {
    const riadky = readFileSync(new URL('../pravidla-ai.txt', import.meta.url), 'utf8')
      .split(/\r?\n/).map(r => r.trim()).filter(r => r && !r.startsWith('#'));
    return [
      ...(riadky.length ? ['Dodržuj tieto pravidlá obchodu:', ...riadky.map(r => `- ${r}`)] : []),
      ...(priklady.length ? ['Takto rozhodla majiteľka obchodu, podobné produkty zaraď rovnako:', ...priklady] : []),
    ];
  } catch { return []; }
}

function vytvorPrompt(riadky, taxonomia) {
  const zoznam = Object.fromEntries(Object.entries(taxonomia).map(([k, v]) => [k, [...v]]));
  return [
    'Si pomocník internetového obchodu so zľavami (Slovensko). Zaraď každý produkt do jednej kategórie a, ak sa hodí, podkategórie.',
    'Používaj VÝHRADNE tieto kategórie (kľúče) a ich podkategórie (hodnoty v poli). Ak sa žiadna podkategória nehodí, daj null.',
    'Ak produkt nepatrí nikam (napr. krmivo pre zvieratá), daj kategoriu null.',
    'Ak z názvu ani z popisu nie je isté, čo produkt je, NEHÁDAJ: daj podkategoriu null (radšej ju doplní človek než zlú).',
    'Názov často obsahuje len značku a model (napr. "REBECCA Diva BDVKOO44" je šperk, "AlzaErgo T505B" konzola na TV) — vtedy sa riaď popisom, nie hádaním z názvu. Kategóriu parfémy dávaj LEN voňavkám a toaletným vodám.',
    'Podkategóriu vyber len ak produkt skutočne ZODPOVEDÁ jej názvu (televízie = televízory, nie konzoly na TV); inak daj null.',
    'Pole "popis" (ak je) je opis z e-shopu a začína typom produktu — pri výbere sa riaď ním viac než samotným názvom.',
    JSON.stringify(zoznam),
    ...poznamkyPreAi(),
    'Odpovedz IBA platným JSON poľom v tvare [{"i":0,"kategoria":"vlasy","podkategoria":"šampóny"}], jeden objekt na produkt, kategórie a podkategórie presne ako v zozname (malými písmenami).',
    'Produkty:',
    JSON.stringify(riadky.map((r, i) => {
      const adresa = String(r.odkaz_url || '').split(/[?#]/)[0].replace(/\/+$/, '').split('/').pop();
      return { i, produkt: r.produkt, ...(r.popis ? { popis: String(r.popis).slice(0, 160) } : {}), ...(adresa ? { adresa } : {}) };
    })),
  ].join('\n');
}

/** Predvolený klasifikátor cez Gemini. Vráti [{ i, kategoria, podkategoria }] alebo vyhodí chybu. */
export async function klasifikujGemini(riadky, taxonomia) {
  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  // Gemini občas hlási „vysoký dopyt" (503) alebo vyradí model → skúsime znova a potom ďalší model
  const modely = [process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'].filter(Boolean);
  const prompt = vytvorPrompt(riadky, taxonomia);
  let posledna;
  for (const nazov of modely) {
    for (let pokus = 0; pokus < 3; pokus++) {
      try {
        const model = genAI.getGenerativeModel({ model: nazov, generationConfig: { responseMimeType: 'application/json', temperature: 0 } });
        const res = await model.generateContent(prompt);
        const text = res.response.text().trim().replace(/^```json\s*|\s*```$/g, '');
        const data = JSON.parse(text);
        return Array.isArray(data) ? data : [];
      } catch (e) {
        posledna = e;
        if (!/\b(503|429|500|502|504)\b|fetch failed|Error fetching|ECONN|ETIMEDOUT/i.test(String(e.message))) break;       // iná chyba → ďalší model
        await new Promise(r => setTimeout(r, 3000 * (pokus + 1)));
      }
    }
  }
  throw posledna;
}

async function nacitajNove(supabase, eshop, stlpce = 'id, eshop, produkt, odkaz_url, popis, kategoria, podkategoria, potrebuje_kategoriu, stitky') {
  let vsetky = [];
  for (let od = 0; ; od += 1000) {
    let q = supabase.from('scraper_produkty').select(stlpce)
      .eq('status', 'new').order('id', { ascending: true }).range(od, od + 999);
    if (eshop) q = q.eq('eshop', eshop);
    const { data, error } = await q;
    // stĺpec popis ešte neexistuje (migrácia 20261201) → načítaj bez neho
    if (error && /popis/i.test(error.message || '') && /popis/.test(stlpce)) {
      return nacitajNove(supabase, eshop, stlpce.replace(' popis,', ''));
    }
    if (error) throw error;
    vsetky = vsetky.concat(data || []);
    if (!data || data.length < 1000) break;
  }
  return vsetky;
}

export async function kategorizujStaging({
  supabase, eshop = null, dryRun = false, pouzitAi = true, klasifikuj = klasifikujGemini, log = console.log,
  napovedy = new Map(),   // odkaz_url -> popis produktu z e-shopu (iba z práve bežiaceho scrapera)
} = {}) {
  if (!supabase) {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      log('  zaraďovanie do kategórií preskočené (chýba SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)');
      return { pravidla: 0, ai: 0, bezNavrhu: 0 };
    }
    supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }

  // produkt s otázkou čaká na odpoveď, AI mu kategóriu neprepisuje
  const vsetky = (await nacitajNove(supabase, eshop)).filter(r => !maOtazku(r))
    .map(r => ({ ...r, popis: napovedy.get(r.odkaz_url) || r.popis || null }));
  const { data: pravidla } = await supabase.from('podkategorie_pravidla')
    .select('kategoria, podkategoria, keywords, poradie').order('poradie');
  const taxonomia = povolenaTaxonomia(pravidla);
  const zapisy = [];   // { id, patch }
  const zapis = (r, n, zdroj) => {
    // Zaradenie sa zapíše rovno (bez štítku „Návrh"); podkategória vždy s veľkým začiatočným písmenom.
    const pod = n.podkategoria ? velkePismeno(n.podkategoria) : null;
    zapisy.push({ id: r.id, patch: { kategoria: nazovHlavnej(n.kategoria), podkategoria: pod, potrebuje_kategoriu: false } });
    log(`  [${zdroj}] ${r.produkt} → ${nazovHlavnej(n.kategoria)}${pod ? ' › ' + pod : ''}`);
  };

  // 0. pevné pravidlá (poradie 1–9) majú prednosť — platia aj pre záznamy, ktoré už nejakú podkategóriu majú
  let pocetPevnych = 0;
  const vyriesene = new Set();
  for (const r of vsetky) {
    const p = pevnePravidlo([r.produkt, r.popis].filter(Boolean).join(' '), pravidla || []);
    const n = p && overNavrh(p, taxonomia);
    if (!n?.podkategoria) continue;
    vyriesene.add(r.id);
    if (male(r.kategoria) === n.kategoria && male(r.podkategoria) === n.podkategoria) continue;   // už sedí
    zapis(r, n, 'pevné pravidlo');
    pocetPevnych++;
  }
  // „Kozmetika" je priveľmi všeobecná a v Talire neexistuje → zaradí sa nanovo, aj keď už má podkategóriu
  // nepotvrdený návrh (potrebuje_kategoriu) → AI ho posúdi: potvrdí sa len vtedy, keď navrhne presne to isté
  const jeNavrh = r => r.potrebuje_kategoriu === true && !!String(r.podkategoria || '').trim();
  const riadky = vsetky.filter(r => !vyriesene.has(r.id)
    && (jeNavrh(r) || !String(r.podkategoria || '').trim() || String(r.kategoria || '').toLowerCase() === 'kozmetika'));

  // 1. AI — vyberá len zo zoznamu kategórií a podkategórií Talira
  const bezAi = [];
  let pocetAi = 0;
  if (pouzitAi && (process.env.GEMINI_API_KEY || klasifikuj !== klasifikujGemini)) {
    const davky = [];
    for (let i = 0; i < riadky.length; i += DAVKA_AI) davky.push({ davka: riadky.slice(i, i + DAVKA_AI), cislo: davky.length + 1 });
    for (const { davka, cislo, druhy } of davky) {
      let odpoved = [];
      try { odpoved = await klasifikuj(davka, taxonomia); }
      catch (e) {
        log(`  WARN AI zaradenie zlyhalo (${String(e.message).slice(0, 120)}) — dávka ${cislo}${druhy ? ' preskočená' : ' sa skúsi znova'}`);
        if (!druhy) { davky.push({ davka, cislo, druhy: true }); continue; }
      }
      const podlaIndexu = new Map((odpoved || []).map(o => [o.i, o]));
      davka.forEach((r, j) => {
        const n = overNavrh(podlaIndexu.get(j), taxonomia);
        // AI bez podkategórie návrh neprepíše (stratili by sme údaj)
        if (jeNavrh(r) && n && !n.podkategoria) return;
        if (jeNavrh(r) && !n) return;
        if (n) { zapis(r, n, 'AI'); pocetAi++; } else bezAi.push(r);
      });
    }
  } else {
    bezAi.push(...riadky);
    if (pouzitAi) log('  AI je vypnutá: chýba GEMINI_API_KEY.');
  }

  // 2. záloha: pravidlá z DB — berú sa len ak vedú do kategórie a podkategórie zo zoznamu Talira
  let pocetPravidla = 0;
  let bezNavrhu = 0;
  for (const r of bezAi) {
    if (jeNavrh(r)) { bezNavrhu++; continue; }   // návrh bez AI neprepisujeme
    const p = priradZPravidiel([r.produkt, r.popis].filter(Boolean).join(' '), (pravidla || []).filter(x => !jePevne(x)));
    const n = overNavrh({ kategoria: p.kategoria, podkategoria: p.podkategoria }, taxonomia);
    if (n && n.podkategoria) { zapis(r, n, 'pravidlo'); pocetPravidla++; } else bezNavrhu++;
  }

  if (!dryRun) {
    for (const z of zapisy) {
      const { error } = await supabase.from('scraper_produkty').update(z.patch).eq('id', z.id);
      if (error) log(`  WARN zápis ${z.id}: ${error.message}`);
    }
  }
  log(`Zaraďovanie do kategórií${dryRun ? ' (dry-run)' : ''}: AI ${pocetAi}, pravidlá ${pocetPravidla}, bez návrhu ${bezNavrhu}, pevné pravidlá ${pocetPevnych}.`);
  return { pravidla: pocetPravidla, ai: pocetAi, bezNavrhu, ...(pocetPevnych ? { pevne: pocetPevnych } : {}) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const i = a.indexOf('--eshop');
  kategorizujStaging({ eshop: i >= 0 ? a[i + 1] : null, dryRun: a.includes('--dry-run'), pouzitAi: !a.includes('--bez-ai') })
    .catch(e => { console.error(e); process.exit(1); });
}
