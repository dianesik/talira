// Akcia e-shopu „Alza dni": termín z event stránky, záznam v eshop_akcie a prepojenie produktov.
//
// Čo robí (volá sa z index.js pri každom behu scrapera Alza dni):
//   1. zistiTermin       – z event stránky (alzaDniUrl) prečíta „Termín konania od 26. 11. do 23. 12. 2026"
//   2. zaistiAkciu       – nájde akciu Alza dni v eshop_akcie (alebo ju vytvorí) a nastaví jej platna_od / platna_do
//   3. synchronizujProdukty – produktom s kupónom ALZADNI50 (scraper_produkty aj zlavy) nastaví
//                          eshop_akcia_id a platna_do podľa akcie, aby platnosť nebola „dnes + 30 dní"

const MIN_ROK = 2020;

function iso(rok, mesiac, den) {
  const d = new Date(Date.UTC(rok, mesiac - 1, den));
  if (d.getUTCFullYear() !== rok || d.getUTCMonth() !== mesiac - 1 || d.getUTCDate() !== den) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * „Termín konania od 26. 11. do 23. 12. 2026" → { platna_od: '2026-11-26', platna_do: '2026-12-23' }.
 * Rok pri začiatku sa môže vynechať (vtedy sa berie rok konca; ak by začiatok vyšiel až po konci, rok − 1).
 * Vráti null, ak sa termín v texte nenašiel alebo je nezmyselný.
 */
export function parsujTermin(text) {
  const t = String(text || '').replace(/[   ]/g, ' ').replace(/\s+/g, ' ');
  const m = t.match(/Term[ií]n\s+konania\s+od\s+(\d{1,2})\.\s*(\d{1,2})\.(?:\s*(\d{4}))?\s+do\s+(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/i);
  if (!m) return null;
  const [, od1, od2, odRok, do1, do2, doRok] = m.map((x, i) => (i === 0 || x === undefined ? x : Number(x)));
  const rokDo = doRok;
  const rokOd = odRok || (od2 > do2 ? rokDo - 1 : rokDo);
  const platna_od = iso(rokOd, od2, od1);
  const platna_do = iso(rokDo, do2, do1);
  if (!platna_od || !platna_do || platna_od > platna_do || rokDo < MIN_ROK) return null;
  return { platna_od, platna_do };
}

/** Otvorí event stránku Alza dni a prečíta z nej termín konania (null, ak sa nepodarí). */
export async function zistiTermin(fetcher, url, log = console.log) {
  try {
    const pg = fetcher.page;
    await pg.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await pg.waitForTimeout(3000);
    const text = await pg.evaluate(() => document.body.innerText);
    const termin = parsujTermin(text);
    if (!termin) log('  WARN: na stránke Alza dni sa nenašiel „Termín konania" — dátumy akcie sa nemenia.');
    return termin;
  } catch (e) {
    log(`  WARN: termín Alza dni sa nepodarilo načítať (${e.message}) — dátumy akcie sa nemenia.`);
    return null;
  }
}

/** Je to akcia „Alza dni" (a nie napr. „AlzaPlus+ dni" alebo Black Friday)? */
export function jeAkciaAlzaDni(a) {
  if (!a || String(a.eshop || '').toLowerCase() !== 'alza') return false;
  return /alza-dni|alzadni/i.test(a.odkaz_url || '') || /^alza[\s-]?dni$/i.test(String(a.nazov_akcie || '').trim());
}

/**
 * Nájde akciu Alza dni v eshop_akcie (aktívnu a najnovšiu) alebo ju vytvorí; ak je známy termín, nastaví dátumy.
 * Vráti { id, platna_od, platna_do } alebo null pri chybe.
 */
export async function zaistiAkciu({ supabase, termin = null, odkazUrl = 'https://www.alza.sk/alza-dni/e39.htm', kupon = 'ALZADNI50', log = console.log }) {
  const { data, error } = await supabase.from('eshop_akcie').select('*').eq('eshop', 'Alza');
  if (error) { log(`  WARN akcia Alza dni: ${error.message}`); return null; }
  const kandidati = (data || []).filter(jeAkciaAlzaDni)
    .sort((a, b) => (Number(!!b.je_aktivna) - Number(!!a.je_aktivna)) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const existujuca = kandidati[0];

  if (existujuca) {
    const patch = { je_aktivna: true };
    if (termin) { patch.platna_od = termin.platna_od; patch.platna_do = termin.platna_do; }
    const zmena = Object.entries(patch).some(([k, v]) => existujuca[k] !== v);
    if (zmena) {
      const { error: e2 } = await supabase.from('eshop_akcie').update(patch).eq('id', existujuca.id);
      if (e2) { log(`  WARN akcia Alza dni (úprava): ${e2.message}`); return null; }
      log(`  Akcia „${existujuca.nazov_akcie}" (id ${existujuca.id}): platnosť ${patch.platna_od ?? existujuca.platna_od} – ${patch.platna_do ?? existujuca.platna_do}`);
    }
    return { id: existujuca.id, platna_od: patch.platna_od ?? existujuca.platna_od, platna_do: patch.platna_do ?? existujuca.platna_do };
  }

  const nova = {
    eshop: 'Alza',
    nazov_akcie: 'Alza dni',
    zlava_text: `-50% s kódom ${kupon}`,
    odkaz_url: odkazUrl,
    platna_od: termin?.platna_od ?? null,
    platna_do: termin?.platna_do ?? null,
    je_aktivna: true,
    kategorie: [],
  };
  const { data: vlozena, error: e3 } = await supabase.from('eshop_akcie').insert(nova).select('id, platna_od, platna_do');
  if (e3 || !vlozena?.[0]) { log(`  WARN akcia Alza dni (vytvorenie): ${e3?.message || 'bez odpovede'}`); return null; }
  log(`  Vytvorená akcia e-shopu „Alza dni" (id ${vlozena[0].id}, ${nova.platna_od ?? '?'} – ${nova.platna_do ?? '?'}).`);
  return vlozena[0];
}

/** Produktom Alza s daným kupónom (staging aj zlavy) nastaví eshop_akcia_id a platna_do podľa akcie. */
export async function synchronizujProdukty({ supabase, akcia, kupony = ['ALZADNI50'], log = console.log }) {
  if (!akcia?.id) return;
  const patch = { eshop_akcia_id: akcia.id };
  if (akcia.platna_do) patch.platna_do = akcia.platna_do;
  for (const tabulka of ['scraper_produkty', 'zlavy']) {
    const { error } = await supabase.from(tabulka).update(patch).eq('eshop', 'Alza').in('kupon_kod', kupony);
    if (error) log(`  WARN prepojenie s akciou (${tabulka}): ${error.message}`);
  }
  log(`  Produkty Alza s kupónom ${kupony.join(', ')} prepojené s akciou id ${akcia.id}${akcia.platna_do ? `, platnosť do ${akcia.platna_do}` : ''}.`);
}
