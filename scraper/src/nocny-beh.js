// Spúšťač nočných úloh (volá ho Plánovač úloh Windows).
//
//   node src/nocny-beh.js teta|notino|alza|vivantis|sport|pilulka|douglas|viplekaren|medikament|benu|lookfantastic|recheck|zaloha   ostrý beh
//   node src/nocny-beh.js teta --test                skúška: --dry-run + malé limity, bez git pull
//   node src/nocny-beh.js teta --beh-id 42           (volá planovac.js) výsledok zapíše do nocny_behy #42
//
// Čo robí:
//   1. počká na voľné miesto (zamok.js: najviac 2 e-shopy naraz, recheck a záloha samy)
//   2. git pull --ff-only (na vetve master; na vetve prevadzka z origin/master; pri chybe pokračuje so starým kódom a upozorní)
//   3. spustí scraper/recheck, výstup ukladá do logs/RRRR-MM-DD_HHMM_<úloha>.log
//   4. vyhodnotí beh: pád (kód ≠ 0), "0 produktov", zastavenie poistkou (STOP:)
//   5. pri probléme pošle e-mail (notify.js); bez nastaveného SMTP zapíše logs/ALERT_*.txt
// Kód skončenia: 0 = v poriadku, 1 = problém.

import 'dotenv/config';
import { spawn, execFile } from 'node:child_process';
import { createWriteStream, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { posliEmail, posliPush } from './notify.js';
import { ziskajZamok } from './zamok.js';
import { ZNAK, zhrnutieRechecku, zhrnutieZberu } from './dennik.js';
import { nacitajVidene, deaktivujNevidene, zmazSubor } from './deaktivuj-nevidene.js';
import { mimoPoradia } from './notino-poradie.js';

const KOREN = resolve(dirname(fileURLToPath(import.meta.url)), '..');   // scraper/
const REPO = resolve(KOREN, '..');
const LOGY = join(KOREN, 'logs');
const LIMIT_BEHU_MS = Number(process.env.NOC_LIMIT_HODIN || 4) * 3600 * 1000;
const TICHO_MS = Number(process.env.NOC_TICHO_MINUT || 20) * 60 * 1000;   // zaseknutý scraper = žiadny výstup tak dlho → ukončiť

// Každý krok = jeden príkaz; `nula` = regex, ktorý v logu znamená "scraper nenašiel nič".
export const JOBY = {
  allegro: {
    nazov: 'Allegro.sk (MALLShop-sk)', eshop: 'Allegro',
    kroky: [{ args: ['src/allegro-scraper.js', '--min-zlava', '40'], nula: /Spracovávam 0 produktov/, testArgs: ['--limit', '5'] }],
  },
  teta: {
    nazov: 'Teta Drogéria', eshop: 'Teta Drogéria',
    kroky: [{ args: ['src/tetadrogeria-scraper.js', '--min-zlava', '40'], nula: /Po filtrácii: \d+ produktov \(z 0 celkom\)/, testArgs: ['--limit', '20'] }],
  },
  notino: {
    nazov: 'Notino', eshop: 'Notino', limitHodin: 6,   // stránky značiek: asi 1 500 produktov, pri odtieňoch dve strany
    mimo: od => mimoPoradia(od),   // značky, ktoré dnes neboli na rade, sa nearchivujú
    kroky: [
      { args: ['src/notino-scraper.js', '--min-zlava', '40'], nula: /Spracovávam 0 produktov/, testArgs: ['--limit', '5'] },
      { args: ['src/notino-scraper.js', '--url', '/vypredaj/', '--min-zlava', '40'], nula: /Spracovávam 0 produktov/, testArgs: ['--limit', '5'] },
      // celé stránky značiek z config.notino.js, aj produkty bez štítku Výpredaj
      { args: ['src/notino-scraper.js', '--znacky', '--min-zlava', '40'], nula: /Spracovávam 0 produktov/, testArgs: ['--limit', '5'] },
    ],
  },
  alza: {
    nazov: 'Alza Dni', eshop: 'Alza', lenKod: /^ALZADNI/i,
    limitHodin: 12,   // stovky strán s pauzami; predvolené 4 hodiny nestačia
    kroky: [{ args: ['src/index.js', '--alzadni-odkryt'], nula: /Skenovanych 0 produktov/, testArgs: ['--limit', '20'] }],
  },
  'alza-mega': {
    nazov: 'Alza Mega výpredaj', eshop: 'Alza', lenKod: /^VYPREDAJ/i, ajTyp: 'bonus',   // nevidené sa posudzujú len medzi zľavami tejto akcie
    limitHodin: 12,
    kroky: [{ args: ['src/alza-mega-scraper.js'], nula: /Skenovanych 0 produktov/, testArgs: ['--limit', '60'] }],
  },
  vivantis: {
    nazov: 'Vivantis', eshop: 'Vivantis',
    kroky: [{ args: ['src/vivantis-scraper.js', '--min-rrp', '40'], nula: /Fáza 1 hotová: 0 produktov/, testArgs: ['--limit', '5'] }],
  },
  sport: {
    // Sport Vision zatiaľ vypnutý (2026-12-10: vypli dobré zľavy, neoplatí sa); vrátiť = zmazať --eshop
    nazov: 'A3 Sport',
    kroky: [{ args: ['src/sport-scraper.js', '--eshop', 'A3 Sport'], nula: /"vo_vypise":0/, testArgs: ['--max-stran', '2'] }],
  },
  pilulka: {
    nazov: 'Pilulka', eshop: 'Pilulka',   // eshop = po behu archivuje zľavy, ktoré scraper už nevidel
    kroky: [{ args: ['src/pilulka-scraper.js', '--min-zlava', '40'], nula: /Spracovaných 0,/, testArgs: ['--max-strani', '2', '--limit', '5'] }],
  },
  douglas: {
    nazov: 'Douglas', eshop: 'Douglas',
    kroky: [{ args: ['src/douglas-scraper.js'], nula: /Spracovaných 0,/, testArgs: ['--max-stran', '2', '--limit', '5'] }],
  },
  viplekaren: {
    nazov: 'VIP lekáreň', eshop: 'VIP Lekáreň', plan: { cas: '09:30' },   // akcie sú nárazové: 0 zliav nie je chyba, zlyhanie hlási sám scraper kódom 1
    kroky: [{ args: ['src/viplekaren-scraper.js'], nula: null, testArgs: ['--max-stran', '1', '--limit', '3'] }],
  },
  medikament: {
    nazov: 'Medikament', eshop: 'Medikament', plan: { cas: '09:45' },   // akcie sú nárazové: 0 zliav nie je chyba, zlyhanie hlási sám scraper kódom 1
    kroky: [{ args: ['src/medikament-scraper.js'], nula: null, testArgs: ['--max-stran', '1', '--limit', '3'] }],
  },
  benu: {
    nazov: 'Benu Lekáreň', eshop: 'Benu Lekáreň', plan: { cas: '10:00' },   // akcie sú nárazové: 0 zliav nie je chyba
    kroky: [{ args: ['src/benu-scraper.js'], nula: null, testArgs: ['--max-stran', '1', '--limit', '3'] }],
  },
  lookfantastic: {
    nazov: 'Lookfantastic', eshop: 'Lookfantastic',
    kroky: [{ args: ['src/lookfantastic-scraper.js'], nula: /Vo výpise 0 zliav/, testArgs: ['--max-stran', '1', '--limit', '3'] }],
  },
  recheck: {
    nazov: 'Recheck zliav',
    kroky: [
      // zľavy po platnosti → archív; pred recheckom, aby nespustili jeho poistku
      { args: ['src/archivuj-skoncene.js'], nula: null, testArgs: [] },
      { args: ['src/recheck.js', '--eshop', 'vsetky'], nula: null, testArgs: ['--limit', '3'] },
      // zľavy, ktoré scraper ani recheck nevideli 10+ dní → archív (aj keď recheck predtým spadol)
      { args: ['src/archivuj-stare.js'], nula: null, testArgs: [] },
    ],
  },
  upozornenia: {
    nazov: 'Upozornenia pre ľudí',   // „Daj mi vedieť“; pri skúške nič neposiela
    kroky: [{ args: ['src/upozornenia.js', '--posli'], nula: null, testArgs: ['--nahlad'] }],
  },
  zaloha: {
    nazov: 'Záloha databázy',   // týždenne; súbory mimo gitu, posledných 8 (src/zaloha.js)
    kroky: [{ args: ['src/zaloha.js'], nula: null, testArgs: [] }],
  },
};

// ── Záznam behu pre admin (Nastavenia → Nočný beh) ───────────────────────────
// Chyba databázy nikdy nezastaví samotný beh.
async function zaznamBehu(log) {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const { createClient } = await import('@supabase/supabase-js');
    return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  } catch (e) { log(`WARN záznam behu: ${e.message}`); return null; }
}
async function zapisBeh(sb, behId, zmena, log) {
  if (!sb || !behId) return;
  try {
    const { error } = await sb.from('nocny_behy').update(zmena).eq('id', behId);
    if (error) log(`WARN záznam behu: ${error.message}`);
  } catch (e) { log(`WARN záznam behu: ${e.message}`); }
}
async function novyBeh(sb, uloha, log) {
  if (!sb) return null;
  try {
    const { data, error } = await sb.from('nocny_behy').insert({ uloha, sposob: 'prikaz', stav: 'caka' }).select('id').single();
    if (error) { log(`WARN záznam behu: ${error.message}`); return null; }
    return data.id;
  } catch (e) { log(`WARN záznam behu: ${e.message}`); return null; }
}

