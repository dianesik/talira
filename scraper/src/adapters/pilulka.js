// Pilulka.sk — parsovanie listingu /akcie-a-zlavy/ (Nuxt SSR).
//
// Produkty sú v <script id="__NUXT_DATA__"> vo formáte "devalue" (plochý JSON pole,
// objekty odkazujú na ďalšie položky indexom). Na každej strane je 40 produktov.
//
// Akcie (pole giftActions pri produkte), ako ich počítame do ceny za kus:
//   "1+1 ZDARMA" / "2+1 ZADARMO" / "3+1 ZDARMA"  → cena × n / (n+1)
//   "Zľava 35 % nad 2 ks"                         → cena × (1 − 35 %)  (pri kúpe 2 ks značky)
//   "Zľava 25 % nad 499 Kč"                       → cena × (1 − 25 %)  (pri nákupe nad sumu)
// Neberieme: Pilulka PRO (len pre predplatiteľov), DARČEK ZADARMO, Cashback.
// Akcia sa sčíta s bežnou zľavou: % sa počíta voči pôvodnej cene (priceBeforeDiscount).

export const ESHOP = 'Pilulka';
export const ZAKLAD_URL = 'https://www.pilulka.sk';

const DEVALUE_OBALY = new Set([
  'Reactive', 'ShallowReactive', 'Ref', 'ShallowRef', 'EmptyRef', 'EmptyShallowRef', 'NuxtError',
]);

/** Rozbalí __NUXT_DATA__ a vráti všetky objekty produktov (karta v zozname). */
export function extrahujProdukty(html) {
  const m = String(html || '').match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return { produkty: [], celkom: null };
  let d;
  try { d = JSON.parse(m[1]); } catch { return { produkty: [], celkom: null }; }

  const cache = new Map();
  const r = i => {
    if (typeof i !== 'number' || i < 0) return undefined;
    if (cache.has(i)) return cache.get(i);
    const v = d[i];
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) {
      if (typeof v[0] === 'string' && DEVALUE_OBALY.has(v[0])) return r(v[1]);
      const a = []; cache.set(i, a);
      for (const x of v) a.push(r(x));
      return a;
    }
    const o = {}; cache.set(i, o);
    for (const k of Object.keys(v)) o[k] = r(v[k]);
    return o;
  };

  const produkty = [];
  let celkom = null;
  d.forEach((x, i) => {
    if (!x || typeof x !== 'object' || Array.isArray(x)) return;
    if ('brandName' in x && 'giftActions' in x && 'priceBeforeDiscount' in x) produkty.push(r(i));
    else if ('total' in x && 'products' in x && typeof d[x.total] === 'number') celkom = d[x.total];
  });
  return { produkty, celkom };
}

/**
 * Odkazy na filtre akcií "1 + 1", "2 + 1", "3 + 1" z bočného filtra listingu
 * (napr. /akcie-a-zlavy/najvacsia-zlava?vt[0]=2). Slúžia ako poistka, aby žiadna x+1 akcia nechýbala.
 */
export function extrahujFiltreAkcii(html) {
  const m = String(html || '').match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return [];
  let d;
  try { d = JSON.parse(m[1]); } catch { return []; }
  const vysl = new Map();
  for (const x of d) {
    if (!x || typeof x !== 'object' || Array.isArray(x) || !('identifier' in x) || !('title' in x)) continue;
    const title = d[x.title], url = d[x.url], pocet = d[x.count];
    if (typeof title !== 'string' || typeof url !== 'string' || !url.startsWith('/')) continue;
    if (!/^\d+\s*\+\s*\d+$/.test(title.trim())) continue;
    vysl.set(title.replace(/\s+/g, ''), { nazov: title.replace(/\s+/g, ''), url, pocet: typeof pocet === 'number' ? pocet : null });
  }
  return [...vysl.values()];
}

const zaokruhli = v =>Math.round(v * 100) / 100;
const bezHtml = s => String(s || '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&euro;/g, '€').replace(/&ndash;/g, '–')
  .replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/\s+/g, ' ').trim();

/**
 * Rozpozná akciu z titulku (giftActions[].title).
 * @returns {{typ:string, faktor:number, poznamka:string}|null}
 */
