import * as cheerio from 'cheerio';
import { parsePrice } from '../normalize.js';
import { POVOLENE_ZNACKY_PARFUMY } from '../filters.js';
import { mnozstevnaZKarty } from '../mnozstevne-akcie.js';

// Brandy zoradené zostupne podľa dĺžky — dlhší brand matchuje prednostne
const ALZA_BRANDY = [
  ...POVOLENE_ZNACKY_PARFUMY,
  'Huda Beauty', 'RMS Beauty', 'Nude by Nature', 'Australian Bodycare',
  'La Roche-Posay', 'PMD Beauty', 'Eau Thermale Avène',
  'Charlotte Tilbury', 'Too Faced', 'Urban Decay', 'Head & Shoulders',
  'Herbal Essences', 'Kérastase', 'Kerastase',
  'Hairmate', 'Affect', 'Rodial', 'Nudestix', 'Attitude',
  'Bellefontaine', 'Martiderm', 'Fluff', 'Melody Lashes',
  'OPI', 'NUXE', 'Nuxe', 'Vichy', 'Avène', 'Avene',
  'Garnier', 'L\'Oréal', 'L\'Oreal', 'Nivea', 'Dove', 'Palmolive',
  'Bioderma', 'Eucerin', 'CeraVe', 'Neutrogena',
  'Estée Lauder', 'Clinique', 'Lancôme', 'MAC Cosmetics',
  'Maybelline', 'NYX', 'Rimmel', 'Revlon', 'Bourjois',
  'Catrice', 'Schwarzkopf', 'Pantene', 'Redken', 'Wella', 'Biolage',
  'Silkn', 'Beurer', 'Beautifly',
].sort((a, b) => b.length - a.length);

function extractBrandAlza(nazov) {
  if (!nazov) return null;
  const n = nazov.toLowerCase();
  for (const brand of ALZA_BRANDY) {
    if (n.startsWith(brand.toLowerCase() + ' ') || n.toLowerCase() === brand.toLowerCase()) {
      return brand;
    }
  }
  return null;
}

function formatProduktNazov(rawNazov) {
  if (!rawNazov || rawNazov.includes(' - ')) return rawNazov;
  const brand = extractBrandAlza(rawNazov);
  if (!brand) return rawNazov;
  const rest = rawNazov.slice(brand.length).replace(/^\s+/, '');
  return `${brand} - ${rest}`;
}

const ODKAZ_PRODUKTU = /<a[^>]+href="([^"]+-d(\d+)\.htm)"[^>]*>/gi;

// Rozdeli HTML na segmenty produktovych kariet. Karta zacina pri prvom
// vyskytu produktoveho odkazu (-dID.htm) daneho id a konci pri prvom
// vyskytu odkazu nasledujuceho produktu. Odolne voci hashovanym classom,
// lae citlive na HTML strukturu - over zive.
export function rozdelKarty(html) {
  const znamky = [];
  for (const m of html.matchAll(ODKAZ_PRODUKTU)) {
    znamky.push({ id: m[2], href: m[1], index: m.index });
  }
  const unikatne = [];
  const videno = new Set();
  for (const z of znamky) {
    if (!videno.has(z.id)) {
      videno.add(z.id);
      unikatne.push(z);
    }
  }
  const karty = [];
  for (let i = 0; i < unikatne.length; i++) {
    const z = unikatne[i];
    const koniec = i + 1 < unikatne.length ? unikatne[i + 1].index : html.length;
    karty.push({ id: z.id, href: z.href, html: html.slice(z.index, koniec) });
  }
  return karty;
}

