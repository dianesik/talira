// AI nákupný zoznam – serverless proxy pre Gemini.
// Kľúč je LEN na serveri (Netlify → Site settings → Environment variables):
//   GEMINI_API_KEY   = kľúč z Google AI Studio (povinné)
//   GEMINI_MODEL     = model (voliteľné, default gemini-2.0-flash-lite – lacný)
// Frontend pošle POST { text, katalog:[{id,z,n,k,c,p}] } a dostane { polozky:[{hladane,navrhy:[id]}] }.

const MODEL = process.env.GEMINI_MODEL || 'gemini-2.0-flash-lite';

const { json, tokenZ, rpc } = require('../lib/supabase');

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Použite POST.' });

  const token = tokenZ(event);
  if (!token) return json(401, { error: 'Na hľadanie sa musíte prihlásiť.' });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return json(500, { error: 'Na serveri chýba GEMINI_API_KEY.' });

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Neplatný JSON.' }); }

  const text = String(body.text || '').slice(0, 2000).trim();
  if (!text) return json(400, { error: 'Napíšte, čo potrebujete.' });

  // Overenie prihlásenia a denný limit (migrácia 20261202_ai_limit). Bez nej sa AI nevolá.
  const lim = await rpc('zapocitaj_ai_hladanie', token);
  if (lim.stav === 401 || lim.stav === 403) return json(401, { error: 'Prihlásenie vypršalo. Prihláste sa znova.' });
  if (lim.stav !== 200) return json(503, { error: 'Hľadanie teraz nie je dostupné.' });
  if (lim.data !== true) return json(429, { error: 'Dnešný limit hľadaní je vyčerpaný. Skúste to zajtra.' });

  const katalog = Array.isArray(body.katalog) ? body.katalog.slice(0, 1500) : [];
  const kat = katalog.map(function (z) {
    return [z.id, z.z || '', String(z.n || '').slice(0, 60), z.k || '', (z.c != null ? z.c + '€' : ''), '-' + (z.p || 0) + '%'].join('|');
  }).join('\n');

  const prompt =
    'Si nákupný asistent slovenského portálu so zľavami na kozmetiku a parfémy. ' +
    'Používateľ napíše vlastnými slovami, čo potrebuje. Z KATALÓGU (každý riadok: id|značka|názov|kategória|cena|zľava) ' +
    'vyber pre každú vec, ktorú používateľ chce, najlepšie zhodné produkty. ' +
    'Vráť IBA JSON (bez markdownu, bez komentárov) v tvare: ' +
    '{"polozky":[{"hladane":"<čo používateľ chcel, krátko>","navrhy":[<id>,<id>]}]}. ' +
    'Pre každú hľadanú vec najviac 4 id. Používaj výlučne id, ktoré sú v katalógu. ' +
    'Ak sa na niečo nič nehodí, nechaj "navrhy" prázdne pole.\n\n' +
    'POUŽÍVATEĽ CHCE:\n' + text + '\n\nKATALÓG:\n' + kat;

  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent?key=' + encodeURIComponent(key);

  let r;
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
      })
    });
  } catch (e) {
    return json(502, { error: 'Nepodarilo sa spojiť s AI.' });
  }

  if (!r.ok) {
    const t = await r.text().catch(function () { return ''; });
    console.error('Gemini', r.status, t.slice(0, 300)); // detail len do logu funkcie
    return json(502, { error: 'AI odpovedala chybou.' });
  }

  const data = await r.json().catch(function () { return null; });
  const out = data && data.candidates && data.candidates[0] && data.candidates[0].content
    && data.candidates[0].content.parts && data.candidates[0].content.parts[0]
    && data.candidates[0].content.parts[0].text;

  let parsed;
  try { parsed = JSON.parse(out || '{}'); } catch (e) { parsed = { polozky: [] }; }
  if (!parsed || !Array.isArray(parsed.polozky)) parsed = { polozky: [] };

  return json(200, parsed);
};
