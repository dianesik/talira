// Odhlásenie z upozornení „Daj mi vedieť“ odkazom z e-mailu, bez prihlásenia.
// GET len ukáže tlačidlo (odkazy v e-mailoch otvárajú aj antivírusy), odhlási až POST.
// POST posiela aj samotná pošta (tlačidlo „Zrušiť odber“, List-Unsubscribe=One-Click).
const { SUPABASE_URL, SUPABASE_KEY } = require('../lib/supabase');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function stranka(statusCode, nadpis, text, tlacidlo = '') {
  return {
    statusCode,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' },
    body: `<!doctype html><html lang="sk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${nadpis} | Talira</title>
<style>body{font-family:Arial,sans-serif;max-width:460px;margin:12vh auto;padding:0 22px;color:#000;line-height:1.55}h1{font-family:Georgia,serif;font-weight:400}button{font:inherit;font-weight:700;background:#000;color:#fff;border:0;border-radius:40px;padding:14px 26px;cursor:pointer}a{color:#000}</style></head>
<body><h1>${nadpis}</h1><p>${text}</p>${tlacidlo}<p><a href="/">Späť na Taliru</a></p></body></html>`,
  };
}

exports.handler = async function (event) {
  const t = (event.queryStringParameters && event.queryStringParameters.t) || '';
  if (!UUID.test(t)) return stranka(400, 'Odkaz nie je platný', 'Upozornenia si vieš vypnúť aj v sekcii Môj účet.');
  if (event.httpMethod === 'GET' || event.httpMethod === 'HEAD') {
    return stranka(200, 'Odhlásiť upozornenia?', 'Už ti nebudeme posielať e-maily o zľavách. Účet ti ostane.', `<form method="post" action="?t=${t}"><button>Áno, odhlásiť</button></form>`);
  }
  if (event.httpMethod !== 'POST') return stranka(405, 'Toto nejde', 'Skús odkaz z e-mailu otvoriť znova.');
  try {
    const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/odhlasit_upozornenia', {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: t }),
    });
    if (!r.ok) throw new Error('stav ' + r.status);
    if (await r.json() !== true) return stranka(404, 'Odkaz už neplatí', 'Účet s týmto odkazom sme nenašli.');
  } catch (e) {
    console.error('odhlasit:', e.message);
    return stranka(502, 'Nepodarilo sa to', 'Skús to o chvíľu znova alebo si upozornenia vypni v sekcii Môj účet.');
  }
  return stranka(200, 'Hotovo', 'E-maily o zľavách sú vypnuté. Zapnúť si ich vieš kedykoľvek v sekcii Môj účet.');
};
