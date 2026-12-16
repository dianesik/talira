# Suggested Commands

Z adresára `scraper/` (vývoj: `C:\Users\Dia\Projekty\talira\scraper`, prevádzka: `C:\Users\Dia\Projekty\talira-prevadzka\scraper`).

```powershell
npm test                          # všetky testy (node --test)
node src/nocny-beh.js teta --test # skúška úlohy: dry-run + malé limity
node src/planovac.js --nahlad     # čo by plánovač spustil
npm run recheck:dry               # overenie zliav bez zápisu
node src/recheck.js --eshop "A3 Sport" --dry-run --limit 20
node src/zaloha.js --dry-run
npm run review:auto-dry
```

Scraper e-shopu: `npm run <eshop>:dry` (notino, tetadrogeria, vivantis, pilulka, sport, nay-bazar), Alza `npm run scrape:dry`.

Web: `node scripts/build-web.mjs` (z koreňa) poskladá `web/` do `dist/` a skontroluje, že všetky odkazované súbory sú tam. Náhľad: `node scripts/server.mjs` → http://127.0.0.1:5500/

UTF-8: PowerShell `Get-Content -Encoding utf8`, radšej Node na úpravy súborov s diakritikou.
