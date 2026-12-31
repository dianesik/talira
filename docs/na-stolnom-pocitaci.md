# Čo spraviť, keď je Diana doma pri stolnom počítači

Zoznam pre Claude aj Dianu. Stav k 30. 12. 2026. **Postup pre Claude:** najprv over, čo už je hotové, potom veď Dianu po jednom kroku, bežnou rečou. Hotové kroky tu odškrtni.

## Hotové

- [x] Migrácia `20261229_upozornenia.sql`.
- [x] Migrácia `20261230_wishlist_zlacnenie.sql` (30. 12. overené, stĺpec v databáze je).

## 1. Ešte na notebooku

Vetvy z 30. 12. sú len na notebooku. Kým sa nepošlú na GitHub, stolný počítač ich neuvidí.

- [ ] Zlúčiť hotové vetvy `claude/…` a naraz nasadiť, len na Dianin pokyn. E-maily o wishliste sú vo vetve `claude/wishlist-emaily-147c80`.
- [ ] Skontrolovať ostatné vetvy z 30. 12., či nemajú vlastné migrácie alebo kroky pre stolný počítač, a doplniť ich sem.
- [ ] Doplniť vetu o dvoch súhlasoch do `web/ochrana-udajov.html`, riadok „E-maily o zľavách“ (Diana ju ešte neschválila): „Súhlas dávate zvlášť pre e-maily o zlacnení produktov z wishlistu a zvlášť pre e-maily o sledovaných značkách a kategóriách. Pri každom evidujeme dátum súhlasu a odhlásenia. Odkaz v e-maile odhlási oboje.“

## 2. Na stolnom počítači

Nočné úlohy bežia z `C:\Users\Dia\Projekty\talira-prevadzka` (vetva `prevadzka`).

- [ ] Pozrieť, či počítač beží a plánovač sa ozýva (admin → Nastavenia → Nočný beh).
- [ ] Stiahnuť nový kód do `talira-prevadzka`: najprv `git status` (nič cudzie neprepísať), potom `git pull --ff-only origin master`. Zistiť, prečo sa nestiahol sám (`scraper/logs/`, `NOC_BEZ_PULL`).
  - Zistené 31. 12. z denníka: od 29. 12. každé stiahnutie padá na „Not possible to fast-forward“. Vo vetve `prevadzka` sú teda commity, ktoré nie sú v `master`. Najprv `git fetch` a `git log origin/master..HEAD`, pozrieť, čo v nich je, a až potom zlúčiť. Nič nezahadzovať bez Dianinho súhlasu. Dovtedy tam beží starší kód.
- [ ] Ak sa zmenil `scraper/package-lock.json`, spustiť v `scraper/` `npm ci`.
- [ ] Diana sama vloží `RESEND_API_KEY=…` do `talira-prevadzka/scraper/.env`. Kľúč má v `scraper/.env` na notebooku. Neposielať ho do chatu ani na GitHub.
- [ ] Do 15 minút sa má v Nočnom behu objaviť vypnutá úloha „Upozornenia pre ľudí“.
- [ ] Náhľad, ktorý nič nepošle: v `talira-prevadzka/scraper` spustiť `node src/upozornenia.js` a pozrieť počty.
- [ ] Keď počty sedia, Diana úlohu zapne na každý deň a nastaví čas po kontrole cien (Recheck zliav).
- [ ] Na druhý deň pozrieť históriu behov, či skončila v poriadku.

Nočný beh ani recheck nespúšťať ručne bez Dianinho pokynu.
