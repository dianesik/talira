// Odporúčania podľa správania (web/odporucania.js) na vymyslených ľuďoch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const okno = { localStorage: sklad() };
const ctx = vm.createContext({ window: okno });
for (const s of ['poradie.js', 'odporucania.js']) vm.runInContext(readFileSync(new URL('../../web/' + s, import.meta.url), 'utf8'), ctx);
const { TaliraPoradie, TaliraOdporucania } = okno;

const N = { den: '2026-12-30' };
const ids = pole => pole.map(z => z.id).join();
const podiel = (pole, f) => pole.filter(f).length / pole.length;

// Ponuka podobná skutočnej: veľa športu, ostatného menej
const SORTIMENT = [
  ['šport', 'tenisky', ['Nike', 'Adidas', 'Puma', 'Asics'], 'A3 Sport', 60, 30],
  ['šport', 'bundy', ['Columbia', 'Adidas', 'Icepeak'], 'Sport Vision', 90, 12],
  ['šport', 'tepláky', ['Nike', 'Puma', 'Reebok'], 'A3 Sport', 35, 12],
  ['parfémy', 'dámske', ['Dior', 'Chloé', 'Gucci', 'Prada'], 'Notino', 70, 10],
  ['parfémy', 'pánske', ['Dior', 'Hugo Boss'], 'Notino', 60, 5],
  ['technika', 'slúchadlá a audio', ['Sony', 'JBL'], 'Alza', 80, 10],
  ['domácnosť', 'kávovary', ['Tefal', 'Sencor'], 'Alza', 120, 9],
  ['pleť', 'pleťové krémy', ['Vichy', 'Collistar'], 'Notino', 20, 8],
  ['zdravie', 'doplnky stravy', ['Walmark'], 'Pilulka', 12, 2],
  ['deti', 'hračky', ['Lilliputiens'], 'Alza', 25, 2],
];
function ponuka(n) {
  const von = [];
  for (let i = 0; von.length < n; i++) for (const [kat, pod, znacky, eshop, c, kolko] of SORTIMENT) for (let j = 0; j < kolko && von.length < n; j++) {
    const id = von.length + 1, znacka = znacky[(i + j) % znacky.length], nova = c * (0.5 + (id * 7 % 20) / 10), p = 40 + id * 13 % 31;
    von.push({ id, eshop, _kat: kat, _pod: pod, znacka, produkt: `${znacka} - ${pod} ${id}`, zlavnene_percento: p,
      nova_cena: nova, povodna_cena: nova / (1 - p / 100), created_at: '2026-12-' + String(1 + id % 29).padStart(2, '0'), obrazok_url: 'x.jpg',
      pohlavie: kat === 'šport' ? ['muži', 'ženy', 'unisex'][id % 3] : pod === 'dámske' ? 'ženy' : pod === 'pánske' ? 'muži' : null });
  }
  return von;
}
const ZLAVY = ponuka(1000);

function sklad(d = {}) { return { d, getItem: k => d[k] ?? null, setItem: (k, v) => { d[k] = String(v); }, removeItem: k => { delete d[k]; } }; }
let cas = new Date('2026-12-30T12:00:00');
const clovek = (o = {}) => TaliraOdporucania.vytvor({ ulozisko: sklad(), teraz: () => cas, ...o });
const najdi = (f, n = 1) => ZLAVY.filter(f).slice(0, n);
const urob = (odp, typ, zlavy) => { zlavy.forEach(z => odp.zaznamenaj(typ, z)); odp.obnov(); return odp; };
const prve = (odp, n = 50) => odp.zorad(ZLAVY, N).slice(0, n);
const tenisky = z => z._pod === 'tenisky' && z.znacka === 'Nike';
const sportovec = () => { const o = clovek(); urob(o, 'preklik', najdi(tenisky, 3)); urob(o, 'wishlist', najdi(z => tenisky(z) && z.id > 100, 3)); return urob(o, 'detail', najdi(z => z._pod === 'tepláky', 4)); };

test('novy clovek ma presne dnesne poradie', () => {
  const odp = clovek();
  assert.equal(ids(odp.zorad(ZLAVY, N)), ids(TaliraPoradie.zorad(ZLAVY, N)));
  assert.equal(odp.dovod(ZLAVY[0]), '');
  assert.equal(odp.zobraz().istota, 0);
});

