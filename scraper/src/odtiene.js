// Spoločná logika pre kozmetiku s odtieňmi (rúže, make-upy, očné tiene, laky…).
//
// Namiesto samostatného záznamu za každý odtieň vznikne JEDEN záznam v `zlavy`:
//   - produkt          = názov produktu BEZ odtieňa
//   - nova_cena / povodna_cena / zlavnene_percento = najlacnejší odtieň
//   - varianty         = [{ nazov, stara, nova, url, farba? }, …]  (všetky dostupné odtiene)
//
// Web (index.html) z poľa `varianty` vykreslí farebné krúžky, ak má každý odtieň inú farbu;
// ak má variant `obrazok`, vykreslí textové čipy s fotkou (vône bez farby).

const zaokruhli = n => Math.round(n * 100) / 100;

export function percentoZlavy(stara, nova) {
  if (!stara || !nova || nova >= stara) return 0;
  return Math.round((1 - nova / stara) * 100);
}

// "odtieň 732 Grenadine" → "732 Grenadine"
export function cistyNazovOdtiena(s) {
  return String(s || '')
    .replace(/^\s*odtie[nň]\s*[:\-]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizujHex(h) {
  const m = String(h || '').trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m) return null;
  let x = m[1];
  if (x.length === 3) x = x.split('').map(c => c + c).join('');
  return '#' + x.toUpperCase();
}

/**
 * Z odtieňov (už len dostupných) zostaví pole `varianty` a vyberie najlacnejší.
 * @param {Array<{nazov, stara, nova, url, farba}>} odtiene
 * @returns {{ varianty, najlacnejsi } | null}  null ak nie sú aspoň 2 odtiene
 */
export function zostavVarianty(odtiene) {
  const videne = new Set();
  const varianty = [];
  for (const o of odtiene || []) {
    const nazov = cistyNazovOdtiena(o.nazov);
    const nova = o.nova != null ? zaokruhli(Number(o.nova)) : null;
    if (!nazov || !nova || videne.has(nazov.toLowerCase())) continue;
    videne.add(nazov.toLowerCase());
    const stara = o.stara != null && Number(o.stara) > nova ? zaokruhli(Number(o.stara)) : null;
    const v = { nazov, stara, nova, url: o.url || null };
    const farba = normalizujHex(o.farba);
    if (farba) v.farba = farba;
    // vlastná fotka variantu (e-shopy, kde má každá vôňa/odtieň iný obrázok, napr. Teta drogéria)
    if (o.obrazok && /^https?:\/\//i.test(String(o.obrazok))) v.obrazok = String(o.obrazok);
    varianty.push(v);
  }
  if (varianty.length < 2) return null;

  // E-shop niekedy dá dvom odtieňom rovnaký obrázok/farbu. Web kreslí krúžky len
  // keď sú farby rôzne → zhodnú farbu posunieme o neviditeľný kúsok (±1 na kanál).
  const pouzite = new Set();
  for (const v of varianty) {
    if (!v.farba) continue;
    let hex = v.farba;
    for (let k = 1; pouzite.has(hex) && k < 40; k++) {
      const c = [1, 3, 5].map(i => parseInt(v.farba.slice(i, i + 2), 16));
      hex = '#' + c.map(x => Math.max(0, Math.min(255, x + (x > 127 ? -k : k))).toString(16).padStart(2, '0')).join('').toUpperCase();
    }
    v.farba = hex;
    pouzite.add(hex);
  }

  // Najlacnejší odtieň — prednostne spomedzi zľavnených (odtieň bez pôvodnej ceny
  // nie je akcia); pri rovnakej cene ten s vyššou zľavou.
  const zlavnene = varianty.filter(v => v.stara);
  const najlacnejsi = (zlavnene.length ? zlavnene : varianty).reduce((best, v) => {
    if (!best) return v;
    if (v.nova < best.nova) return v;
    if (v.nova === best.nova && percentoZlavy(v.stara, v.nova) > percentoZlavy(best.stara, best.nova)) return v;
    return best;
  }, null);

  return { varianty, najlacnejsi };
}

/** Odstráni na konci názvu odtieň v zátvorke, ak je to jeden zo známych odtieňov. */
export function nazovBezOdtiena(produkt, nazvyOdtienov = []) {
  let n = String(produkt || '').trim();
  const m = n.match(/\s*\(([^()]+)\)\s*$/);
  if (m && nazvyOdtienov.some(o => cistyNazovOdtiena(o).toLowerCase() === m[1].trim().toLowerCase())) {
    n = n.slice(0, m.index).trim();
  }
  return n;
}

// ─── Spájanie podľa názvu (všetky e-shopy) ──────────────────────────────────
// Niektoré e-shopy vedú každú vôňu / odtieň / veľkosť ako samostatnú kartu bez detailu:
//   "Lenor vonné perličky do prania Floral Bouquet 195 g"
//   "Lenor vonné perličky do prania Cotton Fresh 195 g"       → vône (rovnaká veľkosť)
//   "Dior Sauvage EDT 60 ml" + "Dior Sauvage EDT 100 ml"       → veľkosti (rovnaký názov)
// Spoločný základ názvu = jeden produkt, rozdiel = variant.
// Farbu NEvymýšľame — vône a veľkosti ju nemajú, `farba` ostane prázdna.

const MIN_ZAKLAD_S_VELKOSTOU = 2;   // spoločný začiatok + koniec názvu (v slovách), keď je známa veľkosť balenia
const MIN_ZAKLAD_BEZ_VELKOSTI = 4;   // bez veľkosti musí byť spoločný základ dlhší (nespájať rôzne modely)
const MIN_ZAKLAD_RAZNE_VELKOSTI = 5; // pri rôznych veľkostiach musí byť spoločný základ aspoň 5 slov
const MAX_SLOV_VARIANTU = 6;         // názov variantu (vône / odtieňa) nemá byť dlhší ako 6 slov

const JEDNOTKA = '(?:ml|l|g|kg|mg|ks|cm|mm|m)';
// koncová veľkosť balenia: "195 g", "5 ml", "2 x 50 ml", "1,5 l", "24 ks"
const VELKOST_NA_KONCI = new RegExp('\\s+((?:\\d+\\s*x\\s*)?\\d+(?:[.,]\\d+)?\\s*' + JEDNOTKA + ')\\s*$', 'i');
// veľkosť kdekoľvek v názve (aj v zátvorke: "Názov (50 ml)")
const VELKOST_KDEKOLVEK = new RegExp('(?:^|[\\s(])((?:\\d+\\s*x\\s*)?\\d+(?:[.,]\\d+)?\\s*' + JEDNOTKA + ')(?=[\\s),;]|$)', 'i');

export function rozdelVelkost(nazov) {
  const n = String(nazov || '').replace(/\s+/g, ' ').trim();
  const m = n.match(VELKOST_NA_KONCI);
  if (!m) return { zaklad: n, velkost: '' };
  return { zaklad: n.slice(0, m.index).trim(), velkost: m[1].replace(/\s+/g, ' ').trim() };
}

/** Názov bez veľkosti kdekoľvek v texte + samotná veľkosť: "Dior Sauvage EDT 100 ml" → {zaklad:"Dior Sauvage EDT", velkost:"100 ml"} */
export function vytiahniVelkost(nazov) {
  const n = String(nazov || '').replace(/\s+/g, ' ').trim();
  const m = n.match(VELKOST_KDEKOLVEK);
  if (!m) return { zaklad: n, velkost: '' };
  const start = m.index + (m[0].length - m[1].length);
  const zaklad = (n.slice(0, start) + ' ' + n.slice(start + m[1].length))
    .replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/[\s,;-]+$/, '').trim();
  return { zaklad, velkost: m[1].replace(/\s+/g, ' ').trim() };
}

// hodnota veľkosti na triedenie: "1,5 l" → 1500, "2 x 50 ml" → 100
function hodnotaVelkosti(v) {
  const m = String(v).toLowerCase().match(/^(?:(\d+)\s*x\s*)?(\d+(?:[.,]\d+)?)\s*([a-z]+)$/);
  if (!m) return 0;
  const k = (m[3] === 'l' || m[3] === 'kg') ? 1000 : 1;
  return (m[1] ? Number(m[1]) : 1) * parseFloat(m[2].replace(',', '.')) * k;
}

const slova = s => s.split(' ').filter(Boolean);
const kluc = w => w.toLowerCase();
const urlZaznamu = p => p.url || p.odkaz_url || p.alza_url || p.notino_url || null;
const cenaZaznamu = p => (p.cena_po_kupone != null && p.cena_po_kupone < p.nova_cena ? p.cena_po_kupone : p.nova_cena);
const jeParfum = p => !!p.typ_parfumu || /parf/i.test(p.kategoria || '')
  || /eau de (toilette|parfum|cologne)|\b(edt|edp|edc)\b/i.test(p.produkt || '');

function spolocnyZaciatok(poleSlov) {
  const prvy = poleSlov[0];
  let k = 0;
  while (k < prvy.length && poleSlov.every(w => w.length > k && kluc(w[k]) === kluc(prvy[k]))) k++;
  return k;
}

// spoločný koniec názvov (aby ostal pre každý názov aspoň prefix `lcp`)
function spolocnyKoniec(poleSlov, lcp) {
  const prvy = poleSlov[0];
  let k = 0;
  while (k < prvy.length - lcp && poleSlov.every(w => w.length - lcp > k && kluc(w[w.length - 1 - k]) === kluc(prvy[prvy.length - 1 - k]))) k++;
  return k;
}

// Skontroluje, či sa dá skupina názvov (polia slov) zlúčiť: spoločný začiatok + spoločný koniec,
// rozdielne je len "stred" (vôňa / odtieň). Vráti { lcp, lcs, stredy } alebo null.
function rozloz(poleSlov, minZaklad) {
  const lcp = spolocnyZaciatok(poleSlov);
  if (lcp < 1) return null;
  const lcs = spolocnyKoniec(poleSlov, lcp);
  if (lcp + lcs < minZaklad) return null;
  const stredy = poleSlov.map(w => w.slice(lcp, w.length - lcs));
  if (stredy.some(s => s.length > MAX_SLOV_VARIANTU)) return null;
  if (stredy.filter(s => s.length === 0).length > 1) return null;       // najviac jeden "základný" bez odtieňa
  if (new Set(stredy.map(s => s.join(' ').toLowerCase())).size !== poleSlov.length) return null;
  return { lcp, lcs, stredy };
}

// Zhlukuje položky: začne najpodobnejšími a pridáva ďalšie, kým skupina ostáva platná.
function najdiSkupiny(polozky, minZaklad) {
  const volne = new Set(polozky);
  const skupiny = [];
  for (const it of polozky) {
    if (!volne.has(it)) continue;
    const kandidati = [];
    for (const j of polozky) {
      if (j === it || !volne.has(j)) continue;
      const r = rozloz([it.slova, j.slova], minZaklad);
      if (r) kandidati.push({ j, zaklad: r.lcp + r.lcs });
    }
    if (kandidati.length === 0) continue;
    kandidati.sort((a, b) => b.zaklad - a.zaklad || a.j.idx - b.j.idx);
    let cluster = [it];
    // Spoločný základ sa pridávaním členov nesmie výrazne zmenšiť (jeden názov s preklepom
    // nerozbije celú skupinu), ale o pár slov (napr. spoločné "Brown" na konci) ustúpiť môže.
    // Pri dlhom základe (≥ 5 slov) smie ustúpiť až na 4 slová — inak by sa "…do prania Fresh 195 g"
    // a "…do prania Cotton Fresh 195 g" zlúčili len spolu a ostatné vône by ostali bokom
    // (podobne Ajax "Floral Fiesta …" / "Boost …" / "Ultra …" = jeden produkt s rôznymi vôňami).
    const z = kandidati[0].zaklad;
    const dolnaHranica = z >= 5 ? Math.min(Math.ceil(z * 0.85), Math.max(4, z - 2)) : Math.ceil(z * 0.85);
    for (const { j } of kandidati) {
      const r = rozloz([...cluster, j].map(c => c.slova), minZaklad);
      if (r && r.lcp + r.lcs >= dolnaHranica) cluster = [...cluster, j];
    }
    if (cluster.length < 2) continue;
    const r = rozloz(cluster.map(c => c.slova), minZaklad);
    cluster.forEach(c => volne.delete(c));
    skupiny.push({ lcp: r.lcp, lcs: r.lcs, stredy: r.stredy, polozky: cluster });
  }
  return skupiny;
}

// Zlúči členov skupiny do jedného záznamu (alebo null, ak z nich nevzíde aspoň 2 varianty).
function zlucClenov(clenovia, { produkt, nazvyVariantov }) {
  const fotky = new Set(clenovia.map(c => c.p.obrazok_url).filter(Boolean));
  const fotkaKazdemu = fotky.size > 1;   // rovnaká fotka všade = čipy bez fotky
  const res = zostavVarianty(clenovia.map((c, i) => ({
    nazov: nazvyVariantov[i],
    stara: c.p.povodna_cena,
    nova: cenaZaznamu(c.p),
    url: urlZaznamu(c.p),
    obrazok: fotkaKazdemu ? c.p.obrazok_url : null,
  })));
  if (!res) return null;
  const n = res.najlacnejsi;
  const clenN = clenovia.find(c => urlZaznamu(c.p) === n.url) || clenovia[0];
  // hostiteľ = člen so stabilnou (najmenšou) URL; najlacnejší sa medzi behmi mení
  const hostitel = [...clenovia].sort((a, b) => String(urlZaznamu(a.p)).localeCompare(String(urlZaznamu(b.p))))[0];
  const prvaFotka = res.varianty[0].obrazok || clenovia[0].p.obrazok_url || null;
  return {
    ...hostitel.p,
    produkt,
    url: urlZaznamu(hostitel.p),
    obrazok_url: fotkaKazdemu ? prvaFotka : (clenN.p.obrazok_url || prvaFotka),
    povodna_cena: n.stara,
    nova_cena: clenN.p.nova_cena,
    zlavnene_percento: clenN.p.zlavnene_percento ?? percentoZlavy(n.stara, n.nova),
    kupon_kod: clenN.p.kupon_kod ?? null,
    kupon_zlava_perc: clenN.p.kupon_zlava_perc ?? null,
    cena_po_kupone: clenN.p.cena_po_kupone ?? null,
    // zľava platí len dovtedy, kým platí najskôr končiaci variant
    ...(clenovia.some(c => c.p.platna_do)
      ? { platna_do: clenovia.map(c => c.p.platna_do).filter(Boolean).sort()[0] } : {}),
    varianty: res.varianty,
    _clenovia: clenovia.map(c => c.p),
  };
}

/**
 * Po vypustení odlišnej časti názvu ostávajú zvyšky: "(Ag 925/1000, )", "veľ. S –".
 * Rovnaké pravidlá používa web (ceny.js → TaliraText.cistyNazov).
 */
export function cistyNazovProduktu(nazov) {
  return String(nazov ?? '')
    .replace(/\(\s*[,;]\s*/g, '(').replace(/\s*[,;]\s*\)/g, ')').replace(/\s*\(\s*\)/g, '')
    .replace(/(?:\s+[–\-/+]|\s*[,;–])\s*$/, '')
    .replace(/\s{2,}/g, ' ').trim();
}

/**
 * Spojí produkty, ktoré sú v podstate ten istý produkt, do jedného záznamu s `varianty`.
 *   1. Vône/odtiene: rovnaká koncová veľkosť + spoločný základ názvu (parfumy sa takto NEspájajú —
 *      "Parfum" a "Intense" sú rôzne parfumy).
 *   2. Veľkosti: rovnaký názov bez veľkosti, aspoň 2 rôzne veľkosti (aj parfumy: 50 ml / 100 ml).
 * Vstup: [{ produkt, url|odkaz_url|alza_url, obrazok_url, povodna_cena, nova_cena, zlavnene_percento, … }]
 * Výstup: pole v pôvodnom poradí (zlúčený je na mieste prvého člena); zlúčený nesie `varianty`
 *   a `_clenovia` (pôvodné záznamy, ktoré do neho padli).
 */
export function zlucPodlaNazvu(produkty) {
  const vstup = produkty || [];
  const polozky = vstup.map((p, idx) => {
    const { zaklad, velkost } = rozdelVelkost(p.produkt);
    return { p, idx, zaklad, velkost, slova: slova(zaklad) };
  });

  const zlucene = new Map(); // idx prvého člena → zlúčený produkt
  const preskoc = new Set();
  const zaber = (m, clenovia) => {
    zlucene.set(Math.min(...clenovia.map(c => c.idx)), m);
    for (const c of clenovia) preskoc.add(c.idx);
  };

  // 1. vône / odtiene — rovnaký začiatok aj koniec názvu, rôzny stred (nie parfumy).
  //    Veľkosť balenia sa berie odkiaľkoľvek z názvu ("Palmolive Men SG 500ml Intense Spice").
  //    Bez veľkosti sa spája len pri dlhšom spoločnom základe (aby sa nespájali rôzne modely).
  const podlaVelkosti = new Map();
  for (const it of polozky) {
    if (jeParfum(it.p)) continue;
    const { zaklad, velkost } = vytiahniVelkost(it.p.produkt);
    const slovaBez = slova(zaklad);
    if (slovaBez.length < MIN_ZAKLAD_S_VELKOSTOU) continue;
    const k = velkost.toLowerCase().replace(/\s+/g, '');
    if (!podlaVelkosti.has(k)) podlaVelkosti.set(k, []);
    podlaVelkosti.get(k).push({ ...it, velkost, slova: slovaBez });
  }
  for (const [kVelkosti, skupinaVelkosti] of podlaVelkosti) {
    const minZaklad = kVelkosti ? MIN_ZAKLAD_S_VELKOSTOU : MIN_ZAKLAD_BEZ_VELKOSTI;
    for (const s of najdiSkupiny(skupinaVelkosti, minZaklad)) {
      const clenovia = [...s.polozky].sort((a, b) => a.idx - b.idx);
      const prvy = clenovia[0];
      const m = zlucClenov(clenovia, {
        produkt: cistyNazovProduktu([...prvy.slova.slice(0, s.lcp), ...prvy.slova.slice(prvy.slova.length - s.lcs), prvy.velkost]
          .filter(Boolean).join(' ')),
        nazvyVariantov: clenovia.map(c => c.slova.slice(s.lcp, c.slova.length - s.lcs).join(' ') || 'Základný'),
      });
      if (m) zaber(m, clenovia);
    }
  }

  // 2. veľkosti — rovnaký názov bez veľkosti
  const podlaZakladu = new Map();
  for (const it of polozky) {
    if (preskoc.has(it.idx)) continue;
    const { zaklad, velkost } = vytiahniVelkost(it.p.produkt);
    if (!velkost || slova(zaklad).length < 2) continue;
    const k = zaklad.toLowerCase();
    if (!podlaZakladu.has(k)) podlaZakladu.set(k, []);
    podlaZakladu.get(k).push({ ...it, zaklad, velkost });
  }
  for (const skupina of podlaZakladu.values()) {
    if (new Set(skupina.map(c => c.velkost.toLowerCase().replace(/\s+/g, ''))).size < 2) continue;
    const clenovia = [...skupina].sort((a, b) => hodnotaVelkosti(a.velkost) - hodnotaVelkosti(b.velkost) || a.idx - b.idx);
    const m = zlucClenov(clenovia, {
      produkt: cistyNazovProduktu(clenovia[0].zaklad),
      nazvyVariantov: clenovia.map(c => c.velkost),
    });
    if (m) zaber(m, clenovia);
  }

  // 3. veľmi podobné názvy aj pri rôznej veľkosti (napr. Garnier Cryo Jelly pleťová maska 27 g / očná maska 5 g):
  //    dlhý spoločný základ (aspoň 5 slov), rozdiel je v strede a/alebo vo veľkosti.
  const zvysne = [];
  for (const it of polozky) {
    if (preskoc.has(it.idx) || jeParfum(it.p)) continue;
    const { zaklad, velkost } = vytiahniVelkost(it.p.produkt);
    const slovaBez = slova(zaklad);
    if (slovaBez.length < MIN_ZAKLAD_RAZNE_VELKOSTI + 1) continue;
    zvysne.push({ ...it, velkost, slova: slovaBez });
  }
  for (const s of najdiSkupiny(zvysne, MIN_ZAKLAD_RAZNE_VELKOSTI)) {
    const clenovia = [...s.polozky].sort((a, b) => a.idx - b.idx);
    const rozneVelkosti = new Set(clenovia.map(c => c.velkost.toLowerCase().replace(/\s+/g, ''))).size > 1;
    const prvy = clenovia[0];
    const m = zlucClenov(clenovia, {
      produkt: cistyNazovProduktu([...prvy.slova.slice(0, s.lcp), ...prvy.slova.slice(prvy.slova.length - s.lcs), rozneVelkosti ? '' : prvy.velkost]
        .filter(Boolean).join(' ')),
      nazvyVariantov: clenovia.map(c =>
        [c.slova.slice(s.lcp, c.slova.length - s.lcs).join(' '), rozneVelkosti ? c.velkost : '']
          .filter(Boolean).join(' ') || 'Základný'),
    });
    if (m) zaber(m, clenovia);
  }

  const vysledok = [];
  vstup.forEach((p, idx) => {
    if (zlucene.has(idx)) vysledok.push(zlucene.get(idx));
    else if (!preskoc.has(idx)) vysledok.push(p);
  });
  return vysledok;
}

// ─── Notino ──────────────────────────────────────────────────────────────────
// Detail produktu má v <script> Apollo cache (JSON) so všetkými variantmi:
//   CatalogProduct:<id>.variants → [{__ref: "CatalogVariant:<id>"}]
//   CatalogVariant: { variantType: "odtieň 732 Grenadine", price: {value}, originalPrice: {value},
//                     colors: ["#AABBCC"], url, availability: {state: "CanBeBought"} }

function nacitajApolloNotino(html) {
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    const t = m[1].trim();
    if (!t.startsWith('{') || !t.includes('"CatalogVariant:')) continue;
    try { return JSON.parse(t); } catch { /* ďalší script */ }
  }
  return null;
}

