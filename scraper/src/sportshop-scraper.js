// Sport Vision SK a A3 Sport SK — jeden scraper pre oba obchody.
//
//   node src/sportshop-scraper.js --eshop sportvision|a3sport [--min-zlava 40] [--dry-run]
//        [--max-strani N] [--vypis N]
//
// Prejde celý listing pre dospelých a berie produkty, ktorých zľava pri kúpe JEDNÉHO
// kusu (vlastná zľava, prípadne aj s percentuálnym kupónom) je aspoň --min-zlava.
// „Druhý kus −50 %“ a členské zľavy sa do ceny nerátajú, len sa uvedú ako bonus.
//
// Má bežať denne: platnosť ponuky je krátka (PLATNOST_DNI), takže čo scraper prestane
// vídať alebo čo už nespĺňa prah, samo zmizne z webu a pri ďalšej akcii sa vráti.
// Ručne stiahnuté zľavy (je_aktivna = false) neobnovuje.

import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { createStore } from './store.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';
import {
  OBCHODY, urlStrany, jeDetsky, extrahujProdukty, extrahujPocetStran, rozoberStitky, vyhodnotPonuku,
} from './adapters/sportshop.js';

const PLATNOST_DNI = 3;

function parseArgs(argv) {
  const a = { eshop: null, minZlava: 40, dryRun: false, maxStran: Infinity, vypis: 25, znacky: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--eshop') a.eshop = argv[++i];
    else if (argv[i] === '--min-zlava') a.minZlava = parseInt(argv[++i], 10);
    else if (argv[i] === '--dry-run') a.dryRun = true;
    else if (argv[i] === '--max-strani') a.maxStran = parseInt(argv[++i], 10);
    else if (argv[i] === '--vypis') a.vypis = parseInt(argv[++i], 10);
    else if (argv[i] === '--znacky-do') a.znacky = argv[++i];   // CSV so značkami a počtami
  }
  return a;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const datum = posun => new Date(Date.now() + posun * 86400000).toISOString().slice(0, 10);

async function stiahni(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'sk-SK,sk;q=0.9',
        },
        signal: AbortSignal.timeout(30000),
      });
      if (res.status === 403 || res.status === 429) return { blok: res.status };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { html: await res.text() };
    } catch (e) {
      if (i === 2) { console.warn(`  WARN ${url}: ${e.message}`); return {}; }
      await sleep(2000 * (i + 1));
    }
  }
  return {};
}

/** Riadok do skenera (scraper_produkty). */
export function zostavRiadok(eshop, p, o, platnaDo) {
  return {
    eshop,
    produkt: p.produkt,
    alza_url: p.url,
    odkaz_url: p.url,
    obrazok_url: p.obrazok_url,
    alza_kategoria: p.kategoria_web,
    alza_podkategoria: null,
    kategoria: 'Šport',
    podkategoria: null,            // doplní kategorizácia po behu
    potrebuje_kategoriu: false,
    povodna_cena: o.povodna_cena,
    nova_cena: o.nova_cena,        // cena na stránke; pri kupóne sa publikuje cena_po_kupone
    zlavnene_percento: o.zlava,
    kupon_kod: o.kupon_kod,
    kupon_zlava_perc: o.kupon_zlava_perc,
    cena_po_kupone: o.kupon_kod ? o.konecna : null,
    akcia_typ: o.bonus ? 'bonus' : null,
    akcia_poznamka: o.bonus,
    pocet_kusov: null,
    platna_do: platnaDo,
    status: 'new',
  };
}

/**
 * Čo zmeniť na už uloženom zázname. `spolocne` = ponuka pre tú istú URL z dnešného behu.
 * Nespĺňa prah → platnosť skončí včerajškom (web ho presunie medzi skončené).
 */
export function zmenaZaznamu({ ponuka, vyhovuje, platnaDo, vcera }) {
  if (!vyhovuje) return { platna_do: vcera };
  return {
    platna_do: platnaDo,
    povodna_cena: ponuka.povodna_cena,
    zlavnene_percento: ponuka.zlava,
    kupon_kod: ponuka.kupon_kod,
    akcia_typ: ponuka.bonus ? 'bonus' : null,
    akcia_poznamka: ponuka.bonus,
  };
}

