// Zlúči v čakárni (scraper_produkty, status = 'new') produkty, ktoré sú v podstate ten istý produkt
// (iná vôňa / odtieň / veľkosť), do JEDNÉHO záznamu s poľom `varianty`.
//
// Spúšťa sa AUTOMATICKY po skončení každého scrapera, ktorý ukladá cez createStore() (store.js) —
// teda aj každého budúceho. Nový scraper nemusí nič robiť. Ručne netreba, ale ide to:   npm run zluc            (všetky e-shopy)
//                npm run zluc:dry        (len vypíše, čo by zlúčil)
//                node src/zluc-staging.js --eshop Notino
//
// Pravidlá spájania sú v odtiene.js (zlucPodlaNazvu). Záznamy, ktoré už varianty majú
// (odtiene z Notina / Vivantisu), sa nemenia. Zamietnuté sa nedotýkame. Výnimka: Teta – nová karta
// s rovnakým názvom a cenou sa pripojí k už zverejnenej (pripojKZverejnenym).

import 'dotenv/config';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { zlucPodlaNazvu, zostavVarianty, percentoZlavy, cistyNazovProduktu } from './odtiene.js';
import { nazovPokazeny, opravNazov, podozriveVarianty, rozneDruhy } from './kontrola-kvality.js';

const urlRiadku = r => r.odkaz_url || r.alza_url || r.notino_url || null;
const maVarianty = r => Array.isArray(r.varianty) && r.varianty.length > 0;

async function nacitajNove(supabase, eshop) {
  const DAVKA = 1000;
  let vsetky = [];
  for (let od = 0; ; od += DAVKA) {
    let q = supabase.from('scraper_produkty').select('*').eq('status', 'new')
      .order('id', { ascending: true }).range(od, od + DAVKA - 1);
    if (eshop) q = q.eq('eshop', eshop);
    const { data, error } = await q;
    if (error) throw error;
    vsetky = vsetky.concat(data || []);
    if (!data || data.length < DAVKA) break;
  }
  return vsetky;
}

// URL variantov produktov, ktoré už sú schválené / publikované (zlúčené v minulom behu).
// Scraper ich pri ďalšom behu vloží znova ako samostatné nové riadky → treba ich zahodiť, inak vznikne duplicita.
async function nacitajUrlSchvalenychVariantov(supabase, eshop) {
  const urls = new Set();
  try {
    for (let od = 0; ; od += 1000) {
      let q = supabase.from('scraper_produkty').select('varianty')
        .in('status', ['approved', 'published']).not('varianty', 'is', null)
        .order('id', { ascending: true }).range(od, od + 999);
      if (eshop) q = q.eq('eshop', eshop);
      const { data, error } = await q;
      if (error) break;   // dedupe je len bonus — pri chybe pokračuj bez neho
      for (const r of data || []) for (const v of r.varianty || []) if (v?.url) urls.add(v.url);
      if (!data || data.length < 1000) break;
    }
  } catch { /* bez dedupe */ }
  return urls;
}

// Teta: každá príchuť je samostatný produkt a karta sa skladá z nich. Keď scraper prinesie kartu s iným
// prvým variantom, patrí do už zverejnenej karty (rovnaký názov aj ceny), nie ako druhá karta vedľa nej.
export const PRIPAJAT_K_ZVEREJNENYM = ['Teta Drogéria'];
const klucKarty = r => [r.eshop, cistyNazovProduktu(r.produkt).toLowerCase().replace(/\s[-–]\s/g, ' ').replace(/\s+/g, ' ').trim(), Number(r.nova_cena), Number(r.povodna_cena)].join('|');

/** Čistá funkcia: [{ host, varianty, noveIds }] – nové karty, ktoré patria do už zverejnenej. */
export function pripojKZverejnenym(nove, zverejnene) {
  const hostia = new Map();
  for (const h of zverejnene) {
    if (!PRIPAJAT_K_ZVEREJNENYM.includes(h.eshop) || !maVarianty(h)) continue;
    const k = klucKarty(h);
    if (!hostia.has(k) || hostia.get(k).varianty.length < h.varianty.length) hostia.set(k, h);
  }
  const vysl = new Map();
  for (const r of nove) {
    if (!maVarianty(r)) continue;
    // karta, ktorej všetky varianty už niektorá zverejnená má, je duplicita aj pri inom názve
    const h = hostia.get(klucKarty(r)) || zverejnene.find(x => x.eshop === r.eshop && PRIPAJAT_K_ZVEREJNENYM.includes(x.eshop) && maVarianty(x)
      && r.varianty.every(v => v.url && x.varianty.some(y => y.url === v.url)));
    if (!h) continue;
    const z = vysl.get(h.id) || { host: h, varianty: [...h.varianty], noveIds: [] };
    for (const v of r.varianty) if (!z.varianty.some(x => x.url === v.url)) z.varianty.push(v);
    z.noveIds.push(r.id);
    vysl.set(h.id, z);
  }
  return [...vysl.values()];
}

