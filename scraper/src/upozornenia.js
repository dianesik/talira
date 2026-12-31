// UPOZORNENIA „DAJ MI VEDIEŤ“ – e-mail najviac raz denne ľuďom, ktorí si ho zapli v Môj účet.
// Pravidlá (Diana 29. 12. 2026):
//   produkt z wishlistu – keď citeľne zlacnie (hranicaPoklesu) alebo sa vráti do zľavy, má vlastný prepínač,
//   sledovaná značka    – každá nová zľava,
//   kategória           – nové zľavy od 60 %, najviac 5 najlepších.
// Všetko chodí v jednom spoločnom e-maile. Keď pre človeka nič nie je, nepríde mu nič.
// Tá istá zľava sa opakuje len pri nižšej cene.
// E-maily sú pre členov (uroven_uctu = 2, počas bety každý). Databáza to sama nezastaví, skript má servisný kľúč.
// Bez migrácie 20261230_wishlist_zlacnenie.sql nie je samostatný prepínač a wishlist patrí pod „Daj mi vedieť“.
//
//   node src/upozornenia.js            len počty, nič neposiela ani nezapisuje
//   node src/upozornenia.js --posli    naozaj pošle (RESEND_API_KEY v .env)
import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { jeOdporucanaCena, zostavUpozornenie } from './upozornenia-mail.js';

export { jeOdporucanaCena };
export const MIN_KATEGORIA = 60;
export const MAX_KATEGORIA = 5;
export const MAX_ZNACKY = 12;
export const MAX_WISHLIST = 10;      // zvyšok príde nabudúce, aby Gmail e-mail neskrátil aj s odhlásením
const HODINA = 3600 * 1000;
const MIN_ODSTUP = 20 * HODINA;      // najviac raz denne
const MAX_SPAT = 7 * 24 * HODINA;    // po dlhšej pauze len posledný týždeň

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Sedí značka na produkt? Názov má tvar „Značka - produkt“. */
export function sediZnacka(produkt, znacka) {
  const z = norm(znacka);
  if (!z) return false;
  if (String(produkt).includes(' - ') && norm(String(produkt).split(' - ')[0]) === z) return true;
  return z.includes(' ') && (norm(produkt) + ' ').startsWith(z + ' ');   // „Inštitut - ESTHEDERM …“
}

/** O koľko musí vec z wishlistu zlacnieť: 5 % ceny, najmenej 0,50 € (ako web/ceny.js), od 200 € stačí 10 €. */
export const hranicaPoklesu = cena => Math.min(10, Math.max(0.5, Number(cena) * 0.05));

const naWebe = (z, dnes) => z.je_aktivna !== false && (!z.platna_do || String(z.platna_do).slice(0, 10) >= dnes);

/**
 * Čistá funkcia: čo poslať jednému človeku.
 * @param clovek { od: Date, odWishlist?: Date, wishlist: [{zlava_id, cena_pri_pridani, created_at}], znacky: string[], kategorie: [{kategoria, podkategoria}] }
 * @param poslane Map(zlava_id → naposledy poslaná cena)
 * @param poslaneKedy Map(zlava_id → kedy sme ju poslali)
 * @returns {{ produkty: object[], znacky: object[], kategorie: object[], dalsieZnacky: number, dalsieProdukty: number }}
 */
