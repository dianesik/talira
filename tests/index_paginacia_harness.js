/* RED test: paginacia zivych produktov na index.html (30 produktov, 3 akcie).
   Ocekavanie: 12 kariet na stranu, cisla stran, reset pri filtri, URL ?stranka=X. */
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
getEl('filter-zoradenie').value = process.env.SORT || 'zlava_desc';

const zlavy = [], akcieData = [];
for (let i = 1; i <= 30; i++) {
  zlavy.push({
    id: i, eshop: 'Eshop' + (i % 3), kategoria: i % 2 ? 'Pleť' : 'Vlasy',
    podkategoria: i % 2 ? 'séra a oleje' : 'šampóny',
    produkt: 'PRODUKT-' + String(i).padStart(2, '0'),
    zlavnene_percento: 50 - i, nova_cena: 100 - i, platna_do: '2999-01-01', je_aktivna: true,
    created_at: '2024-01-0' + ((i % 9) + 1),
  });
}
for (let i = 1; i <= 3; i++) {
  akcieData.push({ id: 100 + i, eshop: 'Eshop1', nazov_akcie: 'AKCIA-' + i, zlava_text: '-10%', je_aktivna: true, kategorie: ['pleť'], created_at: '2024-01-01' });
}
const TABELY = { zlavy, eshop_akcie: akcieData, eshopy: [{ nazov: 'Eshop1', logo_url: '' }] };

