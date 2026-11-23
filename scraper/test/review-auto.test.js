import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

// Importujeme internú logiku cez dynamický import — CLI sa nespustí (import.meta.url ochrana)
// Testujeme cez reviewAuto() s mockom supabase.

import { reviewAuto } from '../src/review-auto.js';

// ── Pomocná mock Supabase továrňa ────────────────────────────────────────────

function supabaseMock(riadky) {
  const ulozene = [];
  const chain = (moreOps = {}) => ({
    select: () => chain(moreOps),
    eq:     () => chain(moreOps),
    in:     () => chain(moreOps),
    order:  () => chain(moreOps),
    range:  async () => ({ data: riadky, error: null }),
    update: (patch) => ({
      eq: async (_, id) => {
        ulozene.push({ id, ...patch });
        return { error: null };
      },
    }),
    ...moreOps,
  });

  return {
    from: () => chain(),
    _ulozene: ulozene,
  };
}

// ── Testy ────────────────────────────────────────────────────────────────────

describe('review-auto', () => {

  it('schváli parfum s povolenou značkou a detegovaným pohlavím', async () => {
    const riadky = [{
      id: 1, eshop: 'Notino',
      produkt: 'Chanel - Chance Eau de Parfum',
      kategoria: 'Parfémy', podkategoria: null, typ_parfumu: null,
      odkaz_url: 'https://notino.sk/chanel/chance/', status: 'new', zlavnene_percento: 50,
    }];
    const sb = supabaseMock(riadky);
    const stats = await reviewAuto({ supabase: sb, dryRun: true, log: () => {} });
    assert.equal(stats.approved, 1);
    assert.equal(stats.rejected, 0);
    assert.equal(stats.skipped, 0);
  });

  it('zamietne parfum s vylúčenou značkou (blocklist e-shopu)', async () => {
    const riadky = [{
      id: 2, eshop: 'Notino',
      produkt: 'Lattafa - Eclaire Eau de Parfum pour femme',
      kategoria: 'Parfémy', podkategoria: null, typ_parfumu: null,
      odkaz_url: 'https://notino.sk/lattafa/eclaire/', status: 'new', zlavnene_percento: 60,
    }];
    const sb = supabaseMock(riadky);
    const vyluceneZnacky = new Map([['Notino', ['lattafa']]]);
    const stats = await reviewAuto({ supabase: sb, dryRun: true, log: () => {}, vyluceneZnacky });
    assert.equal(stats.rejected, 1);
    assert.equal(stats.approved, 0);
  });

  it('blocklist platí len pre svoj e-shop', async () => {
    const riadky = [{
      id: 21, eshop: 'Vivantis',
      produkt: 'Lattafa - Eclaire Eau de Parfum pour femme',
      kategoria: 'Parfémy', podkategoria: null, typ_parfumu: null,
      odkaz_url: 'https://vivantis.sk/lattafa/eclaire/', status: 'new', zlavnene_percento: 60,
    }];
    const sb = supabaseMock(riadky);
    const vyluceneZnacky = new Map([['Notino', ['lattafa']]]);
    const stats = await reviewAuto({ supabase: sb, dryRun: true, log: () => {}, vyluceneZnacky });
    assert.equal(stats.rejected, 0);
    assert.equal(stats.approved, 1);
  });

  it('preskočí parfum bez pohlavie (neznámy produkt)', async () => {
    const riadky = [{
      id: 3, eshop: 'Alza',
      produkt: 'Tom Ford - Oud Wood Eau de Parfum',
      kategoria: 'Parfémy', podkategoria: null, typ_parfumu: null,
      odkaz_url: 'https://alza.sk/tomford-oud', status: 'new', zlavnene_percento: 45,
    }];
    const sb = supabaseMock(riadky);
    const stats = await reviewAuto({ supabase: sb, dryRun: true, log: () => {} });
    // Tom Ford Oud Wood nemá single-gender kľúčové slovo → skip
    assert.equal(stats.skipped, 1);
    assert.equal(stats.approved, 0);
    assert.equal(stats.rejected, 0);
  });

  it('schváli parfum ktorý má podkategóriu (pohlavie) už nastavenú', async () => {
    const riadky = [{
      id: 4, eshop: 'Vivantis',
      produkt: 'Dior - Sauvage Eau de Toilette',
      kategoria: 'Parfémy', podkategoria: 'Pánske', typ_parfumu: null,
      odkaz_url: 'https://vivantis.sk/dior/sauvage', status: 'new', zlavnene_percento: 50,
    }];
    const sb = supabaseMock(riadky);
    const stats = await reviewAuto({ supabase: sb, dryRun: true, log: () => {} });
    assert.equal(stats.approved, 1);
  });

  it('zamietne produkt s vylúčeným slovom (audiokniha)', async () => {
    const riadky = [{
      id: 5, eshop: 'Alza',
      produkt: 'Audiokniha: Sto rokov samoty',
      kategoria: null, podkategoria: null, typ_parfumu: null,
      odkaz_url: 'https://alza.sk/audiokniha', status: 'new', zlavnene_percento: 60,
    }];
    const sb = supabaseMock(riadky);
    const stats = await reviewAuto({ supabase: sb, dryRun: true, log: () => {} });
    assert.equal(stats.rejected, 1);
  });

  it('preskočí produkt bez kategórie (ani parfum)', async () => {
    const riadky = [{
      id: 6, eshop: 'Alza',
      produkt: 'Nejaký produkt bez kategórie',
      kategoria: null, podkategoria: null, typ_parfumu: null,
      odkaz_url: 'https://alza.sk/unknown', status: 'new', zlavnene_percento: 50,
    }];
    const sb = supabaseMock(riadky);
    const stats = await reviewAuto({ supabase: sb, dryRun: true, log: () => {} });
    assert.equal(stats.skipped, 1);
  });

  it('deteguje EDP a Dámske pre Chanel Chance', async () => {
    const riadky = [{
      id: 7, eshop: 'Notino',
      produkt: 'Chanel - Chance Eau de Parfum pour femme',
      kategoria: 'Parfémy', podkategoria: null, typ_parfumu: null,
      odkaz_url: 'https://notino.sk/chanel/chance-edp', status: 'new', zlavnene_percento: 50,
    }];
    const sb = supabaseMock(riadky);
    const stats = await reviewAuto({ supabase: sb, dryRun: false, log: () => {} });
    assert.equal(stats.approved, 1);
    // Overíme patch
    const zapis = sb._ulozene.find(u => u.id === 7);
    assert.ok(zapis, 'Mal by byť zapis pre id=7');
    assert.equal(zapis.typ_parfumu, 'EDP');
    assert.equal(zapis.podkategoria, 'Dámske');
    assert.equal(zapis.status, 'approved');
  });

});