/** Stav a krátka správa pre admin. */
export function stavBehu(problemy) {
  const vazne = problemy.filter(p => !p.startsWith('upozornenie:'));
  return { stav: vazne.length ? 'problem' : problemy.length ? 'upozornenie' : 'ok', sprava: problemy.join('\n').slice(0, 2000) || null };
}

// ── Čisté funkcie (testované) ────────────────────────────────────────────────

/** Vyhodnotí jeden krok. Vráti zoznam problémov (prázdny = v poriadku). */
export function vyhodnotKrok({ kod, riadky, nula }) {
  const problemy = [];
  if (kod !== 0) problemy.push(`proces skončil s chybou (kód ${kod})`);
  if (nula && riadky.some(r => nula.test(r))) problemy.push('scraper nenašiel žiadne produkty (0) — možná zmena webu alebo blokovanie');
  for (const r of riadky) {
    if (/\bSTOP:/.test(r)) problemy.push(`poistka zastavila beh: ${r.replace(/^\s+/, '')}`);
  }
  return problemy;
}

/** Riadky, ktoré stoja za zmienku v upozornení (súhrny). */
export function kluceRiadky(riadky) {
  return riadky.filter(r => /(CELKOVO ULOŽENÝCH|SÚHRN|SÚHRN:|Schválené:|Zamietnuté:)/.test(r)).map(r => r.trim());
}

