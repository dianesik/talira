// AI nákupný zoznam – serverless proxy pre Gemini.
// Kľúč je LEN na serveri (Netlify → Site settings → Environment variables):
//   GEMINI_API_KEY   = kľúč z Google AI Studio (povinné)
//   GEMINI_MODEL     = model (voliteľné; skúša sa prvý, potom záložné z MODELY)
// Frontend pošle POST { text, katalog:[{id,z,n,k,c,p}] } a dostane { polozky:[{hladane,navrhy:[id]}] }.

// Google staršie modely vypína, preto prvý je alias „latest“ a ďalšie sú záloha.
const MODELY = [process.env.GEMINI_MODEL, 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-flash-latest'].filter(Boolean);

const CAS_NA_MODEL = 25000;   // ms; zaseknuté spojenie nesmie držať funkciu

const { json, tokenZ, rpc } = require('../lib/supabase');

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Použi POST.' });

  const token = tokenZ(event);
  if (!token) return json(401, { error: 'Na hľadanie sa musíš prihlásiť.' });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return json(500, { error: 'Na serveri chýba GEMINI_API_KEY.' });

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Neplatný JSON.' }); }

  const text = String(body.text || '').slice(0, 2000).trim();
  if (!text) return json(400, { error: 'Napíš, čo potrebuješ.' });

  // Nákupný zoznam je pre členov (úroveň 2, počas bety každý s účtom). Overuje sa pred limitom,
  // aby hláška povedala pravý dôvod. 404 = migrácia 20261231_clenstvo_1_urovne ešte nebežala.
  const uroven = await rpc('moja_uroven', token);
  if (uroven.stav === 401 || uroven.stav === 403) return json(401, { error: 'Prihlásenie vypršalo. Prihlás sa znova.' });
  if (uroven.stav !== 200 && uroven.stav !== 404) return json(503, { error: 'Hľadanie teraz nie je dostupné.' });
  if (uroven.stav === 200 && !(uroven.data >= 2)) return json(403, { error: 'Nákupný zoznam je pre členov Taliry.' });

  // Overenie prihlásenia a denný limit (migrácia 20261202_ai_limit). Bez nej sa AI nevolá.
  const lim = await rpc('zapocitaj_ai_hladanie', token);
  if (lim.stav === 401 || lim.stav === 403) return json(401, { error: 'Prihlásenie vypršalo. Prihlás sa znova.' });
  if (lim.stav !== 200) return json(503, { error: 'Hľadanie teraz nie je dostupné.' });
  if (lim.data !== true) return json(429, { error: 'Dnešný limit hľadaní je vyčerpaný. Skús to zajtra.' });

  // Katalóg posiela prehliadač, preto má každé pole pevnú dĺžku (inak by sa dal prompt nafúknuť na náš účet)
  const pole = function (v, max) { return String(v == null ? '' : v).replace(/[\r\n|]+/g, ' ').slice(0, max); };
  const katalog = (Array.isArray(body.katalog) ? body.katalog.slice(0, 1500) : [])
    .filter(function (z) { return z && Number.isSafeInteger(Number(z.id)) && Number(z.id) > 0; });
  const zname = new Set(katalog.map(function (z) { return Number(z.id); }));
  const kat = katalog.map(function (z) {
    return [Number(z.id), pole(z.z, 40), pole(z.n, 60), pole(z.k, 30), (z.c != null ? pole(z.c, 10) + '€' : ''), '-' + (Number(z.p) || 0) + '%'].join('|');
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

  const telo = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
  });

  // Model nedostupný (404) alebo preťažený (429/5xx) → skúsi sa ďalší
  let r = null;
  for (const model of MODELY) {
    try {
      r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: telo,
        signal: AbortSignal.timeout(CAS_NA_MODEL)
      });
    } catch (e) {
      console.error('Gemini', model, 'spojenie zlyhalo');
      r = null;
      continue;
    }
    if (r.ok) break;
    const t = await r.text().catch(function () { return ''; });
    console.error('Gemini', model, r.status, t.slice(0, 300)); // detail len do logu funkcie
    if (r.status !== 404 && r.status !== 429 && r.status < 500) break;
  }
  if (!r) return json(502, { error: 'Nepodarilo sa spojiť s AI.' });
  if (!r.ok) return json(502, { error: 'AI odpovedala chybou.' });

  const data = await r.json().catch(function () { return null; });
  const out = data && data.candidates && data.candidates[0] && data.candidates[0].content
    && data.candidates[0].content.parts && data.candidates[0].content.parts[0]
    && data.candidates[0].content.parts[0].text;

  let parsed;
  try { parsed = JSON.parse(out || '{}'); } catch (e) { parsed = { polozky: [] }; }
  // Von ide len to, čo stránka čaká: krátky text a najviac 4 id, ktoré naozaj boli v katalógu
  const polozky = (parsed && Array.isArray(parsed.polozky) ? parsed.polozky : [])
    .filter(function (p) { return p && typeof p === 'object'; }).slice(0, 30)
    .map(function (p) {
      const navrhy = (Array.isArray(p.navrhy) ? p.navrhy : []).map(Number).filter(function (id) { return zname.has(id); });
      return { hladane: String(p.hladane || '').slice(0, 120), navrhy: Array.from(new Set(navrhy)).slice(0, 4) };
    });

  return json(200, { polozky: polozky });
};
