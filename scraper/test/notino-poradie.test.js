// Striedanie značiek Notina a archivácia len toho, čo bolo na rade.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nacitajStav, zoradZnacky, oznacHotovu, mimoPoradia, adresaZnacky } from '../src/notino-poradie.js';
import { deaktivujNevidene } from '../src/deaktivuj-nevidene.js';
import { JOBY } from '../src/nocny-beh.js';

const W = 'https://www.notino.sk';

test('na rade sú najprv nové značky, potom najstaršie; stav sa uloží', () => {
  const dir = mkdtempSync(join(tmpdir(), 'notino-'));
  try {
    const subor = join(dir, 'logs', 's.json');
    assert.deepEqual(nacitajStav(subor), {});
    oznacHotovu('dior', ['/dior/a/'], { subor, teraz: new Date('2027-01-02T00:00:00Z') });
    oznacHotovu('mugler', ['/mugler/a/', '/thierry-mugler/b/p-1/'], { subor, teraz: new Date('2027-01-01T00:00:00Z') });
    const stav = nacitajStav(subor);
    assert.deepEqual(stav.mugler.adresy, ['mugler', 'thierry-mugler']);
    assert.deepEqual(zoradZnacky(['dior', 'mugler', 'prada', 'gucci'], stav), ['prada', 'gucci', 'mugler', 'dior']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('mimo poradia je len značka zo zoznamu, ktorá v tomto behu nebola', () => {
  const stav = { dior: { kedy: '2027-01-02T01:00:00.000Z', adresy: ['dior'] }, mugler: { kedy: '2027-01-01T01:00:00.000Z', adresy: ['mugler', 'thierry-mugler'] } };
  const mimo = mimoPoradia('2027-01-02T00:00:00.000Z', { stav, znacky: ['dior', 'mugler', 'prada'] });
  const z = c => ({ odkaz_url: W + c });
  assert.deepEqual(['/dior/a/', '/thierry-mugler/a/p-1/', '/prada/a/', '/nobea/a/'].map(c => mimo(z(c))), [false, true, true, false]);
  assert.equal(adresaZnacky(`${W}/paco-rabanne/x/`), 'paco-rabanne');
  assert.equal(typeof JOBY.notino.mimo('2027-01-02'), 'function');
});

test('deaktivujNevidene značky mimo poradia neposudzuje, ani pre poistku', async () => {
  const rows = [...Array(12)].map((_, id) => ({ id, odkaz_url: id < 2 ? `${W}/dior/${id}/` : `${W}/prada/${id}/` }));
  const q = { eq: () => q, order: () => q, range: async () => ({ data: rows }) };
  const v = await deaktivujNevidene({ from: () => ({ select: () => q }) }, 'Notino', new Set([rows[0].odkaz_url]),
    { dryRun: true, mimo: z => adresaZnacky(z.odkaz_url) === 'prada' });
  assert.deepEqual([v.ok, v.aktivnych, v.deaktivovanych], [true, 2, 1]);
});