test('jeden nahodny klik nic nezmeni, ani ked sa opakuje na tom istom produkte', () => {
  const odp = clovek(), z = najdi(z => z.znacka === 'Dior');
  for (let i = 0; i < 5; i++) for (const t of ['detail', 'wishlist', 'preklik']) urob(odp, t, z);
  assert.equal(ids(odp.zorad(ZLAVY, N)), ids(TaliraPoradie.zorad(ZLAVY, N)));
});

test('sportovec: zaciatok je cely jeho, potom jeho veci pomaly ubudaju', () => {
  const p = prve(sportovec()), v = prve(sportovec(), 120);
  const vDesiatkach = Array.from({ length: 12 }, (_, i) => v.slice(i * 10, i * 10 + 10).filter(z => z._kat === 'šport').length);
  assert.deepEqual(vDesiatkach, [10, 10, 9, 8, 8, 7, 6, 5, 4, 3, 2, 2]);
  assert.deepEqual([...v.slice(30, 50).map((z, i) => z._kat === 'šport' ? 0 : i + 1).filter(Boolean)], [5, 10, 15, 20], 'cudzie karty su rovnomerne');
  const dnes = TaliraPoradie.zorad(ZLAVY, N).slice(0, 50);
  assert.ok(podiel(p, z => z.znacka === 'Nike') > podiel(dnes, z => z.znacka === 'Nike'));
  assert.ok(podiel(p, z => z.znacka === 'Nike') <= 0.3, 'jedna znacka nezabera vsetko');
});

test('milovnicka parfemov: parfemy hore, dovod je zrozumitelny', () => {
  const odp = clovek();
  urob(odp, 'wishlist', najdi(z => z._pod === 'dámske', 5));
  urob(odp, 'preklik', najdi(z => z._pod === 'dámske' && z.znacka === 'Dior', 2));
  const p = prve(odp);
  assert.equal(podiel(p, z => z._kat === 'parfémy'), 0.9);
  assert.ok(podiel(p, z => z._pod === 'dámske') > podiel(p, z => z._pod === 'pánske'));
  assert.equal(odp.dovod(najdi(z => z._pod === 'dámske' && z.znacka === 'Dior')[0]), 'Lebo pozeráš Dior');
  assert.equal(odp.dovod(najdi(z => z._kat === 'technika')[0]), '');
});

test('viac zaujmov: obidva dostanu miesto podla sily', () => {
  const odp = clovek();
  urob(odp, 'preklik', najdi(z => z._kat === 'technika', 4));
  urob(odp, 'detail', najdi(z => z._kat === 'parfémy', 4));
  const p = prve(odp), t = podiel(p, z => z._kat === 'technika'), v = podiel(p, z => z._kat === 'parfémy');
  assert.ok(t > v && v >= 0.15, `technika ${t}, parfemy ${v}`);
});

test('slaby profil meni web len trochu', () => {
  const odp = urob(clovek(), 'detail', najdi(z => z._kat === 'technika', 3));
  const p = podiel(prve(odp), z => z._kat === 'technika');
  assert.ok(p >= 0.2 && p <= 0.4, String(p));
});

test('vyslovny vyber ma prednost pred naucenym a plati hned', () => {
  const odp = sportovec();
  odp.nastavVybrane({ kategorie: ['parfémy'], znacky: [] });
  const p = prve(odp);
  assert.ok(podiel(p, z => z._kat === 'parfémy') >= podiel(p, z => z._kat === 'šport'));
  const znacka = clovek();
  znacka.nastavVybrane({ znacky: ['Hugo Boss'] });
  assert.ok(podiel(prve(znacka, 10), z => z.znacka === 'Hugo Boss') === 1);
  assert.equal(znacka.dovod(najdi(z => z.znacka === 'Hugo Boss')[0]), 'Hugo Boss máš medzi obľúbenými');
});

test('zaujem casom slabne a po 90 dnoch zmizne', () => {
  const odp = sportovec(), sila = () => odp.zobraz().kategorie[0]?.body ?? 0;
  const teraz = sila();
  cas = new Date('2027-01-20T12:00:00');
  assert.ok(Math.abs(sila() / teraz - 0.5) < 0.02);
  cas = new Date('2027-04-15T12:00:00');
  assert.equal(odp.zobraz().signalov, 0);
  cas = new Date('2026-12-30T12:00:00');
});