function chain(table) {
  const st = { table, head: false };
  const api = {
    select(_c, o) { if (o && o.head) st.head = true; return api; },
    or() { return api; }, order() { return api; }, gte() { return api; },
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

const P = 'PRODUKT-(\\d+)';
const karty = () => (getEl('zoznam-zliav').innerHTML.match(/karta karta-produkt/g) || []).length;
const produkty = () => (getEl('zoznam-zliav').innerHTML.match(new RegExp(P, 'g')) || []).map(s => s);
const pocetAkcii = () => (getEl('zoznam-akcii-eshopov').innerHTML.match(/karta karta-akcia/g) || []).length;
const cisla = () => (getEl('paginacia-produktov').innerHTML.match(/paginacia-strana[^>]*>(\d+)</g) || []).map(s => s.match(/>(\d+)</)[1]);
const info = () => { const m = getEl('paginacia-produktov').innerHTML.match(/Zobrazujem ([\d–]+) z (\d+)/); return m ? m[0] : '(ziadna)'; };
const nadpis = () => getEl('nadpis-produkty').innerText;
const urlParams = () => new URLSearchParams(loc._s);
const btns = () => (getEl('paginacia-produktov').innerHTML.match(/<button[\s\S]*?<\/button>/g) || []);

let fails = 0, passes = 0;
function ok(name, cond, detail) {
  if (cond) { passes++; console.log('  OK   ' + name); }
  else { fails++; console.log('  FAIL ' + name + (detail ? ' -> ' + detail : '')); }
}

(async () => {
  await domH.DOMContentLoaded();
  console.log('--- 1. Default: 12 kariet, 3 strany ---');
  ok('na strane je prave 12 kariet', karty() === 12, 'dostal ' + karty());
  ok('cisla stran su 1,2,3', cisla().join(',') === '1,2,3', 'dostal ' + cisla().join(','));
  ok('info riadok ukazuje 1-12 z 30', info() === 'Zobrazujem 1–12 z 30', info());
  ok('prvy produkt je PRODUKT-01', produkty()[0] === 'PRODUKT-01', produkty()[0]);
  ok('prve tlacidlo paginacie (Predchadzajuca) je disabled na strane 1', /\sdisabled\s*>/.test(btns()[0] || ''), 'prve tlacidlo: ' + (btns()[0] || 'ziadne'));
  ok('posledne tlacidlo paginacie (Dalsia) NIE je disabled na strane 1', !/\sdisabled\s*>/.test(btns()[btns().length - 1] || ''), 'posledne tlacidlo: ' + (btns()[btns().length - 1] || 'ziadne'));
  ok('Dalsia nie je disabled na strane 1', !/disabled[^>]*>Ďalšia/.test(getEl('paginacia-produktov').innerHTML), 'disabled byt nemala');
  ok('akcie na indexe NIE su paginovane (spec: len produkty)', pocetAkcii() === 3, 'dostal ' + pocetAkcii());
  ok('nadpis uz neni TOP 12', !/TOP 12/.test(nadpis()), nadpis());

  console.log('--- 2. Prechod na stranu 2 ---');
  ok('funkcia prejdiNaStrankuProduktov existuje', typeof sandbox.prejdiNaStrankuProduktov === 'function', typeof sandbox.prejdiNaStrankuProduktov);
  if (typeof sandbox.prejdiNaStrankuProduktov === 'function') sandbox.prejdiNaStrankuProduktov(2);
  ok('na strane 2 je prave 12 kariet', karty() === 12, 'dostal ' + karty());
  ok('prvy produkt je PRODUKT-13', produkty()[0] === 'PRODUKT-13', produkty()[0]);
  ok('info ukazuje 13-24 z 30', info() === 'Zobrazujem 13–24 z 30', info());
  ok('aktivna stranka je 2', /paginacia-strana aktivna"[^>]*>2</.test(getEl('paginacia-produktov').innerHTML), 'nevyskytuje sa');
  ok('URL obsahuje stranka=2', urlParams().get('stranka') === '2', loc._s);

  console.log('--- 3. Reset na 1. stranu pri zmene kategorie ---');
  if (typeof sandbox.prejdiNaStrankuProduktov === 'function') sandbox.prejdiNaStrankuProduktov(3);
  ok('pred filtrom som na strane 3', cisla().join(',') === '1,2,3' && /aktivna"[^>]*>3</.test(getEl('paginacia-produktov').innerHTML), 'nezistene');
  sandbox.filtrujKategoriu('pleť');
  ok('reset na stranku 1 (aktivna je 1)', /paginacia-strana aktivna"[^>]*>1</.test(getEl('paginacia-produktov').innerHTML), 'nezistene');
  ok('po filtri je 12 kariet (15 pleťovych produktov)', karty() === 12, 'dostal ' + karty());
  ok('cisla stran su 1,2', cisla().join(',') === '1,2', 'dostal ' + cisla().join(','));
  ok('vsetky produkty su z kategorie Plet (kat-plet)', getEl('zoznam-zliav').innerHTML.indexOf('kat-plet') > -1 && getEl('zoznam-zliav').innerHTML.indexOf('kat-vlasy') === -1, 'nieco nesedi');
  ok('URL stranka zmizla (reset na 1)', urlParams().get('stranka') === null, loc._s);

  console.log('--- 4. Vyhladavanie zuzi na <=12: lista sa skryje ---');
  getEl('verejne-vyhladavanie').value = 'PRODUKT-0';
  sandbox.debounceFiltre();
  ok('produktov je 5 (pleť + PRODUKT-0xx)', karty() === 5, 'dostal ' + karty());
  ok('lista paginacie je prazdna', getEl('paginacia-produktov').innerHTML === '', 'nie je prazdna');

  console.log('--- 5. Zmena zoradenia resetuje stranku ---');
  getEl('verejne-vyhladavanie').value = '';
  sandbox.filtrujKategoriu('všetky');
  if (typeof sandbox.prejdiNaStrankuProduktov === 'function') sandbox.prejdiNaStrankuProduktov(2);
  getEl('filter-zoradenie').value = 'cena_asc';
  sandbox.zmenilSaZoradenieFilter();
  ok('po zmene sortu je aktivna stranka 1', /paginacia-strana aktivna"[^>]*>1</.test(getEl('paginacia-produktov').innerHTML), 'nezistene');
  ok('cena_asc: prvy produkt ma najnizsiu cenu (PRODUKT-30)', produkty()[0] === 'PRODUKT-30', produkty()[0]);

  console.log('--- 6. Skrytie pri <=12 produktoch ---');
  sandbox.filtrujPodkategoriu('šampóny');
  ok('podkategoria ma 15 produktov -> lista je viditelna', getEl('paginacia-produktov').innerHTML !== '', 'mala by viditelna');
  getEl('verejne-vyhladavanie').value = 'PRODUKT-1';
  sandbox.debounceFiltre();
  ok('vyhledavanim na 4 produkty -> lista skryta', getEl('paginacia-produktov').innerHTML === '', 'mala by skryta');

  console.log('--- 7. REGRESIA: ziadny umely limit produktov ---');
  /* Poptavka: "zobrazenie VSETKYCH produktov". Toto je pojistka, ze sa
     niekde nevrati tichy striem .limit(N) ani orezanie zoradenych dat
     pred strankovanim - takezto by odlozilo produkty, ktore uzivatnik
     vidi na strankach 2..N. Detekcia musi ignorovat limity na POCTE
     (pocetStraniek = ceil(celkom/POLOZIEK_NA_STRANU) je spravne). */
  const srcBezKomentarov = script
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
  {
    /* Hladame cely retazec dotazu od .from() po ukoncenie strednika.
       Kedze su to viacriadkove reťaze, zoradme vsetky vystupy .from(...)
       a ku kazdemu najdme prislusny koniec retazca. */
    const zaciatky = [];
    const reFrom = /_?supa(?:base)?\.from\(/g;
    let mm;
    while ((mm = reFrom.exec(srcBezKomentarov)) !== null) zaciatky.push(mm.index);
    const retazce = zaciatky.map(i => {
      const pokracovanie = srcBezKomentarov.slice(i);
      const kon = pokracovanie.indexOf(';');
      return kon < 0 ? pokracovanie : pokracovanie.slice(0, kon);
    });
    ok('vsetky DB dotazy su bez .limit()/.range() (nezobrazuju sa len vybrane kusy)',
        retazce.length >= 5 && !retazce.some(r => /\.limit\s*\(|\.range\s*\(/.test(r)),
        'najdenych dotazov: ' + retazce.length +
        ', problemove: ' + retazce.filter(r => /\.limit\s*\(|\.range\s*\(/.test(r)).length);
    /* zoradeneZliveProdukty je to, co sa rezprazi cez strankovanie - NESMIE
       byt orezane, inak by produkty z konca zoznamu nebolo kam umiestniť. */
    const zoradene = srcBezKomentarov.match(/zoradeneZliveProdukty\s*=[^;]+/g) || [];
    ok('zoradeneZliveProdukty NIE JE orezany slice() pred vykreslenim',
        zoradene.length >= 2 && !/\.slice\s*\(/.test(zoradene.join('\n')),
        zoradene.join(' | ').slice(0, 160));
  }
  {
    /* Reset filtrov - bod 6 nechal aktivne vyhladavanie, takze by sa
       pocet produktov lisil od celkoveho datasetu. */
    getEl('verejne-vyhladavanie').value = '';
    sandbox.filtrujKategoriu('všetky');

    const NA_STRANU = Number((srcBezKomentarov.match(/(?:const|let|var)\s+POLOZIEK_NA_STRANU\s*=\s*(\d+)/) || [, NaN])[1]);
    ok('velkost stranky sa da precitat a je kladna', NA_STRANU > 0, 'najdene: ' + NA_STRANU);
    // total berieme z info riadku, ktory si produkuje SAM index.html
    const infoTotal = Number((info().match(/z (\d+)/) || [, NaN])[1]);
    const CEK = Math.max(1, Math.ceil(infoTotal / NA_STRANU));
    ok('pocet stran zodpovada CELKOVEMU poctu produktov (' + infoTotal + ' produktov -> ' + CEK + ' stran)',
        cisla().length === CEK, 'viditelnych stran: ' + cisla().length + ', info: ' + info());

    const videne = new Set();
    for (let i = 1; i <= cisla().length; i++) {
      sandbox.prejdiNaStrankuProduktov(i);
      for (const p of produkty()) if (/PRODUKT-/.test(p)) videne.add(p);
    }
    ok('produkty sa na vsetkych stranach nestracaju (' + infoTotal + ' unikatnych, 0 duplicitnych medzier)',
        videne.size === infoTotal, 'viditelnych: ' + videne.size + ' z ' + infoTotal);
  }

  console.log('\n=== VYSLEDOK: ' + passes + ' OK / ' + fails + ' FAIL ===');
  process.exit(fails ? 1 : 0);
})();



