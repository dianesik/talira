// web/admin.html: funkcie vytiahnuté priamo zo stránky, databáza je napodobená (nič sa neposiela von).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../web/admin.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function funkcia(nazov) {
  const m = new RegExp('^  (?:async )?function ' + nazov + '\\((?:.*\\}(?: *//.*)?$|.*\\n[\\s\\S]*?^  \\})', 'm').exec(html);
  assert.ok(m, 'v admin.html chýba funkcia ' + nazov);
  return m[0];
}

// Napodobený dotaz Supabase: zapisuje si kroky, výsledok určí `odpoved(tabulka, kroky)`
function databaza(odpoved = () => ({ data: [], error: null })) {
  const dotazy = [];
  const from = tabulka => {
    const kroky = [];
    dotazy.push({ tabulka, kroky });
    const q = new Proxy({}, { get: (_, meno) => meno === 'then'
      ? (ok, zle) => Promise.resolve(odpoved(tabulka, kroky)).then(ok, zle)
      : (...a) => { kroky.push([meno, ...a]); return q; } });
    return q;
  };
  return { from, dotazy };
}
const krok = (d, meno) => d.kroky.filter(k => k[0] === meno).map(k => k.slice(1));

function prostredie(nazvy, extra = {}) {
  const prvky = {};
  const hlasky = [];
  const novyPrvok = () => ({ value: '', style: {}, dataset: {}, textContent: '', innerHTML: '', checked: false, classList: { toggle() {}, add() {}, remove() {} } });
  const ctx = {
    document: { getElementById: id => (prvky[id] ||= novyPrvok()), querySelectorAll: () => [], querySelector: () => null },
    zobrazToast: (t, typ) => hlasky.push([typ, t]), confirm: () => true, console, ...extra,
  };
  vm.createContext(ctx);
  vm.runInContext(nazvy.map(funkcia).join('\n'), ctx);
  return { ctx, prvky, hlasky };
}
// polia z vm majú iný prototyp, preto porovnávame cez JSON
const rovne = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

test('admin: skripty na stránke sa dajú preložiť', () => {
  const skripty = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.ok(skripty.length > 0);
  skripty.forEach(s => new vm.Script(s));
});

test('admin: kód kupónu z databázy sa v grafe cien nevykoná ako HTML', () => {
  const { ctx } = prostredie(['_escHtml', '_grafCienHtml']);
  const zle = '</title><img src=x onerror=alert(1)>';
  const von = ctx._grafCienHtml([{ cena: 5, povodna_cena: 10, kupon_kod: zle, zdroj: 'web', zaznamene_at: '2026-12-01T00:00:00Z' }]);
  assert.ok(!von.includes('<img'));
  assert.ok(von.includes('&lt;img'));
});

test('admin: escAttr nepustí značky ani úvodzovky', () => {
  const { ctx } = prostredie(['_escHtml', 'escAttr']);
  assert.equal(ctx.escAttr('"><b>\''), '&quot;&gt;&lt;b&gt;&#39;');
});

