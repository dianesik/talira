// Upozornenia e-mailom (SMTP cez TLS, bez externých závislostí).
//
// Nastavenie v scraper/.env:
//   SMTP_USER=tvoja.adresa@gmail.com
//   SMTP_PASS=heslo-aplikacie      (Gmail: účet Google → Zabezpečenie → Heslá aplikácií; NIE bežné heslo)
//   NOTIFY_EMAIL=kam.maju.chodit@upozornenia.sk   (voliteľné; predvolene SMTP_USER)
//   SMTP_HOST=smtp.gmail.com  SMTP_PORT=465        (voliteľné)
// Bez SMTP_USER/SMTP_PASS sa e-mail neposiela (nocny-beh.js zapíše upozornenie do logs/ALERT_*.txt).

import tls from 'node:tls';

/** Notifikácia do mobilu cez ntfy.sh (NTFY_TOPIC v .env). Posiela sa len e-shop, stav a počty. */
export async function posliPush({ nazov, text, problem = false }) {
  const kanal = process.env.NTFY_TOPIC;
  if (!kanal) return false;
  try {
    const r = await fetch('https://ntfy.sh/', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ topic: kanal, title: nazov, message: text, priority: problem ? 4 : 3 }),
    });
    return r.ok;
  } catch { return false; }
}

const b64 = s => Buffer.from(s, 'utf8').toString('base64');
const zalom = s => s.replace(/(.{76})/g, '$1\r\n');

/** Zostaví MIME správu (UTF-8, base64). */
export function zostavMail({ od, komu, predmet, text, datum = new Date() }) {
  return [
    `From: Talira scraper <${od}>`,
    `To: ${komu}`,
    `Subject: =?UTF-8?B?${b64(predmet)}?=`,
    `Date: ${datum.toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    zalom(b64(text)),
  ].join('\r\n');
}

function smtpPosli({ host, port, user, pass, od, komu, mime }) {
  return new Promise((resolve, reject) => {
    const sock = tls.connect(port, host, { servername: host });
    sock.setEncoding('utf8');
    sock.setTimeout(30000, () => { sock.destroy(); reject(new Error('SMTP timeout')); });
    // { posli: čo poslať po predošlej odpovedi, ocakavane: začiatok kódu odpovede }
    const kroky = [
      { posli: null, ocakavane: '220' },
      { posli: 'EHLO talira', ocakavane: '250' },
      { posli: 'AUTH LOGIN', ocakavane: '334' },
      { posli: b64(user), ocakavane: '334' },
      { posli: b64(pass), ocakavane: '235' },
      { posli: `MAIL FROM:<${od}>`, ocakavane: '250' },
      { posli: `RCPT TO:<${komu}>`, ocakavane: '250' },
      { posli: 'DATA', ocakavane: '354' },
      { posli: `${mime}\r\n.`, ocakavane: '250' },
      { posli: 'QUIT', ocakavane: '221' },
    ];
    let k = 0;
    let buf = '';
    sock.on('error', reject);
    sock.on('data', d => {
      buf += d;
      const riadky = buf.split('\r\n');
      if (riadky[riadky.length - 1] !== '') return;           // odpoveď ešte nie je celá
      riadky.pop();
      const posledny = riadky[riadky.length - 1] || '';
      if (!/^\d{3} /.test(posledny)) return;                  // viacriadková odpoveď pokračuje
      buf = '';
      if (!posledny.startsWith(kroky[k].ocakavane)) {
        sock.destroy();
        return reject(new Error(`SMTP: ${posledny}`));
      }
      k++;
      if (k >= kroky.length) { sock.end(); return resolve(); }
      sock.write(kroky[k].posli + '\r\n');
    });
  });
}

/** Pošle e-mail. Vráti { odoslane, dovod } — nikdy nevyhodí chybu (upozornenie nesmie zhodiť beh). */
export async function posliEmail({ predmet, text, env = process.env }) {
  const user = env.SMTP_USER;
  const pass = env.SMTP_PASS;
  if (!user || !pass) return { odoslane: false, dovod: 'SMTP nie je nastavené (SMTP_USER / SMTP_PASS v .env)' };
  const komu = env.NOTIFY_EMAIL || user;
  try {
    await smtpPosli({
      host: env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(env.SMTP_PORT) || 465,
      user, pass, od: user, komu,
      mime: zostavMail({ od: user, komu, predmet, text }),
    });
    return { odoslane: true, dovod: `odoslané na ${komu}` };
  } catch (e) {
    return { odoslane: false, dovod: `odoslanie zlyhalo: ${e.message}` };
  }
}