/**
 * Vráti odtiene produktu z Notino detailu, alebo null ak produkt nemá odtiene
 * (napr. parfum s veľkosťami alebo produkt s jediným variantom).
 * @param {string} html
 * @param {string} base  napr. 'https://www.notino.sk'
 * @param {string} [produktUrl] cesta produktu, napr. '/opi/make-em-jelly-nail-lacquer-lak-na-nechty/'
 */
export function odtieneZNotina(html, base, produktUrl) {
  const apollo = nacitajApolloNotino(html);
  if (!apollo) return null;

  const produkty = Object.entries(apollo).filter(([k]) => k.startsWith('CatalogProduct:')).map(([, v]) => v);
  const produkt = produkty.find(p => produktUrl && p.url === produktUrl) || produkty[0];
  const refs = Array.isArray(produkt?.variants) ? produkt.variants.map(r => r.__ref) : null;
  const vsetky = (refs || Object.keys(apollo).filter(k => k.startsWith('CatalogVariant:')))
    .map(k => apollo[k]).filter(Boolean);
  if (vsetky.length < 2) return null;

  // Odtiene = varianty s farbou alebo s typom "odtieň …". Veľkosti (ml) sem nepatria.
  const suOdtiene = vsetky.some(v => /^\s*odtie[nň]/i.test(v.variantType || ''))
    || vsetky.filter(v => Array.isArray(v.colors) && v.colors.length > 0).length >= 2;
  if (!suOdtiene) return null;

  const odtiene = vsetky
    .filter(v => !v.availability || v.availability.state === 'CanBeBought')
    .map(v => ({
      nazov: v.variantType || v.additionalInfo || '',
      nova:  v.price?.value ?? null,
      stara: v.originalPrice?.value ?? null,
      url:   v.url ? base + v.url : null,
      farba: Array.isArray(v.colors) ? v.colors[0] : null,
    }));
  return zostavVarianty(odtiene);
}

