# Talira — kontext pre nové vlákno

Aktualizované 16. 12. 2026. Staršia verzia (do 22. 11.) opisovala vetvu `talira-rebrand`, platnosť „+30 dní“ a návrh architektúry; to všetko už neplatí.

## Čo je Talira

Slovenský agregátor zliav **od 40 %** zo slovenských e-shopov (šport, technika, domácnosť, kozmetika, parfémy, móda). Web je v uzavretej bete, obsah vidia prihlásení. Prevádzkovateľka: Diana Obcovičová – Talira (údaje na `web/podmienky.html`).

## Kde čo je

| Čo | Kde |
|---|---|
| Stav a otvorené úlohy | [`docs/beta-checklist.md`](docs/beta-checklist.md) ← začni tu |
| Pravidlá scraperov (40 %, Skener, po behu) | [`docs/scrapery.md`](docs/scrapery.md) |
| Nový scraper | [`scraper/NOVY_SCRAPER.md`](scraper/NOVY_SCRAPER.md) |
| Ručný zber pri blokovaní | [`docs/pasivny-dom-zberac.md`](docs/pasivny-dom-zberac.md) |
| Web (vanilla HTML/JS) | `web/`: `index.html` (zľavy; vzhľad `index.css`, správanie `index.js`, sťahovanie dát `index-data.js`), `prihlasenie.html` (vstup), `admin.html` (Skener + nastavenia), `ucet.html`, `wishlist.html`, `archiv.html` |
| Build pre Netlify | `scripts/build-web.mjs`: `web/` → `dist/` (na web ide len vymenované). Náhľad: `node scripts/server.mjs` |
| Scrapery | `scraper/src/` (beh a spoločné moduly), `src/adapters/`, `src/nastroje/` (ručné nástroje), `src/jednorazove/` (staré opravy, už sa nespúšťajú) |
| Testy (všetky) | `scraper/test/`, spustenie `npm test` v `scraper/` |
| Staré dokumenty | `docs/historia/` (audity, RUNBOOK, plán zabezpečenia; len pre kontext) |
| Serverové funkcie | `netlify/functions/` (AI nákupný zoznam cez Gemini, návštevnosť GoatCounter, `strazca` = každú hodinu e-mail, keď nočná úloha neodštartovala) |
| DB migrácie | `supabase/migrations/` (spúšťajú sa ručne v Supabase → SQL Editor) |

## Prevádzka

- **Hosting:** Netlify, doména talira.sk. Každý build míňa kredity: commit, ktorý nemení web, má v správe `[skip netlify]`.
- **Git:** commitovať priebežne na vetvách; do `master` len naraz a na Dianin pokyn.
- **Nočný beh:** priečinok `C:\Users\Dia\Projekty\talira-prevadzka` (git worktree, vetva `prevadzka`, sám si ťahá `origin/master`). Windows úloha `Talira-planovac` každých 15 min spúšťa `scraper/src/planovac.js`; plán (dni, čas, zapnuté) sa mení v admine → Nastavenia → Nočný beh. Úlohy sú v `scraper/src/nocny-beh.js` (`JOBY`).
- **Logy:** `talira-prevadzka/scraper/logs/` (`ALERT_*.txt` = problém, keď e-mail neodišiel).
- **Zálohy:** `C:\Users\Dia\Projekty\talira-zalohy` (úloha `zaloha`, posledných 8, bez údajov používateľov).

## Dáta (Supabase)

- `scraper_produkty` = Skener. Stavy: `new` (Nové, so štítkami v `stitky`) → `approved` (Čaká na publikovanie) → `published` | `rejected`.
- `zlavy` = web. `je_aktivna` + `platna_do`; vypnuté majú `archiv_dovod` (`rucne`, `recheck`, `nevidene`, `stare`, `cena`).
- `ceny_historia` = história cien (zapisuje databáza pri každej zmene ceny, od 13. 12.).
- `eshop_akcie` = akcie a kódy e-shopov (`eshop_akcie_ids` na zľave).
- `nocny_plan`, `nocny_behy` = plán a história nočných behov; `nastavenia.planovac_ping` = kedy sa počítač naposledy ozval.
- Účty: `profiles`, `wishlist`, `shopping_list`, `user_brands`, `user_categories`, `spatna_vazba`; admini v `admin_users` (RLS cez `is_admin()`).

## Zásady práce

- Po slovensky (kód, komentáre, texty). Používateľom sa na webe tyká.
- Scraper meniaci DB má `--dry-run`. Pred zmenou scrapera `npm test` v `scraper/`.
- Súbory s diakritikou neupravovať cez PowerShell `Get-Content`/`Set-Content` bez `-Encoding utf8`.
- Kľúče: frontend len `sb_publishable_…`; `service_role` je iba v `scraper/.env`.
