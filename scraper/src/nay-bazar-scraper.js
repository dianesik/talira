// NAY Bazár (nay.sk) – bazárové kusy (rozbalené, zánovné, s kozmetickou chybou, s miernym poškodením)
// za nižšiu cenu, než má nový kus.
//
// Ako to ide:
//   Pre každú vybranú podkategóriu sa otvorí výpis s filtrom bazáru
//     https://www.nay.sk/<kategoria>?param[-8][]=2&page=N
//   (filter funguje len v podkategóriách, nie v hlavných kategóriách ani na úvodnej stránke).
//   Karta produktu má bežnú cenu (data-product-price) a „Bazár od X €“ – najnižšiu cenu bazárového kusu.
//   Zľava = bazárová cena oproti cene nového kusu v NAY.
//   Stav tovaru (rozbalené…) a presná cena konkrétneho kusu sú až v detaile produktu; tu sa berie „od“.
//
// node src/nay-bazar-scraper.js --dry-run                 – len výpis, nič nezapisuje (odporúčané najprv)
// node src/nay-bazar-scraper.js --dry-run --min-zlava 15  – prah zľavy (predvolene 40)
// node src/nay-bazar-scraper.js --kategoria televizory    – jedna podkategória
// node src/nay-bazar-scraper.js --max-stran 2             – na skúšku
import 'dotenv/config';
import * as cheerio from 'cheerio';
import { pathToFileURL } from 'url';
import { createClient } from '@supabase/supabase-js';
import { createStore } from './store.js';
import { MIN_ZLAVA_PERC, MAX_ZLAVA_PERC } from './review-auto.js';
import { jeVyluceny } from './filters.js';
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';

const ZAKLAD = 'https://www.nay.sk';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

// Podkategórie, kde ľudia hľadajú techniku a bazár dáva zmysel (drahšie veci, kde sa zľava vyplatí).
// Zámerne vynechané: svietidlá a žiarovky, príslušenstvo, vianočné veci, hračky, LEGO, merchandise
// (lacné veci, kde bazár nemá cenu) a nadradené kategórie, ktoré by sa duplikovali (napr. „nositelna-elektronika“).
// podkategória NAY -> [kategória Taliry, podkategória Taliry]  (zhodné s kategorie.js / taxonomia.js)
// Poradie je dôležité: produkt sa uloží pri prvej podkategórii, v ktorej sa objaví.
const VS = ['domácnosť', 'veľké spotrebiče'];
const AUDIO = ['technika', 'slúchadlá a audio'];
const MONITORY = ['technika', 'monitory'];
export const KATEGORIE = {
  // Veľké spotrebiče (každý druh má vlastnú podkategóriu)
  'chladnicky': ['domácnosť', 'chladničky a mrazničky'], 'mraznicky': ['domácnosť', 'chladničky a mrazničky'],
  'pracky': ['domácnosť', 'práčky a sušičky'], 'susicky': ['domácnosť', 'práčky a sušičky'],
  'umyvacky-riadu': ['domácnosť', 'umývačky riadu'],
  'sporaky': ['domácnosť', 'rúry a varné dosky'], 'vstavane-rury': ['domácnosť', 'rúry a varné dosky'], 'varne-dosky': ['domácnosť', 'rúry a varné dosky'],
  'digestory': ['domácnosť', 'odsávače pár'],
  'mikrovlnne-rury': ['domácnosť', 'mikrovlnné rúry'],
  'klimatizacie': ['domácnosť', 'klimatizácie'],
  // Malé a domáce spotrebiče
  'roboticke-vysavace-a-mopy-xiaomi': ['domácnosť', 'vysávače'],
  'osobne-vahy': ['domácnosť', 'osobné váhy'],
  'varenie-na-cestach': ['domácnosť', 'kuchynské a domáce potreby'],
  // TV a audio
  'televizory': ['technika', 'televízie'],
  'soundbary': AUDIO, 'bezdrotove-reproduktory': AUDIO, 'party-reproduktory': AUDIO, 'reprosustavy': AUDIO,
  'gramofony': AUDIO, 'mikro-a-mini-systemy': AUDIO, 'sluchadla': AUDIO, 'herne-sluchadla': AUDIO,
  'projektory': ['technika', 'projektory'],
  // Telefóny, hodinky, tablety, počítače
  'mobilne-telefony': ['technika', 'mobily'],
  'inteligentne-hodinky': ['technika', 'smart hodinky a fitness'],
  'tablety-samsung': ['technika', 'tablety'], 'ipad': ['technika', 'tablety'],
  'notebooky-s-os-windows-11': ['technika', 'notebooky'], 'herne-notebooky': ['technika', 'notebooky'],
  'monitory': MONITORY, 'herne-monitory': MONITORY,
  'herne-mysi': ['technika', 'myši a klávesnice'], 'herne-klavesnice': ['technika', 'myši a klávesnice'],
  'graficke-karty': ['technika', 'počítačové komponenty'],
  'herne-pocitace': ['technika', 'počítače'],
  // Ostatná technika
  'drony': ['technika', 'drony a kamery'], 'ip-kamery': ['technika', 'drony a kamery'],
  'elektrokolobezky': ['technika', 'elektromobilita'], 'elektrobicykle': ['technika', 'elektromobilita'],
  'panske-holenie': ['hygiena', 'holenie a zastrihávače'], 'zastrihavace': ['hygiena', 'holenie a zastrihávače'],
  'inteligentne-spotrebice': ['domácnosť', 'smart home a svietidlá'],   // posledná: najširšia, prekrýva sa s ostatnými
};

