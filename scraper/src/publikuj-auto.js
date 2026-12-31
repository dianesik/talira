// Automatické publikovanie: AI kontrola kategórií + publikovanie schválených produktov na web.
//
// Beží AUTOMATICKY na konci každého scrapera (store.js, po review-auto a ai-review),
// alebo ručne:   node src/publikuj-auto.js --eshop "Teta Drogéria" [--dry-run] [--max 200]
//
// Postup pre produkty so status = 'approved', ktoré schválil TENTO beh (staré approved záznamy
// z minulosti sa nedotýkajú — pozri vynechajIds):
//   1. Poistky: zľava ≥ MIN_ZLAVA_PERC (s kupónom), cena, URL, názov.
//   2. AI kontrola (Gemini): sedí kategória a podkategória k názvu produktu?
//        ok      → publikuje sa
//        oprav   → AI opraví kategóriu/podkategóriu (len z taxonómie Talira), publikuje sa
//        nejasné → ostane 'approved' (na ručnú kontrolu), nepublikuje sa
//      Ak AI zlyhá alebo chýba GEMINI_API_KEY, nepublikuje sa nič.
//   3. Publikovanie = rovnaká logika ako tlačidlo „Pub." v admin.html (zlavy + status 'published').
//
// Poistky: publikuje len pri AUTO_PUBLISH=1 v .env (predvolene vypnuté); MAX_PUBLISH (predvolene 200) = strop počtu
// publikovaných za jeden beh — ak je kandidátov viac, nepublikuje sa NIČ (podozrivý beh).