export function extrahujProdukt(segment, eshop = 'Alza') {
  const $ = cheerio.load(segment.html);

  const menoEl = $(`a.name[href*="-d${segment.id}.htm"]`).first();
  const produkt = formatProduktNazov((menoEl.text() || '').trim() || null);

  const obrazok_url = $('img[src*="image.alza.cz/products"]').first().attr('src') || null;

  const alzaUrl = segment.href.startsWith('http') ? segment.href : `https://www.alza.sk${segment.href}`;

  // Kupony (AlzaDni): data-coupon-code je stabilny atribut.
  const kuponEl = $('[data-coupon-code]').first();
  const kupon_kod = (kuponEl.attr('data-coupon-code') || '').trim().toUpperCase() || null;
  let kupon_zlava_perc = null;
  if (kuponEl.length) {
    const opis =
      (kuponEl.find('.js-coupon-description').text() || kuponEl.text()).match(/z\u013eavu\s+(\d+)\s*%/i);
    if (opis) kupon_zlava_perc = parseInt(opis[1], 10);
  }

  const text = segment.html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();

  // Ceny v karte zoradene vzostupne. Vyradime:
  //  - usetrenu sumu ("Ušetríte 101,99 €") — nie je to cena produktu
  //  - splatkove sumy ("Od 2,06 € mesačne")
  //  - ceny za jednotku ("7,38 €/1 kg", "19,80 €/kg", "4,20 €/l") — za € nasleduje /
  // Regex zachytava aj ceny bez desatiny (napr. "89 €", "2 469 €")
  // ktore BF listing pouziva na rozdiel od AlzaDni.
  //  - sumy usetrene ("Ušetríte 2 €", "Ušetrite 20,90 €") — nie su to ceny produktu
  //  - cislo v kode kuponu ("ALZADNI50 581,90 €" by sa inak citalo ako "50 581,90")
  const textBezUspor = text
    .replace(/U[šs]etr[ií]te\s+\d{1,3}(?:[ .]\d{3})*(?:,\d{2})?\s*€/gi, ' ')
    .replace(/ALZADNI\d+/gi, ' ')
    .replaceAll(kupon_kod || '\0', ' ');   // aj iné kódy s číslom (VYPREDAJ40SK)
  const vsetkyCeny = [...new Set(
    (textBezUspor.match(/\d{1,3}(?:[ .]\d{3})*(?:,\d{2})?\s*€(?!\s*(?:mesačne|na mesiac|\/))/gi) || [])
      .map(parsePrice)
  )].filter(p => p !== null && p > 0).sort((a, b) => a - b);
  const ceny = vsetkyCeny.filter(p => p >= 2);

  if (!produkt || ceny.length === 0) return null;

  // nova_cena = najnizsia realna cena (= cena po kupone, Alza ju takto ukazuje).
  // povodna_cena = cena, z ktorej kupon pocita zlavu (spatne z percenta),
  // inak najvyssia cena v karte.
  let nova_cena = ceny[0];
  let povodna_cena = ceny[ceny.length - 1];

  // Alza ma pre cenu po kupone a beznu cenu vlastne prvky. Maju prednost pred
  // hadanim zo vsetkych sum v karte, kde byva aj hodnota darceka ci doplnkovej sluzby.
  const cenaZPrvku = sel => parsePrice($(sel).first().text().trim());
  const cenaSKuponom = kupon_kod ? cenaZPrvku('.coupon-block__price') : null;
  const beznaCena = kupon_kod ? cenaZPrvku('.js-price-box__primary-price__value') : null;

  if (cenaSKuponom && beznaCena && cenaSKuponom < beznaCena) {
    nova_cena = cenaSKuponom;
    povodna_cena = beznaCena;
  } else if (kupon_kod && kupon_zlava_perc) {
    // Kupon pocita zlavu z AKTUALNEJ ceny (nie z preskrtnutej povodnej): hladame dvojicu
    // (aktualna cena, cena po kupone) so vztahom cena_po_kupone = aktualna * (1 - perc/100).
    // Vyberie sa dvojica s najvyssou aktualnou cenou; drobne cisla v karte (usetrena suma, kusy…) tak
    // nemozu byt omylom vzaté ako cena po kupone. Ceny pod 2 € sa pripustaju len v takejto dvojici.
    const faktor = 1 - kupon_zlava_perc / 100;
    let dvojica = null;
    for (const aktualna of [...vsetkyCeny].reverse()) {
      const poKupone = vsetkyCeny.find(p => p < aktualna && Math.abs(p - aktualna * faktor) <= 0.02);
      if (poKupone !== undefined) { dvojica = { aktualna, poKupone }; break; }
    }
    if (dvojica) {
      nova_cena = dvojica.poKupone;
      povodna_cena = vsetkyCeny[vsetkyCeny.length - 1] > dvojica.aktualna ? vsetkyCeny[vsetkyCeny.length - 1] : dvojica.aktualna;
    } else {
      const zaklad = Math.round((nova_cena * 100 / (100 - kupon_zlava_perc)) * 100) / 100;
      const presny = ceny.find(p => Math.abs(p - zaklad) < 0.015);
      if (presny) povodna_cena = presny;
    }
  } else if (ceny.length >= 2) {
    // BF/event stranky: badge "BLACK FRIDAY -38 %" urcuje skutocnu zlavu.
    // Vyberieme kandidata najblizieho k ocakavanej cene (tolerancia 20 %).
    // Ak ziadny kandidat nesuhlasi (React este nevyrenderoval cenu),
    // vypocitame nova_cena priamo z percenta na badge.
    const badgeMatch = text.match(/(?:BLACK\s+FRIDAY|ALZA\s*DN[IY]|AKCIA)\s+-\s*(\d+)\s*%/i);
    if (badgeMatch) {
      const discountPerc = parseInt(badgeMatch[1]);
      const expectedNova = povodna_cena * (100 - discountPerc) / 100;
      const candidates = ceny.slice(0, -1); // vsetky okrem najvyssej (= povodna)
      const best = candidates.reduce((b, p) =>
        Math.abs(p - expectedNova) < Math.abs(b - expectedNova) ? p : b,
        candidates[candidates.length - 1]
      );
      if (Math.abs(best - expectedNova) <= expectedNova * 0.20) {
        nova_cena = best;
      } else {
        // ziadny kandidat nesuhlasi — React cenu este nevyrenderoval,
        // pouzijeme matematicky vypocet z badge
        nova_cena = Math.round(expectedNova * 100) / 100;
      }
    }
  }

  // Popis pod nazvom (napr. "Bezdrotove sluchadla, Bluetooth 5.3, ..."): zacina typom produktu,
  // preto sluzi ako napoveda pri zaradovani do kategorie (nazov sam casto nehovori, co to je).
  const popis = ($('.Description').first().text() || '').replace(/\s+/g, ' ').trim().slice(0, 220) || null;

  const dostupnost = /Na sklade/i.test(text);
  const objednavaciKod = (text.match(/Objedn\u00e1vac\u00ed k\u00f3d:\s*(\S+)/i) || [])[1] || null;

  return {
    eshop,
    produkt,
    alza_url: alzaUrl,
    obrazok_url,
    odkaz_url: alzaUrl,
    povodna_cena,
    nova_cena,
    cena_po_kupone: kupon_kod ? nova_cena : null,
    kupon_kod,
    kupon_zlava_perc,
    mnozstevna: mnozstevnaZKarty(segment.html),   // '1+1' podľa ikonky, inak null
    popis,
    pocet_kusov: parsiPocetKusov(text),
    dostupnost,
    objednavaciKod
  };
}

