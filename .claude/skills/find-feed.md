# Skill: find-feed — Hľadaj inventory feed pred novým scraperom

## Kedy použiť

**Vždy pred tým, ako napíšeš nový scraper pre eshop.** Väčšina SK/CZ eshopov
vystavuje XML feed pre Heureku alebo Google Shopping. Feed je strojom čitateľný,
neblokovaný botmi, obsahuje ceny, obrázky a niekedy aj EAN — oveľa lepší základ
ako HTML scraping cez Playwright.

## Čo urobiť (krok za krokom)

### 1. Spusti discover-feed.js

```bash
cd scraper
node src/nastroje/discover-feed.js <domena>
```

Príklady:
```bash
node src/nastroje/discover-feed.js alza.sk
node src/nastroje/discover-feed.js dm-drogerie.sk
node src/nastroje/discover-feed.js parfemy.sk
```

Skript vyskúša bežné feed URL-ky, robots.txt aj HeurekaBot User-Agent.

### 2. Vyhodnoť výsledok

| Výsledok | Čo robiť |
|---|---|
| ✅ Feed 200 OK (XML) | Napíš **feed-parser scraper** |
| ⚠️ Feed 403, HeurekaBot UA → 200 | Napíš feed-parser scraper s HeurekaBot UA |
| ⚠️ Feed 403 aj s HeurekaBot | Zvážiť partnerský prístup; fallback na Playwright |
| 📄 Len sitemap (URL-only) | Hybridný scraper: sitemap → zoznam URL → fetch detailov |
| ❌ Nič | Playwright listing scraper (starý prístup) |

### 3A. Ak je feed dostupný — Feed-parser scraper

```js
// ~50 riadkov vs ~300 pre Playwright scraper
const res = await fetch('https://eshop.sk/heureka.xml', {
  headers: { 'User-Agent': 'HeurekaBot/2.0 (+http://www.heureka.sk/)' }
});
const xml = await res.text();
const produkty = parseFeed(xml);  // adapter v adapters/<eshop>-feed.js
// → upsert do scraper_produkty cez store.js
```

Adapter `adapters/<eshop>-feed.js` mapuje XML polia na Talira schému:
- `PRODUCTNAME` → `produkt`
- `MANUFACTURER` → `znacka`
- `PRICE_VAT` → `nova_cena`
- `STANDARD_PRICE` → `povodna_cena`
- `zlavnene_percento = round((1 - PRICE_VAT/STANDARD_PRICE) * 100)`
- `IMGURL` → `obrazok_url`
- `URL` → `odkaz_url`
- `EAN` → použiť pre budúci `produkty_katalog.ean`

### 3B. Ak je len sitemap — Hybridný scraper

```
sitemap.xml → zoznam produktových URL → fetch bez Playwright (plain HTTP)
→ extrahuj JSON-LD / meta ceny z HTML → upsert do scraper_produkty
```

5× rýchlejšie ako Playwright listing scraper.

### 3C. Ak nič — Playwright scraper

Pokračuj podľa existujúceho vzoru (`vivantis-scraper.js`).

## Štruktúra Heureka XML feedu (referencia)

```xml
<?xml version="1.0" encoding="utf-8"?>
<SHOP>
  <SHOPITEM>
    <PRODUCTNAME>Chanel N°5 EdP 100ml</PRODUCTNAME>
    <URL>https://eshop.sk/produkt/...</URL>
    <IMGURL>https://cdn.eshop.sk/img/...</IMGURL>
    <PRICE_VAT>89.90</PRICE_VAT>
    <STANDARD_PRICE>149.00</STANDARD_PRICE>
    <MANUFACTURER>Chanel</MANUFACTURER>
    <CATEGORYTEXT>Parfumy | Dámske | Parfumové vody</CATEGORYTEXT>
    <EAN>3145891155509</EAN>
    <PARAM><PARAM_NAME>Pohlavie</PARAM_NAME><VAL>Dámske</VAL></PARAM>
  </SHOPITEM>
</SHOP>
```

## Poznámky

- `EAN` = stabilný identifikátor produktu → ideálny pre `produkty_katalog`
- Feedy sa aktualizujú každých 1–24 hodín → ceny sú čerstvé
- Niektoré eshopy majú oddelené feedy pre kategórie (`/heureka-parfu my.xml`)
- Ak feed obsahuje len položky bez zľavy → stále ho zaloguj, môže byť užitočný neskôr