// Široké kategórie NAY (Inteligentné spotrebiče, Zastrihávače...) obsahujú všeličo,
// preto sa tam druh produktu určuje podľa názvu. Čo sa nedá určiť, dostane kategóriu až v admine.
const SIROKE = new Set(['inteligentne-spotrebice', 'zastrihavace', 'panske-holenie', 'varenie-na-cestach']);
const bezDiakritiky = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const PRAVIDLA = [
  [/vysavac|mop\b|\bmopy\b/, ['domácnosť', 'vysávače']],
  [/chladnic|mraznic/, ['domácnosť', 'chladničky a mrazničky']],
  [/pracka|susicka/, ['domácnosť', 'práčky a sušičky']],
  [/umyvacka/, ['domácnosť', 'umývačky riadu']],
  [/odsavac|digestor/, ['domácnosť', 'odsávače pár']],
  [/mikrovln/, ['domácnosť', 'mikrovlnné rúry']],
  [/\brura\b|\brury\b|varna doska|sklokeramick|indukcn|sporak/, ['domácnosť', 'rúry a varné dosky']],
  [/klimatiz/, ['domácnosť', 'klimatizácie']],
  [/kavovar|espresso/, ['domácnosť', 'kávovary']],
  [/mixer|mlync|krajac|robot kuchynsky|zmrzlin|odstavovac|sekac|nutribullet/, ['domácnosť', 'mixéry a roboty']],
  [/\bgril\b|hriankovac|toaster|sendvic|fritez|pecuc|raclett/, ['domácnosť', 'grily a toastery']],
  [/varic|kuchynsk/, ['domácnosť', 'ostatné kuchynské spotrebiče']],
  [/\bvaha\b/, ['domácnosť', 'osobné váhy']],
  [/zehlic|naparovac/, ['domácnosť', 'žehlenie']],
  [/ventilator|ohrievac|teplovzdusn|radiator/, ['domácnosť', 'ventilátory a ohrievače']],
  [/zvlhcovac|cistic vzduchu|odvlhcovac/, ['domácnosť', 'čistenie vzduchu']],
  [/holiac|zastrihavac|strojcek na vlasy|epilator|fuzov|vlasov|brit/, ['hygiena', 'holenie a zastrihávače']],
  [/hodinky|smartwatch/, ['technika', 'smart hodinky a fitness']],
  [/kamera|\bdron/, ['technika', 'drony a kamery']],
  [/\bmys\b|klavesnic/, ['technika', 'myši a klávesnice']],
  [/sluchadl|headset|reproduktor|soundbar|gramofon|minisystem|mikrosystem/, ['technika', 'slúchadlá a audio']],
  [/televizor/, ['technika', 'televízie']],
  [/kolobezk|elektrobicykel/, ['technika', 'elektromobilita']],
  [/mobilny telefon/, ['technika', 'mobily']],
  [/smart|inteligentn|svietidl|lampa|ziarovk|zasuvk/, ['domácnosť', 'smart home a svietidlá']],
];
export function urciPodlaNazvu(produkt) {
  const n = bezDiakritiky(produkt);
  for (const [re, kat] of PRAVIDLA) if (re.test(n)) return kat;
  return null;
}
export function urciKategoriu(produkt, slug) {
  if (!SIROKE.has(slug)) return KATEGORIE[slug];
  return urciPodlaNazvu(produkt);   // null = nepoznáme   // nepoznáme: kategóriu doplní admin
}

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const DRY = argv.includes('--dry-run');
const MIN_ZLAVA = parseInt(arg('--min-zlava', String(MIN_ZLAVA_PERC)), 10);   // pevne 40 % ako všade v Talire
const PLATNOST_DNI = 3;   // ako ranné behy: ponuka platí 3 dni, ďalší beh ju predĺži
const MAX_STRAN = parseInt(arg('--max-stran', '40'), 10);
const JEDNA = arg('--kategoria', null);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const cenaZTextu = s => {
  const m = String(s || '').replace(/ /g, ' ').match(/(\d[\d ]*(?:,\d{1,2})?)\s*€/);
  return m ? Number(m[1].replace(/\s/g, '').replace(',', '.')) : null;
};

