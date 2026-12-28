// UPOZORNENIA „DAJ MI VEDIEŤ“ – e-mail najviac raz denne ľuďom, ktorí si ho zapli v Môj účet.
// Pravidlá (Diana 29. 12. 2026):
//   produkt z wishlistu – keď zlacnie alebo sa vráti do zľavy,
//   sledovaná značka    – každá nová zľava,
//   kategória           – nové zľavy od 60 %, najviac 5 najlepších.
// Keď pre človeka nič nie je, nepríde mu nič. Tá istá zľava sa opakuje len pri nižšej cene.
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

const naWebe = (z, dnes) => z.je_aktivna !== false && (!z.platna_do || String(z.platna_do).slice(0, 10) >= dnes);

/**
 * Čistá funkcia: čo poslať jednému človeku.
 * @param clovek { od: Date, wishlist: [{zlava_id, cena_pri_pridani, created_at}], znacky: string[], kategorie: [{kategoria, podkategoria}] }
 * @param poslane Map(zlava_id → naposledy poslaná cena)
 * @returns {{ produkty: object[], znacky: object[], kategorie: object[], dalsieZnacky: number }}
 */
export function vyberZlavy(clovek, zlavy, poslane = new Map(), teraz = new Date()) {
  const dnes = teraz.toISOString().slice(0, 10);
  const platne = zlavy.filter(z => naWebe(z, dnes) && Number(z.nova_cena) > 0);
  const od = clovek.od.getTime();
  const cas = z => (z.aktivna_od ? new Date(z.aktivna_od).getTime() : 0);
  const lacnejsia = z => !poslane.has(z.id) || Number(z.nova_cena) < Number(poslane.get(z.id)) - 0.005;
  const podlaZlavy = (a, b) => (Number(b.zlavnene_percento) || 0) - (Number(a.zlavnene_percento) || 0);
  const pouzite = new Set();
  const vezmi = zoz => { zoz.forEach(z => pouzite.add(z.id)); return zoz; };

  const podlaId = new Map(platne.map(z => [z.id, z]));
  const produkty = vezmi((clovek.wishlist || []).flatMap(w => {
    const z = podlaId.get(Number(w.zlava_id));
    if (!z) return [];
    const predtym = Number(poslane.get(z.id) ?? w.cena_pri_pridani) || 0;
    if (predtym && Number(z.nova_cena) < predtym - 0.005) return [{ ...z, dovod: 'zlacnelo', predtym }];
    const vratena = cas(z) > Math.max(od, new Date(w.created_at || 0).getTime());
    return vratena ? [{ ...z, dovod: 'vratilo' }] : [];
  }));

  const nove = platne.filter(z => cas(z) > od && lacnejsia(z)).sort(podlaZlavy);
  const vsetkyZnacky = nove.filter(z => !pouzite.has(z.id) && (clovek.znacky || []).some(b => sediZnacka(z.produkt, b)));
  vezmi(vsetkyZnacky);
  const male = s => String(s || '').trim().toLowerCase();
  const kategorie = nove.filter(z => !pouzite.has(z.id) && Number(z.zlavnene_percento) >= MIN_KATEGORIA
    && (clovek.kategorie || []).some(k => male(k.kategoria) === male(z.kategoria) && (!k.podkategoria || male(k.podkategoria) === male(z.podkategoria))))
    .slice(0, MAX_KATEGORIA);
  return { produkty, znacky: vsetkyZnacky.slice(0, MAX_ZNACKY), kategorie, dalsieZnacky: Math.max(0, vsetkyZnacky.length - MAX_ZNACKY) };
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

export async function upozornenia({ supabase, posielat = false, posli = posliResend, teraz = new Date(), log = console.log, pauza = 600 }) {
  const v = { ludi: 0, poslane: 0, nic: 0, chyby: 0 };
  const ludia = await nacitaj(() => supabase.from('notification_prefs')
    .select('user_id, upozornenia_suhlas_at, upozornenia_poslane_at, odhlasit_token').eq('upozornenia', true).order('user_id'));
  v.ludi = ludia.length;
  const naRade = ludia.filter(l => l.upozornenia_suhlas_at
    && (!l.upozornenia_poslane_at || teraz - new Date(l.upozornenia_poslane_at) >= MIN_ODSTUP));
  const zlavy = naRade.length ? await nacitaj(() => supabase.from('zlavy')
    .select('id, produkt, eshop, kategoria, podkategoria, nova_cena, povodna_cena, zlavnene_percento, obrazok_url, odkaz_url, kupon_kod, akcia_poznamka, platna_do, je_aktivna, aktivna_od')
    .eq('je_aktivna', true).order('id')) : [];

  for (const l of naRade) {
    const moje = (t, s) => nacitaj(() => supabase.from(t).select(s).eq('user_id', l.user_id).order(t === 'upozornenia_poslane' ? 'zlava_id' : 'id'));
    try {
      const [wishlist, znacky, kategorie, uz] = await Promise.all([
        moje('wishlist', 'id, zlava_id, cena_pri_pridani, created_at'), moje('user_brands', 'id, znacka'),
        moje('user_categories', 'id, kategoria, podkategoria'), moje('upozornenia_poslane', 'zlava_id, cena'),
      ]);
      const od = new Date(Math.max(new Date(l.upozornenia_poslane_at || l.upozornenia_suhlas_at), teraz - MAX_SPAT));
      const vyber = vyberZlavy({ od, wishlist, kategorie, znacky: znacky.map(z => z.znacka) }, zlavy, new Map(uz.map(u => [u.zlava_id, u.cena])), teraz);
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
  log(`UPOZORNENIA SÚHRN${posielat ? '' : ' [NÁHĽAD]'}: zapnuté ${v.ludi}, ${posielat ? 'poslané' : 'poslalo by sa'} ${v.poslane}, bez novinky ${v.nic}, chyby ${v.chyby}`);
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
