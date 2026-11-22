# Talira — Core

Slovenský agregátor zliav na parfémy a kozmetiku (beautyshopper.sk / talira.sk).

## Source Map

```
index.html          — hlavná stránka (nový dizajn, master HEAD 98a9496)
admin.html          — admin panel „Skener" (review scraper_produkty → zlavy)
kategorie.js        — filtrovanie/kategorizácia na frontende
vchod.html          — vstupná stránka
overene-eshopy.html — statická stránka e-shopov
archiv.html         — archív zliav
scraper/            — Node.js scrapers (ES modules)
supabase/           — SQL migrácie
docs/               — interná dokumentácia
```

## Invariants

- Deployment branch: `talira-rebrand`; main PR target: `master`
- DDL (CREATE TABLE, ALTER TABLE) **musí bežať v Supabase Studio** — PostgREST nepodporuje DDL
- `odkaz_url` je de-facto UNIQUE identifikátor produktu naprieč eshopmi (UNIQUE key v scraper_produkty)
- Skener = admin panel (admin.html), nie samostatná app
- Scraper scripty musia byť v `scraper/src/` — Node.js hľadá packages relatívne k skriptu

## Sub-memories

- Tech stack: `mem:tech_stack`
- Scraper architektúra: `mem:scraper/core`
- DB schéma: `mem:db/core`
- Konvencie kódu: `mem:conventions`
- Príkazy: `mem:suggested_commands`
