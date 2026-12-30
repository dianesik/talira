# Algoritmus odporúčaní

Zapojené do hlavnej stránky na vetve `claude/algoritmus-1f46e4`, **zatiaľ nenasadené**. Kód je v `web/odporucania.js`, zapojenie v `web/index.js` (časť ODPORÚČANIA PODĽA SPRÁVANIA) a `web/ucet.html`, testy v `scraper/test/odporucania.test.js`.

**Vyskúšať:** `node scripts/server.mjs 5505` a otvoriť `http://127.0.0.1:5505/ukazka-odporucania`. Ukážka číta skutočné zľavy, nič neukladá a na talira.sk sa nenasadí.

## Ako rozmýšľa

1. **Všíma si, čo človek robí.** Preklik do e-shopu znamená väčší záujem než otvorený detail, detail väčší než hľadanie alebo filter.
2. **Z toho odvodí témy:** kategóriu, podkategóriu, značku, e-shop, obvyklú cenu a pre koho produkty sú.
3. **Nezľakne sa jedného kliknutia.** Téma začne platiť, až keď má aspoň 3 body z aspoň 2 rôznych produktov alebo hľadaní. Opakované otváranie jedného produktu nepomôže.
4. **Mení web postupne.** Pri slabom profile sú z 10 kariet osobné 2, pri istom je celý začiatok osobný.
5. **Začiatok je osobný, potom to slabne** (na želanie Diany, 31. 12. 2026). Pri istom profile je z tém človeka prvých 20 kariet, potom z každej desiatky 9, 8, 8, 7, 6, 5, 4, 3 a od 101. karty 2. Pomer je vo `VAHY.mojich`.
6. **Zabúda.** Po 3 týždňoch má signál polovičnú silu, po 90 dňoch sa zmaže.

Nový človek má presne dnešné poradie. Kto má viac záujmov, dostane z každého toľko kariet, aký je silný. Výslovne vybrané kategórie a značky platia hneď a majú aspoň takú váhu ako najsilnejší naučený záujem.

O tom, či je zľava dobrá, naďalej rozhoduje `web/poradie.js`, a ten aj strieda e-shopy a kategórie. Nový súbor vyberá len to, ktoré zľavy sa do desiatky dostanú. Striedanie platí zvlášť pre osobné karty a zvlášť pre karty mimo profilu.

**„Toto ma nezaujíma“:** produkt hneď zmizne na 90 dní. Po druhom odmietnutí tej istej značky alebo podkategórie ide aj tá na koniec, ak o ňu človek inak neprejavil záujem. Kategória sa netrestá.

**Hranice:** skryté produkty miznú len v poradí „Odporúčané“, pri radení podľa ceny či zľavy ostávajú. Pri darčekoch pre iných sa web chvíľu mýli, kým záujem nezoslabne. Osobných je prvých 480 kariet (20 stránok). Váhy sú odhad, nie výsledok merania: pri pár účtoch sa A/B test robiť nedá.

## Váhy

Všetky sú na jednom mieste, v objekte `VAHY` na začiatku `web/odporucania.js`.

| Čo | Hodnota |
|---|---|
| Preklik / wishlist / detail / hľadanie / filter | 5 / 4 / 2 / 1,5 / 1 |
| „Toto ma nezaujíma“ (značka, podkategória) | −3, od −5 ide na koniec |
| Najviac z jedného produktu | 6 bodov |
| Polčas / zabudnutie | 21 / 90 dní |
| Kedy téma platí | 3 body a 2 rôzne zdroje |
| Istý profil (8 osobných kariet z 10) | 25 bodov |
| Najviac v desiatke | 3 karty jednej značky, 4 jednej podkategórie, ak je z čoho vyberať |
| Zhoda pri výbere karty | značka 3, podkategória 3, cena 1, pre koho 1, e-shop 0,5 |
| Obvyklá cena / pre koho | až od 3 / 4 produktov |

Strop jednej značky neplatí pre značku, ktorú si človek sám vybral.

**Rýchlosť** pri 5 000 zľavách: 76 ms, dnešné poradie 52 ms (najlepší čas v Node). Na zaťaženom počítači boli obe čísla niekoľkokrát vyššie. V prehliadači pri 3 084 zľavách 61 a 70 ms.

## Súkromie

**Čo sa pamätá:** druh signálu, deň (nie hodina), číslo produktu, kategória, podkategória, značka, e-shop, zaokrúhlená cena a pre koho produkt je. Najviac 200 signálov. **Nikdy nie hľadaný text.** Na server nejde nič. Každý účet má na spoločnom počítači vlastný profil.

**Z čoho sa neučí:** kategórie Zdravie a Deti, dámska hygiena, detská výživa a kozmetika, a produkty so slovami ako tehotenský, dojčenie, inkontinencia, chudnutie, akné, erotika či náboženské veci. Lekáreň sa nezapamätá ako e-shop. Takýto produkt nedostane ani naučené body, ani dôvod na karte. Výnimky:

