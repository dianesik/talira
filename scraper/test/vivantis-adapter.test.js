import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrahujUrlZListingu } from '../src/adapters/vivantis.js';

test('Vivantis listing: produkty pod cestou kategórie aj priamo v nadradenom adresári (Líčenie)', () => {
  const h = '<a href="/kozmetika/a-b.html"></a><a href="/kozmetika/dekorativna-kozmetika/x.html"></a><a href="/parfumy/p.html"></a><a href="/kozmetika/telova-kozmetika/y/z.html"></a>';
  assert.deepEqual(extrahujUrlZListingu(h, 'https://www.vivantis.sk/kozmetika/dekorativna-kozmetika/'), [
    'https://www.vivantis.sk/kozmetika/a-b.html',
    'https://www.vivantis.sk/kozmetika/dekorativna-kozmetika/x.html',
  ]);
  assert.deepEqual(extrahujUrlZListingu('<a href="/parfumy/p.html"></a><a href="/kozmetika/q.html"></a>', 'https://www.vivantis.sk/parfumy/'), ['https://www.vivantis.sk/parfumy/p.html']);
});
