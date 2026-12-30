// Poskladá do dist/ LEN verejné súbory webu z priečinka web/ (Netlify: publish = "dist").
// Nová stránka alebo obrázok → doplniť sem. Chýbajúci odkazovaný súbor build zastaví.
import { rmSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SUBORY = [
  'index.html', 'prihlasenie.html', 'archiv.html', 'ucet.html', 'wishlist.html',
  'overene-eshopy.html', 'o-mne.html', 'podmienky.html', 'ochrana-udajov.html', 'admin.html', 'karta.html',
  'kategorie.js', 'druhy.js', 'pas.js', 'posuv.js', 'poradie.js', 'odporucania.js', 'uvod.js', 'ucet.js', 'ceny.js',
  'index.css', 'index.js', 'index-data.js', 'spolocne.js',
  'robots.txt', 'sitemap.xml', '_headers', '_redirects',
  'tip-tastetown-bg.png', 'tip-tastetown-pin.png', 'tip-munch.png', 'tip-vinted.webp', 'tip-magenta.webp', 'tip-tipli.png',
  'o-mne.jpg', '404.html', 'favicon.svg', 'logo.svg', 'apple-touch-icon.png', 'og-obrazok.png', 'mail-hlavicka.png',
];

const koren = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const zdroj = join(koren, 'web');
const dist = join(koren, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const s of SUBORY) copyFileSync(join(zdroj, s), join(dist, s));

// Verzia skriptov a štýlov (?v=) sa v dist/ nahradí odtlačkom obsahu. Prehliadač si ich preto smie
// nechať natrvalo (_headers) a po zmene súboru si vždy stiahne nový, aj keď sa ručná verzia zabudla zvýšiť.
const odtlacok = {};
for (const s of SUBORY.filter(x => /\.(js|css)$/.test(x))) {
  odtlacok[s] = createHash('sha256').update(readFileSync(join(dist, s))).digest('hex').slice(0, 10);
}
for (const s of SUBORY.filter(x => x.endsWith('.html'))) {
  const html = readFileSync(join(dist, s), 'utf8');
  writeFileSync(join(dist, s), html.replace(/(\s(?:src|href)="\/?)([\w-]+\.(?:js|css))(?:\?v=[^"]*)?"/g,
    (cele, pred, meno) => odtlacok[meno] ? `${pred}${meno}?v=${odtlacok[meno]}"` : cele));
}

// Kontrola: každý lokálny odkaz v HTML musí byť v dist/
const chyby = [];
for (const s of SUBORY.filter(x => x.endsWith('.html'))) {
  const html = readFileSync(join(dist, s), 'utf8');
  for (const m of html.matchAll(/\s(?:src|href)="([^"#?:$<>{}'+ ]+\.(?:html|js|css|png|jpe?g|svg|ico|webp|json))(?:[?#][^"]*)?"/g)) {
    const cesta = m[1].replace(/^\//, '');
    if (!cesta.startsWith('/') && !existsSync(join(dist, cesta))) chyby.push(`${s} → ${m[1]}`);
  }
}
if (chyby.length) {
  console.error('Chýbajúce súbory v dist/:\n  ' + [...new Set(chyby)].join('\n  '));
  process.exit(1);
}
console.log(`dist/ hotové: ${SUBORY.length} súborov.`);