// ─── Vivantis ────────────────────────────────────────────────────────────────
// Detail má po hydratácii window.__INITIAL_STATE__state.productsStore.product:
//   pars[]: { code, name: "Odtieň", value: "732 Grenadine", price.withVat.decimal,
//             price.rrpWithVat.decimal, stocks, imgList: [{type: "variant_miniature", url}] }
//   sales[]: { code: "BLACKFRIDAY", feedData.pieceSales: { <code lowercase>: {priceAfterSale} } }
// Hex farbu Vivantis nemá — farba sa počíta z obrázka „šmuhy" odtieňa (variant_miniature).

/**
 * Prečíta odtiene z otvorenej Vivantis stránky (Playwright page). Čaká na hydratáciu.
 * Vracia surové dáta pre zostavVariantyVivantis, alebo null.
 */
export async function nacitajOdtieneVivantis(page, { cakajMs = 4000 } = {}) {
  const koniec = Date.now() + cakajMs;
  for (;;) {
    const data = await page.evaluate(() => {
      const prod = window['__INITIAL_STATE__state']?.productsStore?.product;
      if (!prod) return null;
      const pars = Array.isArray(prod.pars) ? prod.pars : [];
      const kupony = {};
      for (const sale of prod.sales || []) {
        for (const [code, d] of Object.entries(sale.feedData?.pieceSales || {})) {
          const k = code.toLowerCase();
          if (d?.priceAfterSale && (!kupony[k] || d.priceAfterSale < kupony[k].cena)) {
            kupony[k] = { cena: d.priceAfterSale, kod: sale.code };
          }
        }
      }
      const base = prod.urlRelative ? location.origin + prod.urlRelative : location.href.split('?')[0];
      return {
        nazov: prod.name,
        brand: typeof prod.brand === 'object' ? (prod.brand?.name || '') : (prod.brand || ''),
        url: base,
        obrazok: prod.imgList?.[0]?.url?.replace('%SIZE%', 'w400_h400_fN') || null,
        pars: pars.map(p => ({
          code: p.code,
          typ: p.name,
          hodnota: p.value,
          cena: parseFloat(p.price?.withVat?.decimal || 0) || null,
          rrp: parseFloat(p.price?.rrpWithVat?.decimal || 0) || null,
          dostupny: !!(p.stocks && (p.stocks.main > 0 || p.stocks.mailstep > 0)),
          kupon: kupony[(p.code || '').toLowerCase()] || null,
          swatch: (p.imgList || []).find(i => i.type === 'variant_miniature')?.url || null,
        })),
      };
    }).catch(() => null);
    if (data || Date.now() > koniec) return data;
    await page.waitForTimeout(500);
  }
}

