// A3 Sport a Sport Vision (rovnaká platforma) – zľavnené produkty s veľkosťami, pohlavím, účelom
// a prepojením na akciu e-shopu.
//
// Ako to ide:
//   1. Výpis /produkty zoradený podľa najvyššej zľavy; číta sa, kým zľava neklesne pod --min-zlava.
//   2. Detail produktu (veľkosti + tabuľka Špecifikácia) – pre nové produkty a tie, ktorým údaje chýbajú
//      (--detaily-vsetky: pre všetky). Pomaly a s opakovaním, e-shop pri rýchlych požiadavkách odmieta.
//   3. Zápis do scraper_produkty:
//        - produkt už v databáze  -> aktualizujú sa ceny, platnosť, veľkosti, údaje, akcia (stav ostáva)
//        - nový produkt           -> uloží sa ako 'new' a hneď prejde review-auto
//        - v e-shope už nie je    -> čakajúci (new/approved) sa zmaže; publikovaný ostáva (je v archíve)
//   Do zlavy (web) sa nič nepublikuje – to robí admin / publikuj-auto.
//
// node src/sport-scraper.js                        – oba e-shopy
// node src/sport-scraper.js --eshop "A3 Sport"     – jeden
// node src/sport-scraper.js --dry-run              – len výpis, nič nezapisuje
// node src/sport-scraper.js --detaily-vsetky       – stiahnuť detail aj pri produktoch s údajmi
// node src/sport-scraper.js --max-stran 3          – na skúšku
// node src/sport-scraper.js --len-aktualizovat     – nové produkty nepridá, len ich spočíta
import { createClient } from '@supabase/supabase-js';
import { extrahujVelkostiZDetailu, specifikacia } from './adapters/sportvision.js';
import { podkatPodlaUrl } from './kategoria-z-url.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';
import { nacitajVymazane, jeVymazany } from './vymazane.js';
import { MIN_ZLAVA_PERC } from './review-auto.js';
import { spracujPoBehu } from './po-behu.js';
import { sBrandom } from './znacka.js';
import { maOtazku } from './neiste.js';

process.loadEnvFile('.env');

const ESHOPY = {
  'A3 Sport': 'https://www.a3sport.sk',
  'Sport Vision': 'https://www.sportvision.sk',
};
const PLATNOST_DNI = 3;          // ako ranné behy: ponuka platí 3 dni, ďalší beh ju predĺži
const MAX_STRAN = 400;
const DETSKE_NAZOV = /\b(jr|junior|kids|girls|boys|infant|toddler|baby)\b|\b(td|ps|gs)$/i;
// Veľkosti topánok (42, 42.5, 37 1/3, 34-35) dostanú „EU“; oblečenie (M, 2XL, 2-3r.) nie
const CISELNA_VELKOST = /^\d+(?:[.,]\d+)?(?: \d\/\d)?(?:-\d+(?:[.,]\d+)?)?$/;

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const DRY = argv.includes('--dry-run');
const DETAILY_VSETKY = argv.includes('--detaily-vsetky');
const LEN_AKTUALIZOVAT = argv.includes('--len-aktualizovat');
const MIN_ZLAVA = parseInt(arg('--min-zlava', MIN_ZLAVA_PERC), 10);
const maxStran = parseInt(arg('--max-stran', MAX_STRAN), 10);
const vybrany = arg('--eshop', null);

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const NEEXISTUJE = Symbol('404');   // e-shop produkt vo výpise ukazuje, ale jeho stránka hlási 404
const sleep = ms => new Promise(r => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

async function stiahni(url) {
  for (let pokus = 1; pokus <= 4; pokus++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'sk-SK,sk;q=0.9' } });
      if (r.status === 404) return NEEXISTUJE;
      if (r.status === 429 || r.status >= 500 || r.status === 403) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) {
      if (pokus === 4) { console.warn(`  WARN ${url}: ${e.message}`); return null; }
      await sleep(5000 * pokus);
    }
  }
}

