# Talira — Core

Slovenský agregátor zliav od 40 % (šport, technika, domácnosť, kozmetika, parfémy) — talira.sk.
Aktuálny prehľad pre ľudí aj agentov: `CONTEXT-PROMPT.md` v koreni repa; stav úloh `docs/beta-checklist.md`.

## Source Map

```
web/                  — celý web (vanilla HTML/JS, obrázky, _headers, _redirects)
  index.html          — zľavy (za prihlásením)
  prihlasenie.html    — vstupná stránka (registrácia/prihlásenie)
  admin.html          — admin: Skener (scraper_produkty), nastavenia, nočný beh
  ucet, wishlist, archiv, o-mne, podmienky, ochrana-udajov, 404 (.html)
  kategorie.js        — taxonómia (zrkadlená v scraper/src/taxonomia.js, test hlási rozdiel)
scripts/build-web.mjs — zoznam súborov z web/, ktoré idú na Netlify (dist/)
scripts/server.mjs    — lokálny náhľad webu (port 5500)
netlify/functions     — AI nákupný zoznam (Gemini), návštevnosť, strazca (hodinová kontrola nočného behu)
scraper/              — Node.js scrapery a nočný beh; scraper/test = všetky testy (npm test)
  src/nastroje/       — ručné nástroje na požiadanie
  src/jednorazove/    — staré opravy a migrácie (už sa nespúšťajú)
supabase/migrations   — SQL migrácie (ručne v SQL Editore)
docs/                 — aktuálne návody; docs/historia = staré audity a RUNBOOK
```

## Invariants

- Hosting Netlify; `master` = produkcia. Push do master len na pokyn používateľky, commit bez zmeny webu má `[skip netlify]`.
- Prevádzka nočného behu: `../talira-prevadzka` (worktree, vetva `prevadzka`, ťahá origin/master).
- DDL len v Supabase Studio.
- Scraper scripty v `scraper/src/`.

## Sub-memories

- Scraper architektúra: `mem:scraper/core`
- DB schéma: `mem:db/core`
- Konvencie kódu: `mem:conventions`
- Príkazy: `mem:suggested_commands`
- Tech stack: `mem:tech_stack`
