// Kontrola kvality záznamov v skeneri po každom scrapovaní (všetky e-shopy).
//
//   node src/kontrola-kvality.js [--eshop Alza]           len výpis (nič nemení)
//   node src/kontrola-kvality.js [--eshop Alza] --zapis   opraví jasné chyby
//
// Jasné chyby opraví sama (zvyšky v názve, platnosť dlhšia než akcia, doplnenie prázdnej
// kategórie). Sporné veci NEzamieta ani nemaže: záznam ostane v skeneri ako „Nové“ a zapíše
// sa do správy (logs/kontrola-*.txt, pri novom behu aj e-mailom).

import 'dotenv/config';
import { updateSoStitkami } from './review-auto.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { klasifikujGemini, overNavrh, povolenaTaxonomia } from './kategorizuj-staging.js';
import { HLAVNE } from './taxonomia.js';
import { maOtazku } from './neiste.js';
import { posliEmail } from './notify.js';

const MIN_ZLAVA = 40;
const MAX_AI = 300;
const LOGY = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'logs');
const male = s => String(s || '').trim().toLowerCase();
const velke = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// ── Čisté pravidlá (testované) ───────────────────────────────────────────────

/** Odstráni zvyšky po zlúčení: "(Ag 925/1000, )", koncové "–", ",", "pre". */
export function opravNazov(nazov) {
  return String(nazov ?? '')
    .replace(/\(\s*[,;]\s*/g, '(').replace(/\s*[,;]\s*\)/g, ')').replace(/\s*\(\s*\)/g, '')
    .replace(/(?:\s+[–\-/+]|\s*[,;–:])\s*$/, '')
    .replace(/\s+(pre|na)\s*$/i, '')
    .replace(/\s{2,}/g, ' ').trim();
}

const DRUHY = /(^|\s)(lak|rúž|lesk|gél|farba|fén|žehlička|kulma|sérum|krém|šampón|kondicionér|maska|púder|lícenka|tiene|ceruzka|riasenka|make-up|olej|sprej)(?=$|\s)/gi;
/** Varianty, ktoré pomenúvajú rôzne druhy tovaru → nie sú to varianty jedného produktu. */
export function rozneDruhy(varianty) {
  const druhy = new Set((varianty || []).flatMap(v => (String(v.nazov || '').toLowerCase().match(DRUHY) || []).map(s => s.trim())));
  return druhy.size > 1;
}

