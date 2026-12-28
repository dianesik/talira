// ROZHODCA — posledný krok po behu: v Nových ani v „Čaká na publikovanie“ nesmie nič ostať na ručnú prácu.
//   - dočasný dôvod (zľava pod 40 %, podozrivo veľká, skončila, chýba cena) → záznam sa zo Skenera zmaže,
//     pri ďalšej platnej akcii ho scraper nájde znova,
//   - trvalý dôvod (nechcený sortiment, vylúčená značka, AI: nepredávame) → zamietnuté,
//   - ostatné AI zaradí v dvoch kolách; zverejní sa, len keď sa obe zhodnú,
//   - nezhoda alebo žiadna vhodná podkategória → skúsi sa pri ďalšom behu, po 3 behoch otázka v Nových (neiste.js).
//
//   node src/rozhodni.js [--eshop Alza] [--dry-run]
import 'dotenv/config';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { dovodNepublikovania, publikujJeden } from './publikuj-auto.js';
import { updateSoStitkami } from './review-auto.js';
import { nazovPokazeny } from './kontrola-kvality.js';
import { povolenaTaxonomia, overNavrh, poznamkyPreAi } from './kategorizuj-staging.js';
import { nacitajVsetkyVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';
import { HLAVNE } from './taxonomia.js';
import { nacitajNeiste, ulozNeiste, zmazNeiste, zaradenie, MAX_POKUSOV, STITOK_NEISTE, STITOK_OTAZKA } from './neiste.js';

const DAVKA = 30;
const DOCASNE = new Set(['chyba_nazov_alebo_url', 'chyba_cena', 'zlava_pod_minimum', 'zlava_nad_maximum', 'platnost_skoncila', 'parfum_drahy']);
const velke = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const nazovHlavnej = k => (HLAVNE.find(h => h[0] === k) || [k, k])[1];

export async function rozhodniGemini(riadky, taxonomia) {
  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const prompt = [
    'Si posledný kontrolór slovenského obchodu so zľavami. Čo zaradíš, to sa hneď zverejní.',
    '"predavat": false len pre: potreby a krmivo pre zvieratá, erotické pomôcky, CBD, zbrane, nože na boj, obranné a paprikové spreje, koberce a poťahy do auta. Detské autosedačky sa PREDÁVAJÚ. Inak true.',
    'Vyber kategóriu a podkategóriu VÝHRADNE zo zoznamu. Ak žiadna podkategória nesedí alebo si nie si istý, daj podkategoria null, NEHÁDAJ.',
    '"nazov": len ak je názov neúplný (chýba druh tovaru), doplň ho podľa adresy a popisu a zachovaj „Značka - …“; inak null.',
    JSON.stringify(Object.fromEntries(Object.entries(taxonomia).map(([k, v]) => [k, [...v]]))),
    ...poznamkyPreAi(),
    'Odpovedz IBA JSON poľom [{"i":0,"predavat":true,"kategoria":"…","podkategoria":"…","nazov":null}].',
    JSON.stringify(riadky.map((r, i) => ({
      i, produkt: r.produkt, adresa: String(r.odkaz_url || '').split(/[?#]/)[0].replace(/\/+$/, '').split('/').pop(),
      ...(r.popis ? { popis: String(r.popis).slice(0, 160) } : {}), doterajsia: [r.kategoria, r.podkategoria].filter(Boolean).join(' / '),
    }))),
  ].join('\n');
  let posledna;
  for (const model of [process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'].filter(Boolean)) {
    for (let pokus = 0; pokus < 2; pokus++) {
      try {
        const m = genAI.getGenerativeModel({ model, generationConfig: { responseMimeType: 'application/json', temperature: 0 } });
        return JSON.parse((await m.generateContent(prompt, { timeout: 90000 })).response.text());
      } catch (e) { posledna = e; await new Promise(r => setTimeout(r, 4000)); }
    }
  }
  throw posledna;
}

export async function rozhodniZvysok({ supabase, eshop = null, dryRun = false, ai = rozhodniGemini, log = console.log } = {}) {
  const v = { zverejnene: 0, zamietnute: 0, zmazane: 0, ostava: 0 };
  if (process.env.AUTO_PUBLISH !== '1' && !dryRun) return v;
  if (ai === rozhodniGemini && !process.env.GEMINI_API_KEY) return v;

  const riadky = [];
  for (let od = 0; ; od += 1000) {
    let q = supabase.from('scraper_produkty').select('*').in('status', ['new', 'approved']).order('id').range(od, od + 999);
    if (eshop) q = q.eq('eshop', eshop);
    const { data, error } = await q;
    if (error) throw error;
    riadky.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  if (!riadky.length) return v;

  const zamietni = async (r, dovod) => {
    v.zamietnute++;
    log(`  ✗ zamietnuté: ${r.produkt} (${dovod})`);
    if (!dryRun) await updateSoStitkami(supabase, { status: 'rejected', stitky: [dovod] }, r.id);
  };

  const blocklist = await nacitajVsetkyVyluceneZnacky({ supabase, log });
  const neiste = await nacitajNeiste(supabase, log);
  const zverejni = async (r, patch) => {
    log(`  ✓ zverejnené: ${patch.produkt || r.produkt} → ${patch.kategoria} › ${patch.podkategoria}`);
    if (!dryRun) {
      try { await publikujJeden(supabase, { ...r, ...patch }, patch); }
      catch (e) {
        if (/ručne archivovaná/.test(e.message)) { await zamietni(r, 'ručne archivované'); return; }
        log(`    WARN: ${e.message}`); v.ostava++; return;
      }
      const stav = neiste.get(String(r.id));
      if (stav && !stav.otazka) await zmazNeiste(supabase, r.id);   // odpovede na otázky ostávajú ako príklady pre AI
    }
    v.zverejnene++;
  };
  const odloz = async (r, dovod) => {
    v.ostava++;
    const n = (neiste.get(String(r.id))?.n || 0) + 1;
    const otazka = n >= MAX_POKUSOV;
    log(`  ? ${otazka ? 'otázka pre Dianu' : `neisté, pokus ${n} z ${MAX_POKUSOV}`}: ${r.produkt} (${dovod})`);
    if (dryRun) return;
    const chyba = await ulozNeiste(supabase, r.id, { n, otazka, povodne: zaradenie(r) });
    if (chyba) log(`    WARN počítadlo neistých: ${chyba.message}`);
    await updateSoStitkami(supabase, otazka ? { status: 'new', stitky: [STITOK_OTAZKA] } : { stitky: [STITOK_NEISTE] }, r.id);
  };

  const naAi = [];
  for (const r of riadky) {
    if (jeVylucenaZnacka({ produkt: r.produkt }, blocklist.get(r.eshop) || [])) { await zamietni(r, 'vylúčená značka'); continue; }
    // kategóriu doplní AI, preto sa tu zatiaľ neposudzuje
    const dovod = dovodNepublikovania({ ...r, kategoria: r.kategoria || '?' });
    if (dovod === 'nechceny_sortiment') { await zamietni(r, 'nechcený sortiment'); continue; }
    if (DOCASNE.has(dovod)) {
      v.zmazane++;
      log(`  – odstránené zo Skenera: ${r.produkt} (${dovod})`);
      if (!dryRun) await supabase.from('scraper_produkty').delete().eq('id', r.id);
      continue;
    }
    const stav = neiste.get(String(r.id));
    if (stav?.otazka) {
      // odpoveď = Diana zmenila kategóriu; bez nej produkt čaká
      if (r.kategoria && r.podkategoria && zaradenie(r) !== stav.povodne) await zverejni(r, { kategoria: r.kategoria, podkategoria: r.podkategoria });
      else v.ostava++;
      continue;
    }
    naAi.push(r);
  }

  const { data: pravidla } = await supabase.from('podkategorie_pravidla').select('kategoria, podkategoria');
  const taxonomia = povolenaTaxonomia(pravidla);
  for (let i = 0; i < naAi.length; i += DAVKA) {
    const davka = naAi.slice(i, i + DAVKA);
    let odpoved, druha;
    try {
      odpoved = await ai(davka, taxonomia);
      druha = await ai([...davka].reverse(), taxonomia);   // druhé kolo v opačnom poradí
    }
    catch (e) { log(`  WARN rozhodca: AI neodpovedala (${String(e.message).slice(0, 100)}), skúsi sa pri ďalšom behu`); v.ostava += davka.length; continue; }
    for (const [j, r] of davka.entries()) {
      const o = (odpoved || []).find(x => x.i === j);
      const o2 = (druha || []).find(x => x.i === davka.length - 1 - j);
      if (o?.predavat === false && o2?.predavat === false) { await zamietni(r, 'nechcený sortiment'); continue; }
      const n = overNavrh(o, taxonomia), n2 = overNavrh(o2, taxonomia);
      if (o?.predavat === false || o2?.predavat === false) { await odloz(r, 'nejasné, či sa predáva'); continue; }
      if (!n?.podkategoria) { await odloz(r, 'žiadna vhodná podkategória'); continue; }
      if (n.kategoria !== n2?.kategoria || n.podkategoria !== n2?.podkategoria) { await odloz(r, 'dve kolá AI sa nezhodli'); continue; }
      const patch = { kategoria: nazovHlavnej(n.kategoria), podkategoria: velke(n.podkategoria) };
      if (nazovPokazeny(r.produkt) && o.nazov && !nazovPokazeny(o.nazov)) patch.produkt = o.nazov;
      await zverejni(r, patch);
    }
  }
  log(`ROZHODCA${eshop ? ` (${eshop})` : ''}${dryRun ? ' [DRY-RUN]' : ''}: zverejnených ${v.zverejnene}, zamietnutých ${v.zamietnute}, odstránených ${v.zmazane}, ostáva ${v.ostava}`);
  return v;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const i = a.indexOf('--eshop');
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  rozhodniZvysok({ supabase, eshop: i >= 0 ? a[i + 1] : null, dryRun: a.includes('--dry-run') })
    .catch(e => { console.error(e); process.exit(1); });
}