export function rozpoznajAkciu(title) {
  const t = String(title || '').trim();
  let m = t.match(/^(\d+)\s*\+\s*1\b/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 9) {
      return { typ: `${n}+1`, faktor: n / (n + 1), poznamka: `${n}+1 zadarmo · cena za kus pri kúpe ${n + 1} ks` };
    }
  }
  m = t.match(/^Zľava\s+(\d+)\s*%\s+nad\s+(\d+)\s*ks/i);
  if (m) {
    const p = parseInt(m[1], 10);
    return { typ: `-${p} % pri ${m[2]} ks`, faktor: 1 - p / 100, poznamka: `−${p} % pri kúpe ${m[2]} ks vybraných produktov značky` };
  }
  m = t.match(/^Zľava\s+(\d+)\s*%\s+nad\s+([\d\s.,]+)\s*(Kč|€|eur)/i);
  if (m) {
    const p = parseInt(m[1], 10);
    const suma = m[2].trim();
    return { typ: `-${p} % nad ${suma} ${m[3]}`, faktor: 1 - p / 100, poznamka: `−${p} % pri nákupe vybraných produktov nad ${suma} ${m[3]}` };
  }
  return null;
}

/**
 * Z produktu Pilulky spraví riadok pre Taliru (bez DB polí).
 * Vyberie najvýhodnejšiu akciu a podľa nej spočíta cenu za kus a % zľavy.
 */
export function spracujProdukt(p, { dnes = new Date() } = {}) {
  const cena = Number(p.price);
  if (!Number.isFinite(cena) || cena <= 0 || !p.url) return null;
  const povodna = Number(p.priceBeforeDiscount) > cena ? Number(p.priceBeforeDiscount) : cena;

  const teraz = Math.floor(dnes.getTime() / 1000);
  let najlepsia = null;
  for (const g of p.giftActions || []) {
    if (!g || g.isPremiumExclusive || g.isForLoggedOnly || g.isForWeb === false) continue;
    if (g.validTill && g.validTill < teraz) continue;
    if (g.validSince && g.validSince > teraz) continue;
    const a = rozpoznajAkciu(g.title);
    if (!a) continue;
    if (!najlepsia || a.faktor < najlepsia.faktor) {
      najlepsia = { ...a, platnaDo: g.validTill || null, popis: bezHtml(g.subtitle) };
    }
  }

  const presna = najlepsia ? cena * najlepsia.faktor : cena;
  const nova = zaokruhli(presna);
  // % z nezaokrúhlenej ceny (inak by 1+1 za 4,09 € vyšlo 49 % namiesto 50 %)
  const zlava = povodna > 0 ? Math.floor(((povodna - presna) / povodna) * 100 + 1e-9) : 0;

  const znacka = String(p.brandName || '').trim();
  // Názov vo formáte „Značka - zvyšok" (ako ostatné e-shopy). Značku posiela Pilulka zvlášť,
  // takže ju nehádame zo slov (inak vzniklo „Eric - Favre…", „Scandinavian - Biolabs®…").
  let produkt = String(p.name || '').trim();
  if (znacka) {
    const zvysok = produkt.toLowerCase().startsWith(znacka.toLowerCase())
      ? produkt.slice(znacka.length).replace(/^[\s\-–,:]+/, '').trim()
      : produkt;
    if (zvysok) produkt = `${znacka} - ${zvysok}`;
  }

  const platnaDo = najlepsia && najlepsia.platnaDo
    ? new Date(najlepsia.platnaDo * 1000).toISOString().slice(0, 10)
    : null;

  return {
    id: p.id,
    url: ZAKLAD_URL + p.url,
    produkt,
    znacka: znacka || null,
    obrazok_url: p.imageBySize?.imageCdn320 || p.imageCdn || p.image || null,
    kategorie: Array.isArray(p.categoryNames) ? p.categoryNames.filter(Boolean) : [],
    povodna_cena: zaokruhli(povodna),
    bezna_cena: cena,                       // cena 1 ks bez akcie (len pre log / info)
    nova_cena: nova,                        // pri akcii = cena za kus pri splnení podmienky
    zlavnene_percento: zlava,
    akcia_typ: najlepsia ? najlepsia.typ : null,
    akcia_poznamka: najlepsia ? najlepsia.poznamka : null,
    akcia_popis: najlepsia ? najlepsia.popis : null,   // text z webu (napr. "Vložte do košíka 3 vybrané produkty značky…")
    platna_do: platnaDo,
    dostupny: p.isAvailable !== false && !p.isTemporarySold,
    len_pre_pro: !!p.isPremiumExclusive,
  };
}
