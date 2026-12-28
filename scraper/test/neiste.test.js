// Pravidlá z 28. 12. 2026: archivácia až po otvorení stránky, neistá kategória → 3 pokusy → otázka.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rozhodniZvysok } from '../src/rozhodni.js';
import { vyhodnotNevidenu, overNevidene, parseNotinoDetail } from '../src/recheck.js';
import { deaktivujNevidene } from '../src/deaktivuj-nevidene.js';
import { zlavaZHtmlNotino } from '../src/adapters/notino.js';
import { STITOK_NEISTE, STITOK_OTAZKA } from '../src/neiste.js';
import { nastavPriklady, poznamkyPreAi } from '../src/kategorizuj-staging.js';

const stranka = (cena, zlava) => `<script type="application/ld+json">{"@type":"Product","offers":[{"price":4.2,"availability":"InStock"}]}</script>
  <div data-testid="originalPriceDiscountWrapper"><span data-testid="originalPriceWrapper">6,80 €</span><span>${zlava}</span></div>
  <span data-testid="pd-price">${cena} €</span>`;

test('Notino: platí cena, ktorú vidí zákazník, nie cena inej veľkosti', () => {
  const v = parseNotinoDetail(stranka('3,50', 'Ušetríte 48%'), '/x/y/');
  assert.equal(v.cena, 3.5);
  assert.deepEqual(v.zlavaStranky, { pct: 48, povodna: 6.8 });
});
test('Notino: „výhodnejšie“ oproti odporúčanej cene nie je zľava', () => {
  assert.equal(zlavaZHtmlNotino(stranka('3,50', 'O 52% výhodnejšie')).pct, null);
});

test('nevidená zľava: ostáva len pri dôkaze na stránke', () => {
  const z = { nova_cena: 4.2, povodna_cena: 6.8 };
  assert.deepEqual(vyhodnotNevidenu(z, { dostupne: true, cena: 3.5, zlavaStranky: { pct: 48, povodna: 6.8 } }),
    { akcia: 'nechaj', patch: { nova_cena: 3.5, zlavnene_percento: 48, povodna_cena: 6.8 } });
  assert.equal(vyhodnotNevidenu(z, { dostupne: true, cena: 6, zlavaStranky: { pct: 14, povodna: 6.8 } }).akcia, 'archivuj');
  assert.equal(vyhodnotNevidenu(z, { dostupne: false, cena: null }).akcia, 'archivuj');
  assert.equal(vyhodnotNevidenu(z, { dostupne: null, cena: null }).akcia, 'neoverene');
  assert.equal(vyhodnotNevidenu({ ...z, kupon_kod: 'X' }, { dostupne: true, cena: 6 }).akcia, 'archivuj');
  assert.equal(vyhodnotNevidenu({ nova_cena: 5, povodna_cena: 10 }, { dostupne: true, cena: 5 }).akcia, 'nechaj');
});

test('nevidená zľava s odtieňmi: otvorí sa zobrazený odtieň a opraví sa aj jeho cena', async () => {
  const z = { id: 1, odkaz_url: 'm', nova_cena: 5, povodna_cena: 10, varianty: [{ url: 'a', nova: 7, stara: 10 }, { url: 'b', nova: 5, stara: 10 }] };
  let otvorene;
  const v = await overNevidene('X', [z], { kontrolor: async zl => { otvorene = zl[0].odkaz_url; return new Map([[1, { dostupne: true, cena: 4 }]]); } });
  assert.equal(otvorene, 'b');
  assert.deepEqual(v.get(1).patch.varianty.map(x => x.nova), [7, 4]);
});

test('deaktivujNevidene archivuje len to, čo stránka nepotvrdila', async () => {
  const rows = [1, 2, 3, 4].map(id => ({ id, odkaz_url: 'u' + id }));
  const zapisy = [];
  const upd = p => ({ eq: async (_, id) => { zapisy.push([id, p]); return {}; }, in: async (_, ids) => { zapisy.push([ids, p]); return {}; } });
  const q = { eq: () => q, order: () => q, range: async () => ({ data: rows }) };
  const supabase = { from: () => ({ select: () => q, update: upd }) };
  const v = await deaktivujNevidene(supabase, 'X', new Set(['u1']), {
    over: async () => new Map([[2, { akcia: 'nechaj', patch: { nova_cena: 3 } }], [3, { akcia: 'archivuj' }], [4, { akcia: 'neoverene' }]]),
  });
  assert.deepEqual([v.deaktivovanych, v.ponechanych, v.neoverenych], [1, 1, 1]);
  assert.deepEqual(zapisy, [[2, { nova_cena: 3 }], [[3], { je_aktivna: false, archiv_dovod: 'nevidene' }]]);
});