export function suOdtieneVivantis(stav) {
  if (!stav || !Array.isArray(stav.pars) || stav.pars.length < 2) return false;
  return stav.pars.some(p => /^odtie[nň]/i.test(p.typ || ''));
}

/**
 * @param {object} stav  výsledok nacitajOdtieneVivantis
 * @param {object} [opts]
 * @param {(par) => number} [opts.cenaPar]  cena odtieňa, ktorú ukážeme (default: po kupóne, ak je)
 * @param {Map<string,string>} [opts.farby] code → hex (z priemernaFarbaObrazka)
 */
export function zostavVariantyVivantis(stav, { cenaPar, farby } = {}) {
  if (!suOdtieneVivantis(stav)) return null;
  const cena = cenaPar || (p => (p.kupon?.cena && p.kupon.cena < p.cena ? p.kupon.cena : p.cena));
  const odtiene = stav.pars
    .filter(p => p.dostupny && p.cena)
    .map(p => ({
      nazov: p.hodnota,
      nova:  cena(p),
      stara: p.rrp,
      url:   `${stav.url}?c=${p.code}`,
      farba: farby?.get(p.code) || null,
      _code: p.code,
    }));
  const res = zostavVarianty(odtiene);
  if (!res) return null;
  // kód najlacnejšieho (pre prepojenie s kupónom v hlavnom zázname)
  const najl = odtiene.find(o => cistyNazovOdtiena(o.nazov) === res.najlacnejsi.nazov);
  res.najlacnejsiPar = stav.pars.find(p => p.code === najl?._code) || null;
  return res;
}

