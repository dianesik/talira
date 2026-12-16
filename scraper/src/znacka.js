// Jednotné oddelenie ZNAČKY od názvu produktu pre všetky e-shopy.
//
// Na webe sa značka berie z názvu v tvare „Značka - zvyšok názvu“ (index.html → rozdelNazov).
// Notino a Vivantis to tak majú od e-shopu; ostatné (Alza, A3 Sport, Sport Vision, Teta …)
// prechádzajú cez sBrandom():
//   - ak e-shop značku pozná (A3 / Sport Vision: data-productbrand), použije sa tá,
//   - inak sa hľadá známa značka na začiatku názvu (pevný zoznam + značky, ktoré už sú v DB),
//   - inak (hadaj: true) sa za značku vezme prvé slovo, ak naozaj vyzerá ako značka.
// Zdvojenú značku zo e-shopu („JORDAN JORDAN Flight“, „THE NORTH FACE THE NORTH FACE …“) odstráni.
//
// Spätné doplnenie pre už uložené produkty: node src/jednorazove/doplnenie-znaciek.js  (bez --apply len vypíše)

import { POVOLENE_ZNACKY_PARFUMY } from './filters.js';

const PEVNE = [
  ...POVOLENE_ZNACKY_PARFUMY,
  // kozmetika a drogéria
  'Huda Beauty', 'RMS Beauty', 'Nude by Nature', 'Australian Bodycare', 'La Roche-Posay', 'PMD Beauty', 'Eau Thermale Avène',
  'Charlotte Tilbury', 'Too Faced', 'Urban Decay', 'Head & Shoulders', 'Herbal Essences', 'Kérastase', 'Hairmate', 'Rodial',
  'Nudestix', 'Bellefontaine', 'Martiderm', 'Melody Lashes', 'OPI', 'Nuxe', 'Vichy', 'Avène', 'Garnier', "L'Oréal", "L'Oréal Paris",
  'Nivea', 'Dove', 'Palmolive', 'Bioderma', 'Eucerin', 'CeraVe', 'Neutrogena', 'Estée Lauder', 'Clinique', 'Lancôme',
  'MAC Cosmetics', 'Maybelline', 'NYX Professional Makeup', 'NYX', 'Rimmel', 'Revlon', 'Bourjois', 'Catrice', 'Essence',
  'Schwarzkopf', 'Pantene', 'Redken', 'Wella', 'Biolage', 'Beurer', 'Old Spice', 'Oral-B', 'Gillette', 'Braun', 'Philips',
  'Remington', 'BaByliss', 'Rowenta', 'Dyson', 'Colgate', 'Sensodyne', 'Elmex', 'Listerine', 'Ariel', 'Lenor', 'Jar',
  'Persil', 'Jelp', 'Pampers', 'Huggies', 'Johnson\'s', 'Bepanthen', 'Sudocrem', 'Weleda', 'Yves Rocher', 'The Ordinary',
  'Paula\'s Choice', 'Medik8', 'Dr. Jart+', 'Some By Mi', 'COSRX', 'Beauty of Joseon', 'Skin1004', 'Numbuzin', 'Biodance',
  'Anua', 'Round Lab', 'Isntree', 'Purito', 'Klairs', 'Missha', 'Holika Holika', 'Erborian', 'Sol de Janeiro',
  // šport a móda
  'The North Face', 'New Balance', 'Under Armour', 'Calvin Klein', 'Tommy Hilfiger', 'Tommy Jeans', 'Ralph Lauren',
  'Hugo Boss', 'Jack & Jones', 'Jack Wolfskin', 'Helly Hansen', 'Fred Perry', 'Lacoste', 'Champion', 'Lee Cooper',
  'Dr. Martens', 'Marc Jacobs', 'Michael Kors', 'Armani Exchange', 'Emporio Armani', 'Dolce & Gabbana', 'Adidas', 'Nike',
  'Jordan', 'Puma', 'Reebok', 'Converse', 'Vans', 'Columbia', 'Merrell', 'Salomon', 'Skechers', 'Asics', 'Mizuno', 'Saucony',
  'Hoka', 'Brooks', 'Fila', 'Kappa', 'Ellesse', 'Umbro', 'Lotto', 'Le Coq Sportif', 'Timberland', 'UGG', 'Crocs',
  'Birkenstock', 'Speedo', 'Arena', 'Napapijri', "Levi's", 'Guess', 'Superdry', 'Diadora', 'Kangol', 'Ocean Pacific',
  'Russell Athletic', 'Starter Black Label', 'Mitchell & Ness', 'Lonsdale', 'Everlast', 'Mammut', 'Salewa', 'Icepeak',
  // technika a domácnosť (Alza)
  'AlzaGuard', 'AlzaErgo', 'AlzaPower', 'AlzaCruise', 'Alza', 'Apple', 'Samsung', 'Xiaomi', 'Huawei', 'Honor', 'Motorola',
  'OnePlus', 'Nothing', 'Google', 'Sony', 'LG', 'JBL', 'Marshall', 'Bose', 'Sennheiser', 'Niceboy', 'Tefal', 'Siemens',
  'Bosch', 'Electrolux', 'Gorenje', 'Whirlpool', 'Beko', 'Sencor', 'Concept', 'ECG', 'Eta', 'Lauben', 'Ninja', 'Philips Hue',
  'Logitech', 'Razer', 'SteelSeries', 'HyperX', 'Corsair', 'Lenovo', 'Asus', 'Acer', 'HP', 'Dell', 'MSI', 'Canon', 'Nikon',
  'GoPro', 'DJI', 'Garmin', 'Amazfit', 'Fitbit', 'Withings', 'Tesla', 'Immax', 'Vention', 'Baseus', 'Anker', 'Belkin',
  'Spigen', '3mk', 'PanzerGlass', 'Tactical', 'Epico', 'FIXED', 'Swissten', 'Trelock', 'GymBeam', 'Nutrend', 'BioTech USA',
  'Lego', 'Playmobil', 'Hasbro', 'Mattel', 'Barbie', 'Hot Wheels', 'L.O.L. Surprise!', 'Babymoov', 'Chicco', 'Philips Avent',
  'Harry Potter', 'Captain America', 'Marvel', 'Star Wars', 'Disney', 'Pokémon', 'Minecraft', 'Spider-Man', 'Paw Patrol',
  'Daniel Wellington', 'Casio', 'Garmin', 'Fossil', 'Tissot', 'Swatch', 'Victorinox', 'Fiskars', 'Tescoma', 'WMF', 'Lamart',
];