const dvaCisla = n => String(n).padStart(2, '0');
function casovaZnacka(d = new Date()) {
  return `${d.getFullYear()}-${dvaCisla(d.getMonth() + 1)}-${dvaCisla(d.getDate())}_${dvaCisla(d.getHours())}${dvaCisla(d.getMinutes())}`;
}

// ── Spustenie ────────────────────────────────────────────────────────────────

function spustiProces(args, logStream, env = process.env, limitMs = LIMIT_BEHU_MS, priebeh = null) {
  return new Promise(resolvePromise => {
    const riadky = [];
    const dieta = spawn(process.execPath, args, { cwd: KOREN, env, windowsHide: false });
    const zachyt = d => {
      logStream.write(d);
      for (const r of String(d).split(/\r?\n/)) if (r) { riadky.push(r); if (riadky.length > 20000) riadky.shift(); }
    };
    dieta.stdout.on('data', zachyt);
    dieta.stderr.on('data', zachyt);
    let posledny = Date.now();
    dieta.stdout.on('data', () => { posledny = Date.now(); });
    dieta.stderr.on('data', () => { posledny = Date.now(); });
    // priebeh do denníka: raz za minútu posledný riadok výstupu
    const hlasenie = priebeh && setInterval(() => { if (riadky.length) priebeh(riadky[riadky.length - 1]); }, 60000);
    dieta.on('close', () => clearInterval(hlasenie));
    const strazca = setInterval(() => {
      if (Date.now() - posledny > TICHO_MS) {
        const stop = `STOP: scraper sa zasekol (žiadny výstup ${Math.round(TICHO_MS / 60000)} min), proces ukončený`;
        riadky.push(stop); logStream.write(stop + '\n');
        spawn('taskkill', ['/pid', String(dieta.pid), '/t', '/f'], { windowsHide: true }).on('error', () => dieta.kill());
        clearInterval(strazca);
      }
    }, 30000);
    const casovac = setTimeout(() => { const stop = 'STOP: prekročený časový limit behu, proces ukončený'; riadky.push(stop); logStream.write(stop + '\n'); dieta.kill(); }, limitMs);
    dieta.on('close', kod => { clearTimeout(casovac); clearInterval(strazca); resolvePromise({ kod: kod ?? 1, riadky }); });
    dieta.on('error', e => { clearTimeout(casovac); clearInterval(strazca); riadky.push(`chyba spustenia: ${e.message}`); resolvePromise({ kod: 1, riadky }); });
  });
}

