# Scraper — Core

Pravidlá výstupu (záväzné pre každý scraper): `docs/scrapery.md`. Príkazy: `mem:suggested_commands`.

## Kľúčové súbory

| Súbor | Čo robí |
|---|---|
| `store.js` | `createStore()` — ukladanie do Skenera; nové = `new`, existujúce len obnoví ceny; `platna_do` len z e-shopu |
| `po-behu.js` | spoločný postup po behu: zlúčenie variantov, kategorizácia, review-auto, ai-review, kontrola kvality, obnova webu |
| `nocny-beh.js` | `JOBY` + spúšťač (zámok, git pull, logy, e-mail/ALERT, deaktivácia nevidených) |
| `planovac.js` | každých 15 min, číta `nocny_plan` z DB |
| `recheck.js` | denne overí aktívne zľavy na webe (dostupnosť, cena); poistka pri veľa chybách |
| `archivuj-stare.js`, `deaktivuj-nevidene.js` | archív zliav, ktoré nikto 10+ dní nevidel / scraper nenašiel |
| `zaloha.js` | týždenná záloha obsahu DB mimo gitu |
| scrapery | `index.js` (Alza dni), `notino-scraper.js`, `tetadrogeria-scraper.js`, `vivantis-scraper.js`, `pilulka-scraper.js`, `sport-scraper.js` (A3 Sport; Sport Vision vypnutý), `nay-bazar-scraper.js` |

## Gotchas

- A3 Sport / Sport Vision: vypredaný produkt nemá Product JSON-LD, len text „Produkt je vypredaný“.
- Bez výstupu 20 min nočný beh proces zabije → priebežne vypisovať.
- `sync-skener-do-zliav.js` deaktivuje všetko mimo dávky — nebezpečné pri čiastočnom behu.