/** Názov, v ktorom po zlúčení chýba podstatná časť — nedá sa opraviť len orezaním. */
export function nazovPokazeny(nazov) {
  const n = String(nazov || '').trim();
  return n.length < 4
    || /\s-\s+(na|pre|s|so|do)\s+\S+$/i.test(n)  // "Wad - na vlasy"
    || /[–-]\s+[–-]/.test(n)                 // "DC – – figúrka"
    || /\s[–-]\s*\(/.test(n)                 // "Michael Kors - (Ag 925/1000)"
    || /:\s*[–-]\s/.test(n)                  // "Creator DLC: - PC Digital"
    || /\(\s*[^()]*$/.test(n);               // neuzavretá zátvorka
}

const VELKOST = /^\s*(\d+([.,]\d+)?\s*(ml|l|g|kg|ks|cm|mm|m|"|”)|XXS|XS|S|M|L|XL|XXL|\d{2}([.,]5)?)\s*$/i;

/** Varianty, ktoré nie sú veľkosti, a ich ceny sa líšia o viac než 25 % → asi rôzne produkty. */
export function podozriveVarianty(varianty) {
  const v = Array.isArray(varianty) ? varianty : [];
  if (v.length < 2 || v.every(x => VELKOST.test(x.nazov || x.velikost || ''))) return false;
  const ceny = v.map(x => Number(x.nova)).filter(c => c > 0);
  return ceny.length > 1 && Math.max(...ceny) > Math.min(...ceny) * 1.25;
}

const NECHCENE = [
  [/spot-?on|antiparazit|dogsafe|\bpre (psov|psy|mačky|mačku)\b|\bkrmivo\b|\bobojok\b/i, 'produkt pre zvieratá'],
  [/\bCBD\b/, 'CBD produkt'],
  [/lovecký nôž|\bTW1000\b|obranný sprej|paprikový sprej|\bmacemaker\b|taktický nôž|\bmačeta\b/i, 'nôž / zbraň'],
  [/textilné koberce|autokoberce|gumové koberce/i, 'doplnok do auta'],
  [/vibrátor|masturbátor|(^|\s)dildo|erotick|análn[ye]/i, 'erotický sortiment'],
];
export const nechcene = nazov => NECHCENE.find(([re]) => re.test(String(nazov || '')))?.[1] || null;

/** Akcia e-shopu, ku ktorej patrí kupón záznamu (kvôli koncu platnosti). */
export function akciaPre(r, akcie = []) {
  const kod = male(r.kupon_kod);
  const moje = akcie.filter(a => a.eshop === r.eshop && a.je_aktivna !== false && a.platna_do);
  return moje.find(a => a.id === r.eshop_akcia_id)
    || (kod && moje.find(a => male(`${a.zlava_text} ${a.nazov_akcie}`).includes(kod)))
    || (/^alzadni/.test(kod) && moje.find(a => /alza\s*dni/i.test(a.nazov_akcie)))
    || null;
}

/** @returns {{ opravy: object, problemy: string[] }} */
export function skontrolujZaznam(r, { akcie = [] } = {}) {
  const opravy = {};
  const problemy = [];

  const nazov = opravNazov(r.produkt);
  if (nazov && nazov !== r.produkt && !nazovPokazeny(nazov)) opravy.produkt = nazov;
  if (nazovPokazeny(nazov)) problemy.push('pokazený alebo neúplný názov');

  const akcia = akciaPre(r, akcie);
  if (akcia && (!r.platna_do || r.platna_do > akcia.platna_do)) {
    opravy.platna_do = akcia.platna_do;
    if (!r.eshop_akcia_id && akcia.id != null) opravy.eshop_akcia_id = akcia.id;
  }

  const cena = Number(r.kupon_kod && r.cena_po_kupone != null ? r.cena_po_kupone : r.nova_cena);
  const povodna = Number(r.povodna_cena);
  if (!(cena > 0) || !(povodna > 0)) problemy.push('chýba cena');
  else if (cena >= povodna || Math.round((1 - cena / povodna) * 100) < MIN_ZLAVA) problemy.push(`zľava pod ${MIN_ZLAVA} % (${cena} z ${povodna} €)`);

  if (!r.obrazok_url) problemy.push('chýba obrázok');
  const n = nechcene(r.produkt);
  if (n) problemy.push(`nechcený sortiment: ${n}`);
  if (podozriveVarianty(r.varianty)) problemy.push('varianty s veľmi rozdielnymi cenami (asi rôzne produkty)');
  if (!r.kategoria) problemy.push('chýba kategória');

  return { opravy, problemy };
}

/** id -> true pre druhý a ďalší záznam s rovnakým e-shopom, názvom a cenou. */
export function duplikaty(riadky) {
  const videne = new Set(), dup = new Set();
  for (const r of [...riadky].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
    const k = `${r.eshop}|${male(r.produkt)}|${r.cena_po_kupone ?? r.nova_cena}`;
    if (videne.has(k)) dup.add(r.id); else videne.add(k);
  }
  return dup;
}

// ── AI: druhá kontrola kategórie (text, pri nezaradených aj obrázok) ─────────

async function klasifikujObrazok(r, taxonomia) {
  const res = await fetch(r.obrazok_url, { signal: AbortSignal.timeout(20000) });
  const typ = res.headers.get('content-type') || '';
  if (!res.ok || !/^image\/(jpeg|png|webp)/.test(typ)) return null;
  const data = Buffer.from(await res.arrayBuffer()).toString('base64');
  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const zoznam = Object.fromEntries(Object.entries(taxonomia).map(([k, v]) => [k, [...v]]));
  const vstup = [
    { inlineData: { data, mimeType: typ.split(';')[0] } },
    `Čo je na obrázku produktu „${r.produkt}“? Zaraď ho VÝHRADNE do jednej z týchto kategórií a podkategórií: ${JSON.stringify(zoznam)}. `
      + 'Ak si nie si istý, daj null. Odpovedz iba JSON: {"kategoria":"…","podkategoria":"…"}',
  ];
  let posledna;
  // bezplatný limit je na model — po vyčerpaní jedného sa skúsi ďalší
  for (const nazov of [process.env.GEMINI_MODEL, 'gemini-3.1-flash-lite', 'gemini-flash-latest'].filter(Boolean)) {
    try {
      const model = genAI.getGenerativeModel({ model: nazov, generationConfig: { responseMimeType: 'application/json', temperature: 0 } });
      return overNavrh(JSON.parse((await model.generateContent(vstup)).response.text()), taxonomia);
    } catch (e) { posledna = e; }
  }
  throw posledna;
}

async function kontrolaKategorii({ supabase, riadky, klasifikuj, obrazok, log }) {
  const { data: pravidla } = await supabase.from('podkategorie_pravidla').select('kategoria, podkategoria, keywords, poradie').order('poradie');
  const taxonomia = povolenaTaxonomia(pravidla || []);
  const nazovHlavnej = k => (HLAVNE.find(h => h[0] === k) || [k, k])[1];
  const vysledok = new Map();                       // id -> { opravy, problem }
  for (let i = 0; i < riadky.length; i += 30) {
    const davka = riadky.slice(i, i + 30);
    let odpoved = [];
    try { odpoved = await klasifikuj(davka, taxonomia); }
    catch (e) { log(`  WARN AI kontrola kategórií: ${String(e.message).slice(0, 120)}`); continue; }
    for (const [j, r] of davka.entries()) {
      let n = overNavrh((odpoved || []).find(o => o.i === j), taxonomia);
      const cudzia = !taxonomia[male(r.kategoria)];          // napr. „Drogéria“ prevzatá z e-shopu
      const prazdne = cudzia || !taxonomia[male(r.kategoria)].has(male(r.podkategoria));
      if (prazdne && !n?.podkategoria && r.obrazok_url) {
        try { n = (await obrazok(r, taxonomia)) || n; } catch (e) { log(`  WARN obrázok ${r.produkt}: ${String(e.message).slice(0, 80)}`); }
      }
      if (!n) continue;
      if (prazdne && (n.podkategoria || !r.kategoria) && (cudzia || male(r.kategoria) === n.kategoria)) {
        vysledok.set(r.id, { opravy: {
          kategoria: nazovHlavnej(n.kategoria),
          podkategoria: n.podkategoria ? velke(n.podkategoria) : null,
          potrebuje_kategoriu: false,               // nič nečaká na potvrdenie; pred zverejnením skontroluje AI ešte raz
        } });
      } else if (r.kategoria && male(r.kategoria) !== n.kategoria) {
        vysledok.set(r.id, { problem: `kategória „${r.kategoria}“, AI navrhuje „${nazovHlavnej(n.kategoria)}${n.podkategoria ? ' › ' + n.podkategoria : ''}“` });
      }
    }
  }
  return vysledok;
}

// ── Beh ──────────────────────────────────────────────────────────────────────

async function nacitaj(supabase, eshop, status, od) {
  const out = [];
  for (let i = 0; ; i += 1000) {
    let q = supabase.from('scraper_produkty').select('*').eq('status', status).order('id').range(i, i + 999);
    if (eshop) q = q.eq('eshop', eshop);
    if (od) q = q.gte('created_at', od);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

/**
 * @param {string} od  ISO čas začiatku behu scrapera; záznamy založené od neho sú „nové z tohto behu“
 *                     (tie sa pri probléme vrátia zo „schválené“ na „nové“ a idú do e-mailu).
 */
export async function kontrolaKvality({
  supabase, eshop = null, od = null, dryRun = false, pouzitAi = true,
  klasifikuj = klasifikujGemini, obrazok = klasifikujObrazok, posli = posliEmail, log = console.log, zapisSpravu = true,
} = {}) {
  const nove = (await nacitaj(supabase, eshop, 'new')).filter(r => !maOtazku(r));   // s otázkou čaká na Dianu
  const schvalene = await nacitaj(supabase, eshop, 'approved', od);
  const riadky = [...nove, ...schvalene];
  const jeZBehu = r => !od || String(r.created_at) >= od;

  const { data: akcie } = await supabase.from('eshop_akcie').select('id, eshop, nazov_akcie, zlava_text, platna_do, je_aktivna');
  const dup = duplikaty(riadky);
  // šetrenie bezplatného limitu AI: najprv nezaradené, spolu najviac MAX_AI záznamov za beh
  const aiRiadky = riadky.filter(jeZBehu)
    .sort((a, b) => Number(!!(a.kategoria && a.podkategoria)) - Number(!!(b.kategoria && b.podkategoria)))
    .slice(0, MAX_AI);
  const ai = pouzitAi && (process.env.GEMINI_API_KEY || klasifikuj !== klasifikujGemini) && aiRiadky.length
    ? await kontrolaKategorii({ supabase, riadky: aiRiadky, klasifikuj, obrazok, log }) : new Map();

  let opravene = 0, vratene = 0;
  const sporne = [], tipy = [];
  for (const r of riadky) {
    const { opravy, problemy } = skontrolujZaznam(r, { akcie: akcie || [] });
    if (ai.get(r.id)?.opravy) {
      Object.assign(opravy, ai.get(r.id).opravy);
      const i = problemy.indexOf('chýba kategória');
      if (i >= 0) problemy.splice(i, 1);
    }
    // iný názor AI na kategóriu je len tip (AI sa tiež mýli) — záznam kvôli nemu nikam nevraciame
    if (ai.get(r.id)?.problem && jeZBehu(r)) tipy.push({ r, tip: ai.get(r.id).problem });
    if (dup.has(r.id)) problemy.push('duplicitný záznam (rovnaký názov a cena)');

    if (problemy.length && jeZBehu(r)) {
      sporne.push({ r, problemy });
      if (r.status === 'approved') { opravy.status = 'new'; vratene++; }
      // štítky na karte v Skeneri: krátky dôvod bez čísel v zátvorke
      const nove = problemy.map(p => p.replace(/\s*\(.*$/, '').replace(/:.*$/, '').trim());
      const stitky = [...new Set([...(r.status === 'approved' ? [] : (r.stitky || [])), ...nove])];
      if (stitky.join('|') !== (r.stitky || []).join('|')) opravy.stitky = stitky;
    }
    if (!Object.keys(opravy).length) continue;
    opravene++;
    if (dryRun) continue;
    const { error } = await updateSoStitkami(supabase, opravy, r.id);
    if (error) log(`  WARN kontrola ${r.id}: ${error.message}`);
  }

  log(`KONTROLA KVALITY${eshop ? ` (${eshop})` : ''}${dryRun ? ' [DRY-RUN]' : ''}: skontrolovaných ${riadky.length}, `
    + `upravených ${opravene}, na pozretie ${sporne.length}, vrátených medzi nové ${vratene}, tipov na kategóriu ${tipy.length}`);

  if ((sporne.length || tipy.length) && zapisSpravu) {
    const text = [
      `Kontrola kvality ${new Date().toLocaleString('sk-SK')}${eshop ? `, ${eshop}` : ''}`,
      `Na pozretie: ${sporne.length} (ostávajú v skeneri, nič sa nezamietlo)`, '',
      ...sporne.map(s => `- [${s.r.eshop}] ${s.r.produkt}\n    ${s.problemy.join('; ')}\n    ${s.r.odkaz_url || s.r.alza_url || ''}`),
      ...(tipy.length ? ['', `Tipy na kategóriu od AI (${tipy.length}) — môže sa mýliť:`,
        ...tipy.map(t => `- [${t.r.eshop}] ${t.r.produkt}: ${t.tip}`)] : []),
    ].join('\n');
    mkdirSync(LOGY, { recursive: true });
    const cesta = join(LOGY, `kontrola-${male(eshop || 'vsetko').replace(/\W+/g, '-')}-${Date.now()}.txt`);
    writeFileSync(cesta, text);
    log(`  správa: ${cesta}`);
    if (!dryRun && od && sporne.length) {
      const v = await posli({ predmet: `[Talira] ${eshop || 'Skener'}: ${sporne.length} položiek na pozretie`, text: text.slice(0, 40000) });
      log(`  e-mail: ${v.dovod}`);
    }
  }
  return { skontrolovane: riadky.length, opravene, sporne, vratene };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const i = a.indexOf('--eshop');
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  kontrolaKvality({ supabase, eshop: i >= 0 ? a[i + 1] : null, dryRun: !a.includes('--zapis'), pouzitAi: !a.includes('--bez-ai') })
    .catch(e => { console.error(e); process.exit(1); });
}
