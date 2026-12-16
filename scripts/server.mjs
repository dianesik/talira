// Lokálny náhľad webu z priečinka web/ (bez závislostí).
//   node scripts/server.mjs [port]      predvolene 5500 → http://127.0.0.1:5500/prihlasenie.html
// Adresy bez .html (/o-mne) fungujú ako na Netlify.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'web');
const PORT = Number(process.argv[2]) || 5500;
const TYPY = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.json': 'application/json',
};

http.createServer(async (req, res) => {
  let cesta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (cesta === '/') cesta = '/prihlasenie.html';
  const subor = normalize(join(WEB, cesta));
  if (!subor.startsWith(WEB)) { res.writeHead(403); return res.end(); }
  for (const kandidat of extname(subor) ? [subor] : [subor + '.html', subor]) {
    try {
      const data = await readFile(kandidat);
      res.writeHead(200, { 'content-type': TYPY[extname(kandidat)] || 'application/octet-stream', 'cache-control': 'no-store' });
      return res.end(data);
    } catch { /* skús ďalší */ }
  }
  const nenajdene = await readFile(join(WEB, '404.html')).catch(() => 'Nenájdené');
  res.writeHead(404, { 'content-type': TYPY['.html'] });
  res.end(nenajdene);
}).listen(PORT, '127.0.0.1', () => console.log(`Talira web: http://127.0.0.1:${PORT}/`));
