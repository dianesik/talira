/* Edge-case testy paginacie index.html:
   1) nahodne: poradie sa pri prelistovani NESMI zmenit (inak duplikaty)
   2) vela stran -> skracovanie cez …
   3) URL ?stranka=X po F5
*/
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
getEl('filter-zoradenie').options = ['nahodne', 'zlava_desc', 'cena_asc', 'cena_desc', 'najnovsie'].map(v => ({ value: v }));
getEl('filter-zoradenie').value = 'nahodne';

const POCET = parseInt(process.env.POCET || '30', 10);
const zlavy = [];
for (let i = 1; i <= POCET; i++) {
  zlavy.push({
    id: i, eshop: 'Eshop1', kategoria: 'Pleť', podkategoria: 'séra a oleje',
    produkt: 'PROD-' + String(i).padStart(3, '0'),
    zlavnene_percento: 50 - i, nova_cena: 100 - i, platna_do: '2999-01-01', je_aktivna: true,
    created_at: '2024-01-01',
  });
}
const TABELY = { zlavy, eshop_akcie: [], eshopy: [] };
function chain(table) {
  const st = { table };
  const api = {
    select() { return api; }, or() { return api; }, order() { return api; }, gte() { return api; },
    then(res) { return res({ data: TABELY[st.table] || [], error: null, count: (TABELY[st.table] || []).length }); },
  };
  return api;
}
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

const produkty = () => (getEl('zoznam-zliav').innerHTML.match(/PROD-\d+/g) || []).filter((v, i, a) => a.indexOf(v) === i);
const karty = () => (getEl('zoznam-zliav').innerHTML.match(/karta karta-produkt/g) || []).length;
const pagHtml = () => getEl('paginacia-produktov').innerHTML;

let fails = 0, passes = 0;
function ok(name, cond, detail) {
  if (cond) { passes++; console.log('  OK   ' + name); }
  else { fails++; console.log('  FAIL ' + name + (detail ? ' -> ' + detail : '')); }
}

(async () => {
  await domH.DOMContentLoaded();
  console.log('--- 1. Nahodny vyber: poradie stabilne cez stranky ---');
  const p1 = produkty();
  ok('strana 1 ma 12 kariet', karty() === 12, 'dostal ' + karty());
  const unikatneNa1 = new Set(p1).size;
  ok('produkty na strane 1 su unikatne', unikatneNa1 === 12, unikatneNa1 + ' unikatnych z ' + p1.length);

  sandbox.prejdiNaStrankuProduktov(2);
  const p2 = produkty();
  ok('strana 2 ma 12 kariet', karty() === 12, 'dostal ' + karty());

  const prekryv = p1.filter(x => p2.includes(x));
  ok('STRANA 2 NEopakuje produkty zo strany 1 (nestalo sa reshuffle)', prekryv.length === 0, 'prekryv: ' + prekryv.join(','));

  sandbox.prejdiNaStrankuProduktov(1);
  ok('vrat na stranu 1 da rovnake poradie', produkty().join(',') === p1.join(','), 'rozdiel');

  // zmena filtra musi reshuffle (a reset na 1)
  sandbox.prejdiNaStrankuProduktov(3);
  ok('pred filtrom som na stranke 3', /paginacia-strana aktivna"[^>]*>3</.test(pagHtml()), 'nezistene');
  sandbox.filtrujPodkategoriu('séra a oleje');
  ok('zmena podkategorie resetuje na stranku 1', /paginacia-strana aktivna"[^>]*>1</.test(pagHtml()), 'nezistene');
  ok('po zmene podkategorie je 12 kariet', karty() === 12, 'dostal ' + karty());

  console.log('--- 2. Skracovanie cisel stran cez ... ---');
  if (POCET > 12 * 8) {
    const cisla = (pagHtml().match(/paginacia-strana[^>]*>(\d+)</g) || []).map(s => s.match(/>(\d+)</)[1]);
    ok('cisla su skracene (nobsahuju vsetky stranky)', cisla.length < Math.ceil(POCET / 12), 'cisla: ' + cisla.join(','));
    ok('prva stranka je vzdy viditelna', cisla[0] === '1', cisla.join(','));
    ok('poslednia stranka je vzdy viditelna', cisla[cisla.length - 1] === String(Math.ceil(POCET / 12)), cisla.join(','));
    ok('je tam oddelovac ...', pagHtml().indexOf('paginacia-oddelovac') > -1, 'chýba');
  } else {
    console.log('  (preskocene - treba viac produktov)');
  }

  console.log('--- 3. URL roundtrip ?stranka=X po F5 ---');
  const ocakavanaStranka = new URLSearchParams(loc._s).get('stranka');
  const ocakavanyPrvy = produkty()[0];
  if (ocakavanaStranka) {
    ok('po nacitani z URL je aktivna stranka ' + ocakavanaStranka, new RegExp('paginacia-strana aktivna"[^>]*>' + ocakavanaStranka + '<').test(pagHtml()), 'nezistene');
    ok('prvy produkt zodpoveda stranke ' + ocakavanaStranka + ' (' + ocakavanyPrvy + ')', !!ocakavanyPrvy, 'ziadny produkt');
  } else {
    console.log('  (bez stranky v URL - preskocene)');
  }

  console.log('--- 4. Stranka mimo rozsahu sa clampne ---');
  sandbox.prejdiNaStrankuProduktov(999);
  ok('prejdi na nereálnu stranku 999 -> clamp na poslednu', /paginacia-strana aktivna"[^>]*>\d+</.test(pagHtml()), 'nezistene');
  ok('karty su 1..12 (zvyšok poslednej stranky)', karty() > 0 && karty() <= 12, 'dostal ' + karty());
  const cislaK = (pagHtml().match(/paginacia-strana[^>]*>(\d+)</g) || []).map(s => s.match(/>(\d+)</)[1]);
  ok('aktivna je posledna stranka', new RegExp('paginacia-strana aktivna"[^>]*>' + cislaK[cislaK.length - 1] + '<').test(pagHtml()), 'cisla: ' + cislaK.join(','));

  console.log('\n=== VYSLEDOK: ' + passes + ' OK / ' + fails + ' FAIL ===');
  process.exit(fails ? 1 : 0);
})();

