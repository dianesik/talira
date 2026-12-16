// Strážca plánovača: čistá logika (testy v scraper/test/strazca.test.js).
// Plán (nocny_plan.cas) je v miestnom čase počítača = Europe/Bratislava, Netlify beží v UTC.

const ZONA = 'Europe/Bratislava';
const HODINA = 3600 * 1000;
// Úloha bez záznamu v nocny_behy HODINU po svojom čase = zmeškaná. Okno 1 h, aby pri kontrole
// každú hodinu prišiel o jednej zmeškanej úlohe práve jeden e-mail (bez ukladania stavu).
const ONESKORENIE = 1 * HODINA;
const OKNO = 1 * HODINA;

/** Rozdiel miestneho času v zóne od UTC v ms (pre daný okamih). */
function posun(d, zona = ZONA) {
  const c = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: zona, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(d).map(p => [p.type, p.value]));
  const lokalne = Date.UTC(+c.year, +c.month - 1, +c.day, +c.hour, +c.minute, +c.second);
  return lokalne - Math.floor(d.getTime() / 1000) * 1000;
}

/** Miestny dátum (rok, mesiac 0–11, deň, deň v týždni 1 = po … 7 = ne) pre okamih. */
function miestnyDen(d) {
  const x = new Date(d.getTime() + posun(d));
  return { r: x.getUTCFullYear(), m: x.getUTCMonth(), d: x.getUTCDate(), dt: ((x.getUTCDay() + 6) % 7) + 1 };
}

/** Termíny úlohy (okamihy) dnes a včera v miestnom čase, ktoré už boli. */
function terminy(p, teraz) {
  const [h, mi] = String(p.cas || '').split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(mi)) return [];
  const vysl = [];
  for (let spat = 0; spat <= 1; spat++) {
    const den = miestnyDen(new Date(teraz.getTime() - spat * 24 * HODINA));
    if (!(p.dni || []).map(Number).includes(den.dt)) continue;
    const odhad = Date.UTC(den.r, den.m, den.d, h, mi);
    const t = new Date(odhad - posun(new Date(odhad)));
    if (t <= teraz) vysl.push(t);
  }
  return vysl;
}

const hhmm = t => new Intl.DateTimeFormat('sk-SK', { timeZone: ZONA, hour: '2-digit', minute: '2-digit' }).format(t);

/**
 * Vyhodnotí stav plánovača.
 * @param stav  { ping, plan: [{uloha, nazov, zapnute, dni, cas, upravene}], behy: [{uloha, zaciatok}] }
 * @returns {{ zmeskane: {uloha, nazov, termin}[], pingPredMin: number|null, text: string|null }}
 *   text = obsah e-mailu, null keď netreba posielať
 */
function vyhodnot(stav, teraz = new Date()) {
  const behy = stav.behy || [];
  const zmeskane = [];
  for (const p of stav.plan || []) {
    if (!p.zapnute) continue;
    for (const t of terminy(p, teraz)) {
      const od = teraz - t;
      if (od < ONESKORENIE || od >= ONESKORENIE + OKNO) continue;
      if (p.upravene && new Date(p.upravene) > t) continue;      // plán zmenený po termíne
      if (behy.some(b => b.uloha === p.uloha && new Date(b.zaciatok) >= t)) continue;
      zmeskane.push({ uloha: p.uloha, nazov: p.nazov || p.uloha, termin: t });
    }
  }
  const pingPredMin = stav.ping ? Math.round((teraz - new Date(stav.ping)) / 60000) : null;
  if (!zmeskane.length) return { zmeskane, pingPredMin, text: null };

  const pocitac = pingPredMin == null ? 'Počítač sa ešte nikdy neozval.'
    : pingPredMin > 30 ? `Počítač sa naposledy ozval pred ${pingPredMin >= 120 ? Math.round(pingPredMin / 60) + ' h' : pingPredMin + ' min'} (${hhmm(new Date(stav.ping))}), asi je vypnutý alebo spí.`
    : 'Počítač sa ozýva, ale úloha sa nespustila. Pozri logy plánovača (scraper/logs).';
  const text = [
    'Naplánované úlohy sa nespustili:',
    ...zmeskane.map(z => `- ${z.nazov} (mala bežať o ${hhmm(z.termin)})`),
    '',
    pocitac,
    'Po zapnutí počítača sa zmeškané úlohy dobehnú samy, najneskôr 12 hodín po termíne.',
    'Stav: admin → Nastavenia → Nočný beh.',
  ].join('\n');
  return { zmeskane, pingPredMin, text };
}

module.exports = { vyhodnot, terminy, posun };