// Slová, ktoré na začiatku názvu nie sú značka
const BEZNE = new Set(('set sada darčeková darčekový darčekové balenie súprava multipack mega nový nová nové mini maxi ' +
  'krém šampón kondicionér sprchový sprchová telové telový telová pleťový pleťová pleťové náplň kozmetická kozmetický ' +
  'zubná zubný ústna ústny prací pracie gél mydlo olej parfumovaná toaletná vlasový vlasová vlasové maska sérum rúž lak ' +
  'dámsky dámska dámske pánsky pánska pánske detský detská detské elektrická elektrický holiaci zastrihávač kefka kefky ' +
  'žehlička sušič fén kulma epilátor tabletky kapsule kapsuly aviváž osviežovač vreckovky utierky plienky dezodorant ' +
  'voda parfum parfém balzam tuš doplnok vitamín tričko mikina bunda nohavice tepláky šortky ponožky čiapka šál rukavice ' +
  'obal kryt puzdro sklo fólia nabíjačka kábel držiak stojan batoh taška kufor ruksak hra hračka plyšák plyšová stavebnica ' +
  'puzzle kniha kalendár stolík stôl stolička lampa svietidlo žiarovka hodinky náramok náhrdelník prsteň náušnice ' +
  'samolepkové samolepky farby the a na pre s so z zo do od my mój moja original originálne náhradné hlavice ' +
  'matcha men women kids unisex junior wmns w m u').split(' '));

const DIAKR = /[áäčďéíĺľňóôŕšťúýž]/i;
const bezDiakritiky = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const kluc = s => bezDiakritiky(s).replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();

