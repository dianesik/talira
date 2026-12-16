# Nový scraper — checklist

Postup pri pridávaní nového e-shopu. Skrátená verzia je aj v admin paneli
(Nastavenia → Filtre značiek → „Ako pridať nový e-shop (scraper)?").

V príkladoch je e-shop `Drogeria XY` (súbor `drogeriaxy-scraper.js`).

> **Najprv prečítaj [`docs/scrapery.md`](../docs/scrapery.md).** Jeho pravidlá (prah 40 %, `platna_do` len z e-shopu,
> varianty len vo veľkej zľave, spoločný postup po behu, kontrolný zoznam) majú prednosť pred týmto návodom.

## 1. Scraper — `scraper/src/[eshop]-scraper.js`

Vychádzaj z existujúceho scrapera:

| Typ webu | Vzor |
|---|---|
| SSR / čisté HTML (stačí HTTPS fetch) | `tetadrogeria-scraper.js`, `sport-scraper.js` |
| Cloudflare / JS rendering (Playwright, headed) | `notino-scraper.js`, `vivantis-scraper.js` |

Povinné:

- ESM (`import` / `export`), `import 'dotenv/config'` na začiatku
- prepínač **`--dry-run`**: nič nezapisuje do DB (`const store = args.dryRun ? null : createStore();`)
- pri ostrom behu bez `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` skonči s chybou
- každý riadok má pole **`eshop`** s presným názvom (`'Drogeria XY'`), rovnakým všade (DB, admin, logá)
- ukladaj cez `createStore()` zo `store.js`. Store po behu sám spustí spoločný postup
  `po-behu.js` (bod 6); kto ukladá inak, na konci zavolá `spracujPoBehu`
- `platna_do` len keď ju e-shop uvádza, inak `null` (žiadne „dnes + 30 dní“)
- filtre zo `filters.js`: `jeVyluceny({ produkt, kategoria, znacka })` (zvieratá, audioknihy…)

## 2. npm skripty — `scraper/package.json`

```json
"drogeriaxy": "node src/drogeriaxy-scraper.js --min-zlava 40",
"drogeriaxy:dry": "node src/drogeriaxy-scraper.js --min-zlava 40 --dry-run"
```

## 3. Admin panel — registrácia e-shopu

Nastavenia → **Logá e-shopov** (názov + URL loga) a **Overené e-shopy** (hodnotenie).
Názov musí presne sedieť s poľom `eshop` zo scrapera.

## 4. Brand filter (blocklist)

Všetky scrapery používajú jednotný blocklist: tabuľka `eshop_vylucene_znacky (eshop, znacka)`.
Scraper berie **všetky značky okrem vylúčených**.

V scraperi:

```js
import { nacitajVyluceneZnacky, jeVylucenaZnacka } from './znacky-blocklist.js';

const vyluceneZnacky = await nacitajVyluceneZnacky('Drogeria XY'); // funguje aj pri --dry-run
// ...
const ponechane = produkty.filter(p => !jeVylucenaZnacka({ znacka: p.znacka, produkt: p.produkt }, vyluceneZnacky));
```

- ak web posiela značku zvlášť, daj ju do `znacka` (presnejšia zhoda); inak sa hľadá celé slovo v `produkt`
- `store.js` blocklist uplatní ešte raz pri ukladaní (poistka) a `review-auto` zamietne
  produkty vylúčených značiek, ktoré už čakajú v skeneri

Zaregistruj e-shop:

- `scraper/src/znacky-blocklist.js` → `ESHOPY_S_FILTROM`
- `admin.html` → `BL_ESHOPY` (názov + krátky popis, ako filter pre tento scraper porovnáva)

V admin paneli (Nastavenia → Filtre značiek) sa potom zobrazí vlastná sekcia.

## 5. Test s `--dry-run`

```powershell
cd scraper
npm run drogeriaxy:dry
```

Skontroluj počty produktov, ceny, % zľavy, URL obrázkov a riadok `Vylúčené značky (...)`.
Potom spusti testy: `npm test`.

## 6. Spoločný postup po behu

Po ostrom behu sa spustí `po-behu.js` (zlúčenie variantov, kategorizácia, auto-schválenie so štítkami,
pohlavie parfémov, kontrola kvality, obnova webu). Podrobne v `docs/scrapery.md`.

## 7. Nočný beh a recheck

- pridaj úlohu do `JOBY` v `src/nocny-beh.js` (`eshop` + `nula` = regex pre „nič nenašiel“); v admine sa objaví vypnutá,
  deň a čas nastavíš v Nastavenia → Nočný beh
- doplň kontrolu e-shopu do `KONTROLORI` v `src/recheck.js`, inak zľavy z webu nikto nestiahne
- skúška: `node src/nocny-beh.js drogeriaxy --test`

Ručne: `npm run review:auto -- --eshop "Drogeria XY"`, `npm run ai-review`.
V admin paneli → Skener skontroluj nové / nezaradené kategórie a podkategórie.
