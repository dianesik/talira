# Kontrola scraperov, 30. 12. 2026

Vzorka živých zliav z webu bola porovnaná so stránkami e-shopov (cena, pôvodná cena, percento, kód, dostupnosť, názov, značka, obrázok). Do databázy sa nič nezapisovalo.

## Výsledok

| E-shop | Overené | Cena sedí | Čo bolo zlé | Čo je opravené |
|---|---|---|---|---|
| Alza | 21 | 20 | 1 produkt je už nedostupný (10361), 1 zdražel o 0,50 € po zbere (3009) | nič, chyba v scraperi sa nenašla |
| A3 Sport | 10 | 10 | 2 topánky majú na webe aj vypredané veľkosti; mimo vzorky zle spojené rôzne produkty (3 isté) | nič, príčina je v spoločnom kóde |
| Teta | 10 | 10 | **dátum platnosti nesedí ani raz** (web má o 1 až 6 dní viac) | dátum platnosti (oprava v `recheck.js`) |
| Douglas | 7 (všetky) | 7 | drobnosti v percente pri 3 produktoch | nič |
| Notino | 18 | 11 úplne v poriadku | 1 zlá cena, 1 ukončený predaj, 5 odkazov otvorí iný odtieň s inou cenou | zlá cena a duplicity odtieňov |
| Pilulka | 0 | nedá sa povedať | stránka nás zablokovala (Cloudflare), neobchádzali sme to | nič |
| NAY bazár | 4 | 4 | scraper dostane overenie prehliadača a hlásil to ako úspešný beh s 0 produktmi | hlási `STOP` a skončí s chybou |
| Vivantis (vypnutý) | 8 starých zliav | 1 | staré ceny, vymyslené kódy | nič, zámerne |

Alza: z 21 stránok bolo 19 úplne v poriadku. Cena sedela aj pri nedostupnom produkte 10361, preto 20.

### Ako sa overovalo

- Scrapery Alza Mega výpredaj, Alza Dni, A3 Sport, Teta, Douglas, Pilulka a NAY bežali v malom s `--dry-run`.
- **Notino a Vivantis scraper nebežal.** Používajú maskovanie prehliadača proti ochrane pred robotmi. Stránky sme otvorili v bežnom prehliadači a čítaciu logiku skúsili na nich. Opravy Notina sú teda overené testami a na stránkach, nie celým behom.
- Alza Dni: 0 kódov, akcia sa skončila. Nie je to chyba.
- **„Dlho neoverené“ zliavy sa overiť nedali.** Verejný kľúč nevidí tabuľku `scraper_produkty`.

## Opravené

**Notino** (`scraper/src/notino-scraper.js`, test `scraper/test/notino-scraper.test.js`)
- Produkt sa uloží len vtedy, keď je známa pôvodná cena a percento k nej sedí (odchýlka do 2 bodov). Rodial 8592 mal cenu iného odtieňa: web 48,90 €, v skutočnosti 17,00 € z 32,80 €.
- Prednosť má označená preškrtnutá cena v HTML pred textom stránky.
- Odtieň produktu, ktorý už ten istý beh spracoval, sa preskočí. Duplicity medzi rôznymi behmi to nerieši.

**NAY bazár** (`scraper/src/nay-bazar-scraper.js`, test `scraper/test/nay-bazar.test.js`)
- Overenie prehliadača alebo úplne prázdny výsledok teraz končí riadkom `STOP: NAY` a kódom 2.
- Zber tým nezačal fungovať. Na webe je teraz 0 produktov z NAY a scraper nie je v nočnom behu. Cesta je [pasívny DOM zberač](pasivny-dom-zberac.md).

**Dátum platnosti** (`scraper/src/recheck.js`, test `scraper/test/recheck-platnost.test.js`)
- Denná kontrola prepisovala zľavám bez kódu koniec na dnes + 7 dní, aj keď ho e-shop uviedol. Teta: skutočný koniec 31. 12. 2026 (9×) a 3. 1. 2027 (7952), web mal 4. až 6. 1. 2027.
- Teraz platí dátum z e-shopu (Teta, Pilulka, Alza), ktorý si scraper uložil do Skenera. Pri Pilulke a Alze sa verí len záznamom od 15. 12. 2026, staršie mohli mať vymyslený dátum. Ostatné e-shopy sa predlžujú ako doteraz.
- Riadky na webe sa opravia samy pri prvej dennej kontrole po nasadení. Overené testami, ostrý beh sa nespúšťal.

Testy: 271 prešlo, 0 zlyhalo (z toho 12 nových).

## Chyby v spoločnom kóde (okrem bodu 1 len popis)