test('silnejsi signal ma viac bodov', () => {
  const s = TaliraOdporucania.VAHY.signal;
  assert.ok(s.preklik > s.wishlist && s.wishlist > s.detail && s.detail > s.hladanie && s.hladanie > s.filter);
});

test('toto ma nezaujima: produkt zmizne, znacka po dvoch klesne na koniec, da sa vratit', () => {
  const odp = clovek(), [a, b] = najdi(z => z.znacka === 'Icepeak', 2);
  odp.nezaujimaMa(a); odp.obnov();
  let r = odp.zorad(ZLAVY, N);
  assert.equal(r.length, ZLAVY.length - 1);
  assert.ok(!r.includes(a));
  assert.ok(r.slice(0, 300).some(z => z.znacka === 'Icepeak'), 'jedno odmietnutie znacku netresta');
  odp.nezaujimaMa(b); odp.obnov();
  r = odp.zorad(ZLAVY, N);
  assert.ok(r.slice(0, 600).every(z => z.znacka !== 'Icepeak'));
  odp.vratSpat(a); odp.vratSpat(b); odp.obnov();
  assert.equal(ids(odp.zorad(ZLAVY, N)), ids(TaliraPoradie.zorad(ZLAVY, N)));
});

test('nic sa nestrati ani nezdvoji, vstup sa nezmeni, bez obrazka nakoniec', () => {
  const v = [{ ...najdi(tenisky)[0], id: 99999, obrazok_url: '' }, ...ZLAVY], kopia = ids(v);
  const r = sportovec().zorad(v, N);
  assert.equal(new Set(r.map(z => z.id)).size, v.length);
  assert.equal(r.length, v.length);
  assert.equal(ids(v), kopia);
  assert.ok(r.findIndex(z => z.id === 99999) >= v.length - 1);
  assert.equal(sportovec().zorad([], N).length, 0);
});

test('len jedna kategoria (zapnuty filter): vsetko ostane a znacka je vyssie', () => {
  const sport = ZLAVY.filter(z => z._kat === 'šport'), r = sportovec().zorad(sport, N);
  assert.equal(r.length, sport.length);
  assert.ok(podiel(r.slice(0, 20), z => z.znacka === 'Nike') >= 0.2);
});

test('citlive veci: nic sa neulozi, ani cez hladanie a filter', () => {
  const s = sklad(), odp = clovek({ ulozisko: s });
  const zdravie = najdi(z => z._kat === 'zdravie', 5), deti = najdi(z => z._kat === 'deti', 5);
  [...zdravie, ...deti].forEach(z => ['preklik', 'wishlist', 'detail'].forEach(t => assert.equal(odp.zaznamenaj(t, z), false)));
  assert.equal(odp.zaznamenaj('detail', { ...ZLAVY[0], produkt: 'Nike - Tehotenské legíny' }), false);
  assert.equal(odp.zaznamenaj('detail', { ...ZLAVY[0], pohlavie: 'deti' }), false);
  assert.equal(odp.zaznamenaj('hladanie', { text: 'tehotenský test', vysledky: ZLAVY.slice(0, 3) }), false);
  assert.equal(odp.zaznamenaj('hladanie', { text: 'vitamín', vysledky: zdravie }), false);
  assert.equal(odp.zaznamenaj('filter', { kat: 'zdravie' }), false);
  assert.equal(odp.zaznamenaj('filter', { znacka: 'Pampers' }), false, 'bez vysledkov nevieme, ci nejde o citlivu vec');
  assert.equal(JSON.stringify(s.d), '{}');
});

test('lekaren sa ako e-shop nezapamata a hladany text sa neuklada', () => {
  const s = sklad(), odp = clovek({ ulozisko: s });
  odp.zaznamenaj('detail', { ...najdi(z => z._kat === 'pleť')[0], eshop: 'Pilulka' });
  assert.equal(odp.zaznamenaj('hladanie', { text: 'nike pegasus 41', vysledky: najdi(tenisky, 5) }), true);
  const ulozene = JSON.stringify(s.d);
  assert.ok(!/pilulka|pegasus/i.test(ulozene), ulozene);
  assert.ok(/Nike/.test(ulozene));
});

