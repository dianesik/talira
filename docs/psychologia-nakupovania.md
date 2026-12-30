# Psychológia nakupovania a Talira

Stav k 28. 12. 2026. Body 1, 3, 4, 5 a 6 sú naprogramované (nenasadené, 29. 12.). Bod 2 čaká na údaje, z bodu 3 ostávajú e-maily.

**Zásada:** pomáhame človeku rýchlejšie nájsť dobrú zľavu a veriť jej. Netlačíme ho do nákupu, ktorý nechce.

**Ako veľmi štúdiám veriť:** efekty psychologických „postrčení“ bývajú v praxi oveľa menšie než v článkoch. V 126 pokusoch v praxi to bolo priemerne +1,4 percentuálneho bodu, vo vedeckých časopisoch +8,7 ([DellaVigna a Linos](https://www.nber.org/system/files/working_papers/w27594/w27594.pdf)). Čísla nižšie sú preto smer, nie sľub. Väčšinu štúdií sme čítali ako abstrakt alebo zhrnutie, nie celé.

## Čo z Amazonu áno a čo nie

| Čo robí | Čo o tom vieme | Talira |
|---|---|---|
| Menej krokov k nákupu | Zákazníci jedného ázijského e-shopu po zapnutí nákupu na jeden klik míňali o 28,5 % viac. Porovnanie pred a po, bez kontrolnej skupiny ([Cornell](https://news.cornell.edu/node/325992)). | Áno: čo najkratšia cesta k zľave |
| Odporúčania | Pokus v kníhkupectve: +12,4 % ochota kúpiť ([Li, Grahl, Hinz](https://pubsonline.informs.org/doi/fpi/10.1287/isre.2021.1074)). Pri Amazone by však aspoň 75 % kliknutí na odporúčania nastalo aj bez nich ([Sharma a kol.](https://arxiv.org/abs/1510.05569v1)). | Áno, s rozumným očakávaním |
| Zavádzajúce prihlásenie do Prime a ťažké zrušenie | Vyrovnanie za 2,5 miliardy dolárov s americkým úradom FTC, Amazon vinu nepriznal ([Jurist](https://www.jurist.org/news/2025/09/ftc-settles-amazon-prime-deceptive-practices-suit-for-2-5b/)). | Nie. Platí aj pre budúce predplatné: zrušiť sa musí dať rovnako ľahko ako objednať |

## Ako ľudia hľadajú

Návštevy e-shopov sa delia na štyri typy: idem kúpiť konkrétnu vec, porovnávam, len si prezerám pre radosť, zbieram informácie ([Moe a Fader](https://faculty.wharton.upenn.edu/wp-content/uploads/2012/05/Moe-Fader-Conversion-Mgmt-Sci-2004.pdf)). Náš odhad: na Taliru chodia hlavne ľudia, ktorí si prezerajú, a hľadanie a filtre slúžia tým ostatným.

## Návrhy podľa poradia

### 1. Rozumné poradie „Odporúčané“ (najväčší prínos)

- **Predtým:** poradie sa každý deň náhodne zamiešalo, len obľúbené kategórie a značky idú dopredu. Pri vyše 5 000 zliavach (16. 12.) a 24 na stránke väčšinu nikto neuvidí a hore sa dostane hocičo.
- **Výskum:** poradie rozhoduje o tom, na čo ľudia kliknú; či potom kúpia, už závisí od samotnej ponuky ([Ursu 2018, pokus na Expedii](https://ideas.repec.org/a/inm/ormksc/v37y2018i4p530-552.html)). Výber zaťažuje najmä neprehľadnosť, časový tlak a to, že človek nevie, čo chce ([Kellogg](https://insight.kellogg.northwestern.edu/article/what-predicts-consumer-choice-overload)); samotný počet možností nemusí ([Scheibehenne a kol.](https://ideas.repec.org/a/oup/jconrs/v37y2010i3p409-425.html)).
- **Návrh:** body za obľúbenú kategóriu a značku, výšku zľavy, ušetrené eurá, čerstvosť a známu značku. Za sebou nikdy viac než 2 karty z jedného e-shopu alebo kategórie (šport bol 16. 12. 74 % ponuky). Trocha dennej obmeny ostane.
- **Hotové 28. 12. 2026:** kritériá a váhy sú v `web/poradie.js`, testy v `scraper/test/poradie.test.js`. Zľavy z odporúčanej ceny (Vivantis) nedostávajú body za percentá ani eurá. Pri zmene kritérií upraviť aj okno „Ako zoraďujeme zľavy“ v `web/index.html`.

### 2. „Prečo je to dobrá cena“

- **Dnes:** prečiarknutá cena a percentá od e-shopu. História cien sa zapisuje od 13. 12., návštevník ju nevidí.
- **Výskum:** pri „bolo/teraz“ si ľudia menej často vyberú najvýhodnejšiu ponuku a menej porovnávajú (simulácia, vyše 8 000 ľudí, [Citizens Advice](https://www.citizensadvice.org.uk/policy/publications/online-choice-architecture-and-vulnerability-understanding-the-impact-of/)). Overená cena je teda miesto, kde vie byť Talira poctivejšia než e-shopy. Či to zvýši dôveru, sme priamo doložené nenašli.
- **Návrh:** v detaile „Najnižšia cena, akú sme za 30 dní videli“, len keď to naše údaje naozaj ukazujú. Prvých 30 dní histórie bude 12. 1. 2027. Kontrola 29. 12.: históriu dlhšiu než 30 dní má len 42 z 3 644 aktívnych zliav, staré záznamy navyše môžu byť bez zľavy po kóde. Súvisí s B15 v `beta-checklist.md`.
- **Práca:** M.

### 3. Wishlist, ktorý povie, že vec zlacnela

- **Dnes:** cena pri uložení sa ukladá (`cena_pri_pridani`), ale ukáže sa až po skončení zľavy.
- **Výskum:** pripomenutie vecí v košíku zvýšilo mieru nákupu o 29,9 % oproti zacieleniu bez košíka, no príliš skoré pripomenutie môže uškodiť ([Luo a kol.](https://ximarketing.github.io/class/papers/retargeting.pdf), [Li a kol.](https://pubsonline.informs.org/doi/pdf/10.1287/isre.2019.0859)). Wishlist priamo netestovali.
- **Návrh:** „Od uloženia zlacnelo o 8 €“. E-mail až neskôr, len so súhlasom a len pri skutočnej zmene ceny.
- **Hotové 29. 12.:** text vo wishliste, len pri poklese aspoň o 0,50 €.
- **E-mail pripravený 30. 12.:** samostatný prepínač v Môj účet, spoločný e-mail s „Daj mi vedieť“ najviac raz denne. Pokles aspoň 5 % (najmenej 0,50 €, od 200 € stačí 10 €) oproti cene pri uložení alebo poslednej oznámenej cene. Treba migráciu `20261230_wishlist_zlacnenie.sql`.

### 4. Pri drahých veciach ukázať najprv eurá

- **Dnes:** nálepka je vždy v percentách.
- **Výskum:** pri drahších produktoch pôsobí lepšie suma než percentá. Pod 100 (dolárov) vyšiel opačný smer, ale nepreukázane ([González a kol. 2016](https://bvbvf1.bib-bvb.de/vufind/PrimoRecord/cdi_proquest_miscellaneous_1780145868)).
- **Návrh:** od 100 € na nálepke „−150 €“ a percentá menšie vedľa. Nie pri odporúčaných cenách a variantoch.
- **Hotové 29. 12.:** `TaliraCeny.stitky()` v `web/ceny.js`, hranica 100 € podľa pôvodnej ceny.

### 5. Podobné zľavy v detaile

- **Dnes:** detail je slepá ulica, dá sa len kúpiť alebo zavrieť.
- **Výskum:** odporúčania fungujú hlavne tým, že rozšíria okruh vecí, o ktorých človek uvažuje (Li, Grahl, Hinz, vyššie).
- **Hotové 29. 12.:** 4 zľavy z rovnakej podkategórie s cenou od polovice po dvojnásobok (`podobneZlavy()` v `web/index.html`).

### 6. Skutočný koniec zľavy

- **Dnes:** dátum konca vidno pri akciách, pri produkte nie, hoci ho niekedy poznáme (`platna_do`).
- **Výskum:** časové obmedzenie funguje najmä pri veciach, nad ktorými človek viac rozmýšľa ([131 štúdií, Barton a kol.](https://research.monash.edu/en/publications/scarcity-tactics-in-marketing-a-meta-analysis-of-product-scarcity/)). Odpočítavacie hodiny v inom pokuse nákupy preukázateľne nezvýšili ([Luguri a Strahilevitz](https://academic.oup.com/jla/article/13/1/43/6180579)).
- **Hotové 29. 12.:** v detaile „Zľava platí do…“, na karte „Platí do…“ posledné 3 dni. Pozor: `platna_do` samo osebe nie je skutočný koniec. Recheck ho pri zľavách bez kódu predlžuje o 7 dní, aj pri Tete a Notine. Dátum sa preto ukáže, len keď sa zhoduje s termínom prepojenej akcie e-shopu (`TaliraCeny.koniec()`), teraz pri 1 206 zľavách Alzy.

## Čomu sa vyhnúť

- **Falošné odpočítavanie, „posledné kusy“, „práve si to pozerá 12 ľudí“.** Nepravdivé tvrdenie o obmedzenom čase je na zozname zakázaných praktík (príloha 1 bod 11, [zákon 108/2024](https://static.slov-lex.sk/static/SK/ZZ/2024/108/20260927.print.html)). Agresívne triky navyše ľudí nahnevajú (Luguri a Strahilevitz). Klamlivé odpočítavanie sa našlo na 140 obchodoch z približne 11 000 ([Mathur a kol.](https://arxiv.org/pdf/1907.07032)).
- **Zaplatené miesto v poradí bez označenia** (tá istá príloha, bod 17).
- **Vymyslené recenzie alebo počty používateľov.**

**Na overenie s právnikom:** zákon žiada vysvetliť hlavné kritériá poradia, keď sa dá vyhľadávať v ponuke viacerých obchodníkov. Pravdepodobne sa to týka aj Taliry. S bodom 1 preto pridať krátke „Ako zoraďujeme zľavy“.

## Ako zistíme, či to pomáha

Spolu s bodom 1 sa v GoatCounteri anonymne počíta `otvoreny-detail`, `klik-do-eshopu` a `ulozene-do-wishlistu` (bez údaja, kto a ktorý produkt). Pri 5 účtoch (16. 12.) sa A/B test robiť nedá, výsledok by bol náhoda. Zatiaľ stačí sledovať, koľko otvorených detailov skončí kliknutím do e-shopu, a pýtať sa testerov.