/** NAY namiesto stránky poslal overenie prehliadača (HTTP 200, ale bez obsahu). */
export function jeOverenieRobota(html) {
  return /bobcmn|\/TSPD\//.test(String(html || '')) && !/data-product-price|application\/ld\+json/.test(html);
}

class Blokovane extends Error {}

async function stiahni(url) {
  for (let pokus = 1; pokus <= 4; pokus++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'sk-SK,sk;q=0.9' } });
      if (r.status === 404) return null;
      if (r.status === 429 || r.status >= 500 || r.status === 403) throw new Error('HTTP ' + r.status);
      const html = await r.text();
      if (jeOverenieRobota(html)) throw new Blokovane('NAY žiada overenie prehliadača (ochrana proti robotom)');
      return html;
    } catch (e) {
      if (pokus === 4 || e instanceof Blokovane) throw e;
      await sleep(2000 * pokus);
    }
  }
}

// Karty s bazárovou cenou z jednej stránky výpisu
export function kartyZoStranky(html) {
  const $ = cheerio.load(html);
  const karty = [];
  $('.price-box-sale-variant.variant-bazar').each((_, el) => {
    // karta = najbližší predok, ktorý obsahuje práve jednu cenovku produktu
    let card = $(el);
    for (let i = 0; i < 12; i++) {
      card = card.parent();
      if (!card.length) break;
      if (card.find('.item-price[data-product-price]').length === 1 && card.find('a[href]').length) break;
    }
    const cena = Number(card.find('.item-price[data-product-price]').first().attr('data-product-price'));
    const bazar = cenaZTextu($(el).attr('aria-label') || $(el).text());
    const odkaz = card.find('a[href]').filter((_, a) => /^\/[a-z0-9-]+$/i.test($(a).attr('href') || '') || /nay\.sk\/[a-z0-9-]+$/i.test($(a).attr('href') || '')).first();
    const href = odkaz.attr('href');
    const nazov = (card.find('h2, h3, .item-title, [class*="title"] a').first().text() || odkaz.attr('title') || odkaz.text()).replace(/\s+/g, ' ').trim();
    const img = card.find('img').filter((_, i) => /\/(product|image|media|upload)/i.test($(i).attr('src') || $(i).attr('data-src') || '') || true).first();
    const obrazok = img.attr('data-src') || img.attr('src') || null;
    if (!href || !cena || !bazar || !nazov) return;
    karty.push({
      produkt: nazov,
      url: new URL(href, ZAKLAD).href,
      obrazok_url: obrazok ? new URL(obrazok, ZAKLAD).href : null,
      nova_cena_noveho: cena,
      bazar_cena: bazar,
    });
  });
  return karty;
}


