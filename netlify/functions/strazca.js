// Strážca plánovača (Netlify plánovaná funkcia, každú hodinu, nastavené v netlify.toml).
// Keď naplánovaná nočná úloha hodinu po svojom čase ešte neodštartovala (počítač vypnutý alebo spí),
// pošle notifikáciu cez ntfy a e-mail (čo je nastavené). Beží mimo počítača, takže upozorní práve vtedy, keď počítač nemôže.
// Údaje: DB funkcia planovac_stav() (migrácia 20261216_strazca_planovaca.sql).
// Netlify env (ako scraper/.env): NTFY_TOPIC; voliteľne SMTP_USER, SMTP_PASS, NOTIFY_EMAIL.

const { vyhodnot } = require('../lib/strazca');
const { posliEmail } = require('../lib/email');
const { posliPush } = require('../lib/push');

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
    const predmet = `Talira: nočná úloha sa nespustila (${v.zmeskane.map(z => z.nazov).join(', ')})`;
    const [p, e] = await Promise.all([posliPush({ nazov: predmet, text: v.text, problem: true }), posliEmail({ predmet, text: v.text })]);
    console.log('strazca: ntfy', p.dovod, '| e-mail', e.dovod);
  }
  return { statusCode: 200 };
};
