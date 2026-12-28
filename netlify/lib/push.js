// Notifikácia do mobilu cez ntfy.sh pre Netlify funkcie. Rovnaký kanál ako scraper/src/notify.js.
// Netlify env: NTFY_TOPIC (tá istá hodnota ako v scraper/.env).

/** Pošle notifikáciu. Vráti { odoslane, dovod }, nikdy nevyhodí chybu. */
async function posliPush({ nazov, text, problem = false, env = process.env, posli = fetch }) {
  const kanal = env.NTFY_TOPIC;
  if (!kanal) return { odoslane: false, dovod: 'ntfy nie je nastavené (NTFY_TOPIC v Netlify)' };
  try {
    const r = await posli('https://ntfy.sh/', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ topic: kanal, title: nazov, message: text, priority: problem ? 4 : 3 }),
    });
    return r.ok ? { odoslane: true, dovod: 'odoslané' } : { odoslane: false, dovod: `ntfy vrátilo ${r.status}` };
  } catch (e) {
    return { odoslane: false, dovod: `odoslanie zlyhalo: ${e.message}` };
  }
}

module.exports = { posliPush };