export function vyberZlavy(clovek, zlavy, poslane = new Map(), teraz = new Date(), poslaneKedy = new Map()) {
  const dnes = teraz.toISOString().slice(0, 10);
  const platne = zlavy.filter(z => naWebe(z, dnes) && Number(z.nova_cena) > 0);
  const od = clovek.od.getTime(), odWishlist = (clovek.odWishlist || clovek.od).getTime();
  const cas = z => (z.aktivna_od ? new Date(z.aktivna_od).getTime() : 0);
  const lacnejsia = z => !poslane.has(z.id) || Number(z.nova_cena) < Number(poslane.get(z.id)) - 0.005;
  const podlaZlavy = (a, b) => (Number(b.zlavnene_percento) || 0) - (Number(a.zlavnene_percento) || 0);
  const pouzite = new Set();
  const vezmi = zoz => { zoz.forEach(z => pouzite.add(z.id)); return zoz; };

  const podlaId = new Map(platne.map(z => [z.id, z]));
  const vsetkyProdukty = vezmi((clovek.wishlist || []).flatMap(w => {
    const z = podlaId.get(Number(w.zlava_id));
    if (!z) return [];
    const ulozene = new Date(w.created_at || 0).getTime();
    // oznámená cena platí, len keď sme ju poslali až po uložení; inak sa porovnáva s cenou pri uložení
    const oznamena = poslane.has(z.id) && !(new Date(poslaneKedy.get(z.id) || Infinity).getTime() < ulozene);
    const predtym = Number(oznamena ? poslane.get(z.id) : w.cena_pri_pridani) || 0;
    const pokles = predtym - Number(z.nova_cena);
    if (predtym && pokles > 0 && pokles >= hranicaPoklesu(predtym) - 0.005) return [{ ...z, dovod: 'zlacnelo', predtym }];
    return !oznamena && cas(z) > Math.max(odWishlist, ulozene) ? [{ ...z, dovod: 'vratilo' }] : [];
  }));
  // najväčší pokles prvý, vrátené do zľavy na konci
  const podiel = z => (z.predtym ? 1 - z.nova_cena / z.predtym : 0);
  vsetkyProdukty.sort((a, b) => podiel(b) - podiel(a));

  const nove = platne.filter(z => cas(z) > od && lacnejsia(z)).sort(podlaZlavy);
  const vsetkyZnacky = nove.filter(z => !pouzite.has(z.id) && (clovek.znacky || []).some(b => sediZnacka(z.produkt, b)));
  vezmi(vsetkyZnacky);
  const male = s => String(s || '').trim().toLowerCase();
  const kategorie = nove.filter(z => !pouzite.has(z.id) && Number(z.zlavnene_percento) >= MIN_KATEGORIA
    && (clovek.kategorie || []).some(k => male(k.kategoria) === male(z.kategoria) && (!k.podkategoria || male(k.podkategoria) === male(z.podkategoria))))
    .slice(0, MAX_KATEGORIA);
  return {
    produkty: vsetkyProdukty.slice(0, MAX_WISHLIST), znacky: vsetkyZnacky.slice(0, MAX_ZNACKY), kategorie,
    dalsieZnacky: Math.max(0, vsetkyZnacky.length - MAX_ZNACKY), dalsieProdukty: Math.max(0, vsetkyProdukty.length - MAX_WISHLIST),
  };
}