test('hladanie a filter pomozu, to iste za den sa pocita raz', () => {
  const odp = clovek();
  for (let i = 0; i < 9; i++) odp.zaznamenaj('hladanie', { text: 'sony', vysledky: najdi(z => z.znacka === 'Sony', 5) });
  assert.equal(odp.zobraz().signalov, 1);
  assert.equal(odp.zobraz().kategorie.length, 0);
  odp.zaznamenaj('filter', { kat: 'technika' });
  odp.zaznamenaj('detail', najdi(z => z._kat === 'technika')[0]);
  assert.equal(odp.zobraz().kategorie[0].nazov, 'technika');
});

test('cenova hladina a pre koho su produkty az pri dost udajoch', () => {
  const odp = clovek(), z = najdi(z => z._kat === 'šport' && z.pohlavie === 'ženy' && z.nova_cena > 50 && z.nova_cena < 90, 4);
  urob(odp, 'detail', z.slice(0, 2));
  assert.equal(odp.zobraz().ceny.length, 0);
  assert.equal(odp.zobraz().preKoho, '');
  urob(odp, 'detail', z);
  assert.ok(odp.zobraz().ceny[0].cena >= 50 && odp.zobraz().ceny[0].cena <= 90);
  assert.equal(odp.zobraz().preKoho, 'ženy');
});

test('poradie sa pocas prezerania nemeni, az po obnov()', () => {
  const odp = clovek(), pred = ids(odp.zorad(ZLAVY, N));
  najdi(z => z._kat === 'technika', 6).forEach(z => odp.zaznamenaj('preklik', z));
  assert.equal(ids(odp.zorad(ZLAVY, N)), pred);
  odp.obnov();
  assert.notEqual(ids(odp.zorad(ZLAVY, N)), pred);
});

test('vymazanie, vypnutie, zabudnutie jednej temy, odobratie z wishlistu', () => {
  const s = sklad(), odp = clovek({ ulozisko: s }), z = najdi(tenisky, 4);
  urob(odp, 'wishlist', z);
  odp.zabudni('znacka', 'nike');
  assert.equal(odp.zobraz().znacky.length, 0);
  assert.equal(odp.zobraz().kategorie.length, 1);
  z.forEach(x => odp.odober('wishlist', x));
  assert.equal(odp.zobraz().signalov, 0);
  urob(odp, 'preklik', z);
  odp.nastavUcenie(false);
  assert.equal(odp.zaznamenaj('preklik', z[0]), false);
  assert.equal(odp.zobraz().signalov, 0);
  odp.nastavUcenie(true);
  assert.equal(odp.zaznamenaj('preklik', z[0]), true);
  odp.vymaz();
  assert.equal(JSON.stringify(s.d), '{}');
  odp.zaznamenaj('preklik', z[0]);
  assert.equal(JSON.stringify(s.d), '{}', 'po vymazani sa bez noveho suhlasu nic neulozi');
});

test('vymazanie v inej karte plati aj tu', () => {
  const s = sklad(), z = najdi(tenisky, 3);
  urob(clovek({ ulozisko: s, kto: 'a' }), 'preklik', z.slice(0, 2));
  const tu = clovek({ ulozisko: s, kto: 'a' });
  clovek({ ulozisko: s, kto: 'a' }).vymaz();
  tu.zaznamenaj('preklik', z[2]);
  assert.equal(JSON.stringify(s.d), '{}');
});

test('suhlas: pyta sa raz, odmietnutie uklada iba datum a po 90 dnoch prestane platit', () => {
  const s = okno.localStorage, T = TaliraOdporucania;
  assert.equal(T.smiemSaPytat('u1'), true);
  urob(T.preUcet('u1'), 'preklik', najdi(tenisky, 3));
  assert.equal(JSON.stringify(s.d), '{}', 'pred suhlasom nic');
  T.nepytat();
  assert.deepEqual(Object.keys(s.d), ['talira_zaujmy_nepytat']);
  assert.match(s.d.talira_zaujmy_nepytat, /^\d{4}-\d\d-\d\d$/);
  assert.equal(T.smiemSaPytat('u1'), false);
  s.d.talira_zaujmy_nepytat = '2020-01-01';
  assert.equal(T.smiemSaPytat('u1'), true);
  assert.equal(JSON.stringify(s.d), '{}');
  const odp = T.preUcet('u1');
  T.nepytat();
  odp.zapamataj(s);
  assert.equal('talira_zaujmy_nepytat' in s.d, false, 'suhlas rusi odmietnutie');
  assert.equal(T.suhlasil('u1'), true);
  assert.equal(T.suhlasil('u2'), false);
  assert.equal(T.smiemSaPytat('u1'), false);
  T.preUcet('u1').vymaz();
  assert.equal(JSON.stringify(s.d), '{}');
});

