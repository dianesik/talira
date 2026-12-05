# Pasívny DOM zberač (Passive Collector)

Jeden zo spôsobov, ktorý vyskúšať, keď je problém so scrapovaním e-shopu (403, ochrana proti botom, zle stiahnuté ceny).

**Platí hlavný postup nižšie (4 kroky).** Je novší. Podľa staršej verzie na konci sa ceny nestiahli správne, preto má pri rozpore prednosť hlavný postup.

## 4-krokový postup

Tento 4-krokový postup eliminuje 403 blokácie aj zbytočné preklikávanie s chybnými dátami.

### Krok 1: Diagnostika DOM (ešte predtým, než napíšeš zberač)

Namiesto hádania selektorov najprv vytiahni presnú štruktúru 2 až 3 rôznych produktových kariet (ideálne 1 bežnú, 1 s kupónom a 1 s prečiarknutou/ISIC cenou).

1. Otvor kategóriu v prehliadači, stlač F12 → Console.
2. Nájdi v Elements triedu obalu jednej karty produktu (napr. `#boxes .box` na Alze, prípadne `.product-card`, `article`).
3. Spusti tento diagnostický skript (zmeň len `CARD_SELECTOR`, ak ide o iný web):

```javascript
(() => {
    const CARD_SELECTOR = '#boxes .box, .browsingitem';
    const sample = Array.from(document.querySelectorAll(CARD_SELECTOR)).slice(0, 3).map((box, i) => ({
        index: i,
        id: box.getAttribute('data-id') || box.querySelector('[data-id]')?.getAttribute('data-id') || '',
        rawText: (box.innerText || '').trim(),
        elements: Array.from(box.querySelectorAll('*'))
            .filter(el => el.children.length === 0 && (el.textContent || '').trim())
            .map(el => `${el.tagName}.${Array.from(el.classList).join('.')} => "${el.textContent.trim().replace(/\s+/g, ' ')}"`)
    }));
    copy(JSON.stringify(sample, null, 2));
    console.log('✅ Diagnostika skopírovaná do schránky (Ctrl+V).', sample);
})();
```

Výstup máš rovno v schránke (`copy(...)`) — stačí stlačiť Ctrl+V sem do chatu spolu so zoznamom stĺpcov, ktoré chceš v CSV.

### Krok 2: Architektúra pasívneho zberača (čo musí obsahovať)

Na e-shopoch s anti-bot ochranou (Cloudflare, WAF) nepoužívaj `fetch()` slučky, automatický `.click()` ani iframe. Vždy stavaj pasívny DOM zberač s týmito prvkami:

- **Nulové sieťové požiadavky:** Skript len pasívne číta vykreslený DOM cez `setInterval(parseVisible, 1200)`.
- **Verzovaný STORAGE_KEY:** Pri každej úprave kódu zmeň kľúč (napr. `alza_philips_v2`), aby sa nové dáta nemiešali so starými v localStorage.
- **Bezpečné čítanie textu:** Pomocná funkcia `getText = (el) => (el?.innerText || el?.textContent || '').trim()` zabráni pádom na SVG a skrytých prvkoch.
- **Presné listové selektory na ceny:** Neťahaj ceny cez široký selektor `[class*="price"]` ani cez regex na celom texte karty (z "ALZADNI25 54,74 €" vyberie 25 a z "ISIC -5 % 490,30 €" vyberie 5). Vždy mieriť priamo na element samotnej ceny (napr. `.coupon-block__price`, `.js-price-box__primary-price__value`, `.js-compare-price`).
- **Kontrola stavu ceny:** Pri prihlásenom účte (ISIC, VIP, klubové ceny) over prítomnosť príznakovej triedy (napr. `.ads-pb--isic`), pretože hlavná cena už býva zľavnená a prečiarknutá je vtedy bežná cena.
- **Excel-ready CSV export:** Hlavička `\uFEFF` (UTF-8 BOM pre diakritiku), oddeľovač `;`, desatinná čiarka `,` cez `.toFixed(2).replace('.', ',')`.

### Krok 3: Okamžitý sanity check pred klikaním

Zberač musí po vložení do konzoly hneď vypísať prvé 3 záznamy cez `console.table(...)`:

