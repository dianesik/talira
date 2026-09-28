/* RED: index.html - staticke editorial nadpisy (bez emoji, bez poctu) a ziadne .slice limity. */
const fs = require('fs');
const vm = require('vm');
const script = fs.readFileSync(process.argv[2], 'utf8');

const registry = {};
function getEl(id) {
  if (!registry[id]) registry[id] = {
    id, innerHTML: '', innerText: '', textContent: '', value: '', href: '', style: {},
    options: [], classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); } },
    addEventListener() {},
  };
  return registry[id];
}
const SORTS = ['nahodne', 'zlava_desc', 'cena_asc', 'cena_desc', 'najnovsie'];
getEl('filter-zoradenie').options = SORTS.map(v => ({ value: v }));
getEl('filter-zoradenie').value = 'zlava_desc';

const zlavy = [];
for (let i = 1; i <= 30; i++) {
  zlavy.push({
    id: i, eshop: 'Eshop' + (i % 3), kategoria: i % 2 ? 'Pleť' : 'Vlasy', podkategoria: 'séra a oleje',
    produkt: 'PROD-' + String(i).padStart(3, '0'), zlavnene_percento: 50 - i, nova_cena: 100 - i,
    platna_do: '2999-01-01', je_aktivna: true, created_at: '2024-01-01',
  });
}
const TABELY = { zlavy, eshop_akcie: [], eshopy: [{ nazov: 'Eshop1', logo_url: '' }] };
function chain(t) { const st = { t }; const api = { select() { return api; }, or() { return api; }, order() { return api; }, gte() { return api; }, then(r) { return r({ data: TABELY[st.t] || [], error: null, count: (TABELY[st.t] || []).length }); } }; return api; }
const supa = { from: t => chain(t), rpc: () => Promise.resolve({ data: [], error: null }) };
const domH = {};
const loc = { _s: process.env.SEARCH || '', get search() { return this._s; }, get href() { return 'http://x/index.html' + this._s; }, toString() { return 'http://x/index.html' + this._s; } };
const sandbox = {
  console: { log() {}, warn() {}, error: (...a) => process.stdout.write('ERROR ' + a.join(' ') + '\n') },
  alert: () => {}, setTimeout: (fn) => { fn(); return 1; }, clearTimeout: () => {},
  Date, Math, JSON, String, Number, Boolean, Array, Object, parseInt, parseFloat, isNaN,
  supabase: { createClient: () => supa }, _supabase: supa, URL, URLSearchParams,
  document: {
    body: { classList: { add() {}, remove() {} } }, getElementById: getEl,
    querySelectorAll: () => [], querySelector: () => null, createElement: () => getEl('t'),
    addEventListener: (e, fn) => { if (e === 'DOMContentLoaded') domH.DOMContentLoaded = fn; },
  },
  window: { addEventListener() {}, scrollTo() {}, location: loc, history: { replaceState(_a, _b, u) { loc._s = String(u).replace('http://x/index.html', ''); } } },
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(script, sandbox, { filename: 'index_main.js' });

const nadpis = () => getEl('nadpis-produkty').innerText;
const karty = () => (getEl('zoznam-zliav').innerHTML.match(/karta karta-produkt/g) || []).length;
const vsetkyProdukty = () => (getEl('zoznam-zliav').innerHTML.match(/PROD-\d+/g) || []);

let fails = 0, passes = 0;
function ok(name, cond, detail) {
  if (cond) { passes++; console.log('  OK   ' + name); }
  else { fails++; console.log('  FAIL ' + name + (detail ? ' -> ' + detail : '')); }
}
const jeCiste = t => !/\d/.test(t) && !/\p{Extended_Pictographic}/u.test(t);

(async () => {
  await domH.DOMContentLoaded();

  console.log('--- 1. Nadpis: zoradeny (predvolene) ---');
  getEl('filter-zoradenie').value = 'zlava_desc';
  sandbox.aplikujFiltre();
  console.log('  nadpis = "' + nadpis() + '"');
  ok('presne "Overené zľavy podľa zoradenia"', nadpis() === 'Overené zľavy podľa zoradenia', nadpis());
  ok('ziadne cisla v nadpise', !/\d/.test(nadpis()), nadpis());
  ok('ziadne emoji v nadpise', !/\p{Extended_Pictographic}/u.test(nadpis()), nadpis());

  console.log('--- 2. Nadpis: nahodny vyber ---');
  getEl('filter-zoradenie').value = 'nahodne';
  sandbox.aplikujFiltre();
  console.log('  nadpis = "' + nadpis() + '"');
  ok('presne "Náhodný výber zliav"', nadpis() === 'Náhodný výber zliav', nadpis());
  ok('ziadne cisla', jeCiste(nadpis()), nadpis());

  console.log('--- 3. Nadpis: filtrovany ---');
  getEl('filter-zoradenie').value = 'zlava_desc';
  sandbox.filtrujKategoriu('pleť');
  console.log('  nadpis = "' + nadpis() + '"');
  ok('presne "Overené zľavy"', nadpis() === 'Overené zľavy', nadpis());
  ok('ziadne cisla v nadpise (pocet je v riadku paginacie)', jeCiste(nadpis()), nadpis());

  console.log('--- 4. Ziaden .slice limit na produkty: vsetky 30 su dostupne ---');
  getEl('verejne-vyhladavanie').value = '';
  sandbox.filtrujKategoriu('všetky');
  const videne = new Set();
  for (let s = 1; s <= 3; s++) { sandbox.prejdiNaStrankuProduktov(s); vsetkyProdukty().forEach(p => videne.add(p)); }
  ok('cez 3 strany vidim vsetky 30 produktov', videne.size === 30, 'vidim ' + videne.size);
  ok('kazda strana ma 1..12 kariet (posledna ma zvysok)', karty() > 0 && karty() <= 12, 'dostal ' + karty());
  const info = (getEl('paginacia-produktov').innerHTML.match(/Zobrazujem [\d–]+ z \d+/) || ['(ziadna)'])[0];
  ok('pocet zostava v riadku paginacie', /z 30/.test(info), info);

  console.log('\n=== VYSLEDOK: ' + passes + ' OK / ' + fails + ' FAIL ===');
  process.exit(fails ? 1 : 0);
})();