const cena = s => s ? parseFloat(String(s).replace(/\s/g, '').replace(',', '.')) : NaN;
const dekoduj = s => (s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const atr = (blok, meno) => { const m = blok.match(new RegExp(`${meno}="([^"]*)"`, 'i')); return m ? dekoduj(m[1]) : null; };

// Karty z výpisu. Na začiatku stránky býva pár propagovaných kariet mimo poradia – preto
// sa koniec určuje podľa poslednej karty na stránke.
function kartyZoStranky(html, zaklad) {
  const karty = [];
  const casti = html.split(/(?=<div class="wrapper-grid[a-z]*-view\b)/);
  for (const blok of casti) {
    const id = atr(blok, 'data-productid');
    if (!id) continue;
    const nazov = atr(blok, 'data-productname');
    const nova = cena(atr(blok, 'data-productprice'));
    const povodna = cena(atr(blok, 'data-productprevprice'));
    const urlM = blok.match(/<a href="([^"]+\/\d+-[^"#?]+)"/);
    if (!nazov || !urlM || !(nova > 0)) continue;
    const img = blok.match(/data-original-img=['"]([^'"]+)['"]/);
    const odznaky = [...blok.matchAll(/<a\b[^>]*class="item text-view[^"]*"[^>]*>/g)]
      .map(a => (a[0].match(/href="([^"]+)"/) || [])[1]).filter(Boolean)
      .map(h => h.startsWith('http') ? h : zaklad + h);
    karty.push({
      id, nazov, url: urlM[1].startsWith('http') ? urlM[1] : zaklad + urlM[1],
      znacka: atr(blok, 'data-productbrand'),
      kod: atr(blok, 'data-productcode'),
      kat: atr(blok, 'data-productcat'),
      cesta: (atr(blok, 'data-productcatbread') || '').toLowerCase(),
      obrazok: img ? (img[1].startsWith('http') ? img[1] : zaklad + img[1]) : null,
      nova, povodna: povodna > nova ? povodna : nova,
      zlava: povodna > nova ? Math.round((1 - nova / povodna) * 100) : 0,
      odznaky,
    });
  }
  return karty;
}

async function nacitajVsetko(tabulka, stlpce, filter) {
  const out = [];
  for (let o = 0; ; o += 1000) {
    const { data, error } = await filter(supabase.from(tabulka).select(stlpce)).order('id').range(o, o + 999);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

async function spracuj(eshop) {
  const zaciatokBehu = new Date().toISOString();
  const zaklad = ESHOPY[eshop];
  console.log(`\n=== ${eshop}${DRY ? ' [DRY-RUN]' : ''} | zľava ≥ ${MIN_ZLAVA} % ===`);

  // ── 1. Výpis podľa najvyššej zľavy ────────────────────────────────────────
  const najdene = new Map();
  let celyVypis = false;
  for (let s = 1; s <= maxStran; s++) {
    const html = await stiahni(`${zaklad}/produkty${s > 1 ? `/page-${s}` : ''}?sort=discountJustByOldPriceDesc`);
    if (!html) { console.warn(`  strana ${s} sa nenačítala – končím výpis`); break; }
    const karty = kartyZoStranky(html, zaklad);
    if (!karty.length) { celyVypis = true; break; }
    for (const k of karty) if (k.zlava >= MIN_ZLAVA && !najdene.has(k.url)) najdene.set(k.url, k);
    const posledna = karty[karty.length - 1];
    if (s % 10 === 0) console.log(`  strana ${s}: spolu ${najdene.size}, posledná zľava ${posledna.zlava} %`);
    if (posledna.zlava < MIN_ZLAVA) { celyVypis = true; break; }
    await sleep(500 + Math.random() * 500);
  }
  const vylucene = await nacitajVyluceneZnacky(eshop);
  const vymazane = await nacitajVymazane(supabase);
  // Detské produkty Talira neberie (rovnako ako doterajšie behy)
  const jeDetske = k => /deti|detsk|dojč|mládež|junior|kids/.test(k.cesta) || DETSKE_NAZOV.test(k.nazov);
  let produkty = [...najdene.values()]
    .filter(k => !jeVylucenaZnacka({ znacka: k.znacka, produkt: k.nazov }, vylucene))
    .filter(k => !jeDetske(k))
    .filter(k => !jeVymazany(k, vymazane));
  console.log(`Vo výpise: ${najdene.size}, po vylúčených značkách: ${produkty.length}${celyVypis ? '' : ' (výpis NEÚPLNÝ)'}`);

  // ── 2. Čo už je v databáze ────────────────────────────────────────────────
  // farba (migrácia 20261214_farba): bez stĺpca sa nečíta ani nezapisuje
  const { error: errFarba } = await supabase.from('scraper_produkty').select('farba').limit(1);
  const maFarbu = !errFarba;
  const existujuce = await nacitajVsetko('scraper_produkty', 'id, odkaz_url, status, stitky, varianty, pohlavie' + (maFarbu ? ', farba' : ''),
    q => q.eq('eshop', eshop));
  const cislo = u => ((u || '').match(/\/(\d+)-[^/]*$/) || [])[1];
  const podlaCisla = new Map(existujuce.map(r => [cislo(r.odkaz_url), r]));
  const najdiExistujuci = u => podlaUrl0.get(u) || podlaCisla.get(cislo(u));
  const podlaUrl0 = new Map(existujuce.map(r => [r.odkaz_url, r]));
  const podlaUrl = { get: najdiExistujuci };
  const { data: akcie } = await supabase.from('eshop_akcie')
    .select('id, odkaz_url').eq('eshop', eshop).eq('je_aktivna', true);
  const akciaPodlaOdkazu = new Map((akcie || []).filter(a => a.odkaz_url).map(a => [a.odkaz_url.replace(/\/$/, ''), a]));

  // ── 3. Detaily ────────────────────────────────────────────────────────────
  const naDetail = produkty.filter(k => {
    const e = podlaUrl.get(k.url);
    if (!e && LEN_AKTUALIZOVAT) return false;
    if (e && e.pohlavie === 'deti') return false;
    return DETAILY_VSETKY || !e || !(Array.isArray(e.varianty) && e.varianty.length) || !e.pohlavie || (maFarbu && !e.farba);
  });
  console.log(`Detail: ${naDetail.length} produktov (ostatné už údaje majú)`);
  let bezDetailu = 0;
  for (const [i, k] of naDetail.entries()) {
    const html = await stiahni(k.url);
    if (html === NEEXISTUJE) { k.neexistuje = true; bezDetailu++; }
    else if (html) {
      const v = extrahujVelkostiZDetailu(html);
      k.varianty = v.length ? v.map(x => ({ velikost: CISELNA_VELKOST.test(x) ? `EU ${x}` : x })) : null;
      Object.assign(k, specifikacia(html));
    } else bezDetailu++;
    if ((i + 1) % 50 === 0) console.log(`  detail ${i + 1}/${naDetail.length} (nenačítaných ${bezDetailu})`);
    await sleep(700 + Math.random() * 600);
  }

  // Nefunkčný odkaz (404) na Taliru nedávame – v databáze sa zmaže ako zmiznutý
  const nefunkcne = produkty.filter(k => k.neexistuje).length;
  if (nefunkcne) { produkty = produkty.filter(k => !k.neexistuje); console.log(`Nefunkčná stránka produktu (404): ${nefunkcne} (vynechané)`); }

  // Detské podľa špecifikácie (zistí sa až z detailu)
  const pred = produkty.length;
  produkty = produkty.filter(k => (k.pohlavie ?? podlaUrl.get(k.url)?.pohlavie) !== 'deti');
  if (produkty.length < pred) console.log(`Detských podľa špecifikácie: ${pred - produkty.length} (vynechané)`);

  // ── 4. Zápis ──────────────────────────────────────────────────────────────
  const platna = new Date(Date.now() + PLATNOST_DNI * 864e5).toISOString().slice(0, 10);
  // čas scrapu pre admin (migrácia 20261210); bez stĺpca sa vynechá
  const { error: errScrapnute } = await supabase.from('scraper_produkty').select('naposledy_scrapnute').limit(1);
  const casScrapu = errScrapnute ? {} : { naposledy_scrapnute: new Date().toISOString() };
  if (errScrapnute) console.warn('  WARN: chýba stĺpec naposledy_scrapnute — spusti migráciu 20261210_naposledy_scrapnute.sql');
  let aktualizovane = 0, nove = 0, chyby = 0, noveNepridane = 0;
  const noveRiadky = [];
  for (const k of produkty) {
    const akcia = k.odznaky.map(h => akciaPodlaOdkazu.get(h.replace(/\/$/, ''))).find(Boolean) || null;
    const zmena = {
      povodna_cena: k.povodna, nova_cena: k.nova, zlavnene_percento: k.zlava,
      platna_do: platna, alza_kategoria: k.kat, obrazok_url: k.obrazok,
      podkategoria: podkatPodlaUrl(k.url, k.kat) || k.kat || null,
      eshop_akcia_id: akcia ? akcia.id : null,
      akcia_typ: akcia ? 'bonus' : null,
      ...casScrapu,
    };
    if (k.kod) zmena.kod_vyrobcu = k.kod;
    if (k.varianty) zmena.varianty = k.varianty;
    if ('pohlavie' in k) Object.assign(zmena, { pohlavie: k.pohlavie, ucel: k.ucel, vek: k.vek });
    if (maFarbu && k.farba) zmena.farba = k.farba;

    const e = podlaUrl.get(k.url);
    if (e) {
      if (maOtazku(e)) delete zmena.podkategoria;   // kategóriu určí Diana (neiste.js)
      if (!DRY) {
        const { error } = await supabase.from('scraper_produkty').update(zmena).eq('id', e.id);
        if (error) { chyby++; console.warn(`  WARN ${k.nazov}: ${error.message}`); continue; }
      }
      aktualizovane++;
    } else if (LEN_AKTUALIZOVAT) {
      noveNepridane++;
    } else {
      noveRiadky.push({
        ...zmena, eshop, produkt: sBrandom(k.nazov, { znacka: k.znacka }), alza_url: k.url, odkaz_url: k.url,
        kategoria: 'Šport', potrebuje_kategoriu: false, status: 'new',
      });
    }
  }
  if (DRY) noveRiadky.slice(0, 15).forEach(r => console.log(`  [nový] -${r.zlavnene_percento} % ${r.produkt} | ${r.podkategoria} | ${r.pohlavie || "?"} | ${r.ucel || "?"} | akcia ${r.eshop_akcia_id} | ${(r.varianty || []).map(v => v.velikost).join(" ")} | ${r.odkaz_url}`));
  for (let i = 0; i < noveRiadky.length; i += 200) {
    const kus = noveRiadky.slice(i, i + 200);
    if (!DRY) {
      const { error } = await supabase.from('scraper_produkty').upsert(kus, { onConflict: 'alza_url' });
      if (error) { chyby += kus.length; console.warn(`  WARN nové: ${error.message}`); continue; }
    }
    nove += kus.length;
  }

  // ── 5. Čo v e-shope už nie je ─────────────────────────────────────────────
  const vEshope = new Set(produkty.map(k => podlaUrl.get(k.url)?.id).filter(Boolean));
  const zmiznute = existujuce.filter(e => !vEshope.has(e.id) && (e.status === 'new' || e.status === 'approved'));
  let zmazane = 0;
  // Poistka: ak sa výpis nenačítal celý alebo by zmizla viac ako polovica, nemažeme nič.
  const cakajuce = existujuce.filter(e => e.status === 'new' || e.status === 'approved').length;
  if (!celyVypis || zmiznute.length > cakajuce * 0.5) {
    console.warn(`  Mazanie preskočené (výpis ${celyVypis ? 'celý' : 'neúplný'}, zmizlo by ${zmiznute.length} z ${cakajuce}).`);
  } else if (!DRY) {
    for (let i = 0; i < zmiznute.length; i += 200) {
      const { error } = await supabase.from('scraper_produkty').delete().in('id', zmiznute.slice(i, i + 200).map(e => e.id));
      if (error) console.warn(`  WARN mazanie: ${error.message}`); else zmazane += Math.min(200, zmiznute.length - i);
    }
  } else zmazane = zmiznute.length;

  // spoločný postup ako pri ostatných e-shopoch (po-behu.js); varianty farieb zlúčil scraper sám
  if (!DRY) await spracujPoBehu({ supabase, eshop, od: zaciatokBehu, zlucit: false });

  const s = { eshop, vo_vypise: produkty.length, aktualizovane, nove, nove_nepridane: noveNepridane, zmazane, chyby, bez_detailu: bezDetailu };
  console.log(`Hotovo ${eshop}:`, JSON.stringify(s));
  return s;
}

const vysledky = [];
for (const e of vybrany ? [vybrany] : Object.keys(ESHOPY)) vysledky.push(await spracuj(e));
console.log('\nSÚHRN', JSON.stringify(vysledky));