async function pripoj(supabase, riadky, { dryRun, log }) {
  const pripojene = new Set();
  for (const eshop of PRIPAJAT_K_ZVEREJNENYM) {
    const nove = riadky.filter(r => r.eshop === eshop && maVarianty(r));
    if (!nove.length) continue;
    const zverejnene = [];
    for (let od = 0; ; od += 1000) {
      const { data, error } = await supabase.from('scraper_produkty').select('*').eq('eshop', eshop)
        .in('status', ['approved', 'published']).order('id', { ascending: true }).range(od, od + 999);
      if (error) { log(`  WARN pripájanie variantov: ${error.message}`); break; }
      zverejnene.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    for (const { host, varianty, noveIds } of pripojKZverejnenym(nove, zverejnene)) {
      log(`  [${eshop}] ${host.produkt}: nové varianty pripojené k zverejnenej karte (${varianty.map(v => v.nazov).join(', ')})`);
      if (!dryRun) {
        const { error } = await supabase.from('scraper_produkty').update({ varianty }).eq('id', host.id);
        if (error) { log(`  WARN pripojenie ${host.id}: ${error.message}`); continue; }
        const { error: e2 } = await supabase.from('zlavy').update({ varianty }).eq('eshop', eshop).eq('odkaz_url', host.odkaz_url || host.alza_url);
        if (e2) log(`  WARN web varianty: ${e2.message}`);
      }
      noveIds.forEach(id => pripojene.add(id));
    }
  }
  return pripojene;
}

/**
 * Posúdi AI, či sú zlučované záznamy naozaj varianty jedného výrobku.
 * @param skupiny [{ nazov, varianty: [názvy] }] @returns [true|false] v rovnakom poradí
 */
export async function overZlucenieAi(skupiny) {
  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const prompt = [
    'Pre každú skupinu rozhodni, či sú položky varianty TOHO ISTÉHO výrobku: líšia sa len odtieňom, farbou, veľkosťou, objemom, vôňou alebo príchuťou.',
    'Ak sú to rôzne výrobky tej istej značky (iný druh tovaru, iné zloženie či účel, napr. „vrecia na odpadky“ a „vrecká so zipsom“, „izotonický nápoj“ a „L-carnitine“), odpovedz false.',
    'Odpovedz IBA JSON poľom [{"i":0,"rovnaky":true}].',
    JSON.stringify(skupiny.map((s, i) => ({ i, ...s }))),
  ].join('\n');
  let posledna;
  for (const nazov of [process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-3.1-flash-lite', 'gemini-3.5-flash'].filter(Boolean)) {
    try {
      const model = genAI.getGenerativeModel({ model: nazov, generationConfig: { responseMimeType: 'application/json', temperature: 0 } });
      const data = JSON.parse((await model.generateContent(prompt)).response.text());
      return skupiny.map((_, i) => data.find(o => o.i === i)?.rovnaky === true);
    } catch (e) { posledna = e; }
  }
  throw posledna;
}

// Alza: kusy s kódom a kusy s 1+1 (cena len pri kúpe dvoch) nepatria na jednu kartu.
const jeBonusAlza = r => r.eshop === 'Alza' && r.akcia_typ === 'bonus';
export const podlaPodmienky = zoznam => [zoznam.filter(r => !jeBonusAlza(r)), zoznam.filter(jeBonusAlza)].filter(z => z.length);

export async function zlucStaging({ supabase, eshop = null, dryRun = false, log = console.log, over = null } = {}) {
  if (!supabase) {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      log('  zlučovanie variantov preskočené (chýba SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)');
      return { zlucenych: 0, odstranenych: 0 };
    }
    supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  }

  let riadky = await nacitajNove(supabase, eshop);
  const pripojene = await pripoj(supabase, riadky, { dryRun, log });
  riadky = riadky.filter(r => !pripojene.has(r.id));
  const hostitelia = riadky.filter(maVarianty);
  const kandidati = riadky.filter(r => !maVarianty(r));
  const naZmazanie = new Set(pripojene);
  let zlucenych = 0;

  // Riadky, ktoré scraper znova vložil, hoci ich URL už je medzi variantmi zlúčeného produktu → preč
  const znameUrl = new Set(hostitelia.flatMap(h => h.varianty.map(v => v.url).filter(Boolean)));
  // … a aj ak sú variantom už schváleného / publikovaného produktu (kandidát by inak vytvoril duplicitu)
  const schvaleneUrl = await nacitajUrlSchvalenychVariantov(supabase, eshop);
  const nezname = [];
  for (const r of kandidati) {
    const u = urlRiadku(r);
    if (znameUrl.has(u) || schvaleneUrl.has(u)) naZmazanie.add(r.id); else nezname.push(r);
  }

  const podlaEshopu = new Map();
  for (const r of nezname) {
    const k = r.eshop || '';
    if (!podlaEshopu.has(k)) podlaEshopu.set(k, []);
    podlaEshopu.get(k).push(r);
  }

  const aktualizacie = [];   // { id, patch }
  for (const [e, zoznam] of podlaEshopu) {
    let zluceneZaznamy = podlaPodmienky(zoznam).flatMap(z => zlucPodlaNazvu(z)).filter(p => p._clenovia);
    if (over && zluceneZaznamy.length) {
      const verdikty = [];
      for (let i = 0; i < zluceneZaznamy.length; i += 40) {
        const cast = zluceneZaznamy.slice(i, i + 40);
        const skupiny = cast.map(m => ({ nazov: m.produkt, varianty: m._clenovia.map(c => c.produkt) }));
        // bez odpovede AI radšej nezlučuj — skúsi sa pri ďalšom behu
        try { verdikty.push(...await over(skupiny)); }
        catch (err) { log(`  WARN AI kontrola zlučovania: ${String(err.message).slice(0, 100)}`); verdikty.push(...cast.map(() => false)); }
      }
      zluceneZaznamy = zluceneZaznamy.filter((m, i) => {
        if (!verdikty[i]) log(`  [${e}] nezlučujem (AI: rôzne produkty): ${m._clenovia.map(c => c.produkt).join(' | ').slice(0, 160)}`);
        return verdikty[i];
      });
    }
    for (const m of zluceneZaznamy) {
      const clenovia = m._clenovia;
      // rôzne produkty sa nezlučujú: useknutý názov alebo veľmi rozdielne ceny (mimo veľkostí)
      if (nazovPokazeny(m.produkt) || podozriveVarianty(m.varianty) || rozneDruhy(m.varianty)) {
        log(`  [${e}] nezlučujem (asi rôzne produkty): ${clenovia.map(c => c.produkt).join(' | ').slice(0, 160)}`);
        continue;
      }
      m.produkt = opravNazov(m.produkt);
      // už existuje zlúčený produkt s rovnakým názvom? → varianty sa pripoja k nemu
      const existujuci = hostitelia.find(h => h.eshop === e && jeBonusAlza(h) === jeBonusAlza(clenovia[0]) && cistyNazovProduktu(h.produkt).toLowerCase() === m.produkt.toLowerCase());
      let cielId = m.id;
      let varianty = m.varianty;
      let cena = { nova: m.nova_cena, stara: m.povodna_cena, perc: m.zlavnene_percento, kupon: m };
      if (existujuci) {
        cielId = existujuci.id;
        const uz = new Set(existujuci.varianty.map(v => v.url));
        const spolu = zostavVarianty([...existujuci.varianty, ...m.varianty.filter(v => !uz.has(v.url))]);
        if (spolu) {
          varianty = spolu.varianty;
          cena = { nova: spolu.najlacnejsi.nova, stara: spolu.najlacnejsi.stara, perc: percentoZlavy(spolu.najlacnejsi.stara, spolu.najlacnejsi.nova), kupon: null };
        }
      }
      const patch = {
        produkt: m.produkt,
        nova_cena: cena.nova,
        povodna_cena: cena.stara,
        zlavnene_percento: cena.perc,
        obrazok_url: m.obrazok_url,
        varianty,
      };
      if (!existujuci) {
        for (const k of ['kupon_kod', 'kupon_zlava_perc', 'cena_po_kupone']) if (k in m) patch[k] = m[k];
        if (m.platna_do) patch.platna_do = m.platna_do;   // najskôr končiaci variant
      } else {
        delete patch.produkt;
        delete patch.obrazok_url;
      }
      aktualizacie.push({ id: cielId, patch });
      for (const c of clenovia) if (c.id !== cielId) naZmazanie.add(c.id);
      zlucenych++;
      log(`  [${e}] ${m.produkt} ← ${clenovia.length} záznamov (${varianty.map(v => v.nazov).join(', ')})${existujuci ? ' [pripojené k existujúcemu]' : ''}`);
    }
  }

  if (!dryRun) {
    for (const u of aktualizacie) {
      const { error } = await supabase.from('scraper_produkty').update(u.patch).eq('id', u.id);
      if (error) {
        if (/varianty/i.test(error.message || '')) {
          log('  WARN: scraper_produkty nemá stĺpec varianty — spusti migráciu 20261119_scraper_produkty_varianty.sql');
          return { zlucenych: 0, odstranenych: 0 };
        }
        log(`  WARN update ${u.id}: ${error.message}`);
        naZmazanie.delete(u.id);
      }
    }
    const ids = [...naZmazanie];
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from('scraper_produkty').delete().in('id', ids.slice(i, i + 200));
      if (error) log(`  WARN delete: ${error.message}`);
    }
  }
  log(`Zlučovanie variantov${dryRun ? ' (dry-run)' : ''}: ${zlucenych} produktov s variantmi, ${naZmazanie.size} samostatných záznamov odstránených z čakárne`);
  return { zlucenych, odstranenych: naZmazanie.size };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const i = a.indexOf('--eshop');
  zlucStaging({ eshop: i >= 0 ? a[i + 1] : null, dryRun: a.includes('--dry-run') })
    .catch(e => { console.error(e); process.exit(1); });
}
