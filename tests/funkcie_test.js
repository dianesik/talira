// Netlify funkcie: bez prihlásenia / nad limit sa AI ani GoatCounter nevolá.
// Spustenie: node tests/funkcie_test.js   (sieť je napodobená)
const assert = require('assert');
process.env.GEMINI_API_KEY = 'test';
process.env.GOATCOUNTER_API_TOKEN = 'test';
const ai = require('../netlify/functions/ai-zoznam').handler;
const nav = require('../netlify/functions/navstevy').handler;

let volania = [];
function siet({ rpcStav = 200, rpcData = true, gemini = 200 } = {}) {
  volania = [];
  global.fetch = async url => {
    volania.push(url);
    const odpoved = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => 'TAJNY DETAIL' });
    if (url.includes('/rest/v1/rpc/')) return odpoved(rpcStav, rpcData);
    if (url.includes('generativelanguage')) return odpoved(gemini, { candidates: [{ content: { parts: [{ text: '{"polozky":[]}' }] } }] });
    return odpoved(200, { total: 5 });
  };
}
const poziadavka = (token, text = 'krém') => ({
  httpMethod: 'POST', headers: token ? { authorization: 'Bearer ' + token } : {},
  body: JSON.stringify({ text, katalog: [] })
});
const bezAI = () => assert(!volania.some(u => u.includes('generativelanguage')), 'AI sa nemala volať');

(async () => {
  console.error = () => {};
  siet(); assert.strictEqual((await ai(poziadavka(null))).statusCode, 401); assert.strictEqual(volania.length, 0);
  siet(); assert.strictEqual((await ai(poziadavka('t', ''))).statusCode, 400); assert.strictEqual(volania.length, 0);
  siet({ rpcStav: 401 }); assert.strictEqual((await ai(poziadavka('zly'))).statusCode, 401); bezAI();
  siet({ rpcStav: 404 }); assert.strictEqual((await ai(poziadavka('t'))).statusCode, 503); bezAI();
  siet({ rpcData: false }); assert.strictEqual((await ai(poziadavka('t'))).statusCode, 429); bezAI();
  siet(); assert.strictEqual((await ai(poziadavka('t'))).statusCode, 200);
  siet({ gemini: 500 }); const chyba = await ai(poziadavka('t')); assert.strictEqual(chyba.statusCode, 502); assert(!chyba.body.includes('TAJNY'));

  // vypnutý model → skúsi sa ďalší
  siet(); const zaklad = global.fetch; let pokus = 0;
  global.fetch = async url => (url.includes('generativelanguage') && ++pokus === 1)
    ? { ok: false, status: 404, text: async () => 'model is no longer available' } : zaklad(url);
  assert.strictEqual((await ai(poziadavka('t'))).statusCode, 200); assert.strictEqual(pokus, 2);

  siet(); assert.strictEqual((await nav({ headers: {} })).statusCode, 401); assert.strictEqual(volania.length, 0);
  siet({ rpcData: false }); assert.strictEqual((await nav({ headers: { authorization: 'Bearer t' } })).statusCode, 403); assert.strictEqual(volania.length, 1);
  siet(); assert.strictEqual((await nav({ headers: { authorization: 'Bearer t' } })).statusCode, 200);
  console.log('funkcie: všetko OK');
})().catch(e => { process.stdout.write(String(e.stack) + '\n'); process.exit(1); });
