import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { jeVylucenaZnacka, normZnacka, nacitajVyluceneZnacky, nacitajVsetkyVyluceneZnacky } from '../src/znacky-blocklist.js';

describe('znacky-blocklist', () => {
  it('normalizuje diakritiku a veľkosť písmen', () => {
    assert.equal(normZnacka('  Lancôme  '), 'lancome');
    assert.equal(normZnacka('Teta  Drogéria'), 'teta drogeria');
  });

  it('prázdny blocklist nevylúči nič', () => {
    assert.equal(jeVylucenaZnacka({ znacka: 'Nike', produkt: 'Nike Air' }, []), false);
  });

  it('porovná pole znacka, ak ho produkt má', () => {
    assert.equal(jeVylucenaZnacka({ znacka: 'NIKE', produkt: 'Tenisky' }, ['nike']), true);
    assert.equal(jeVylucenaZnacka({ znacka: 'Adidas', produkt: 'Nike look' }, ['nike']), false);
  });

  it('bez poľa znacka hľadá celé slovo v názve', () => {
    assert.equal(jeVylucenaZnacka({ produkt: 'Dove sprchový gél' }, ['dove']), true);
    assert.equal(jeVylucenaZnacka({ produkt: 'Dovezené mydlo' }, ['dove']), false);
    assert.equal(jeVylucenaZnacka({ produkt: 'Lancôme - Idôle EDP' }, ['lancome']), true);
    assert.equal(jeVylucenaZnacka({ produkt: 'Dolce & Gabbana Light Blue' }, ['dolce & gabbana']), true);
  });

  it('načíta blocklist pre e-shop z DB', async () => {
    const volania = [];
    const sb = {
      from: t => ({
        select: () => ({
          eq: async (k, v) => { volania.push([t, k, v]); return { data: [{ znacka: 'Lattafa' }, { znacka: 'lattafa ' }], error: null }; },
        }),
      }),
    };
    const z = await nacitajVyluceneZnacky('Notino', { supabase: sb, log: () => {} });
    assert.deepEqual(z, ['lattafa']);
    assert.deepEqual(volania, [['eshop_vylucene_znacky', 'eshop', 'Notino']]);
  });

  it('pri chybe DB vráti prázdny zoznam', async () => {
    const sb = { from: () => ({ select: () => ({ eq: async () => ({ data: null, error: { message: 'x' } }) }) }) };
    assert.deepEqual(await nacitajVyluceneZnacky('Alza', { supabase: sb, log: () => {} }), []);
  });

  it('nacitajVsetky zoskupí podľa e-shopu', async () => {
    const sb = { from: () => ({ select: async () => ({ data: [
      { eshop: 'Alza', znacka: 'Xiaomi' }, { eshop: 'Notino', znacka: 'Lattafa' }, { eshop: 'Alza', znacka: 'Tesla' },
    ], error: null }) }) };
    const m = await nacitajVsetkyVyluceneZnacky({ supabase: sb, log: () => {} });
    assert.deepEqual(m.get('Alza'), ['xiaomi', 'tesla']);
    assert.deepEqual(m.get('Notino'), ['lattafa']);
  });
});