import 'dotenv/config';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { MIN_ZLAVA_PERC, MAX_ZLAVA_PERC, platnostSkoncila, updateSoStitkami } from './review-auto.js';
import { nechcene } from './kontrola-kvality.js';
import { nacitajVsetkyVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';
import { povolenaTaxonomia, overNavrh, poznamkyPreAi } from './kategorizuj-staging.js';
import { HLAVNE } from './taxonomia.js';
import { parfumDrahy } from './parfum-cena.js';

const DAVKA_AI = 30;
const male = s => String(s || '').trim().toLowerCase();
const nazovHlavnej = kluc => (HLAVNE.find(h => h[0] === kluc) || [kluc, kluc])[1];
const velkePismeno = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// ── Čisté funkcie (testované) ────────────────────────────────────────────────

/** Efektívna zľava v %: väčšia z priamej a zľavy po kupóne. */
export function efektivnaZlavaRiadku(r) {
  const priama = Number(r.zlavnene_percento) || 0;
  const poKupone = r.cena_po_kupone && r.povodna_cena
    ? Math.round((1 - r.cena_po_kupone / r.povodna_cena) * 100) : 0;
  return Math.max(priama, poKupone);
}

/** Základná kontrola pred AI. Vráti null ak je v poriadku, inak dôvod. */
export function dovodNepublikovania(r) {
  if (!r.produkt || !r.odkaz_url) return 'chyba_nazov_alebo_url';
  const cena = (r.kupon_kod && r.cena_po_kupone != null) ? r.cena_po_kupone : r.nova_cena;
  if (cena == null || Number(cena) <= 0) return 'chyba_cena';
  if (efektivnaZlavaRiadku(r) < MIN_ZLAVA_PERC) return 'zlava_pod_minimum';
  if (efektivnaZlavaRiadku(r) > MAX_ZLAVA_PERC) return 'zlava_nad_maximum';
  if (platnostSkoncila(r)) return 'platnost_skoncila';
  if (parfumDrahy(r)) return 'parfum_drahy';
  if (nechcene(r.produkt)) return 'nechceny_sortiment';
  if (!r.kategoria) return 'chyba_kategoria';
  return null;
}

/**
 * Vyhodnotí odpoveď AI pre jeden riadok.
 * @returns {{ akcia: 'publikuj'|'nejasne', patch?: object, dovod: string }}
 */
export function vyhodnotKontrolu(r, odpoved, taxonomia) {
  if (!odpoved || !odpoved.verdikt) return { akcia: 'nejasne', dovod: 'ai_bez_odpovede' };
  const v = male(odpoved.verdikt);
  const kat = male(r.kategoria);
  const pod = male(r.podkategoria);
  const ziadna = odpoved.ziadna_podkategoria === true;
  const potvrd = { potrebuje_kategoriu: false };

  // „ok" = zadaná kategória (a podkategória) sú správne
  const jeOk = () => {
    if (!taxonomia[kat]) return { akcia: 'nejasne', dovod: 'neznama_kategoria' };
    if (!pod && taxonomia[kat].size > 0 && !ziadna) return { akcia: 'nejasne', dovod: 'chyba_podkategoria' };
    return { akcia: 'publikuj', patch: potvrd, dovod: 'ok' };
  };

  if (v === 'ok') return jeOk();

  if (v === 'oprav') {
    const n = overNavrh(odpoved, taxonomia);
    if (!n) return { akcia: 'nejasne', dovod: 'ai_neplatna_oprava' };
    // AI „opravila" na tú istú hodnotu → v skutočnosti ok
    if (n.kategoria === kat && n.podkategoria === (pod || null)) return jeOk();
    // AI sama neprepisuje existujúcu kategóriu ani podkategóriu → ručná kontrola
    if (n.kategoria !== kat || (pod && n.podkategoria !== pod)) {
      if (!n.podkategoria) return { akcia: 'nejasne', dovod: 'ai_bez_podkategorie' };
      return {
        akcia: 'nejasne', dovod: n.kategoria !== kat ? 'ai_meni_kategoriu' : 'ai_meni_podkategoriu',
        oprava: { kategoria: nazovHlavnej(n.kategoria), podkategoria: velkePismeno(n.podkategoria), potrebuje_kategoriu: false },
      };
    }
    // tu: rovnaká kategória, podkategória chýba
    if (!n.podkategoria) {
      return ziadna || taxonomia[kat].size === 0
        ? { akcia: 'publikuj', patch: potvrd, dovod: 'ok' }
        : { akcia: 'nejasne', dovod: 'ai_bez_podkategorie' };
    }
    const novaPod = velkePismeno(n.podkategoria); // vždy s veľkým písmenom, nech nevznikajú duplicity
    return {
      akcia: 'publikuj',
      patch: { podkategoria: novaPod, potrebuje_kategoriu: false },
      dovod: 'doplnena', // dopĺňaná podkategória sa potvrdzuje druhým kolom AI
    };
  }
  return { akcia: 'nejasne', dovod: 'ai_nejasne' };
}

/** Riadok do tabuľky zlavy — rovnaká logika ako _publikujSkenerKlik v admin.html. */
export function zostavZlavaRow(sp) {
  const novaCena = (sp.kupon_kod && sp.cena_po_kupone != null)
    ? sp.cena_po_kupone
    : (sp.nova_cena != null ? sp.nova_cena : null);
  const row = {
    produkt:           sp.produkt,
    eshop:             sp.eshop,
    kategoria:         sp.kategoria         || null,
    podkategoria:      velkePismeno(sp.podkategoria) || null,
    nova_cena:         novaCena,
    povodna_cena:      sp.povodna_cena      != null ? sp.povodna_cena : null,
    obrazok_url:       sp.obrazok_url       || null,
    odkaz_url:         sp.odkaz_url         || null,
    zlavnene_percento: efektivnaZlavaRiadku(sp) || null,
    kupon_kod:         sp.kupon_kod         || null,
    typ_parfumu:       sp.typ_parfumu       || null,
    je_aktivna:        true,
    platna_do:         sp.platna_do || sp.platne_do || null,
  };
  if (Array.isArray(sp.varianty) && sp.varianty.length) row.varianty = sp.varianty;
  // Teta klub cena / akcia 1+1 (stĺpce z migrácie 20261130) — len keď sú vyplnené
  if (sp.klubova_cena != null) row.klubova_cena = sp.klubova_cena;
  if (sp.akcia_typ)            row.akcia_typ = sp.akcia_typ;
  if (sp.akcia_poznamka)       row.akcia_poznamka = sp.akcia_poznamka;
  // prepojenie s akciou e-shopu (napr. A3 Sport −50 % na druhý kus) a údaje z detailu (migrácia 20261206_pohlavie_ucel)
  if (sp.eshop_akcia_id)       row.eshop_akcia_id = sp.eshop_akcia_id;
  if (sp.eshop_akcie_ids?.length) row.eshop_akcie_ids = sp.eshop_akcie_ids;   // viac akcií naraz (Mega výpredaj + 1+1)
  if (sp.pohlavie)             row.pohlavie = sp.pohlavie;
  if (sp.ucel)                 row.ucel = sp.ucel;
  if (sp.vek)                  row.vek = sp.vek;
  return row;
}

// ── AI kontrola (Gemini) ─────────────────────────────────────────────────────

function vytvorPrompt(riadky, taxonomia) {
  const zoznam = Object.fromEntries(Object.entries(taxonomia).map(([k, v]) => [k, [...v]]));
  return [
    'Si kontrolór kategórií internetového obchodu so zľavami (Slovensko).',
    'Pre každý produkt posúď, či zadaná kategória a podkategória zodpovedajú názvu produktu.',
    'Povolené kategórie (kľúče) a ich podkategórie (hodnoty v poli):',
    JSON.stringify(zoznam),
    ...poznamkyPreAi(),
    'Verdikt pre každý produkt:',
    '- "ok": zadaná kategória aj podkategória sú správne. Ak sú správne, VŽDY daj "ok" — nikdy nevracaj "oprav" s rovnakými hodnotami, aké sú zadané.',
    '- "ok" aj bez podkategórie: ak podkategória chýba a v zozname kategórie nie je žiadna, ktorá by produkt vystihovala (napr. obočie pri Líčení), daj "ok" a pridaj "ziadna_podkategoria": true. Radšej nechaj podkategóriu prázdnu, než vnútiť nevhodnú.',
    '- "oprav": použi len ak je zadaná kategória alebo podkategória jasne zlá, alebo chýba podkategória a v zozname je pre produkt jednoznačne vhodná. Uveď správnu kategoriu a podkategoriu presne ako v zozname (malými písmenami).',
    '- "nejasne": z názvu sa nedá spoľahlivo určiť, alebo produkt nepatrí do žiadnej kategórie (napr. krmivo pre zvieratá).',
    'Odpovedz IBA platným JSON poľom, jeden objekt na produkt: [{"i":0,"verdikt":"ok"},{"i":1,"verdikt":"ok","ziadna_podkategoria":true},{"i":2,"verdikt":"oprav","kategoria":"vlasy","podkategoria":"šampóny"}].',
    'Produkty:',
    'Pole "popis" (ak je) je opis z e-shopu a začína typom produktu — posudzuj podľa neho, nie len podľa názvu (názov býva len značka a model).',
    JSON.stringify(riadky.map((r, i) => ({ i, produkt: r.produkt, ...(r.popis ? { popis: String(r.popis).slice(0, 160) } : {}), kategoria: r.kategoria, podkategoria: r.podkategoria || null }))),
  ].join('\n');
}

export async function kontrolaGemini(riadky, taxonomia) {
  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const modely = [process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'].filter(Boolean);
  const prompt = vytvorPrompt(riadky, taxonomia);
  let posledna;
  for (const nazov of modely) {
    for (let pokus = 0; pokus < 3; pokus++) {
      try {
        const model = genAI.getGenerativeModel({ model: nazov, generationConfig: { responseMimeType: 'application/json', temperature: 0 } });
        // timeout 60 s: bez neho môže zaseknuté sieťové volanie zablokovať celý nočný beh
        const res = await Promise.race([
          model.generateContent(prompt),
          new Promise((_, reject) => setTimeout(() => reject(new Error('503 timeout AI volania')), 60000)),
        ]);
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

// ── Načítanie ────────────────────────────────────────────────────────────────

/** ID všetkých 'approved' záznamov e-shopu (snímka pred behom — tieto sa nikdy auto-publikujú). */
export async function nacitajApprovedIds(supabase, eshop) {
  const ids = new Set();
  for (let od = 0; ; od += 1000) {
    let q = supabase.from('scraper_produkty').select('id').eq('status', 'approved')
      .order('id', { ascending: true }).range(od, od + 999);
    if (eshop) q = q.eq('eshop', eshop);
    const { data, error } = await q;
    if (error) throw error;
    for (const r of data || []) ids.add(r.id);
    if (!data || data.length < 1000) break;
  }
  return ids;
}

async function nacitajKandidatov(supabase, eshop, vynechajIds) {
  let vsetky = [];
  for (let od = 0; ; od += 1000) {
    let q = supabase.from('scraper_produkty').select('*').eq('status', 'approved')
      .order('id', { ascending: true }).range(od, od + 999);
    if (eshop) q = q.eq('eshop', eshop);
    const { data, error } = await q;
    if (error) throw error;
    vsetky = vsetky.concat(data || []);
    if (!data || data.length < 1000) break;
  }
  return vsetky.filter(r => !vynechajIds.has(r.id));
}

// ── Hlavná funkcia ───────────────────────────────────────────────────────────

export async function publikujAuto({
  supabase,
  eshop = null,
  vynechajIds = new Set(),
  dryRun = false,
  max = Number(process.env.MAX_PUBLISH) || 200,
  log = console.log,
  kontrola = kontrolaGemini,
} = {}) {
  const vysledok = { kandidati: 0, publikovane: 0, opravene: 0, nejasne: 0, preskocene: 0, zastavene: null };

  // Predvolene VYPNUTÉ: reálne publikuje len ak je v .env AUTO_PUBLISH=1. Nasucho (dry-run) beží vždy.
  if (process.env.AUTO_PUBLISH !== '1' && !dryRun) {
    log('publikuj-auto: vypnuté (zapne sa až AUTO_PUBLISH=1 v .env).');
    vysledok.zastavene = 'vypnute';
    return vysledok;
  }
  if (!supabase) {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      log('  publikuj-auto preskočené (chýba SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)');
      vysledok.zastavene = 'bez_db';
      return vysledok;
    }
    supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }
  if (kontrola === kontrolaGemini && !process.env.GEMINI_API_KEY) {
    log('  publikuj-auto preskočené (chýba GEMINI_API_KEY) — nepublikuje sa nič.');
    vysledok.zastavene = 'bez_ai';
    return vysledok;
  }

  const kandidati = await nacitajKandidatov(supabase, eshop, vynechajIds);
  vysledok.kandidati = kandidati.length;
  if (kandidati.length === 0) {
    log(`publikuj-auto${eshop ? ` (${eshop})` : ''}: nič nové na publikovanie.`);
    return vysledok;
  }

  log(`\n${'='.repeat(60)}`);
  log(`PUBLIKUJ-AUTO${dryRun ? ' [DRY-RUN]' : ''}${eshop ? ` — ${eshop}` : ''}`);
  log(`Kandidátov na publikovanie: ${kandidati.length} (strop ${max})`);
  log('='.repeat(60));

  if (kandidati.length > max) {
    log(`  STOP: kandidátov (${kandidati.length}) je viac ako strop ${max} — nepublikuje sa NIČ, skontroluj ručne.`);
    vysledok.zastavene = 'strop';
    return vysledok;
  }

  // 1. Základné poistky
  const naAi = [];
  const blocklist = await nacitajVsetkyVyluceneZnacky({ supabase, log });
  for (const r of kandidati) {
    const dovod = jeVylucenaZnacka({ produkt: r.produkt }, blocklist.get(r.eshop) || []) ? 'vylucena_znacka' : dovodNepublikovania(r);
    if (dovod) {
      log(`  — PRESKOČENÉ [${(r.eshop || '').padEnd(12)}] ${String(r.produkt).substring(0, 50)} (${dovod})`);
      vysledok.preskocene++;
    } else {
      naAi.push(r);
    }
  }

  // 2. AI kontrola kategórií
  const { data: pravidla } = await supabase.from('podkategorie_pravidla').select('kategoria, podkategoria');
  const taxonomia = povolenaTaxonomia(pravidla);

  for (let i = 0; i < naAi.length; i += DAVKA_AI) {
    const davka = naAi.slice(i, i + DAVKA_AI);
    let odpoved;
    try {
      odpoved = await kontrola(davka, taxonomia);
    } catch (e) {
      log(`  WARN AI kontrola zlyhala (${String(e.message).slice(0, 120)}) — dávka ${i / DAVKA_AI + 1} sa nepublikuje`);
      vysledok.nejasne += davka.length;
      continue;
    }
    const podlaIndexu = new Map((odpoved || []).map(o => [o.i, o]));

    // Dopĺňané podkategórie (chýbala, AI navrhla) potvrdí druhé kolo AI: musí navrhnúť to isté.
    const vysledky = davka.map((r, j) => vyhodnotKontrolu(r, podlaIndexu.get(j), taxonomia));
    const naPotvrdenie = davka.map((r, j) => j).filter(j => vysledky[j].dovod === 'doplnena' || vysledky[j].oprava);
    if (naPotvrdenie.length > 0) {
      let druhe = [];
      try { druhe = await kontrola(naPotvrdenie.map(j => davka[j]), taxonomia); }
      catch (e) { log(`  WARN druhé kolo AI zlyhalo (${String(e.message).slice(0, 100)}) — dopĺňané podkategórie sa nepublikujú`); }
      const druheIdx = new Map((druhe || []).map(o => [o.i, o]));
      naPotvrdenie.forEach((j, k) => {
        const v2 = vyhodnotKontrolu(davka[j], druheIdx.get(k), taxonomia);
        const o1 = vysledky[j].oprava;
        if (o1) {
          if (v2.oprava && v2.oprava.kategoria === o1.kategoria && v2.oprava.podkategoria === o1.podkategoria) {
            vysledky[j] = { akcia: 'publikuj', patch: o1, dovod: 'doplnena' };
          }
          return;
        }
        if (v2.dovod !== 'doplnena' || v2.patch.podkategoria !== vysledky[j].patch.podkategoria) {
          vysledky[j] = { akcia: 'nejasne', dovod: 'ai_nepotvrdila_podkategoriu' };
        }
      });
    }

    for (let j = 0; j < davka.length; j++) {
      const r = davka[j];
      const v = vysledky[j];
      const meno = `[${(r.eshop || '').padEnd(12)}] ${String(r.produkt).substring(0, 50)}`;

      if (v.akcia !== 'publikuj') {
        log(`  ? NEJASNÉ   ${meno} (${v.dovod}) — ostáva approved na ručnú kontrolu`);
        vysledok.nejasne++;
        if (!dryRun) await updateSoStitkami(supabase, { stitky: ['AI si nie je istá kategóriou'] }, r.id);
        continue;
      }

      const sp = { ...r, ...v.patch };
      if (v.dovod === 'doplnena') {
        log(`  ~ DOPLNENÁ  ${meno} | ${r.kategoria} › (chýbala) → ${sp.kategoria} › ${sp.podkategoria}`);
      }
      log(`  ✓ PUBLIKUJ  ${meno} | ${sp.kategoria}${sp.podkategoria ? ' › ' + sp.podkategoria : ''}`);

      if (!dryRun) {
        try {
          await publikujJeden(supabase, sp, v.patch);
        } catch (e) {
          log(`    WARN publikovanie zlyhalo: ${e.message}`);
          vysledok.nejasne++;
          continue;
        }
      }
      vysledok.publikovane++;
      if (v.dovod === 'doplnena') vysledok.opravene++;
    }
  }

  log(`\nPUBLIKUJ-AUTO SÚHRN${eshop ? ` (${eshop})` : ''}: kandidáti ${vysledok.kandidati}, publikované ${vysledok.publikovane}` +
      ` (z toho opravené ${vysledok.opravene}), nejasné ${vysledok.nejasne}, preskočené ${vysledok.preskocene}${dryRun ? ' [DRY-RUN]' : ''}`);
  return vysledok;
}

/** Zapíše do zlavy (insert alebo update podľa odkaz_url) a nastaví status 'published'. */
export async function publikujJeden(supabase, sp, patchStaging) {
  const zlavaRow = zostavZlavaRow(sp);

  const { data: existuje } = await supabase.from('zlavy').select('id, je_aktivna, archiv_dovod').eq('odkaz_url', sp.odkaz_url).limit(1);
  // ručne archivovanú zľavu automatika nikdy neobnoví
  if (existuje?.[0] && !existuje[0].je_aktivna && existuje[0].archiv_dovod === 'rucne') throw new Error('ručne archivovaná, neobnovujem');
  if (existuje && existuje.length > 0) {
    const { error } = await supabase.from('zlavy')
      .update({ je_aktivna: true, archiv_dovod: null, platna_do: zlavaRow.platna_do, nova_cena: zlavaRow.nova_cena,
                povodna_cena: zlavaRow.povodna_cena, zlavnene_percento: zlavaRow.zlavnene_percento,
                kategoria: zlavaRow.kategoria, podkategoria: zlavaRow.podkategoria,
                ...(sp.eshop === 'Notino' ? { akcia_typ: sp.akcia_typ || null } : {}) })
      .eq('odkaz_url', sp.odkaz_url);
    if (error) throw error;
  } else {
    const { error } = await supabase.from('zlavy').insert(zlavaRow);
    if (error) throw error;
  }

  // zverejnený produkt nemá štítky ani návrh na potvrdenie
  const { error: errStatus } = await updateSoStitkami(supabase,
    { potrebuje_kategoriu: false, ...patchStaging, stitky: [], status: 'published', published_at: new Date().toISOString() }, sp.id);
  if (errStatus) throw errStatus;
}

// ── CLI ──────────────────────────────────────────────────────────────────────

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const i = a.indexOf('--eshop');
  const m = a.indexOf('--max');
  publikujAuto({
    eshop: i >= 0 ? a[i + 1] : null,
    dryRun: a.includes('--dry-run'),
    ...(m >= 0 ? { max: Number(a[m + 1]) } : {}),
  }).catch(e => { console.error(e); process.exit(1); });
}