test('admin: hľadanie s čiarkou, zátvorkou, úvodzovkou a lomkou je jeden text', () => {
  const { ctx } = prostredie(['_orHladaj']);
  assert.equal(ctx._orHladaj('Dove, (50 ml)'), 'produkt.ilike."%Dove, (50 ml)%",eshop.ilike."%Dove, (50 ml)%"');
  assert.equal(ctx._orHladaj('a"b\\c'), 'produkt.ilike."%a\\"b\\\\c%",eshop.ilike."%a\\"b\\\\c%"');
  assert.ok(!/ilike\.%' ?\+/.test(html), 'hľadanie bez úvodzoviek');
});

test('admin: CSV nespustí vzorec, čísla necháva', () => {
  const { ctx } = prostredie(['_csvBunka']);
  assert.equal(ctx._csvBunka('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(ctx._csvBunka('@SUM(A1)'), '"\'@SUM(A1)"');
  assert.equal(ctx._csvBunka(-5.5), '"-5.5"');
  assert.equal(ctx._csvBunka(null), '""');
});

test('admin: tlačidlo + neprepíše naposledy upravovaný záznam', () => {
  const nic = () => {};
  const { ctx, prvky } = prostredie(['pridatProdukt', 'novyProdukt', 'pridatAkciu', 'novaAkcia'], {
    _nacitajEshopyDoSelect: nic, _naplnKategorieSelect: nic, _nacitajPodkategorieSelect: nic, _nacitajAkcieDoSelect: nic, otvorDrawer: nic });
  ctx.document.getElementById('prd-d-id').value = '123';
  ctx.document.getElementById('ak-d-id').value = '45';
  ctx.pridatProdukt(); ctx.pridatAkciu();
  assert.equal(prvky['prd-d-id'].value, '');
  assert.equal(prvky['ak-d-id'].value, '');
});

const FILTRE = ['_orHladaj', '_skFiltre', '_skPouziFiltre', '_vsetkyStrany'];
test('admin: „Označiť všetky“ rešpektuje minimálnu zľavu aj štítok', async () => {
  const db = databaza((t, kroky) => {
    const [od] = kroky.find(k => k[0] === 'range').slice(1);
    return { data: od === 0 ? Array.from({ length: 1000 }, (_, i) => ({ id: 'a' + i })) : od === 1000 ? [{ id: 'z' }] : [], error: null };
  });
  const { ctx } = prostredie([...FILTRE, 'vybratVsetkySkener'], {
    _supabase: db, _skenerChipFilter: 'new', _vybrateSkener: new Set(), _skenerDatumFilter: q => q,
    _skStitokFilter: q => q.contains('stitky', ['x']), _aktualizujBulkBtny() {}, _aktualizujCSVBtn() {} });
  ctx.document.getElementById('sk-filter-minzlava').value = '60';
  await ctx.vybratVsetkySkener();
  assert.equal(ctx._vybrateSkener.size, 1001);
  db.dotazy.forEach(d => {
    rovne(krok(d, 'gte'), [['zlavnene_percento', 60]]);
    rovne(krok(d, 'eq'), [['status', 'new']]);
    assert.equal(krok(d, 'contains').length, 1);
    assert.equal(krok(d, 'order').length, 1);
  });
});

test('admin: hromadná zmena ide po dávkach, pri chybe ostane označený zvyšok', async () => {
  let volani = 0;
  const velkosti = [];
  const { ctx, hlasky } = prostredie(['_chunkArr', 'hromadnyStavVybrate'], {
    _vybrate: new Set(Array.from({ length: 450 }, (_, i) => i)), _vsetkyProdukty: [{ id: 0, je_aktivna: true }, { id: 449, je_aktivna: true }],
    _aktualizujBulkBar() {}, filtrovatProdukty() {},
    _updZlavy: async (_, filter) => {
      filter({ in: (_s, ids) => velkosti.push(ids.length) });
      return { error: ++volani === 3 ? { message: 'výpadok' } : null };
    } });
  await ctx.hromadnyStavVybrate(false);
  assert.deepEqual(velkosti, [200, 200, 50]);
  assert.equal(ctx._vybrate.size, 50);
  assert.equal(ctx._vsetkyProdukty[0].je_aktivna, false);
  assert.equal(ctx._vsetkyProdukty[1].je_aktivna, true);
  assert.equal(hlasky[0][0], 'danger');
});

test('admin: nový riadok v archíve má dôvod „ručne“, návrat na web dôvod zmaže', async () => {
  const db = databaza((t, kroky) => ({ data: kroky[0][0] === 'select' ? [{ id: 7, odkaz_url: 'stary' }] : null, error: null }));
  const { ctx } = prostredie(['_chunkArr', '_updZlavy', '_zapisDoZliav'], {
    _supabase: db, _bezArchivDovodu: false, _zlavaRowZoSkenera: sp => ({ ...sp }), _prepojPodlaKodu: async () => {} });
  assert.equal((await ctx._zapisDoZliav([{ odkaz_url: 'novy' }], false)).error, null);
  const vlozene = db.dotazy.flatMap(d => krok(d, 'insert'))[0][0][0];
  assert.equal(vlozene.je_aktivna, false);
  assert.equal(vlozene.archiv_dovod, 'rucne');
  db.dotazy.length = 0;
  await ctx._zapisDoZliav([{ odkaz_url: 'stary' }]);
  const patch = db.dotazy.flatMap(d => krok(d, 'update'))[0][0];
  assert.equal(patch.je_aktivna, true);
  assert.equal(patch.archiv_dovod, null);
});

test('admin: pri výpadku sa stav zliav neuloží a presun do archívu nehlási úspech', async () => {
  const db = databaza(t => (t === 'zlavy' ? { data: null, error: { message: 'výpadok' } } : { data: [], error: null }));
  const { ctx } = prostredie(['_vsetkyStrany', '_chunkArr', '_zlavyStavNeplatny', '_nacitajZlavyStav', '_nacitajZlavyStavImpl', '_deaktivujZliavy'], {
    _supabase: db, _zlavyStav: null, _zlavyStavP: null });
  assert.equal((await ctx._deaktivujZliavy([{ odkaz_url: 'x' }])).error.message, 'výpadok');
  assert.equal(ctx._zlavyStav, null);
  assert.equal(ctx._zlavyStavP, null);
});

test('admin: hromadné zamietnutie stiahne zverejnené z webu ešte pred zmenou stavu', async () => {
  const poradie = [];
  const db = databaza((t, kroky) => {
    if (kroky[0][0] === 'update') poradie.push('stav');
    return { data: kroky[0][0] === 'select' ? [{ id: 'a', odkaz_url: 'u' }] : null, error: null };
  });
  const { ctx } = prostredie(['_chunkArr', 'zamietnuVybrateSkener'], {
    _supabase: db, _vybrateSkener: new Set(['a', 'b']), _skenerBulkKoniec() {},
    _deaktivujZliavy: async p => { poradie.push('web:' + p.length); return { error: null }; } });
  await ctx.zamietnuVybrateSkener();
  assert.deepEqual(poradie, ['web:1', 'stav']);
});

test('admin: odhlásenie alebo iný účet v inej karte stránku obnoví, obnova tokenu nie', () => {
  let obnovy = 0;
  const { ctx } = prostredie(['_strazRelaciu'], { _adminId: 'ja', location: { reload: () => obnovy++ } });
  ctx._strazRelaciu('TOKEN_REFRESHED', { user: { id: 'ja' } }); assert.equal(obnovy, 0);
  ctx._strazRelaciu('SIGNED_IN', { user: { id: 'niekto' } }); assert.equal(obnovy, 1);
  ctx._adminId = 'ja';
  ctx._strazRelaciu('SIGNED_OUT', null); assert.equal(obnovy, 2);
});
