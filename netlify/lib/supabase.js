// Spoločné pomôcky funkcií: overenie prihláseného cez Supabase.
// URL a publishable kľúč sú verejné (sú aj vo frontende). service_role sem NEPATRÍ.
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://qqwxldgfhtnzkmcbdyfs.supabase.co';
const SUPABASE_KEY = 'sb_publishable_2U5pzkT_FCnFefhWO1HePQ_YMsZ_toZ';

function json(statusCode, obj) {
  return { statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(obj) };
}

function tokenZ(event) {
  const h = (event.headers && (event.headers.authorization || event.headers.Authorization)) || '';
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m ? m[1] : null;
}

// Zavolá DB funkciu v mene používateľa. Neplatný token odmietne samotný Supabase.
// Vráti { stav, data }; stav 0 = nepodarilo sa spojiť.
async function rpc(nazov, token) {
  try {
    const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + nazov, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: '{}'
    });
    return { stav: r.status, data: r.ok ? await r.json() : null };
  } catch (e) {
    return { stav: 0, data: null };
  }
}

module.exports = { json, tokenZ, rpc, SUPABASE_URL, SUPABASE_KEY };