1. **Dátum platnosti v `recheck.js`:** opravené, pozri vyššie.
2. **Odkaz na odtieň, `web/index.html` r. 2531.** Karta ukazuje cenu najlacnejšieho odtieňa, tlačidlo „Kúpiť v e-shope“ však vedie na `odkaz_url` iného. Návrh: použiť adresu variantu, ktorého cena sa ukazuje. `odkaz_url` v scraperi nemeniť, páruje sa podľa neho s existujúcimi riadkami. Týka sa 41 riadkov Notina s odkazom mimo variantov a k tomu 8419, 8516, 8558, 8593, 8954.
3. **`po-behu.js`, varianty.** Neobnovuje varianty na webe (preto vypredané veľkosti) a `cenaNaWeb` prepíše cenu vlastného variantu najnižšou.
4. **Spájanie rôznych produktov** (`zluc-staging`): spojí napríklad kraťasy s tielkom.
5. **Zaokrúhľovanie `Math.round`** pustí na web aj 39,5 %. Teraz ide o 26 riadkov A3 Sport, 14 Alza a 7 Sport Vision. A3 pri nich ukazuje 39 %.
6. **Recheck neopraví** riadky bez `povodna_cena`, preto sa Rodial neopravil sám.
7. **Alza:** Mega výpredaj neoveruje dostupnosť na stránke produktu a recheck sa k zľave dostane raz za 5 dní.

## Riadky na ručnú kontrolu (id v tabuľke `zlavy`)

Spolu je aktívnych 3622 zliav. Žiadna nemá uložené percento pod 40, nesprávne vypočítané percento, prešlý termín ani rovnakú adresu ako iná.

**Stiahnuť alebo opraviť**
- Alza 10361 Retlux RXL 206: nedostupné
- Notino 8592 Rodial: zlá cena; 8410 MOOD: predaj ukončený
- Notino, odkaz otvorí inú cenu: 8597 Danessa (22,50 → 45,90 €), 8398 OPI (6,40 → 9,10 €), 8451 Buxom (5,50 → 6,80 €), 8473 Inika (32,90 → 52,00 €), 199 Huda MultiDew (13,20 → 13,50 €)
- Notino 8419 PMD: cena sedí, ceny variantov nie
- A3 Sport, zle spojené: 5959, 6793, 8258; sporné: 5753, 6313, 6862
- A3 Sport, cena vyššia než najlacnejší variant: 5533, 5753, 5959, 6313, 6793, 6862, 7085, 8258
- A3 Sport, vypredané veľkosti: 5602, 5869

**Pozrieť očami**
- Douglas 10471 Clinique: 48,94 € z 210 € (76 %). Stránka to tak naozaj ukazuje, pôvodná cena je však podozrivá.
- Pilulka 8679, 8680, 8706, 8718: vysoké zľavy, ktoré sa nedali overiť
- Teta 2518, 2579, 7986: cena je vyššia než najnižšia za 30 dní (napr. Ariel 23,49 oproti 18,49 €)

**Drobnosti**
- Alza bez obrázka: 9782; bez kategórie alebo podkategórie: 55, 58, 83, 84, 2648, 2680
- Rovnaký názov aj cena, Alza (často iná farba): 2690/10185, 3463/10429, 3533/10399, 3647/10164/10202, 9505/10405, 9898/10172
- Duplicity Notino: 8402/9208, 8418/8940, 8493/8749, 8513/8736, 8565/8579, 8597/10379
- Douglas: 9009 (karta 50 %, stránka 46 %), 9033 (41 a 40 %), 9007 (počítané z nižšej pôvodnej ceny, na webe je teda menšia zľava)
- A3 Sport: 73 riadkov s akciou typu `bonus` bez vysvetlenia, napr. 9132
- A3 Sport medzi 39,5 a 40 %: 4217, 4812, 5208, 5369, 5446, 5507, 5524, 5526, 5833, 5871, 6762, 6772, 6775, 6783, 6785, 6786, 6791, 6792, 6794, 7302, 8286, 9088, 9131, 9150, 9159, 9197

## Vivantis (vypnutý, nič sa nemenilo)

| Kód | Zľava | Na čo | Do kedy |
|---|---|---|---|
| `GLOW` | 20 až 30 % | Posledné kusy, 6 259 produktov | 31. 1. 2027 |
| `FURIOSA20` | 20 % | šperky Furiosa | nezistené |
| `10VIVA` | 10 % | vybrané produkty, vyše 10 000 | do vypredania |

- **Kód sa ráta z aktuálnej predajnej ceny**, nie z odporúčanej. Samotný kód teda dnes na 40 % nestačí.
- 40 % vyjde len oproti odporúčanej maloobchodnej cene, a aj to nie vždy:
  - Serge Lutens: odporúčaná 111,80 €, predajná 67,50 €, s `10VIVA` 60,80 €. To je 46 % z odporúčanej, ale 10 % z predajnej.
  - Kalendár Rituals: odporúčaná 101,10 €, predajná 99,50 €, s `GLOW` 69,70 €. To je 31 %, resp. 30 %.
- **Na webe stále visí 73 starých zliav z Vivantisu.** Scraper stojí približne od 5. až 13. 12. a recheck pri nich kontroluje len dostupnosť. Z 8 skontrolovaných sa cena líši pri 7, väčšinou o menej než 1 €. Najhoršie je 115 Rabanne (24,40 € zo 141,90 €, 100 ml je vypredané) a 2653 (55,90 oproti 60,80 €). Ďalšie: 95, 109, 146, 2629, 2641.
- **Vymyslené kódy v 8 riadkoch:** 2632 VICTORIA, 2645 DIESEL, 2646 LAURA, 2649 a 2669 BESTSELLER, 2658 DOLCE, 2663 CUBA, 2671 ORIFLAME. `adapters/vivantis.js` berie ako kód hocijaké slovo po „kódom“. Opraviť pred prípadným zapnutím.