/**
 * Detail produktu: správna fotka (z JSON-LD, nie energetický štítok z karty), bazárové kusy
 * so stavom, cenou a odkazom a obyčajná cena nového kusu.
 * @returns {{ obrazok_url, bezna_cena, kusy: Array<{stav, cena, bezna_cena, url, poznamky, posledny}> }}
 */
export function parsujDetail(html, urlProduktu) {
  const $ = cheerio.load(html);
  let obrazok = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (obrazok) return;
    try {
      const j = JSON.parse($(el).contents().text());
      if (j && j['@type'] === 'Product' && j.image) obrazok = Array.isArray(j.image) ? j.image[0] : j.image;
    } catch { /* iný blok */ }
  });
  if (!obrazok) obrazok = $('meta[property="og:image"]').attr('content') || null;

  const kusy = [];
  $('.product-box__sale.js-product-box-sale').each((_, el) => {
    const $e = $(el);
    let g = {};
    try { g = JSON.parse($e.attr('data-gtm-data-product') || '{}'); } catch { /* bez údajov */ }
    const href = $e.find('a[href]').first().attr('href');
    const cena = Number(g.price) || null;
    const text = $e.text().replace(/\s+/g, ' ');
    const m = text.match(/-\s*(\d{1,2})\s*%\s*([\d ]+(?:,\d{1,2})?)\s*€/);
    if (!href || !cena) return;
    kusy.push({
      stav: g.item_labels || $e.find('.flag').first().text().trim() || 'Bazár',
      cena,
      bezna_cena: m ? Number(m[2].replace(/\s/g, '').replace(',', '.')) : null,
      url: new URL(href, ZAKLAD).href,
      poznamky: $e.find('.product-box__sale-description li').map((_, li) => $(li).text().trim()).get().filter(Boolean),
      posledny: /Posledný kus/i.test(g.item_availability_state || ''),
    });
  });
  const bezna = kusy.map(k => k.bezna_cena).filter(Boolean)[0] || null;
  return { obrazok_url: obrazok ? new URL(obrazok, ZAKLAD).href : null, bezna_cena: bezna, kusy };
}

// Kusy rovnakého stavu a ceny spojí do jedného variantu (s počtom), zoradené od najlacnejšieho
export function zlucKusyDoVariantov(kusy) {
  const mapa = new Map();
  for (const k of kusy) {
    const kluc = `${k.stav}|${k.cena}`;
    if (!mapa.has(kluc)) mapa.set(kluc, { ...k, pocet: 0 });
    mapa.get(kluc).pocet++;
  }
  return [...mapa.values()].sort((a, b) => a.cena - b.cena);
}

async function zberKategorie(kat) {
  const vysledok = new Map();
  for (let strana = 1; strana <= MAX_STRAN; strana++) {
    const url = `${ZAKLAD}/${kat}?param[-8][]=2${strana > 1 ? '&page=' + strana : ''}`;
    const html = await stiahni(url);
    if (!html) break;
    const karty = kartyZoStranky(html);
    const predtym = vysledok.size;
    for (const k of karty) vysledok.set(k.url, { ...k, kategoria_nay: kat });
    if (!karty.length || vysledok.size === predtym) break;   // prázdna alebo opakovaná strana = koniec
    await sleep(1200);
  }
  return [...vysledok.values()];
}