// „NEW BALANCE“ → „New Balance“, „adidas“ → „Adidas“; krátke skratky (JBL, HP, OPI) ostanú
export function peknaZnacka(z) {
  const t = String(z || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  return t.split(' ').map(w => {
    if (/^[\p{Lu}0-9&'.+-]+$/u.test(w) && w.replace(/[^\p{Lu}]/gu, '').length > 3) return w[0] + w.slice(1).toLowerCase();
    if (/^\p{Ll}/u.test(w) && !/^(by|de|di|la|le|of|&|and|du|von|van)$/.test(w)) return w[0].toUpperCase() + w.slice(1);
    return w;
  }).join(' ');
}

// Slovník známych značiek: kľúč bez diakritiky → pekný tvar
export function vytvorSlovnik(dalsie = []) {
  const m = new Map();
  for (const z of [...dalsie, ...PEVNE]) {   // PEVNE majú prednosť pri zápise tvaru
    const k = kluc(z);
    if (k.length >= 2) m.set(k, PEVNE.includes(z) ? z : (m.get(k) || peknaZnacka(z)));
  }
  return { mapa: m, zoradene: [...m.keys()].sort((a, b) => b.length - a.length) };
}
const ZAKLADNY = vytvorSlovnik();

// Z názvov v tvare „Značka - názov“ (Notino, Vivantis, staršie záznamy) vyberie značky
export function znackyZNazvov(nazvy) {
  const out = new Set();
  for (const n of nazvy) {
    const i = String(n || '').indexOf(' - ');
    if (i <= 0) continue;
    const l = n.slice(0, i).trim();
    if (l.length <= 30 && l.split(/\s+/).length <= 3 && !/\d/.test(l)) out.add(l);
  }
  return [...out];
}

function odrezZnacku(nazov, znackaKluc) {
  let zvysok = String(nazov).trim();
  for (let i = 0; i < 3; i++) {
    const k = kluc(zvysok);
    if (k === znackaKluc) return '';
    if (!k.startsWith(znackaKluc + ' ') && !k.startsWith(znackaKluc + '-')) break;
    // dĺžka značky v pôvodnom texte (diakritika nemení počet znakov po NFD+strip, ale medzery áno) → po slovách
    const slov = znackaKluc.split(' ').length;
    zvysok = zvysok.split(/\s+/).slice(slov).join(' ');
  }
  return zvysok.replace(/^[\s\-–—:|,]+/, '').trim();
}

// Vráti { znacka, zvysok } alebo { znacka: '' } keď značku nepozná
export function rozdelZnacku(produkt, { znacka = '', slovnik = ZAKLADNY, hadaj = false } = {}) {
  const nazov = String(produkt || '').replace(/\s+/g, ' ').trim();
  if (!nazov) return { znacka: '', zvysok: nazov };
  const nastav = (zn) => {
    const k = kluc(zn);
    const zvysok = odrezZnacku(nazov, k);
    return { znacka: slovnik.mapa.get(k) || peknaZnacka(zn), zvysok: zvysok || nazov };
  };
  if (znacka && znacka.trim()) return nastav(znacka.trim());
  const k = kluc(nazov);
  const zname = slovnik.zoradene.find(z => k.startsWith(z + ' ') || k.startsWith(z + ','));
  if (zname) return nastav(slovnik.mapa.get(zname));
  if (!hadaj) return { znacka: '', zvysok: nazov };
  const w = nazov.split(' ')[0].replace(/[,;:]$/, '');
  const velke = /^[\p{Lu}0-9&'.+-]+$/u.test(w);
  const jeZnacka = w.length >= 2 && w.length <= 20 && /^\p{Lu}/u.test(w) && !/\.$/.test(w)
    && /^[\p{L}0-9&'+.-]+$/u.test(w) && !/^\d+$/.test(w)
    && !BEZNE.has(w.toLowerCase()) && (velke || !DIAKR.test(w))
    && nazov.split(' ').length >= 2;
  return jeZnacka ? nastav(w) : { znacka: '', zvysok: nazov };
}

// „Značka - zvyšok“, ak sa značka dá určiť; inak pôvodný názov.
// Názov, ktorý už má tvar „X - …“, sa mení len keď e-shop dal značku (oprava zdvojených názvov).
export function sBrandom(produkt, opts = {}) {
  const nazov = String(produkt || '').trim();
  if (!nazov) return produkt;
  if (nazov.includes(' - ') && !opts.znacka) return nazov;
  const { znacka, zvysok } = rozdelZnacku(nazov, opts);
  if (!znacka || !zvysok || kluc(zvysok) === kluc(znacka)) return nazov;
  return `${znacka} - ${zvysok}`;
}

// Slovník doplnený o značky, ktoré už sú v DB (názvy „Značka - …“ zo všetkých e-shopov)
export async function nacitajSlovnik(supabase) {
  const nazvy = [];
  try {
    for (let od = 0; ; od += 1000) {
      const { data, error } = await supabase.from('zlavy').select('produkt').like('produkt', '% - %')
        .order('id').range(od, od + 999);
      if (error) break;
      for (const r of data || []) nazvy.push(r.produkt);
      if (!data || data.length < 1000) break;
    }
  } catch { /* stačí základný zoznam */ }
  return vytvorSlovnik(znackyZNazvov(nazvy));
}