async function nacitajUlozene(supabase, tabulka, stlpce, eshop) {
  const vsetky = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await supabase.from(tabulka).select(stlpce)
      .eq('eshop', eshop).order('id').range(od, od + 999);
    if (error) throw new Error(`${tabulka}: ${error.message}`);
    vsetky.push(...data);
    if (data.length < 1000) return vsetky;
  }
}

/**
 * URL, ktoré kedysi boli na webe, ale zľava je vypnutá (je_aktivna = false) a dnes znova spĺňajú
 * podmienky. Samy sa nezverejnia — vrátia sa do skenera ako „schválené“ na ručné zverejnenie.
 */
export function navratilce({ zlavy, skener, videne }) {
  const zive = new Set(zlavy.filter(z => z.je_aktivna !== false).map(z => z.odkaz_url));
  const vypnute = new Set(zlavy.filter(z => z.je_aktivna === false && !zive.has(z.odkaz_url)).map(z => z.odkaz_url));
  return new Set(skener
    .filter(r => r.status === 'published' && vypnute.has(r.odkaz_url) && videne.get(r.odkaz_url)?.vyhovuje)
    .map(r => r.odkaz_url));
}

/**
 * Názvy, pre ktoré sa nemá zakladať nový záznam (iná farba toho istého modelu už je v hre).
 * Staré vypnuté akcie, ktorých URL už e-shop neukazuje, nič neblokujú.
 */
export function obsadeneNazvy({ zlavy, skener, videne }) {
  return new Set([
    ...zlavy.filter(z => z.je_aktivna !== false || videne.has(z.odkaz_url)),
    ...skener.filter(r => r.status !== 'published' || videne.has(r.odkaz_url)),
  ].map(r => klucNazvu(r.produkt)));
}

const klucNazvu = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();

