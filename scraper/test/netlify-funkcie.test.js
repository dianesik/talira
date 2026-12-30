// Netlify funkcie (netlify/functions): bez prihlásenia alebo nad limit sa AI ani GoatCounter nevolá.
// Sieť je napodobená, nič sa neposiela von.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
process.env.GEMINI_API_KEY = 'test';
process.env.GOATCOUNTER_API_TOKEN = 'test';
const ai = require('../../netlify/functions/ai-zoznam.js').handler;
const nav = require('../../netlify/functions/navstevy.js').handler;

let volania = [];
const povodnyFetch = global.fetch;
const povodnyError = console.error;
before(() => { console.error = () => {}; });
after(() => { global.fetch = povodnyFetch; console.error = povodnyError; });

function siet({ rpcStav = 200, rpcData = true, gemini = 200, uroven = 2, urovenStav = 200 } = {}) {
  volania = [];
  global.fetch = async url => {
    volania.push(url);
    const odpoved = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => 'TAJNY DETAIL' });
    if (url.endsWith('/rpc/moja_uroven')) return odpoved(urovenStav, uroven);
    if (url.includes('/rest/v1/rpc/')) return odpoved(rpcStav, rpcData);
    if (url.includes('generativelanguage')) return odpoved(gemini, { candidates: [{ content: { parts: [{ text: '{"polozky":[]}' }] } }] });
    return odpoved(200, { total: 5, total_events: 2 });
  };
}
const poziadavka = (token, text = 'krém') => ({
  httpMethod: 'POST', headers: token ? { authorization: 'Bearer ' + token } : {},
  body: JSON.stringify({ text, katalog: [] }),
});
const bezAI = () => assert.ok(!volania.some(u => u.includes('generativelanguage')), 'AI sa nemala volať');

test('ai-zoznam: bez prihlásenia, prázdny text, zlý token, bez limitu', async () => {
  siet(); assert.equal((await ai(poziadavka(null))).statusCode, 401); assert.equal(volania.length, 0);
  siet(); assert.equal((await ai(poziadavka('t', ''))).statusCode, 400); assert.equal(volania.length, 0);
  siet({ rpcStav: 401 }); assert.equal((await ai(poziadavka('zly'))).statusCode, 401); bezAI();
  siet({ rpcStav: 404 }); assert.equal((await ai(poziadavka('t'))).statusCode, 503); bezAI();
  siet({ rpcData: false }); assert.equal((await ai(poziadavka('t'))).statusCode, 429); bezAI();
});

test('ai-zoznam: len pre členov, limit sa pri účte zadarmo nemíňa', async () => {
  siet({ uroven: 1 }); const r = await ai(poziadavka('t'));
  assert.equal(r.statusCode, 403); assert.match(r.body, /členov/); bezAI();
  assert.ok(!volania.some(u => u.includes('zapocitaj_ai_hladanie')));
  siet({ urovenStav: 500 }); assert.equal((await ai(poziadavka('t'))).statusCode, 503); bezAI();
  siet({ urovenStav: 401 }); assert.equal((await ai(poziadavka('t'))).statusCode, 401); bezAI();
  siet({ urovenStav: 404 }); assert.equal((await ai(poziadavka('t'))).statusCode, 200);   // pred migráciou
});

test('ai-zoznam: úspech, chyba AI neprezradí detail, vypnutý model → ďalší', async () => {
  siet(); assert.equal((await ai(poziadavka('t'))).statusCode, 200);
  siet({ gemini: 500 }); const chyba = await ai(poziadavka('t'));
  assert.equal(chyba.statusCode, 502); assert.ok(!chyba.body.includes('TAJNY'));
  siet(); const zaklad = global.fetch; let pokus = 0;
  global.fetch = async url => (url.includes('generativelanguage') && ++pokus === 1)
    ? { ok: false, status: 404, text: async () => 'model is no longer available' } : zaklad(url);
  assert.equal((await ai(poziadavka('t'))).statusCode, 200); assert.equal(pokus, 2);
});

test('ai-zoznam: dlhé polia sa skrátia, zlý katalóg nespadne, von idú len známe id', async () => {
  siet();
  const zaklad = global.fetch; let prompt = '';
  global.fetch = async (url, o) => {
    if (!url.includes('generativelanguage')) return zaklad(url);
    prompt = JSON.parse(o.body).contents[0].parts[0].text;
    const text = JSON.stringify({ polozky: [{ hladane: 'x'.repeat(500), navrhy: [7, 999, '7', 8, 9, 10, 11], ine: 'von' }, null] });
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) };
  };
  const dlhe = 'A'.repeat(100000);
  const katalog = [null, 5, { id: 'zle' }, { id: 7, z: dlhe, n: dlhe, k: dlhe, c: dlhe, p: dlhe }, { id: 8 }, { id: 9 }, { id: 10 }, { id: 11 }];
  const r = await ai({ httpMethod: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ text: 'krém', katalog }) });
  assert.equal(r.statusCode, 200);
  assert.ok(prompt.length < 2000, 'prompt má ' + prompt.length + ' znakov');
  assert.deepEqual(JSON.parse(r.body), { polozky: [{ hladane: 'x'.repeat(120), navrhy: [7, 8, 9, 10] }] });
});

test('navstevy: len pre admina', async () => {
  siet(); assert.equal((await nav({ headers: {} })).statusCode, 401); assert.equal(volania.length, 0);
  siet({ rpcData: false }); assert.equal((await nav({ headers: { authorization: 'Bearer t' } })).statusCode, 403); assert.equal(volania.length, 1);
  siet(); const r = await nav({ headers: { authorization: 'Bearer t' } });
  assert.equal(r.statusCode, 200); assert.equal(JSON.parse(r.body).dnes, 3);   // bez udalostí
});
