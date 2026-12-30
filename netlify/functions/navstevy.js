// Admin prehľad návštevnosti z GoatCounter. Token je LEN na serveri.
// Netlify env:
//   GOATCOUNTER_API_TOKEN = API token z GoatCounter (Settings → API) – povinné
//   GOATCOUNTER_SITE       = kód webu (napr. 'talira' pre talira.goatcounter.com) – voliteľné, default 'talira'
// Vracia { dnes, t7, t30 } = počet zobrazení za dnes / posledných 7 / 30 dní.

const CODE = process.env.GOATCOUNTER_SITE || 'talira';

const { json, tokenZ, rpc } = require('../lib/supabase');

exports.handler = async function (event) {
  // Len pre admina
  const jwt = tokenZ(event);
  if (!jwt) return json(401, { error: 'Len pre admina.' });
  const admin = await rpc('is_admin', jwt);
  if (admin.stav !== 200 || admin.data !== true) return json(403, { error: 'Len pre admina.' });

  const token = process.env.GOATCOUNTER_API_TOKEN;
  if (!token) return json(500, { error: 'Na serveri chýba GOATCOUNTER_API_TOKEN.' });

  const base = 'https://' + CODE + '.goatcounter.com/api/v0/stats/total';
  const now = new Date();
  const iso = function (d) { return d.toISOString().slice(0, 10); };
  const predNdnami = function (n) { const x = new Date(now); x.setDate(x.getDate() - n); return x; };

  async function suma(start) {
    const url = base + '?start=' + iso(start) + '&end=' + iso(now);
    const r = await fetch(url, { headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) { const t = await r.text().catch(function () { return ''; }); throw new Error('GoatCounter ' + r.status + ' ' + t.slice(0, 120)); }
    const d = await r.json();
    // total obsahuje aj udalosti (otvorený detail, klik do e-shopu) – do návštevnosti nepatria
    return Math.max(0, (Number(d.total) || 0) - (Number(d.total_events) || 0));
  }

  try {
    const vysl = await Promise.all([suma(now), suma(predNdnami(6)), suma(predNdnami(29))]);
    return json(200, { dnes: vysl[0], t7: vysl[1], t30: vysl[2] });
  } catch (e) {
    return json(502, { error: String(e.message || e) });
  }
};