- Skontroluj stĺpce `povodna`, `hlavna`, `isic`, `kupon`, `po_kupone`, `finalna` oproti tomu, čo reálne vidíš na obrazovke.
- Ak nesedí čo i len jedno číslo, neklikaj ďalej — najprv oprav selektor, až potom zbieraj stovky položiek.

### Krok 4: Zber dát a export

- Keď `console.table` sedí na cent presne, zavri DevTools (F12).
- Vpravo dole sleduj HUD panel (Zozbieraných: X ks) a ručne klikaj na „Načítať ďalšie“ (alebo skroluj pri infinite scrolle).
- Ak web používa klasické stránkovanie (reload celej stránky), ulož zberač v DevTools pod Sources → Snippets a na každej novej strane ho spusti cez Ctrl + Enter — dáta z predchádzajúcich strán zostanú zachované v localStorage.
- Po dosiahnutí cieľového počtu klikni na Stiahnuť CSV a následne Reset, ak ideš zbierať inú kategóriu.

### Rýchly checklist, ak sa niečo pokazí

| Príznak | Príčina | Riešenie |
|---|---|---|
| 403 Forbidden pri klikaní na webe | Anti-bot dočasne označil reláciu/IP | Zavrieť karty, prepnúť sieť (hotspot) alebo počkať ~15 min |
| `Cannot read properties of undefined (reading 'trim')` | Použité `el.innerText.trim()` na SVG / skrytom uzle | Použiť `getText(el)` s `?.textContent` |
| `Unexpected end of input` | Neúplné skopírovanie kódu | Použiť tlačidlo Copy v rohu kódového bloku |
| V stĺpci ceny je 5 alebo 25 namiesto ceny | Regex zachytil percento alebo číslo v kóde kupónu | Nahradiť regex presným selektorom z Kroku 1 |
| V konzole sa vypíše `undefined` | Normálne správanie IIFE funkcie bez return | Nie je to chyba — zavri konzolu a skontroluj HUD panel |

---

# Staršia verzia (doplnkové informácie)

Ceny ber výhradne presnými selektormi podľa kroku 2. Regex nepoužívaj na žiadnu cenu, ani na „špeciálne ceny“, hoci to bod 2 postupu pre nový web nižšie spomína.

## Princíp

- Skript nerobí žiadne sieťové požiadavky ani kliky.
- Stránku prechádzam ručne ako bežný zákazník.
- JavaScript iba ticho číta dáta, ktoré prehliadač už stiahol a vykreslil.
- Pri stovkách položiek (20–30 klikov na „Načítať ďalšie“) je to rýchlejšie než ladiť obchádzanie ochrany.

## Features

- setInterval každých 1200 ms kontroluje DOM (zachytí AJAX aj infinite scroll). Je jednoduchší než MutationObserver.
- Deduplikácia cez Map + stabilné ID (data-id alebo URL produktu). Chýbajúce ceny sa dodatočne doplnia.
- Priebežné ukladanie do localStorage: prežije pád karty, reload aj stránkovanie (po opätovnom spustení nadviaže).
- Plávajúci HUD panel (position: fixed): počítadlo, stiahnutie CSV, vynulovanie.
- `getText = el?.innerText || el?.textContent || ''`
- Ceny čistiť od `\u00A0` a formátu ",-".
- Regex nad textom celej karty ako záloha pre promo štítky a zľavové kódy.
- CSV pre Excel: UTF-8 BOM (`\uFEFF`), oddeľovač ";", desatinná čiarka ",".

## Postup pre nový web

1. Inspect produktu: nájdi spoločný obal kariet (`.product-card`, `article`, `.box`) a unikátny kľúč (`data-id`, `data-product-id`, `href`).
2. Namapuj názov, cenu, prečiarknutú cenu, odkaz. Kupóny, percentá, dostupnosť a špeciálne ceny cez regex.
3. V šablóne zmeň 4 miesta: `STORAGE_KEY`, selektor v `querySelectorAll`, extrakciu polí v `dataMap.set()`, stĺpce v `downloadCSV()`.
4. Opakované použitie: Chrome DevTools > Sources > Snippets (Ctrl+Enter) alebo Tampermonkey.

## Pre nový zberač mi treba poslať

outerHTML jedného obalu produktu (DevTools > Copy > Copy outerHTML) a zoznam stĺpcov.

## Pozor

Pred zverejnením dát na Talire skontrolovať podmienky e-shopu a ochranu databáz.