export async function posliResend({ komu, predmet, html, text, odhlasit, kluc, env = process.env, posli = fetch }) {
  const r = await posli('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': kluc },
    body: JSON.stringify({
      from: env.UPOZORNENIA_OD || 'Talira <upozornenia@talira.sk>', to: [komu], reply_to: 'info@talira.sk', subject: predmet, html, text,
      headers: { 'List-Unsubscribe': `<${odhlasit}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

async function nacitaj(q) {
  const out = [];
  for (let od = 0; ; od += 1000) {
    const { data, error } = await q().range(od, od + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

// chýba stĺpec (42703) alebo tabuľka (42P01, PGRST205) = migrácia ešte nebežala
const chybaMigracia = e => ['42703', '42P01', 'PGRST204', 'PGRST205'].includes(e?.code);
const STLPCE = 'user_id, upozornenia, upozornenia_suhlas_at, upozornenia_poslane_at, odhlasit_token';

/** Ľudia so zapnutými e-mailmi: { …, zaujmyOd, wishlistOd } = čas súhlasu, null = túto časť nechcú. */
async function nacitajLudi(supabase, log) {
  const prefs = stlpce => supabase.from('notification_prefs').select(stlpce);
  try {
    const ludia = await nacitaj(() => prefs(STLPCE + ', wishlist_zlacnenie, wishlist_zlacnenie_suhlas_at')
      .or('upozornenia.eq.true,wishlist_zlacnenie.eq.true').order('user_id'));
    return ludia.map(l => ({ ...l, zaujmyOd: l.upozornenia ? l.upozornenia_suhlas_at : null, wishlistOd: l.wishlist_zlacnenie ? l.wishlist_zlacnenie_suhlas_at : null }));
  } catch (e) { if (!chybaMigracia(e)) throw e; }
  try {
    const ludia = await nacitaj(() => prefs(STLPCE).eq('upozornenia', true).order('user_id'));
    return ludia.map(l => ({ ...l, zaujmyOd: l.upozornenia_suhlas_at, wishlistOd: l.upozornenia_suhlas_at }));
  } catch (e) { if (!chybaMigracia(e)) throw e; }
  log('  upozornenia nemajú v databáze stĺpce (migrácia 20261229_upozornenia.sql), nič neposielam');
  return [];
}

/** Má účet nárok na e-maily? Bez migrácie 20261231_clenstvo_1_urovne má každý. */
async function jeClen(supabase, userId) {
  const { data, error } = await supabase.rpc('uroven_uctu', { p_user: userId });
  if (error?.code === 'PGRST202') return true;
  if (error) throw error;
  return data >= 2;
}

export async function upozornenia({ supabase, posielat = false, posli = posliResend, teraz = new Date(), log = console.log, pauza = 600 }) {
  const v = { ludi: 0, poslane: 0, nic: 0, bezClenstva: 0, chyby: 0 };
  const ludia = await nacitajLudi(supabase, log);
  v.ludi = ludia.length;
  const naRade = ludia.filter(l => (l.zaujmyOd || l.wishlistOd)
    && (!l.upozornenia_poslane_at || teraz - new Date(l.upozornenia_poslane_at) >= MIN_ODSTUP));
  const zlavy = naRade.length ? await nacitaj(() => supabase.from('zlavy')
    .select('id, produkt, eshop, kategoria, podkategoria, nova_cena, povodna_cena, zlavnene_percento, obrazok_url, odkaz_url, kupon_kod, akcia_typ, akcia_poznamka, varianty, platna_do, je_aktivna, aktivna_od')
    .eq('je_aktivna', true).order('id')) : [];

  for (const l of naRade) {
    const moje = (t, s) => nacitaj(() => supabase.from(t).select(s).eq('user_id', l.user_id).order(t === 'upozornenia_poslane' ? 'zlava_id' : 'id'));
    try {
      if (!await jeClen(supabase, l.user_id)) { v.bezClenstva++; continue; }
      const [wishlist, znacky, kategorie, uz] = await Promise.all([
        l.wishlistOd ? moje('wishlist', 'id, zlava_id, cena_pri_pridani, created_at') : [],
        l.zaujmyOd ? moje('user_brands', 'id, znacka') : [],
        l.zaujmyOd ? moje('user_categories', 'id, kategoria, podkategoria') : [], moje('upozornenia_poslane', 'zlava_id, cena, poslane_at'),
      ]);
      const odKedy = suhlas => new Date(Math.max(new Date(suhlas || 0), new Date(l.upozornenia_poslane_at || 0), teraz - MAX_SPAT));
      const vyber = vyberZlavy({ od: odKedy(l.zaujmyOd), odWishlist: odKedy(l.wishlistOd), wishlist, kategorie, znacky: znacky.map(z => z.znacka) },
        zlavy, new Map(uz.map(u => [u.zlava_id, u.cena])), teraz, new Map(uz.map(u => [u.zlava_id, u.poslane_at])));
      const vsetky = [...vyber.produkty, ...vyber.znacky, ...vyber.kategorie];
      if (!vsetky.length) { v.nic++; continue; }
      if (!posielat) { v.poslane++; continue; }

      const { data, error } = await supabase.auth.admin.getUserById(l.user_id);
      if (error) throw error;
      if (!data?.user?.email || !data.user.email_confirmed_at) { v.nic++; continue; }
      const mail = zostavUpozornenie(vyber, l.odhlasit_token);
      await posli({ komu: data.user.email, ...mail, kluc: `${l.user_id}-${teraz.toISOString().slice(0, 10)}` });
      v.poslane++;
      const zapis = await supabase.from('upozornenia_poslane').upsert(
        vsetky.map(z => ({ user_id: l.user_id, zlava_id: z.id, cena: z.nova_cena, poslane_at: teraz.toISOString() })), { onConflict: 'user_id,zlava_id' });
      const cas = await supabase.from('notification_prefs').update({ upozornenia_poslane_at: teraz.toISOString() }).eq('user_id', l.user_id);
      if (zapis.error || cas.error) throw new Error(`zápis po odoslaní: ${(zapis.error || cas.error).message}`);
      await new Promise(r => setTimeout(r, pauza));   // limit Resendu
    } catch (e) {
      v.chyby++;
      log(`  chyba pri jednom účte: ${e.message}`);     // do logu nepatrí e-mail ani meno
    }
  }
  log(`UPOZORNENIA SÚHRN${posielat ? '' : ' [NÁHĽAD]'}: zapnuté ${v.ludi}, ${posielat ? 'poslané' : 'poslalo by sa'} ${v.poslane}, bez novinky ${v.nic}, bez členstva ${v.bezClenstva}, chyby ${v.chyby}`);
  return v;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const posielat = process.argv.includes('--posli') && !process.argv.includes('--nahlad');
  if (posielat && !process.env.RESEND_API_KEY) { console.error('Chýba RESEND_API_KEY v .env, nič neposielam.'); process.exit(1); }
  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const v = await upozornenia({ supabase, posielat });
  if (v.chyby) process.exitCode = 1;
}
