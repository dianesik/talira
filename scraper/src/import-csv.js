// Import CSV zo zberača v prehliadači (napr. Allegro / Mall) do Taliry.
//
// CSV: oddeľovač ";", desatinná čiarka, stĺpce (poradie je jedno):
//   Zlava_%; Povodna_cena_EUR; Nova_cena_EUR; Nazov; URL   (+ voliteľne Obrazok_URL)
//
// Použitie (z priečinka scraper/):
//   node src/import-csv.js --dry-run   ← najnovší allegro_*.csv zo Stiahnutých, len ukáže, čo by sa uložilo
//   node src/import-csv.js             ← uloží (e-shop Allegro)
//   node src/import-csv.js cesta.csv --eshop Iny   ← iný súbor / iný e-shop
//
// Ukladá cez store.upsertDoKatalogu() rovnako ako ostatné scrapery: nové produkty idú do
// čakárne (scraper_produkty, status 'new') a po behu sa samy spustia zlučovanie, AI kategórie,
// review-auto a ai-review. Zľavy pod MIN_ZLAVA_PERC (review-auto.js) sa neuložia.

import 'dotenv/config';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createStore } from './store.js';

// Bez zadanej cesty sa vezme najnovší allegro_*.csv zo Stiahnutých súborov (tam ho uloží zberač
// scraper/prehliadac/allegro-zberac.js). Najnovší súbor obsahuje všetko nazbierané, aj po bloku.
const STIAHNUTE = join(homedir(), 'Downloads');
function najnovsieCsv() {
  try {
    return readdirSync(STIAHNUTE)
      .filter(f => /^allegro_.*\.csv$/i.test(f))
      .map(f => ({ f: join(STIAHNUTE, f), t: statSync(join(STIAHNUTE, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t)[0]?.f || null;
  } catch { return null; }
}

function parseArgs(argv) {
  const a = { subor: null, eshop: 'Allegro', dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--eshop' && argv[i + 1]) a.eshop = argv[++i];
    else if (argv[i] === '--dry-run') a.dryRun = true;
    else if (!argv[i].startsWith('--')) a.subor = argv[i];
  }
  return a;
}

// Rozdelí CSV na riadky a bunky; zvládne úvodzovky (aj "" vnútri a ; v názve).
export function parsujCsv(text) {
  text = text.replace(/^﻿/, '');
  const riadky = [];
  let riadok = [], bunka = '', vUvodzovkach = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (vUvodzovkach) {
      if (c === '"' && text[i + 1] === '"') { bunka += '"'; i++; }
      else if (c === '"') vUvodzovkach = false;
      else bunka += c;
    } else if (c === '"') vUvodzovkach = true;
    else if (c === ';') { riadok.push(bunka); bunka = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      riadok.push(bunka); bunka = '';
      if (riadok.some(b => b.trim())) riadky.push(riadok);
      riadok = [];
    } else bunka += c;
  }
  riadok.push(bunka);
  if (riadok.some(b => b.trim())) riadky.push(riadok);
  return riadky;
}

const cislo = s => {
  if (s == null || String(s).trim() === '') return null;
  const n = parseFloat(String(s).replace(/[\s €]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

// Riadok CSV → riadok pre store (rovnaký tvar ako pri ostatných scraperoch).
export function naRiadok(zaznam, eshop) {
  const url = (zaznam.URL || '').trim().split('?')[0];
  // Allegro niekedy nechá v názve HTML entity (napr. "Food&amp;Wellness").
  const produkt = (zaznam.Nazov || '').trim()
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const nova = cislo(zaznam.Nova_cena_EUR);
  const povodna = cislo(zaznam.Povodna_cena_EUR);
  if (!url || !produkt || nova == null) return null;
  const perc = povodna && povodna > nova
    ? Math.round((1 - nova / povodna) * 100)
    : (cislo(zaznam['Zlava_%']) ?? null);
  return {
    eshop,
    produkt,
    alza_url: url,      // historický názov kľúča v scraper_produkty, používajú ho všetky e-shopy
    odkaz_url: url,
    obrazok_url: (zaznam.Obrazok_URL || '').trim() || null,
    nova_cena: nova,
    povodna_cena: povodna && povodna > nova ? povodna : null,
    zlavnene_percento: perc,
    // Multi-buy akcie (1+1, 2+1, 3+1…) – akcia_typ = 'bonus', poznamka popisuje akciu
    ...(zaznam['Akcia_typ'] ? { akcia_typ: zaznam['Akcia_typ'].trim() } : {}),
    ...(zaznam['Akcia_poznamka'] ? { akcia_poznamka: zaznam['Akcia_poznamka'].trim() } : {}),
    status: 'new',
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.subor) args.subor = najnovsieCsv();
  if (!args.subor) {
    console.error(`V ${STIAHNUTE} nie je žiadny allegro_*.csv. Zadaj cestu: node src/import-csv.js cesta.csv`);
    process.exit(1);
  }
  console.log(`Súbor: ${args.subor}`);
  const [hlavicka, ...data] = parsujCsv(readFileSync(args.subor, 'utf8'));
  const stlpce = hlavicka.map(h => h.trim());
  for (const povinny of ['Nazov', 'URL', 'Nova_cena_EUR']) {
    if (!stlpce.includes(povinny)) { console.error(`V CSV chýba stĺpec ${povinny}. Mám: ${stlpce.join(', ')}`); process.exit(1); }
  }
  const zaznamy = data.map(r => Object.fromEntries(stlpce.map((h, i) => [h, r[i]])));

  const videne = new Set();
  const rows = [];
  for (const z of zaznamy) {
    const r = naRiadok(z, args.eshop);
    if (!r || videne.has(r.odkaz_url)) continue;
    videne.add(r.odkaz_url);
    rows.push(r);
  }
  const bezObrazka = rows.filter(r => !r.obrazok_url).length;
  console.log(`CSV: ${zaznamy.length} riadkov → ${rows.length} platných produktov (e-shop: ${args.eshop})`);
  if (bezObrazka) console.log(`  Pozor: ${bezObrazka} produktov nemá obrázok (stĺpec Obrazok_URL).`);

  if (args.dryRun) {
    console.table(rows.slice(0, 5).map(r => ({
      produkt: r.produkt.slice(0, 50), povodna: r.povodna_cena, nova: r.nova_cena, perc: r.zlavnene_percento,
    })));
    console.log('Dry-run: nič sa neuložilo.');
    return;
  }

  const store = createStore();
  const suhrn = { staging: 0, snapshots: 0, aktivovane: 0, deaktivovane: 0 };
  for (let i = 0; i < rows.length; i += 25) {
    const res = await store.upsertDoKatalogu(rows.slice(i, i + 25));
    for (const k of Object.keys(suhrn)) suhrn[k] += res?.[k] || 0;
    console.log(`  uložené ${Math.min(i + 25, rows.length)}/${rows.length}`);
  }
  console.log(`Hotovo: do čakárne ${suhrn.staging}, cenových snímok ${suhrn.snapshots}, aktivovaných zliav ${suhrn.aktivovane}.`);
  console.log('Teraz beží automatická kontrola (kategórie, review). Výsledok potom uvidíš v admin → Skener.');
}

if (process.argv[1] && process.argv[1].endsWith('import-csv.js')) {
  main().catch(e => { console.error(e); process.exit(1); });
}