// ─── Farba z obrázka odtieňa ────────────────────────────────────────────────
// Obrázok stiahne Node (bez CORS problémov), dekóduje ho prehliadač cez <canvas>
// (data: URL nie je blokovaný ani route-filtrom na obrázky). Priemer počíta len
// z "farebných" pixelov — biele/priehľadné pozadie ignoruje.

export async function priemernaFarbaObrazka(page, url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) return null;
    const typ = res.headers.get('content-type') || 'image/jpeg';
    if (!typ.startsWith('image/')) return null;
    const b64 = Buffer.from(await res.arrayBuffer()).toString('base64');
    return await page.evaluate(async (dataUrl) => {
      const img = new Image();
      await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = dataUrl; });
      const S = 48;
      const c = document.createElement('canvas');
      c.width = S; c.height = S;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, S, S);
      const d = ctx.getImageData(0, 0, S, S).data;
      let r = 0, g = 0, b = 0, n = 0, ra = 0, ga = 0, ba = 0, na = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        ra += d[i]; ga += d[i + 1]; ba += d[i + 2]; na++;
        if (d[i] > 232 && d[i + 1] > 232 && d[i + 2] > 232) continue; // biele pozadie
        r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
      }
      // Ak je farebných pixelov veľmi málo (napr. biely lak), použi priemer všetkých.
      if (n < na * 0.05) { r = ra; g = ga; b = ba; n = na; }
      if (!n) return null;
      const hex = x => Math.round(x / n).toString(16).padStart(2, '0');
      return ('#' + hex(r) + hex(g) + hex(b)).toUpperCase();
    }, `data:${typ};base64,${b64}`);
  } catch {
    return null;
  }
}

/** Dopočíta farby pre Vivantis odtiene (code → hex). Paralelne po malých dávkach. */
export async function farbyOdtienovVivantis(page, stav, velkost = 'w100_h100_fN') {
  const farby = new Map();
  const pars = (stav?.pars || []).filter(p => p.dostupny && p.swatch);
  for (let i = 0; i < pars.length; i += 6) {
    const davka = pars.slice(i, i + 6);
    const hexy = await Promise.all(davka.map(p => priemernaFarbaObrazka(page, p.swatch.replace('%SIZE%', velkost))));
    davka.forEach((p, j) => { if (hexy[j]) farby.set(p.code, hexy[j]); });
  }
  return farby;
}
