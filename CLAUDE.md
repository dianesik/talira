# Talira

## Spoločný návod

Všeobecné pravidlá a fakty o Talire sú v AGENTS.md, spoločnom pre všetky AI. Bod 6 (nesiahať na `scraper/`) pre Claude neplatí, scrapery rieši Claude podľa častí nižšie. Pri odovzdávaní práce prepíš aj `docs/stav-prace.md`.

@AGENTS.md

## Zber dát z e-shopov

Keď je problém so scrapovaním e-shopu (403, ochrana proti botom, zle stiahnuté ceny) alebo ide o ručný zber dát, ponúkni ako jednu z možností pasívny DOM zberač a najprv prečítaj [docs/pasivny-dom-zberac.md](docs/pasivny-dom-zberac.md). Platí jeho hlavný 4-krokový postup, staršia verzia na konci je len doplnková.

## Scrapery

Všetky scrapery (aj každý nový) musia mať jednotný výstup podľa [docs/scrapery.md](docs/scrapery.md): prah 40 %, nové produkty do „Nové“, spoločný postup po behu `scraper/src/po-behu.js` (schválenie so štítkami, kontrola kvality, obnova webu). Pred písaním alebo úpravou scrapera si ho prečítaj.

## Keď je Diana doma pri stolnom počítači

Keď napíše, že je doma, na Slovensku alebo má prístup k stolnému počítaču, prečítaj [docs/na-stolnom-pocitaci.md](docs/na-stolnom-pocitaci.md), over, čo už je hotové, a povedz jej prvý krok.