// Pocet kusov zo skladovej info na karte Alza.
export function parsiPocetKusov(text) {
  if (/Vypredan|Na objedn\u00e1vku|Nedostupn|na dopln\u011bn/i.test(text)) return 0;
  const presny = text.match(/Posledn[ýé]\s+(\d+)\s*kus/i);
  if (presny) return parseInt(presny[1], 10);
  if (/Posledn[ýé]\s+kus/i.test(text)) return 1;
  const naSklade = text.match(/Na sklade\s*>\s*(\d+)\s*ks/i);
  if (naSklade) return parseInt(naSklade[1], 10);
  return null;
}

export function extrahujZoStranky(html, eshop = 'Alza') {
  return rozdelKarty(html)
    .map(s => extrahujProdukt(s, eshop))
    .filter(Boolean);
}
// Vyhodnoti produkt z karty podla detailu produktu (JSON-LD: { dostupne, cena }).
// Zoznam casto neukazuje "Momentalne nedostupne" ani cenu konkretneho variantu,
// preto sa pred ulozenim overuje na detaile.
//  - dostupne === false          -> 'vyrad'
//  - cena z detailu != cena karty -> 'oprav' (len bez kuponu; pri kupone je cena po kupone, nie z JSON-LD)
//  - inak (aj dostupne === null, t.j. detail sa nepodarilo precitat) -> 'ponechaj'
export function vyhodnotDetailAlza(p, detail) {
  if (!detail) return { akcia: 'ponechaj' };
  if (detail.dostupne === false) return { akcia: 'vyrad', dovod: 'nedostupne' };
  if (!p.kupon_kod && detail.cena && Math.abs(detail.cena - p.nova_cena) > 0.01) {
    return { akcia: 'oprav', nova_cena: detail.cena };
  }
  return { akcia: 'ponechaj' };
}