- Kto si Zdravie alebo Deti sám vyberie v účte, zľavy z nich dostane.
- Pri „Toto ma nezaujíma“ sa uloží číslo skrytého produktu, aj keď je citlivý. Inak by sa nedal skryť.

Zoznam nie je dokonalý, slová treba dopĺňať. Údaj „pre koho“ môže nepriamo napovedať pohlavie človeka, preto sa ukazuje v profile a dá sa zabudnúť.

### Treba súhlas s ukladaním (na overenie s právnikom)

**Rozhodnuté 30. 12. 2026:** web sa pred zapamätaním záujmov raz opýta. Kým človek nesúhlasí, neuloží sa nič.

Uloženie iba v prehliadači znamená, že Talira profil nevidí. **Samo osebe však nestačí.** Podľa § 109 ods. 8 zákona 452/2021 treba súhlas na ukladanie do zariadenia, ak nie je nevyhnutné pre službu, o ktorú človek požiadal ([stanovisko úradu](https://www.teleoff.gov.sk/files/urad/odbory-oddelenia/odbor-statneho-dohladu-elektronickych-komunikacii/problematika-cookies/stanovisko-uradu-k-ziskavaniu-suhlasu/cookies-stanovisko_12-11-2025.pdf)). Naše podklady v `docs/pravne/` to vzťahujú aj na `localStorage`. Web by fungoval aj bez profilu, preto je bezpečnejšie predpokladať, že súhlas treba.

Ako je to spravené:

- **Bez súhlasu** (`preUcet` nenájde uložený profil) sa web učí len do zatvorenia alebo obnovenia stránky a záujmy neuloží.
- **Otázka** sa ukáže dole na stránke, až keď sa web niečo naučil a nie je otvorené žiadne okno. Obe tlačidlá sú rovnaké.
- **Zapamätať:** doterajšie záznamy sa uložia pod účtom v tomto prehliadači. Uložený profil je zároveň znakom súhlasu.
- **Nie, ďakujem:** uloží sa iba dátum, dokedy sa nepýtať (90 dní), bez účtu a bez záujmov. Inak by sa otázka vracala pri každom otvorení.
- **Vymazať a nepamätať si** v Môj účet zmaže profil a tiež sa 90 dní nepýta. Platí hneď aj v iných otvorených kartách. Zrušenie účtu profil zmaže len v prehliadači, v ktorom sa ruší.

### Synchronizácia medzi zariadeniami (nenaprogramovaná)

Priniesla by rovnaký profil na mobile aj počítači a prežila by vymazanie prehliadača. Cena: Talira by mala na serveri záznam o správaní konkrétneho človeka. Potrebovala by:

- samostatný dobrovoľný súhlas (nie ako súčasť podmienok), s rovnako ľahkým odvolaním,
- tabuľku, kde každý vidí len svoje, automatické mazanie po 90 dňoch a mazanie s účtom,
- posielať len výsledné témy, nie jednotlivé kliknutia,
- doplnené zásady a posúdenie právnikom.

Odporúčanie: zatiaľ nie, najprv overiť, či algoritmus ľuďom pomáha.

### Právne texty

Okno „Ako zoraďujeme zľavy“ je upravené. Zákon 108/2024 žiada zverejniť hlavné parametre poradia a ich vzájomný význam ([dôvodová správa](https://www.najpravo.sk/dovodove-spravy/rok-2024/dovodova-sprava-k-zakonu-c-108-2024-z-z.html)). Zásady ochrany údajov sú na vetve ako verzia 1.4 (časti 2, 4 a 6) a Diana ich 30. 12. 2026 **schválila**. Nasadiť ich treba naraz s algoritmom.

## Ako je zapojený

- **Pre koho:** len účet so všetkými zľavami (úroveň 2). Účet zadarmo má 10 zliav dňa bez zmeny a nič sa o ňom neučí.
- **Kde:** iba v poradí „Odporúčané“. Pri inom zoradení sa nemení nič a skryté zľavy sú tam vidieť.
- **Poradie sa mení** len pri načítaní stránky a zmene filtra. „Zobraziť ďalšie“, zavretie detailu ani skrytie zľavy karty nepreusporiada a „späť“ vráti pôvodné poradie.
- **Dôvod na karte** je len pri naučenej značke alebo podkategórii. Všeobecnejší dôvod je v detaile.
- **„Toto ma nezaujíma“** je v detaile a dá sa hneď vrátiť.
- **Hľadanie a filter** sa počítajú, až keď pri nich človek ostane 3 sekundy.
- **„Pre mňa“** ostáva ako predtým: ukáže len vybrané kategórie a značky, ľuďom s výberom sa zapína samo. Karty mimo profilu sa vtedy neukážu.
- **Vybrané záujmy bez zapnutého „Pre mňa“:** predtým išli najprv všetky vybrané zľavy, teraz ich ubúda podľa bodu 5 vyššie.
