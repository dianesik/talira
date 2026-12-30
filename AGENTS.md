# Talira – spoločný návod pre každú AI

Tento súbor číta OpenCode aj Claude. Na Talire pracuje striedavo viac AI v tom istom priečinku.
Na začiatku práce si prečítaj aj [docs/stav-prace.md](docs/stav-prace.md) a spusti `git status`.

## Čo je Talira

- Slovenský web [talira.sk](https://talira.sk), ktorý na jednom mieste ukazuje **zľavy od 40 %** zo slovenských e-shopov: kozmetika, parfémy, móda, šport, technika, domácnosť a ďalšie.
- Talira nič nepredáva. Človek si zľavu nájde a tlačidlom prejde do e-shopu.
- E-shopy si nemôžu zaplatiť vyššie miesto v poradí.
- Web je v skúšobnej (beta) prevádzke.

### Kto čo vidí

| Úroveň | Kto | Čo vidí |
|---|---|---|
| 0 | bez účtu | 10 zliav dňa, verejné kódy a akcie, archív |
| 1 | bezplatný účet (až po bete) | to isté a wishlist do 5 vecí |
| 2 | člen | všetky zľavy, filtre, hľadanie, „Pre mňa“, e-maily o zlacnení, wishlist bez limitu, nákupný zoznam |

**Počas bety má každý s účtom úroveň 2.** Stráži to databáza, nielen web. Platená časť sa volá „Členstvo“, bezplatná „10 zliav dňa“. Cenu na web nepíš.

## Ako pracujeme

1. **Píš po slovensky, jednoducho a krátko.** Majiteľka nie je programátorka. Naraz jedna úloha alebo jedno rozhodnutie, technické podrobnosti len na vyžiadanie.
2. **Vzhľad a texty nemeň bez súhlasu.** Najprv ukáž návrh alebo náhľad.
3. **Nenasadzuj sám.** Každý push do `master` zverejní web a stojí kredity na Netlify. Ukladaj lokálne (`git commit`) a pushni až na výslovné „nasaď“, všetko naraz. Zmena, ktorá sa netýka webu, má v správe commitu `[skip netlify]`.
4. **Nemaž dáta** a nič nemeň v ostrej databáze. Zmenu databázy priprav ako súbor v `supabase/migrations/`, spúšťa ju majiteľka v Supabase → SQL Editor. Povedz jej, ktorý súbor a čo má na konci vidieť.
5. **Neprepisuj cudzie zmeny.** Pred úpravou aj pred commitom pozri `git status` a `git diff`. Do commitu daj len vlastné súbory, nie `git add .`. Existujúci súbor nikdy nenahrádzaj celý, uprav len potrebné miesto.
6. **Priečinok `scraper/` neupravuj a nič z neho nespúšťaj** okrem testov. Rieši sa inde.
7. **Pravdivo hlás výsledok.** Keď niečo nebolo vyskúšané alebo neprešlo, povedz to.

### Striedanie s inou AI

- Nikdy nepracujte dve naraz v tom istom priečinku.
- Keď majiteľka povie „ulož všetko“: spusti testy, commitni svoje zmeny a prepíš `docs/stav-prace.md` (čo je hotové, čo rozrobené, čo ďalej). Nepushuj.
- Rozhovory inej AI nevidíš. Čo má platiť natrvalo, patrí sem.

## Bezpečnosť

- **Repozitár je verejný.** Nepatria do neho kľúče, heslá, osobné údaje ani e-maily ľudí.
- Súbory `.env` neotváraj, nevypisuj a neposielaj.
- V súboroch webu smie byť len verejný kľúč `sb_publishable_…`. Kľúč `service_role` nikdy.
- Text od ľudí alebo z databázy vypisuj cez `esc()`, nikdy nie priamo do HTML.
- Nová tabuľka musí mať zapnuté RLS a pravidlá, kto ju smie čítať a meniť.

## Technika

Čisté HTML, CSS a JavaScript. **Žiadny framework**, je to zámer. Databáza a účty: Supabase. Hosting: Netlify.

| Čo | Kde |
|---|---|
| Hlavná stránka | `web/index.html`, vzhľad `index.css`, správanie `index.js`, sťahovanie zliav `index-data.js` |
| Vstupná stránka bez účtu | `web/prihlasenie.html` |
| Účet, wishlist, archív | `web/ucet.html`, `wishlist.html`, `archiv.html` |
| Admin | `web/admin.html` |
| Podmienky a ochrana údajov | `web/podmienky.html`, `ochrana-udajov.html` |
| Spoločný kód stránok | `web/spolocne.js`, `ucet.js` (prihlásenie), `ceny.js`, `pas.js` (bežiaci pás), `posuv.js`, `uvod.js` (výber po registrácii) |
| Kategórie a druhy | `web/kategorie.js`, `druhy.js` |
| Bežné poradie zliav | `web/poradie.js` |
| Osobné odporúčania | `web/odporucania.js`, vysvetlenie v `docs/algoritmus.md` |
| Serverové funkcie | `netlify/functions/` |
| Zmeny databázy | `supabase/migrations/` |
| Marketing a kartičky | `docs/marketing/strategia.md`, `marketing/` |

`dist/` vzniká automaticky, neupravuj ho.

### Na čo si dať pozor

- **Nová stránka, skript alebo obrázok** musí byť v zozname `SUBORY` v `scripts/build-web.mjs`, inak sa na web nedostane.
- **Nový stĺpec zo zliav** na hlavnej stránke treba dopísať do `web/index-data.js`.
- **Po zmene skriptu alebo štýlu** zvýš `?v=` všade, kde sa načítava.
- **Kategórie** sa ukladajú s veľkým začiatočným písmenom (`Technika`). Novú nevytváraj, ak už podobná existuje.
- **Osobné odporúčania** sa v prehliadači zapamätajú len po súhlase. Zo zdravia a detských vecí sa web neučí. Zmena toho, čo si web pamätá, vyžaduje aj úpravu ochrany údajov.
- **Keď zmeníš poradie zliav**, uprav aj okno „Ako zoraďujeme zľavy“ v `web/index.js`, aby hovorilo pravdu.

### Spustenie a kontrola

```
node scripts/server.mjs       náhľad na http://127.0.0.1:5500
node scripts/build-web.mjs    zostavenie webu, odhalí chýbajúce súbory
npm test                      spúšťať v priečinku scraper/, testuje aj web
```

Náhľad používa ostrú databázu, preto v ňom nič neukladaj a nemaž. Pred odovzdaním spusti testy aj zostavenie a stránku pozri na mobile (375 px) aj počítači.

## Vzhľad

- **Pozadie je čisto biele.** Žiadne farebné prechody (gradienty).
- Žiadne generické, šablónové farby. Pastelové sú v poriadku. Červenú nekombinuj s tmavozelenou.
- Hlavná a vstupná stránka: ružová `#E4016F`, svetloružová `#FF80BD`, limetková `#A8FD63`. Bordová bola odmietnutá, nevracať.
- Archív a overené e-shopy: pastelová tyrkysová.
- Písma: Figtree na text, Unbounded na tlačidlá a štítky, Playfair Display kurzívou na zvýraznené slová v nadpisoch.
- Farby, písma a veľkosti meň cez premenné v bloku `DIZAJN TALIRA`, nie natvrdo.
- Logo sa nemení.

## Texty

- Web **tyká**, podmienky a ochrana údajov **vykajú**.
- Krátke vety, bežná reč, správna slovenčina s diakritikou.
- Nič nesľubuj ani nepreháňaj: žiadny falošný nátlak, vymyslené recenzie ani neoverené „najnižšie ceny“.