function gitPull(log) {
  return new Promise(resolvePromise => {
    execFile('git', ['-C', REPO, 'branch', '--show-current'], (e, vetva) => {
      if (e) { log(`git: ${e.message}`); return resolvePromise('git nedostupný'); }
      // master = hlavný priečinok; prevadzka = priečinok talira-prevadzka (git worktree), ťahá sa do neho origin/master
      const v = vetva.trim();
      if (v !== 'master' && v !== 'prevadzka') { log(`git pull preskočený (vetva "${v}", nie master)`); return resolvePromise(`git pull preskočený (vetva ${v})`); }
      execFile('git', ['-C', REPO, 'pull', '--ff-only', ...(v === 'prevadzka' ? ['origin', 'master'] : [])], (err, out, serr) => {
        log(`git pull: ${(out || serr || '').trim().split('\n').pop()}`);
        resolvePromise(err ? `git pull zlyhal: ${(serr || err.message).trim().split('\n').pop()}` : null);
      });
    });
  });
}

export async function spustiJob(nazovJobu, { test = false, behId = null } = {}) {
  const job = JOBY[nazovJobu];
  if (!job) throw new Error(`Neznáma úloha "${nazovJobu}" (${Object.keys(JOBY).join(', ')})`);
  mkdirSync(LOGY, { recursive: true });
  const logCesta = join(LOGY, `${casovaZnacka()}_${nazovJobu}${test ? '_test' : ''}.log`);
  const logStream = createWriteStream(logCesta, { flags: 'a' });
  const log = s => { const r = `[${new Date().toLocaleString('sk-SK')}] ${s}`; console.log(r); logStream.write(r + '\n'); };

  const problemy = [];
  const sumar = [];
  const zaciatok = Date.now();
  log(`=== ${job.nazov}${test ? ' [TEST: dry-run, limity]' : ''} ===`);
  const sb = test ? null : await zaznamBehu(log);
  if (sb && !behId) behId = await novyBeh(sb, nazovJobu, log);

  // Deaktivácia zliav, ktoré scraper už nenašiel: len pri ostrom behu scrapera a len ak prešli VŠETKY kroky bez problému.
  const videneSubor = (!test && job.eshop) ? join(LOGY, `.videne-${nazovJobu}-${process.pid}.jsonl`) : null;
  let vsetkoOk = true;
  const vystup = [];
  let odZberu = null;
  let zamok = null;
  try {
    zamok = await ziskajZamok(nazovJobu, log);
    await zapisBeh(sb, behId, { stav: 'bezi', zaciatok: new Date().toISOString() }, log);
    // NOC_BEZ_PULL=1: prevádzkový priečinok na lokálnej vetve, kód sa neaktualizuje sám
    // kód sa neťahá, kým beží iný e-shop
    if (!test && zamok.sam && !process.env.NOC_BEZ_PULL) {
      const gp = await gitPull(log);
      if (gp) problemy.push(`upozornenie: ${gp}`);
    }
    odZberu = new Date().toISOString();
    for (const krok of job.kroky) {
      const args = [...krok.args, ...(test ? ['--dry-run', ...krok.testArgs] : [])];
      log(`spúšťam: node ${args.join(' ')}`);
      const env = { ...process.env, ...(videneSubor ? { TALIRA_VIDENE_SUBOR: videneSubor } : {}) };
      const { kod, riadky } = await spustiProces(args, logStream, env, job.limitHodin ? job.limitHodin * 3600 * 1000 : undefined,
        sb && behId ? r => zapisBeh(sb, behId, { sprava: ZNAK + r.trim().slice(0, 200) }, log) : null);
      vystup.push(...zhrnutieRechecku(riadky));
      const pk = vyhodnotKrok({ kod, riadky, nula: krok.nula });
      problemy.push(...pk);
      vsetkoOk = vsetkoOk && pk.length === 0;
      sumar.push(...kluceRiadky(riadky));
      log(`krok skončil, kód ${kod}`);
    }
    if (videneSubor) {
      if (vsetkoOk) {
        try {
          const { createClient } = await import('@supabase/supabase-js');
          const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
          const v = await deaktivujNevidene(sb, job.eshop, nacitajVidene(videneSubor, job.eshop), {
            lenKod: job.lenKod, ajTyp: job.ajTyp, ...(job.mimo ? { mimo: job.mimo(odZberu) } : {}),
            over: async zlavy => {
              log(`overujem ${zlavy.length} nevidených zliav priamo na stránke produktu`);
              const { overNevidene } = await import('./recheck.js');
              return overNevidene(job.eshop, zlavy, { log });
            },
          });
          log(`deaktivácia nevidených zliav: ${v.ok ? `deaktivovaných ${v.deaktivovanych} z ${v.aktivnych} aktívnych (videných ${v.videnych}, stále platných ${v.ponechanych}, neoverených ${v.neoverenych})` : `PRESKOČENÁ — ${v.dovod}`}`);
          if (!v.ok) problemy.push(`upozornenie: deaktivácia nevidených zliav preskočená — ${v.dovod}`);
        } catch (e) {
          problemy.push(`upozornenie: deaktivácia nevidených zliav zlyhala: ${e.message}`);
        }
      } else {
        log('deaktivácia nevidených zliav preskočená (beh nebol úplne v poriadku)');
      }
    }
  } catch (e) {
    problemy.push(`spúšťač zlyhal: ${e.message}`);
  } finally {
    zamok?.uvolni();
    if (videneSubor) zmazSubor(videneSubor);
  }

  const trvanie = Math.round((Date.now() - zaciatok) / 60000);
  const vazne = problemy.filter(p => !p.startsWith('upozornenie:'));
  log(`=== koniec: ${vazne.length ? 'PROBLÉM' : 'v poriadku'}, trvanie ${trvanie} min ===`);
  if (sb && odZberu && !['recheck', 'zaloha', 'upozornenia'].includes(nazovJobu)) {
    try { vystup.push(...await zhrnutieZberu(sb, job.eshop || job.nazov, odZberu)); }
    catch (e) { log(`WARN zhrnutie do denníka: ${e.message}`); }
  }
  const stav = stavBehu(problemy);
  await zapisBeh(sb, behId, { ...stav, sprava: [...vystup, stav.sprava].filter(Boolean).join('\n').slice(0, 2000) || null, koniec: new Date().toISOString() }, log);

  if (!test) {
    const pocty = vystup.map(s => s.replace(ZNAK, ''));
    await posliPush({
      nazov: `Talira: ${job.nazov} ${vazne.length ? '– PROBLÉM' : 'dobehlo'}`,
      text: [...pocty, vazne.length ? 'Podrobnosti v Denníku scraperov.' : `Trvanie ${trvanie} min.`].join('\n'),
      problem: vazne.length > 0,
    });
  }

  if (problemy.length) {
    const predmet = `[Talira] ${job.nazov}: ${vazne.length ? 'PROBLÉM pri nočnom behu' : 'upozornenie'}`;
    const text = [
      `Úloha: ${job.nazov}${test ? ' (test)' : ''}`,
      `Čas: ${new Date().toLocaleString('sk-SK')}, trvanie ${trvanie} min`,
      '',
      'Problémy:', ...problemy.map(p => ` - ${p}`),
      '', 'Súhrny z behu:', ...(sumar.length ? sumar.map(s => ` ${s}`) : [' (žiadne)']),
      '', `Celý log: ${logCesta}`,
    ].join('\n');
    const v = await posliEmail({ predmet, text });
    log(`e-mail: ${v.dovod}`);
    if (!v.odoslane) {
      const alert = join(LOGY, `ALERT_${casovaZnacka()}_${nazovJobu}.txt`);
      writeFileSync(alert, `${predmet}\n\n${text}\n`);
      log(`upozornenie uložené do ${alert}`);
    }
  }
  await new Promise(r => logStream.end(r));
  return { problemy, logCesta, kod: vazne.length ? 1 : 0 };
}

// ── CLI ──────────────────────────────────────────────────────────────────────

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  const nazov = a.find((x, j) => !x.startsWith('--') && a[j - 1] !== '--beh-id');
  const i = a.indexOf('--beh-id');
  const behId = i >= 0 ? Number(a[i + 1]) || null : null;
  spustiJob(nazov, { test: a.includes('--test'), behId })
    .then(v => process.exit(v.kod))
    .catch(e => { console.error(e.message); process.exit(1); });
}