/** Kód výrobcu z adresy obrázka (rovnaký v oboch obchodoch, podľa neho sa produkty párujú). */
export const kodZObrazka = url =>
  String(url || '').match(/\/slike_proizvoda\/media\/[^/]+\/([^/]+)\/images\//i)?.[1]?.toUpperCase() || '';

/**
 * Z farieb s rovnakým názvom vyberie jednu: najprv takú, ktorú už má druhý obchod
 * (aby sa dali spárovať), potom najlacnejšiu, pri zhode podľa kódu (v oboch obchodoch rovnako).
 */
export function vyberNove(vyhovujuce, { znameUrl = new Set(), znameNazvy = new Set(), kodyInde = new Set() } = {}) {
  const poradie = v => [kodyInde.has(kodZObrazka(v.p.obrazok_url)) ? 0 : 1, v.o.konecna, kodZObrazka(v.p.obrazok_url)];
  const lepsi = (a, b) => {
    const [x, y] = [poradie(a), poradie(b)];
    return (x[0] - y[0]) || (x[1] - y[1]) || x[2].localeCompare(y[2]);
  };
  const nove = new Map();
  for (const v of vyhovujuce) {
    const k = klucNazvu(v.p.produkt);
    if (znameUrl.has(v.p.url) || znameNazvy.has(k)) continue;
    const doteraz = nove.get(k);
    if (!doteraz || lepsi(v, doteraz) < 0) nove.set(k, v);
  }
  return [...nove.values()].sort((a, b) => b.o.zlava - a.o.zlava);
}

/** Obnoví ceny, kupón a platnosť už uložených záznamov (skener aj zverejnené zľavy). */
async function obnovUlozene({ supabase, zlavy, skener, videne, platnaDo, vcera }) {
  let obnovene = 0, skoncene = 0, vratene = 0, chyby = 0;
  const spat = navratilce({ zlavy, skener, videne });
  const uloz = async (tabulka, id, patch) => {
    const { error } = await supabase.from(tabulka).update(patch).eq('id', id);
    if (error) { chyby++; if (chyby <= 3) console.warn(`  WARN ${tabulka} id ${id}: ${error.message}`); return false; }
    return true;
  };
  for (const [tabulka, riadky] of [['zlavy', zlavy], ['scraper_produkty', skener]]) {
    for (const r of riadky) {
      const v = videne.get(r.odkaz_url);
      if (!v) continue;                                   // nevidené: platnosť vyprší sama
      const vypnuta = tabulka === 'zlavy' && r.je_aktivna === false;
      // vypnutú zľavu meníme len pri návratilci (aby po ručnom zverejnení nemala starý kód); ostáva vypnutá
      if (vypnuta && !spat.has(r.odkaz_url)) continue;
      if (tabulka === 'scraper_produkty' && r.status === 'rejected') continue;
      const patch = zmenaZaznamu({ ponuka: v.o, vyhovuje: v.vyhovuje, platnaDo, vcera });
      if (tabulka === 'scraper_produkty' && r.status === 'published' && spat.has(r.odkaz_url)) {
        patch.status = 'approved';
        vratene++;
      }
      if (v.vyhovuje) {
        if (tabulka === 'zlavy') patch.nova_cena = v.o.konecna;
        else Object.assign(patch, {
          nova_cena: v.o.nova_cena,
          kupon_zlava_perc: v.o.kupon_zlava_perc,
          cena_po_kupone: v.o.kupon_kod ? v.o.konecna : null,
        });
      }
      if (await uloz(tabulka, r.id, patch) && tabulka === 'zlavy' && !vypnuta) v.vyhovuje ? obnovene++ : skoncene++;
    }
  }
  console.log(`Zverejnené zľavy: obnovených ${obnovene}, ukončených ${skoncene}; vrátených do skenera na zverejnenie ${vratene}${chyby ? `, chýb ${chyby}` : ''}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const obchod = OBCHODY[args.eshop];
  if (!obchod) {
    console.error(`Chyba: --eshop musí byť jedno z: ${Object.keys(OBCHODY).join(', ')}`);
    process.exit(1);
  }
  const maEnv = !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!args.dryRun && !maEnv) {
    console.error('Chyba: vyplň SUPABASE_URL a SUPABASE_SERVICE_ROLE_KEY v scraper/.env');
    process.exit(1);
  }

  console.log(`${obchod.eshop} | zľava ≥ ${args.minZlava} % pri kúpe 1 ks${args.dryRun ? ' (DRY-RUN)' : ''}`);
  const vylucene = await nacitajVyluceneZnacky(obchod.eshop);
  console.log(`Vylúčené značky (${vylucene.length}): ${vylucene.join(', ') || '—'}`);

  // ── 1. Listing ───────────────────────────────────────────────────────────
  const produkty = new Map();          // url → produkt
  const stitkyPocty = new Map();
  let celkom = 1, zlyhane = 0;

  for (let strana = 1; strana <= Math.min(celkom, args.maxStran); strana++) {
    const { html, blok } = await stiahni(urlStrany(obchod, strana));
    if (blok) { console.log(`STOP: e-shop odmietol prístup (HTTP ${blok}) na strane ${strana}`); process.exitCode = 1; break; }
    if (!html) {
      if (strana === 1) break;
      zlyhane++;
      continue;
    }
    if (strana === 1) {
      celkom = extrahujPocetStran(html);
      console.log(`Strán: ${celkom}${args.maxStran < celkom ? ` (prejdeme ${args.maxStran})` : ''}`);
    }
    for (const p of extrahujProdukty(html, obchod.zaklad)) {
      if (jeDetsky(p) || produkty.has(p.url)) continue;
      produkty.set(p.url, p);
      for (const s of p.stitky) stitkyPocty.set(s, (stitkyPocty.get(s) || 0) + 1);
    }
    if (strana % 25 === 0) console.log(`  strana ${strana}/${celkom}: ${produkty.size} produktov`);
    await sleep(500 + Math.random() * 500);
  }

  console.log(`Nájdených ${produkty.size} produktov`);
  if (zlyhane > Math.max(3, celkom * 0.05)) console.log(`STOP: nepodarilo sa načítať ${zlyhane} strán z ${celkom}`);

  console.log('\nŠtítky na produktoch (akcie, ktoré práve bežia):');
  for (const [s, n] of [...stitkyPocty].sort((a, b) => b[1] - a[1])) {
    const r = rozoberStitky([s]);
    const ako = r.kupon ? `kupón ${r.kupon.kod} −${r.kupon.perc} %, ráta sa do ceny`
      : r.bonus ? 'bonus s podmienkou, do ceny sa neráta'
      : r.nezname.length ? 'POZOR: neznámy štítok s percentami, do ceny sa neráta' : 'bez vplyvu na cenu';
    console.log(`  ${String(n).padStart(6)} × ${s} → ${ako}`);
  }

  // ── 2. Filter ────────────────────────────────────────────────────────────
  const videne = new Map();            // url → { p, o, vyhovuje }
  for (const p of produkty.values()) {
    const o = vyhodnotPonuku(p);
    const vyhovuje = o.zlava >= args.minZlava && !jeVylucenaZnacka({ znacka: p.znacka, produkt: p.produkt }, vylucene);
    videne.set(p.url, { p, o, vyhovuje });
  }
  const vyhovujuce = [...videne.values()].filter(v => v.vyhovuje);
  console.log(`\nSpĺňa podmienky: ${vyhovujuce.length}`);

  if (args.znacky) {
    const pocty = new Map();
    for (const v of vyhovujuce) pocty.set(v.p.znacka, (pocty.get(v.p.znacka) || 0) + 1);
    const csv = ['znacka;pocet_produktov', ...[...pocty].sort((a, b) => b[1] - a[1]).map(([z, n]) => `${z};${n}`)];
    writeFileSync(args.znacky, '﻿' + csv.join('\r\n') + '\r\n');
    console.log(`Značky zapísané do ${args.znacky} (${pocty.size})`);
  }

  // ── 3. Uloženie ──────────────────────────────────────────────────────────
  const platnaDo = datum(PLATNOST_DNI), vcera = datum(-1);
  let supabase = null, zlavy = [], skener = [];
  if (maEnv) {
    supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    zlavy = await nacitajUlozene(supabase, 'zlavy', 'id, odkaz_url, produkt, je_aktivna, akcia_typ', obchod.eshop);
    skener = await nacitajUlozene(supabase, 'scraper_produkty', 'id, odkaz_url, produkt, status, akcia_typ', obchod.eshop);
  }

  // Nové: jeden záznam na názov (farby toho istého modelu), najlacnejší; názvy, ktoré už máme, vynechať.
  const znameUrl = new Set([...zlavy, ...skener].map(r => r.odkaz_url));
  const znameNazvy = obsadeneNazvy({ zlavy, skener, videne });
  console.log(`Kedysi zverejnené, dnes znova spĺňajú: ${navratilce({ zlavy, skener, videne }).size}`);
  const kodyInde = new Set();
  if (supabase) {
    for (const iny of Object.values(OBCHODY).filter(o => o.eshop !== obchod.eshop)) {
      for (const r of await nacitajUlozene(supabase, 'scraper_produkty', 'id, obrazok_url', iny.eshop)) {
        const k = kodZObrazka(r.obrazok_url);
        if (k) kodyInde.add(k);
      }
    }
  }
  const zoradene = vyberNove(vyhovujuce, { znameUrl, znameNazvy, kodyInde });
  console.log(`Z nových sa spáruje s druhým obchodom: ${zoradene.filter(v => kodyInde.has(kodZObrazka(v.p.obrazok_url))).length}`);
  console.log(`Z toho nových (po zlúčení farieb): ${zoradene.length}`);

  for (const { p, o } of zoradene.slice(0, args.vypis)) {
    console.log(`  −${o.zlava} % | ${o.konecna} € (pôv. ${o.povodna_cena} €)${o.kupon_kod ? ` s kódom ${o.kupon_kod}` : ''}`
      + `${o.bonus ? ' + bonus' : ''} | ${p.znacka} | ${p.produkt} | ${p.url}`);
  }

  if (args.dryRun) return;

  await obnovUlozene({ supabase, zlavy, skener, videne, platnaDo, vcera });
  if (zoradene.length) {
    const store = createStore();
    let ulozene = 0;
    for (let i = 0; i < zoradene.length; i += 100) {
      const davka = zoradene.slice(i, i + 100).map(({ p, o }) => zostavRiadok(obchod.eshop, p, o, platnaDo));
      ulozene += (await store.upsertProdukty(davka)).length;
    }
    console.log(`CELKOVO ULOŽENÝCH: ${ulozene}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(e => { console.error(e); process.exit(1); });
}