test('skrytie zlavy nepreusporiada ostatne, spat vrati povodne poradie', () => {
  const odp = sportovec(), foto = odp.obnov(), pred = odp.zorad(ZLAVY, N);
  odp.nezaujimaMa(pred[3]);
  assert.equal(ids(odp.zorad(ZLAVY, N)), ids(pred.filter(z => z !== pred[3])));
  odp.vratSpat(pred[3]);
  urob(odp, 'preklik', najdi(z => z._kat === 'technika', 8));
  assert.notEqual(ids(odp.zorad(ZLAVY, N)), ids(pred));
  odp.obnov(foto);
  assert.equal(ids(odp.zorad(ZLAVY, N)), ids(pred));
});

test('stare zaznamy sa zmazu aj z prehliadaca', () => {
  const s = sklad();
  urob(clovek({ ulozisko: s }), 'preklik', najdi(tenisky, 3));
  cas = new Date('2027-04-15T12:00:00');
  clovek({ ulozisko: s });
  assert.equal(JSON.parse(s.d.talira_zaujmy).s.length, 0);
  cas = new Date('2026-12-30T12:00:00');
});

test('profil prezije znovunacitanie a kazdy ucet ma svoj', () => {
  const s = sklad();
  urob(clovek({ ulozisko: s, kto: 'a' }), 'preklik', najdi(tenisky, 3));
  assert.equal(clovek({ ulozisko: s, kto: 'a' }).zobraz().signalov, 3);
  assert.equal(clovek({ ulozisko: s, kto: 'b' }).zobraz().signalov, 0);
});

test('bez suhlasu nic neulozi, po suhlase prenesie, co sa naucil', () => {
  const s = sklad(), z = najdi(tenisky, 4);
  urob(clovek({ ulozisko: s, kto: 'a' }), 'preklik', z.slice(0, 2));
  const odp = urob(clovek({ ulozisko: null, kto: 'a' }), 'preklik', z.slice(1, 4));
  assert.equal(odp.zobraz().signalov, 3);
  assert.equal(JSON.parse(s.d.talira_zaujmy_a).s.length, 2);
  odp.zapamataj(s);
  assert.equal(clovek({ ulozisko: s, kto: 'a' }).zobraz().signalov, 4, 'spolocny produkt len raz');
});

test('poskodene alebo zakazane ulozisko web nezhodi', () => {
  const zle = clovek({ ulozisko: sklad({ talira_zaujmy: '{rozbite' }) });
  assert.equal(zle.zorad(ZLAVY, N).length, ZLAVY.length);
  assert.equal(clovek({ ulozisko: sklad({ talira_zaujmy: '{"v":1,"s":[null,{"t":"xx"}],"x":{}}' }) }).zobraz().signalov, 0);
  const chyba = () => { throw new Error('zakazane'); };
  const zakazane = clovek({ ulozisko: { getItem: chyba, setItem: chyba, removeItem: chyba } });
  urob(zakazane, 'preklik', najdi(tenisky, 3));
  assert.equal(zakazane.zobraz().signalov, 3, 'funguje aspon do zatvorenia stranky');
});

test('5 000 zliav: rychlost', () => {
  const velke = ponuka(5000), odp = sportovec();
  for (let i = 0; i < 180; i++) odp.zaznamenaj('detail', velke[i * 20]);   // takmer plna pamat
  const meraj = f => { const c = []; for (let i = 0; i < 7; i++) { odp.obnov(); const t = performance.now(); f(); c.push(performance.now() - t); } return Math.min(...c); };   // najlepší čas: zaťažený počítač ho skreslí najmenej
  const dnes = meraj(() => TaliraPoradie.zorad(velke, N)), nove = meraj(() => odp.zorad(velke, N));
  console.log(`5 000 zliav: dnesne poradie ${dnes.toFixed(0)} ms, s odporucaniami ${nove.toFixed(0)} ms`);
  assert.ok(nove < dnes * 3 + 30, `${nove} ms oproti ${dnes} ms`);   // pevná hranica by na pomalom počítači padala náhodne
});
