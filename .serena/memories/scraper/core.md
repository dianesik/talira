# Scraper — Core

Všetky scripty sú ES modules, bežia z `scraper/` adresára. Pozri `mem:suggested_commands` pre príkazy.

## Kľúčové súbory

| Súbor | Čo robí |
|---|---|
| `store.js` | Shared Supabase helper — `upsertProdukty`, `autoRegistrujZnacky`, `nacitajBrandFilterPre`. Default `platna_do` = +30 dní. |
| `index.js` | Alza scraper (ALZADNI kupón) |
| `notino-scraper.js` | Notino scraper |
| `vivantis-scraper.js` | Vivantis scraper (≥40% RRP) |
| `vivantis-bf-scraper.js` | Vivantis Black Friday — posiela `platna_do: '2026-11-30'` |
| `tetadrogeria-scraper.js` | Teta Drogéria scraper |
| `sportvision-scraper.js` | Sport Vision scraper |
| `parfumy-auto.js` | Auto-review parfumov zo staging: brand check → typ_parfumu → pohlavie → publikovanie |
| `kozmetika-auto.js` | Dvojkrokový review kozmetiky: krok 1 generuj queue, krok 2 `--apply` publikuj |
| `filters.js` | `priradPodkategoriu`, `priradZPravidiel` — kategorizačné funkcie |
| `adapters/` | Per-eshop parsing logika (alza, notino, sportvision, tetadrogeria, vivantis) |

## Flow

1. Scraper → UPSERT `scraper_produkty` (status='new')
2. Auto-review (`parfumy-auto.js` / `kozmetika-auto.js`) → schválenie / zamietnutie
3. Admin Skener (`admin.html`) → manuálny review zvyšku
4. Publikovanie → INSERT/UPSERT `zlavy`

## Dôležité gotchas
- `store.js` lazy-loaduje brand filter cache — platí len počas jedného behu
- Vivantis obrazky: niektoré URL vyžadujú referrer `vivantis.sk` → blank v admin paneli
- `kozmetika-auto.js` krok 1 generuje `kozmetika-queue.json` — editovať pred krok 2
- Brand filter: pozor na UNIQUE `(znacka, kategoria)` pri auto-registrácii