function falosnaDb(produkt, nastavenia) {
  const zapisy = [];
  const select = data => { const q = { in: () => q, eq: () => q, like: () => q, order: () => q, limit: async () => ({ data: [] }), range: async () => ({ data }), then: ok => ok({ data: [], error: null }) }; return q; };
  return { zapisy, from: t => ({
    select: () => select(t === 'scraper_produkty' ? [produkt] : t === 'nastavenia' ? nastavenia : []),
    update: p => ({ eq: async () => { zapisy.push([t, p]); return {}; } }),
    insert: async p => { zapisy.push([t, p]); return {}; },
    upsert: async p => { zapisy.push([t, JSON.parse(p[0].hodnota)]); return {}; },
    delete: () => ({ eq: async () => { zapisy.push([t, 'delete']); return {}; } }),
  }) };
}
const r = { id: 7, produkt: 'A - niečo', eshop: 'X', status: 'new', odkaz_url: 'https://x.sk/7', nova_cena: 5, povodna_cena: 10, zlavnene_percento: 50, kategoria: 'Pleť', podkategoria: null };
const spusti = async (db, ai) => {
  const stare = process.env.AUTO_PUBLISH; process.env.AUTO_PUBLISH = '1';
  try { return await rozhodniZvysok({ supabase: db, ai, log: () => {} }); }
  finally { if (stare === undefined) delete process.env.AUTO_PUBLISH; else process.env.AUTO_PUBLISH = stare; }
};

test('neistý produkt sa nezverejní; po treťom behu dostane otázku', async () => {
  let kolo = 0;
  const ai = async d => { kolo++; return d.map((_, i) => ({ i, predavat: true, kategoria: 'pleť', podkategoria: kolo % 2 ? 'pleťové masky' : 'séra a oleje' })); };
  const prvy = falosnaDb(r, []);
  assert.equal((await spusti(prvy, ai)).zverejnene, 0);
  assert.deepEqual(prvy.zapisy, [['nastavenia', { n: 1, otazka: false, povodne: 'Pleť|' }], ['scraper_produkty', { stitky: [STITOK_NEISTE] }]]);
  const treti = falosnaDb(r, [{ kluc: 'neiste:7', hodnota: '{"n":2,"otazka":false}' }]);
  await spusti(treti, ai);
  assert.deepEqual(treti.zapisy[1], ['scraper_produkty', { status: 'new', stitky: [STITOK_OTAZKA] }]);
});

test('produkt s otázkou čaká bez AI; po odpovedi sa zverejní bez štítkov', async () => {
  const ai = async () => { throw new Error('AI sa nemá volať'); };
  const otazka = [{ kluc: 'neiste:7', hodnota: '{"n":3,"otazka":true,"povodne":"Pleť|"}' }];
  assert.equal((await spusti(falosnaDb(r, otazka), ai)).ostava, 1);
  const db = falosnaDb({ ...r, podkategoria: 'Pleťové masky' }, otazka);
  assert.equal((await spusti(db, ai)).zverejnene, 1);
  const stav = db.zapisy.find(z => z[0] === 'scraper_produkty')[1];
  assert.equal(stav.status, 'published');
  assert.deepEqual(stav.stitky, []);
  assert.equal(stav.potrebuje_kategoriu, false);
});

test('odpovede majiteľky idú do pokynov pre AI', () => {
  nastavPriklady([{ produkt: 'A - niečo', kategoria: 'Pleť', podkategoria: 'Pleťové masky' }]);
  assert.match(poznamkyPreAi().join('\n'), /„A - niečo“ → Pleť › Pleťové masky/);
  nastavPriklady([]);
});
