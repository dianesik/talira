// Zmazané v admine sa nesmie vrátiť.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nacitajVymazane, jeVymazany } from '../src/vymazane.js';

test('zmazaný odkaz scraper preskočí', async () => {
  const supabase = { from: () => ({ select: () => ({ like: () => ({ order: () => ({ range: async () => ({ data: [{ kluc: 'vymazane:https://x.sk/a' }] }) }) }) }) }) };
  const vymazane = await nacitajVymazane(supabase);
  assert.equal(jeVymazany({ alza_url: 'https://x.sk/a' }, vymazane), true);
  assert.equal(jeVymazany({ url: 'https://x.sk/b' }, vymazane), false);
});
