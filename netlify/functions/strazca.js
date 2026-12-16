// Strážca plánovača (Netlify plánovaná funkcia, každú hodinu, nastavené v netlify.toml).
// Keď naplánovaná nočná úloha hodinu po svojom čase ešte neodštartovala (počítač vypnutý alebo spí),
// pošle e-mail. Beží mimo počítača, takže upozorní práve vtedy, keď počítač nemôže.
// Údaje: DB funkcia planovac_stav() (migrácia 20261216_strazca_planovaca.sql).
// Netlify env: SMTP_USER, SMTP_PASS, voliteľne NOTIFY_EMAIL (ako scraper/.env).

const { vyhodnot } = require('../lib/strazca');
const { posliEmail } = require('../lib/email');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://qqwxldgfhtnzkmcbdyfs.supabase.co';
const SUPABASE_KEY = 'sb_publishable_2U5pzkT_FCnFefhWO1HePQ_YMsZ_toZ';

exports.handler = async function () {
  let stav;
  try {
    const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/planovac_stav', {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!r.ok) throw new Error(`planovac_stav ${r.status} ${(await r.text()).slice(0, 120)}`);
    stav = await r.json();
  } catch (e) {
    console.log('strazca: nepodarilo sa načítať stav:', e.message);
    return { statusCode: 200 };
  }

  const v = vyhodnot(stav);
  console.log(`strazca: ping pred ${v.pingPredMin} min, zmeškané: ${v.zmeskane.map(z => z.uloha).join(', ') || 'nič'}`);
  if (v.text) {
    const e = await posliEmail({ predmet: `Talira: nočná úloha sa nespustila (${v.zmeskane.map(z => z.nazov).join(', ')})`, text: v.text });
    console.log('strazca: e-mail', e.dovod);
  }
  return { statusCode: 200 };
};
