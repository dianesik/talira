import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vyhodnotKrok, kluceRiadky, JOBY } from '../src/nocny-beh.js';
import { zostavMail, posliEmail } from '../src/notify.js';

test('vyhodnotenie kroku: pád, nula produktov, poistka', () => {
  assert.deepEqual(vyhodnotKrok({ kod: 0, riadky: ['všetko ok'], nula: null }), []);
  assert.equal(vyhodnotKrok({ kod: 1, riadky: [], nula: null }).length, 1);
  const nula = JOBY.teta.kroky[0].nula;
  assert.equal(vyhodnotKrok({ kod: 0, riadky: ['Po filtrácii: 0 produktov (z 0 celkom)'], nula }).length, 1);
  // 0 po filtrácii, ale web vrátil produkty → nie je to chyba scrapera
  assert.deepEqual(vyhodnotKrok({ kod: 0, riadky: ['Po filtrácii: 0 produktov (z 57 celkom)'], nula }), []);
  assert.equal(vyhodnotKrok({ kod: 0, riadky: ['  STOP: podozrivo veľa na stiahnutie (18/20)'], nula: null }).length, 1);
  assert.equal(vyhodnotKrok({ kod: 0, riadky: ['Spracovávam 0 produktov...'], nula: JOBY.notino.kroky[0].nula }).length, 1);
});

test('súhrnné riadky z logu', () => {
  const r = kluceRiadky(['x', 'CELKOVO ULOŽENÝCH: 4', 'PUBLIKUJ-AUTO SÚHRN (Teta): kandidáti 4', 'RECHECK SÚHRN (Alza): 16']);
  assert.equal(r.length, 3);
});

test('MIME správa je UTF-8 base64 a obsahuje hlavičky', () => {
  const m = zostavMail({ od: 'a@b.sk', komu: 'c@d.sk', predmet: 'Problém ľščť', text: 'Ahoj', datum: new Date(0) });
  assert.match(m, /^From: Talira scraper <a@b\.sk>/);
  assert.match(m, /To: c@d\.sk/);
  assert.match(m, /Subject: =\?UTF-8\?B\?/);
  assert.match(m, /Content-Transfer-Encoding: base64/);
  assert.ok(!/ľščť/.test(m)); // nič nie ASCII nejde "na priamo"
});

test('bez nastaveného SMTP sa e-mail neposiela a nevyhodí chybu', async () => {
  const v = await posliEmail({ predmet: 'x', text: 'y', env: {} });
  assert.equal(v.odoslane, false);
  assert.match(v.dovod, /SMTP nie je nastavené/);
});

test('nočné úlohy: alza a vivantis majú detekciu nuly', () => {
  assert.equal(vyhodnotKrok({ kod: 0, riadky: ['Hotovo. Skenovanych 0 produktov, 0 unikatnych.'], nula: JOBY.alza.kroky[0].nula }).length, 1);
  assert.equal(vyhodnotKrok({ kod: 0, riadky: ['Fáza 1 hotová: 0 produktov'], nula: JOBY.vivantis.kroky[0].nula }).length, 1);
  assert.deepEqual(vyhodnotKrok({ kod: 0, riadky: ['Hotovo. Skenovanych 24 produktov, 24 unikatnych.'], nula: JOBY.alza.kroky[0].nula }), []);
});
