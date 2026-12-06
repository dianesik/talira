// Doplnenie veľkostí a údajov z detailu produktu pre A3 Sport a Sport Vision (rovnaká platforma).
// Z tabuľky „Špecifikácia“ berie Pohlavie, Účel a Vek; z ponuky veľkostí varianty.
// Dôvod: pri behoch 6. 12. 2026 sa po ~50 produktoch detaily prestali sťahovať, veľkosti chýbali.
//
// node src/doplnenie-detailov-sport.js            – len produkty bez veľkostí alebo bez pohlavia
// node src/doplnenie-detailov-sport.js --vsetky   – všetky produkty A3 Sport a Sport Vision
// Píše do scraper_produkty a zlavy (podľa odkaz_url). Stĺpce pohlavie/ucel/vek vyžadujú
// migráciu 20261206_pohlavie_ucel.sql; bez nej doplní len veľkosti.
import * as cheerio from 'cheerio';
import { createClient } from '@supabase/supabase-js';
import { extrahujVelkostiZDetailu } from './adapters/sportvision.js';

process.loadEnvFile('.env');
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const VSETKY = process.argv.includes('--vsetky');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

// Pohlavie z e-shopu -> jednotná hodnota Taliry
const POHLAVIE = { 'muži': 'muži', 'ženy': 'ženy', 'unisex': 'unisex', 'chlapci': 'deti', 'dievčatá': 'deti', 'deti': 'deti', 'bábätká': 'deti' };

export function specifikacia(html) {
  const $ = cheerio.load(html);
  const s = {};
  $('tr').each((_, tr) => {
    const td = $(tr).find('td,th');
    if (td.length >= 2) s[$(td[0]).text().trim().toLowerCase()] = $(td[1]).text().replace(/\s+/g, ' ').trim();
  });
  const p = (s['pohlavie'] || '').toLowerCase();
  return {
    pohlavie: POHLAVIE[p] || (p ? p : null),
    ucel: s['účel'] || null,
    vek: s['vek'] || null,
  };
}

async function stiahni(url) {
  for (let pokus = 1; pokus <= 4; pokus++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'sk-SK,sk;q=0.9' } });
      if (r.status === 404) return null;
      if (r.status === 429 || r.status >= 500 || r.status === 403) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) {
      if (pokus === 4) { console.warn(`  WARN ${url}: ${e.message}`); return null; }
      await sleep(5000 * pokus);   // e-shop pri rýchlych požiadavkách odmieta – počkáme dlhšie
    }
  }
}

const { error: bezStlpcov } = await supabase.from('scraper_produkty').select('pohlavie').limit(1);
const maStlpce = !bezStlpcov;
if (!maStlpce) console.log('Stĺpce pohlavie/ucel/vek ešte nie sú (migrácia) – dopĺňam len veľkosti.');

const produkty = [];
for (let o = 0; ; o += 1000) {
  const { data, error } = await supabase.from('scraper_produkty')
    .select('id, eshop, produkt, odkaz_url, varianty' + (maStlpce ? ', pohlavie' : ''))
    .in('eshop', ['A3 Sport', 'Sport Vision']).neq('status', 'rejected').order('id').range(o, o + 999);
  if (error) throw new Error(error.message);
  produkty.push(...data);
  if (data.length < 1000) break;
}
const naSpracovanie = produkty.filter(p => VSETKY || !(Array.isArray(p.varianty) && p.varianty.length) || (maStlpce && !p.pohlavie));
console.log(`Produktov: ${produkty.length}, na doplnenie: ${naSpracovanie.length}`);

let ok = 0, bezDat = 0;
for (const [i, p] of naSpracovanie.entries()) {
  const html = await stiahni(p.odkaz_url);
  if (!html) { bezDat++; continue; }
  const patch = {};
  const velkosti = extrahujVelkostiZDetailu(html);
  if (velkosti.length && !(Array.isArray(p.varianty) && p.varianty.length)) patch.varianty = velkosti.map(v => ({ velikost: /^\d/.test(v) ? `EU ${v}` : v }));
  if (maStlpce) Object.assign(patch, specifikacia(html));
  if (Object.keys(patch).length) {
    const { error: e1 } = await supabase.from('scraper_produkty').update(patch).eq('id', p.id);
    const { error: e2 } = await supabase.from('zlavy').update(patch).eq('odkaz_url', p.odkaz_url);
    if (e1 || e2) console.warn(`  WARN zápis ${p.produkt}: ${(e1 || e2).message}`); else ok++;
  } else bezDat++;
  if ((i + 1) % 50 === 0) console.log(`  ${i + 1}/${naSpracovanie.length} (doplnené ${ok}, bez údajov ${bezDat})`);
  await sleep(700 + Math.random() * 600);
}
console.log(`Hotovo: doplnené ${ok}, bez údajov ${bezDat}.`);
