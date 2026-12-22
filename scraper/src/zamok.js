// Kto môže bežať naraz:
//   - najviac MAX_SUBEZNE rôznych e-shopov, ten istý nikdy dvakrát,
//   - kontrola cien a záloha bežia samy (chodia po všetkom); kým čakajú, nič nové nezačne,
//   - spoločné spracovanie po behu (po-behu.js) ide po jednom: sPoradim().
// Stav je v súboroch v logs/, mŕtvy proces sa ignoruje.
import { writeFileSync, readFileSync, readdirSync, unlinkSync, statSync, mkdirSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_SUBEZNE = Number(process.env.NOC_SUBEZNE || 2);
const SAMOSTATNE = new Set(['recheck', 'zaloha']);
const LOGY = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'logs');
const STARY_MS = 14 * 3600 * 1000;
const spi = ms => new Promise(r => setTimeout(r, ms));

/** @param ostatni [{ job, stav: 'bezi'|'caka' }] bez mňa */
export function mozeZacat(ostatni, job) {
  const bezia = ostatni.filter(z => z.stav === 'bezi');
  if (bezia.some(z => z.job === job || SAMOSTATNE.has(z.job))) return false;
  if (SAMOSTATNE.has(job)) return bezia.length === 0;
  return bezia.length < MAX_SUBEZNE && !ostatni.some(z => z.stav === 'caka' && SAMOSTATNE.has(z.job));
}

function zije(cesta) {
  try {
    const z = JSON.parse(readFileSync(cesta, 'utf8'));
    process.kill(z.pid, 0);
    return Date.now() - statSync(cesta).mtimeMs <= STARY_MS ? z : null;
  } catch { return null; }
}

/** Krátky výlučný úsek medzi procesmi. */
async function mutex(f) {
  const m = join(LOGY, '.zamok.mutex');
  for (;;) {
    try { writeFileSync(m, String(process.pid), { flag: 'wx' }); break; } catch {
      try { if (Date.now() - statSync(m).mtimeMs > 30000) unlinkSync(m); } catch {}
      await spi(200);
    }
  }
  try { return f(); } finally { try { unlinkSync(m); } catch {} }
}

function ostatneBehy(moj) {
  const out = [];
  for (const s of readdirSync(LOGY)) {
    if (!/^\.beh-.*\.json$/.test(s) || join(LOGY, s) === moj) continue;
    const z = zije(join(LOGY, s));
    if (z) out.push(z); else try { unlinkSync(join(LOGY, s)); } catch {}
  }
  // zámok od staršej verzie (jeden beh naraz) platí ako samostatný beh
  const stary = zije(join(LOGY, '.zamok.json'));
  if (stary) out.push({ ...stary, job: 'recheck', stav: 'bezi' });
  return out;
}

/** Počká na voľné miesto. Vráti { sam, uvolni }; sam = nič iné práve nebeží. */
export async function ziskajZamok(job, log, maxCakanieMs = 12 * 3600 * 1000) {
  mkdirSync(LOGY, { recursive: true });
  const moj = join(LOGY, `.beh-${job}-${process.pid}.json`);
  const zapis = stav => writeFileSync(moj, JSON.stringify({ pid: process.pid, job, stav, od: new Date().toISOString() }));
  const uvolni = () => { try { unlinkSync(moj); } catch {} };
  const start = Date.now();
  for (;;) {
    const v = await mutex(() => {
      const ostatni = ostatneBehy(moj);
      const ok = mozeZacat(ostatni, job);
      zapis(ok ? 'bezi' : 'caka');
      return ok ? { sam: !ostatni.some(z => z.stav === 'bezi'), uvolni } : null;
    });
    if (v) return v;
    if (Date.now() - start > maxCakanieMs) { uvolni(); throw new Error('zámok sa neuvoľnil do 12 hodín (beží iná úloha)'); }
    log('Beží iná úloha, čakám na voľné miesto…');
    await spi(60000);
  }
}

/** Spracuje po jednom (spoločné kroky nad databázou). Pri čakaní píše, aby ho strážca ticha neukončil. */
export async function sPoradim(nazov, f, log = console.log) {
  mkdirSync(LOGY, { recursive: true });
  const cesta = join(LOGY, `.poradie-${nazov}.json`);
  for (let i = 0; ; i++) {
    const moje = await mutex(() => {
      if (zije(cesta)) return false;
      writeFileSync(cesta, JSON.stringify({ pid: process.pid }));
      return true;
    });
    if (moje) break;
    if (i % 12 === 0) log('  čakám, kým iný e-shop dokončí spracovanie…');
    await spi(5000);
  }
  try { return await f(); } finally { try { unlinkSync(cesta); } catch {} }
}