function naRiadok(p, platnaDo, akciaId = null) {
  const kat = urciKategoriu(p.produkt, p.kategoria_nay);
  // V databáze sa kategórie ukladajú s veľkým začiatočným písmenom (Technika, Slúchadlá a audio), inak vzniknú duplicity vo filtroch
  const velke = t => (t ? t[0].toUpperCase() + t.slice(1) : t);
  const [kategoria, podkategoria] = kat ? [velke(kat[0]), velke(kat[1])] : [null, null];
  const varianty = p.varianty.map(v => ({
    nazov: v.pocet > 1 ? `${v.stav} (${v.pocet} ks)` : v.stav,
    stav: v.stav,
    stara: p.bezna_cena,
    nova: v.cena,
    url: v.url,
    poznamka: v.poznamky.join(', '),
  }));
  return {
    eshop: 'NAY',
    // „(bazár)“ v názve, aby sa bazárový kus nezamenil s novým a nezlúčil s ním v porovnaní cien
    produkt: `${p.produkt} (bazár)`,
    // stabilný odkaz: stránka produktu, otvorená rovno na bazárových variantoch (kusy sa predávajú a menia)
    alza_url: `${p.url}#bazarove-alternativy`,
    odkaz_url: `${p.url}#bazarove-alternativy`,
    obrazok_url: p.obrazok_url,
    alza_kategoria: 'Bazár',
    alza_podkategoria: p.kategoria_nay,
    kategoria,
    podkategoria,
    potrebuje_kategoriu: !kat,
    povodna_cena: p.bezna_cena,
    nova_cena: p.bazar_cena,
    zlavnene_percento: p.zlavnene_percento,
    platna_do: platnaDo,
    kupon_kod: null,
    kupon_zlava_perc: null,
    cena_po_kupone: null,
    pocet_kusov: p.varianty.reduce((s, v) => s + v.pocet, 0),
    popis: 'Bazárový kus (rozbalený, zánovný, s kozmetickou chybou alebo s miernym poškodením) s 12-mesačnou zárukou. Zľava je oproti bežnej cene nového kusu v NAY.',
    varianty,
    eshop_akcia_id: akciaId,   // prepojenie s akciou „NAY Bazár“ (eshop_akcie), zobrazí sa pri zľave v detaile
    status: 'new',
  };
}

// Riadok „STOP:“ a kód 2 = nočný beh to nahlási ako problém, nie ako prázdny výsledok.
function zastav(dovod) {
  console.error(`STOP: NAY — ${dovod}`);
  process.exitCode = 2;
}

