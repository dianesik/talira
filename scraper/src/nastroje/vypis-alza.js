// Výpis produktov z RUČNE ULOŽENÝCH stránok Alzy do tabuľky pre Excel.
// Nič nesťahuje z internetu a nič nezapisuje do databázy.
//
// 1. V prehliadači otvor stránku, zobraz všetky produkty a daj Ctrl+S („Webová stránka, úplná").
// 2. Ulož ju do scraper/output/alza-ulozene/
// 3. node src/nastroje/vypis-alza.js   → vznikne scraper/output/alza-vypis.csv

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as cheerio from 'cheerio';
import { parsePrice } from '../normalize.js';

const OUTPUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'output');
const VSTUP = process.argv[2] || join(OUTPUT, 'alza-ulozene');
const VYSTUP = join(OUTPUT, 'alza-vypis.csv');

// Číta priamo polia z karty produktu (.browsingitem), nie všetky sumy v texte —
// karty obsahujú aj reklamné sumy (napr. podmienky cashbacku), ktoré by ceny pokazili.
const zaokruhli = c => Math.round(c * 100) / 100;

export function riadkyZoStranky(html) {
  const $ = cheerio.load(html);
  return $('.browsingitem').toArray().map(el => {
    const karta = $(el);
    const text = sel => karta.find(sel).first().text().replace(/\s+/g, ' ').trim() || null;
    const cena = sel => (text(sel) ? parsePrice(text(sel)) : null);
    const meno = karta.find('a.name').first();
    const bezKuponu = cena('.js-price-box__primary-price__value');
    if (!meno.length || bezKuponu == null) return null;

    const kupon = karta.find('[data-coupon-code]').first();
    const kod = kupon.attr('data-coupon-code') || null;
    const perc = Number(kupon.text().match(/zľavu\s+(\d+)\s*%/i)?.[1]) || null;
    const sKuponom = kod ? cena('.coupon-block__price') : null;
    const povodna = cena('.js-compare-price');
    const konecna = sKuponom ?? bezKuponu;
    const zaklad = povodna ?? bezKuponu;
    const odkaz = meno.attr('href') || '';
    const sklad = text('.avl');

    return {
      'Produkt': meno.text().trim(),
      'Pôvodná (preškrtnutá) cena': povodna,
      'Cena bez kupónu': bezKuponu,
      'Cena s kupónom': sKuponom,
      'Kód kupónu': kod,
      'Kupón %': perc,
      'Úspora kupónom €': sKuponom != null ? zaokruhli(bezKuponu - sKuponom) : null,
      'Celková zľava %': konecna < zaklad ? Math.round((1 - konecna / zaklad) * 100) : null,
      'Označenie ceny': text('.ads-pb__header') ?? (karta.find('.ads-pb--price-bomb').length ? 'Cenová bomba' : null),
      'Cashback': text('.coupon-block--cashback .coupon-block__label--link'),
      'Sklad': sklad,
      'Hodnotenie': text('.star-rating-block__value'),
      'Počet hodnotení': text('.star-rating-block__count'),
      'Objednávací kód': karta.text().match(/Objednávací kód:\s*(\S+)/)?.[1] ?? null,
      'Popis': text('.Description'),
      'Odkaz': odkaz.startsWith('http') ? odkaz : `https://www.alza.sk${odkaz}`,
    };
  }).filter(Boolean);
}

// Excel so slovenským nastavením: bodkočiarka, desatinná čiarka, BOM.
function bunka(h) {
  if (h == null) return '';
  const s = typeof h === 'number' ? String(h).replace('.', ',') : String(h);
  // text začínajúci na = + - @ by Excel vyhodnotil ako vzorec
  const bezpecne = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${bezpecne.replace(/"/g, '""')}"`;
}

function main() {
  mkdirSync(VSTUP, { recursive: true });
  const subory = readdirSync(VSTUP).filter(f => /\.html?$/i.test(f));
  if (!subory.length) {
    console.log(`Žiadne uložené stránky. Ulož ich sem a spusti znova:\n${VSTUP}`);
    return;
  }
  const videne = new Map(); // odkaz -> riadok (rovnaký produkt z viacerých stránok len raz)
  for (const subor of subory) {
    const riadky = riadkyZoStranky(readFileSync(join(VSTUP, subor), 'utf8'));
    console.log(`${subor}: ${riadky.length} produktov`);
    for (const r of riadky) videne.set(r['Odkaz'], { ...r, 'Zo súboru': subor });
  }
  const vsetky = [...videne.values()];
  if (!vsetky.length) {
    console.log('V súboroch sa nenašiel žiadny produkt.');
    return;
  }
  const hlavicka = Object.keys(vsetky[0]);
  const csv = [hlavicka, ...vsetky.map(r => hlavicka.map(h => r[h]))]
    .map(r => r.map(bunka).join(';')).join('\r\n');
  mkdirSync(OUTPUT, { recursive: true });
  writeFileSync(VYSTUP, '﻿' + csv);
  console.log(`\nSpolu ${vsetky.length} produktov (${vsetky.filter(r => r['Kód kupónu']).length} s kupónom) → ${VYSTUP}`);
}

main();