async function main() {
  const kategorie = JEDNA ? [JEDNA] : Object.keys(KATEGORIE);
  for (const k of kategorie) if (!KATEGORIE[k]) { console.error(`Neznáma podkategória: ${k} (pridaj ju do KATEGORIE)`); process.exit(1); }
  console.log(`NAY Bazár | ${kategorie.length} podkategórií | zľava od ${MIN_ZLAVA} % ${DRY ? '| DRY-RUN' : ''}`);
  const vsetky = new Map();
  const t0 = Date.now();
  for (const kat of kategorie) {
    let nove = 0;
    try {
      const produkty = await zberKategorie(kat);
      for (const p of produkty) if (!vsetky.has(p.url)) { vsetky.set(p.url, p); nove++; }
      console.log(`  ${kat}: ${produkty.length} s bazárom, nových ${nove}`);
    } catch (e) {
      if (e instanceof Blokovane) return zastav(e.message);
      console.warn(`  WARN ${kat}: ${e.message}`);
    }
    await sleep(1200);
  }
  if (!vsetky.size) return zastav('nenájdený žiadny bazárový kus (blokovanie alebo zmena webu)');
  // Detail: len pre produkty, ktorým výpis ukazuje aspoň 25 % (cena „od“ v zozname sa môže líšiť od detailu)
  const kandidati = [...vsetky.values()].filter(p => Math.round((1 - p.bazar_cena / p.nova_cena_noveho) * 100) >= 25);
  console.log(`
Detail ${kandidati.length} produktov (správne fotky, stav a ceny kusov, odkazy na bazár)...`);
  const vyp = [];
  let n = 0;
  for (const p of kandidati) {
    n++;
    try {
      const html = await stiahni(p.url);
      if (!html) { console.log(`  preskočené (404): ${p.url}`); continue; }
      const d = parsujDetail(html, p.url);
      const varianty = zlucKusyDoVariantov(d.kusy);
      const bezna = d.bezna_cena || p.nova_cena_noveho;
      if (!varianty.length || !bezna) { console.log(`  bez bazárových kusov v detaile: ${p.produkt}`); continue; }
      const najlacnejsi = varianty[0].cena;
      vyp.push({ ...p, obrazok_url: d.obrazok_url || p.obrazok_url, bezna_cena: bezna, bazar_cena: najlacnejsi, varianty,
        zlavnene_percento: Math.round((1 - najlacnejsi / bezna) * 100) });
    } catch (e) {
      if (e instanceof Blokovane) return zastav(e.message);
      console.warn(`  WARN detail ${p.url}: ${e.message}`);
    }
    if (n % 25 === 0) console.log(`  detail ${n}/${kandidati.length}`);
    await sleep(1000);
  }

  const pasma = [[40, 100], [30, 39], [20, 29], [10, 19], [1, 9], [-100, 0]];
  console.log(`
Unikátnych produktov s bazárom: ${vyp.length} (trvanie ${Math.round((Date.now() - t0) / 1000)} s)`);
  for (const [od, do_] of pasma) console.log(`  zľava ${od}…${do_} %: ${vyp.filter(p => p.zlavnene_percento >= od && p.zlavnene_percento <= do_).length}`);

  // Filter: zľava od MIN_ZLAVA (40 %), nie nad MAX (podozrivá cena), bežné vylúčenia a značky
  const supabase = DRY ? null : createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const vyluceneZnacky = await nacitajVyluceneZnacky('NAY').catch(() => []);
  const dobre = vyp
    .filter(p => p.zlavnene_percento >= MIN_ZLAVA && p.zlavnene_percento <= MAX_ZLAVA_PERC)
    .filter(p => !jeVyluceny({ produkt: p.produkt, kategoria: (urciKategoriu(p.produkt, p.kategoria_nay) || KATEGORIE[p.kategoria_nay])[0] }))
    .filter(p => !jeVylucenaZnacka({ produkt: p.produkt }, vyluceneZnacky))
    .sort((a, b) => b.zlavnene_percento - a.zlavnene_percento);
  console.log(`
Po filtri (−${MIN_ZLAVA} % až −${MAX_ZLAVA_PERC} %): ${dobre.length} produktov`);
  for (const p of dobre.slice(0, 15)) console.log(`  −${p.zlavnene_percento} % | ${p.bazar_cena} € (bežná ${p.bezna_cena} €, ${p.varianty.length} var.) | ${(urciKategoriu(p.produkt, p.kategoria_nay) || ['?']).join(' / ')} | ${p.produkt}`);
  if (DRY || !dobre.length) return;

  // e-shop NAY v tabuľke eshopy (logo sa doplní v admine)
  const { data: es } = await supabase.from('eshopy').select('id').eq('nazov', 'NAY').limit(1);
  if (!es?.length) {
    const { error } = await supabase.from('eshopy').insert({ nazov: 'NAY', logo_url: null });
    console.log(error ? `WARN eshopy: ${error.message}` : 'E-shop NAY pridaný do tabuľky eshopy.');
  }

  const platnaDo = new Date(Date.now() + PLATNOST_DNI * 86400000).toISOString().slice(0, 10);
  const store = createStore();   // po skončení spustí zlúčenie, kategorizáciu, review-auto a publikovanie
  const { data: akcie } = await supabase.from('eshop_akcie').select('id').eq('eshop', 'NAY').ilike('nazov_akcie', '%Bazár%').limit(1);
  const akciaId = akcie?.[0]?.id ?? null;
  if (!akciaId) console.warn('WARN: akcia NAY Bazár v eshop_akcie nenájdená (spusti add-nay-bazar-akcia.js), produkty nebudú prepojené.');
  const rows = dobre.map(p => naRiadok(p, platnaDo, akciaId));
  let ulozenych = 0;
  for (let i = 0; i < rows.length; i += 25) {
    try {
      const r = await store.upsertDoKatalogu(rows.slice(i, i + 25));
      ulozenych += rows.slice(i, i + 25).length;
      console.log(`  uložené ${Math.min(i + 25, rows.length)}/${rows.length} (staging ${r.staging}, snapshoty ${r.snapshots}, aktivované ${r.aktivovane}, deaktivované ${r.deaktivovane})`);
    } catch (e) {
      console.warn(`  WARN ukladanie dávky ${i}: ${e.message}`);
    }
  }
  console.log(`
CELKOVO ULOŽENÝCH: ${ulozenych}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(e); process.exit(1); });
}
