# Talira – checklist pred uzavretou betou

Audit z 2. 12. 2026, `master` = `origin/master` = `7b991a1`. Pri audite sa nemenil kód ani databáza (z DB sa len čítalo). Pribudol iba tento súbor.

> Bloky A–G sú nasadené (PR #18–#22). Otvorené sú len riadky s ☐.

**Hosting:** Netlify (`netlify.toml`, `netlify/functions`, DNS `www.talira.sk` → `bohatibezpenazi.netlify.app`).

**Nasadzovanie (od 2. 12.):** commity len lokálne, jedno spoločné zlúčenie na konci (Netlify kredity: 15 za produkčné nasadenie).

**Závažnosť:** 🔴 blokuje betu · 🟠 dôležité · ⚪ neskôr
**Odhad práce:** S = do 1 h · M = pol dňa · L = 1–2 dni

## Navrhované poradie blokov

1. **A – Bezpečnosť** (malé opravy s veľkým dopadom)
2. **B – Dáta a scrapery**
3. **C – Účty a uzavretá beta**
4. **D – Texty a pravdivosť sľubov**
5. **E – Právne**
6. **F – UX a vizuál**
7. **G – Spätná väzba a meranie**

Oproti zadaniu je bezpečnosť prvá. Texty idú pred právne, lebo dokumenty sa dajú zosúladiť až vtedy, keď je jasné, ktoré funkcie ostávajú.

---

## A. Bezpečnosť

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | A0 | **Nájdené cez A3:** do `zlavy`, `eshop_akcie`, `eshopy`, `eshop_recenzie`, `nastavenia` mohol zapisovať a mazať ktokoľvek (politiky `true`). Opravené v DB 2. 12. Kontrola dát: žiadne skripty ani zjavne cudzie domény; podvrhnuté ceny sa takto zistiť nedajú. | 🔴 | hotovo |
| ☑ | A1 | `referral_codes` verejne čitateľné. Opravené v DB, overené (anon vidí 0). | 🔴 | hotovo |
| ☑ | A2 | `sport_vylucene_znacky` mohol meniť každý prihlásený. Opravené v DB. | 🔴 | hotovo |
| ☑ | A3 | Výpis `pg_policies` skontrolovaný. | 🔴 | hotovo |
| ☑ | A4 | AI zoznam vyžaduje prihlásenie, má limit 20 denne, model Gemini nahradený. Overené na náhľade, zlúčené (PR #18). | 🔴 | hotovo |
| ☑ | A5 | Omyl v audite: `connect-src` už `'self'` obsahuje. | – | netreba |
| ☑ | A6 | Na web ide len `dist/`. Overené na náhľade. | 🔴 | hotovo (zlúčené 2. 12.) |
| ☑ | A7 | `navstevy` len pre admina. Chýba ešte `GOATCOUNTER_API_TOKEN` (G2). | 🟠 | hotovo (zlúčené 2. 12.) |
| ☑ | A8 | `admin.html` kontroluje `is_admin`. Overené na náhľade. | 🟠 | hotovo (zlúčené 2. 12.) |
| ☑ | A9 | Používateľ si v profile mení len osobné údaje. SQL spustené a overené, PR #19. | ⚪ | hotovo |
| ☐ | A10 | **Odložené 2. 12., treba raz dokončiť (najneskôr pred predplatným):** „len pre členov“ je iba presmerovanie vo frontende; `zlavy`, archív, história cien a katalóg sú verejne čitateľné. | ⚪ | M |
| ☐ | A11 | **Odložené 2. 12., treba raz dokončiť:** GitHub repo je verejné (dôvod: Netlify pri súkromnom repe odmietal buildy pre viacerých autorov). V súboroch ani histórii sa kľúče nenašli. | ⚪ | S |
| ☑ | A12 | `supabase-js` zafixovaný na 2.120.0 s kontrolou integrity; `admin.html` ošetrený (odkazy len http/https, údaje nejdú do JS v atribútoch). Verziu treba občas ručne zvýšiť. | ⚪ | hotovo (zlúčené 2. 12.) |

**V poriadku:** vo frontende je len `sb_publishable_` kľúč; anon nevidí `profiles`, `wishlist`, `scraper_produkty`, `nastavenia`, `admin_users`; admin funkcie v DB kontrolujú `is_admin()`.

## B. Dáta a scrapery

**Stav DB 2. 12.:** 456 aktívnych zliav (Alza 357, Teta 79, Vivantis 20), 1812 neaktívnych. Aktívne po termíne: 0. Pod 40 %: 0. Rovnaká URL dvakrát: 0. Bez obrázka: 0. Testy scraperov: 101/101.

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☐ | B1 | **Odložené (rozhodnutie 2. 12.).** Nočný beh nebeží: úlohy boli jednorazové. | 🔴 | M |
| ☐ | B2 | **Vypredané zľavy nikto nestrháva**, keďže recheck sa nespúšťa. | 🔴 | S (po B1) |
| ☑ | B3 | Recheck pri Alza kupóne prepočíta cenu po kóde a stiahne zľavu pod 40 % alebo s neplatným kódom. PR #20. | 🔴 | hotovo |
| ☐ | B4 | Upozornenia e-mailom nefungujú: v `scraper/.env` chýba `SMTP_USER`/`SMTP_PASS`. Alert ostane len ako súbor. | 🔴 | S (heslo aplikácie zadá majiteľka účtu) |
| ☐ | B5 | Poistka nezachytí, ak nočná úloha vôbec nezačne (vypnutý PC). Chýba kontrola „posledný úspešný beh“. | 🟠 | M |
| ☑ | B6 | Rozhodnuté: publikovanie ostáva ručné, `AUTO_PUBLISH` vypnuté. | 🟠 | netreba |
| ☑ | B7 | Zaradenie produktov sa kontroluje ručne pred publikovaním (v samostatnom vlákne k scraperom), osobitná vzorka netreba. | 🟠 | netreba |
| ☐ | B8 | Parfémy sú v DB pod dvoma názvami (`Parfum` 20, `Parfémy` 10). Web ich spája. Zjednotenie je úprava dát, najprv návrh. | ⚪ | S |
| ☐ | B9 | 2 dvojice rovnaký e-shop + názov (rôzne URL), skontrolovať ručne. | 🟠 | S |
| ☐ | B10 | Dočasne (2. 12.): Vivantis zľavy sa publikujú s popisom „oproti odporúčanej cene“, bez „ušetríte“ (`ceny.js`). **Cieľ:** porovnávať s priemernou cenou z viacerých e-shopov. Bežiaci pás ukazuje percento bez popisu. | 🟠 | L (cieľ) |
| ☐ | B11 | Alza: 357 z 456 zliav platí len s kódom `ALZADNI50` do 23. 12. Po tomto dni ostane približne 99 zliav (a menej, ak sa nebude scrapovať). | 🔴 | rozhodnutie |
| ☑ | B12 | Neaktívne Notino zľavy boli ručné upratovanie v admine (potvrdené 2. 12.). Pozn.: schválený produkt, ktorý scraper znova nájde so zľavou od 40 %, sa zapne sám. | 🟠 | vysvetlené |
| ☑ | B13 | Sync má poistku a nezapína neaktívne zľavy (PR #20). Pozn.: ceny po recheck ešte prepíše staršou cenou zo skenera. | 🟠 | hotovo |
| ☐ | B14 | 18 zliav Teta má platnosť do 2. 12. a bez behu scrapera sa neobnovia. | 🟠 | vyrieši B1 |
| ☐ | B15 | Porovnanie s vlastnou históriou cien (30 dní) neexistuje. | ⚪ | L |

## C. Účty a uzavretá beta

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | C1 | **Rozhodnutie 2. 12.:** počas bety otvorená registrácia, všetko zadarmo, nutný účet. Pozvánky sa nerobia. | – | netreba |
| ☑ | C2 | Vlastné SMTP (`noreply@talira.sk`). Farebné šablóny v Supabase; obrázky v úložisku `dokazy/emaily` – nemazať. Sledovať, či e-maily nepadajú do spamu. | 🔴 | hotovo |
| ☑ | C3 | Registrácia, potvrdenie, prihlásenie a obnova hesla vyskúšané s reálnou schránkou. | 🔴 | hotovo |
| ☑ | C4 | Zrušenie účtu v „Môj účet“, vyskúšané. | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | C5 | Úprava osobných údajov a zmena hesla v „Môj účet“. | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | C6 | „Späť“ z Podmienok a Zásad vedie prihlásených na zľavy. | 🟠 | hotovo (nasadené 2. 12.) |
| ☑ | C7 | Prihlásený ide zo vstupnej stránky rovno na zľavy. | 🟠 | hotovo (nasadené 2. 12.) |
| ☑ | C8 | Kratšia registrácia (meno, e-mail, heslo, potvrdenie 16+ a podmienok). | 🔴 | hotovo (nasadené 2. 12.) |

## D. Texty a pravdivosť sľubov

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | D1 | Web tyká (rodovo neutrálne), Podmienky a Zásady vykajú. | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | D2 | Sľuby upozornení a vymyslené ceny v ukážke odstránené. | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | D3 | „Každé ráno“ a „overené“ odstránené. | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | D4 | Veta o „členoch Taliry“ prepísaná. | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | D5 | Úvod hovorí o všetkých kategóriách. | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | D6 | Prepínač „Pre mňa“ filtruje podľa kategórií a značiek. Rozpočet zatiaľ nevyužitý. | 🟠 | hotovo (nasadené 2. 12.) |

## E. Právne

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | E1 | Návrhový box, ružové miesta a interné poznámky odstránené z webu. | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | E2 | Zásady uvádzajú Google Gemini. | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | E3 | Doplnení poskytovatelia (Supabase, Netlify, Resend, Google, GoatCounter, Hostcreators). | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | E4 | Nefunkčné veci (SMS, upozornenia, predplatné) z dokumentov vypustené. Verzia 1.1. | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | E5 | Uvedené meno prevádzkovateľky a info@talira.sk. Adresa a IČO po zápise živnosti. | 🔴 | hotovo (nasadené 2. 12.) |
| ☑ | E6 | Políčko 16+ a súhlas; ukladá sa dátum a verzia. | 🟠 | hotovo (nasadené 2. 12.) |
| ☑ | E7 | Podmienky zladené so skutočnosťou. | 🟠 | hotovo (nasadené 2. 12.) |

### Návrh k E1 (bez vymýšľania údajov)

1. Odstrániť box `.poznamka-navrh` a ružové zvýraznenie.
2. Odseky o veciach, ktoré neexistujú (predplatné, SMS, platobná brána, účtovníctvo, provízie), vybrať z verejnej verzie a odložiť do `docs/pravne/`.
3. Chýbajúce údaje prevádzkovateľa nahradiť vetou, že ide o skúšobnú verziu, a skutočným kontaktom (po rozhodnutí E5). Interné poznámky nedávať ani do HTML komentárov, sú verejne viditeľné.
4. Finálny text až po IČO a kontrole právnikom.

### Overiť pred ostrým spustením (s právnikom / po IČO)

- [ ] adresa prevádzkovateľa a IČO (dnes meno a info@talira.sk)
- [ ] zmluvy o spracúvaní (čl. 28) so Supabase, Netlify, Resend, Google, GoatCounter, Hostcreators
- [ ] či bezplatná verzia Gemini nepoužíva texty na trénovanie
- [ ] mechanizmus prenosu mimo EÚ pri jednotlivých poskytovateľoch
- [ ] región Supabase a lehota záloh
- [ ] či niektoré kupóny alebo odkazy prinášajú províziu (ak áno, musí to byť uvedené)
- [ ] predplatné, odstúpenie od zmluvy a platobná brána pred platenou verziou

### Zástupné miesta na doplnenie

- [ ] adresa webu
- [ ] dátum účinnosti (oba dokumenty)
- [ ] meno / obchodné meno
- [ ] adresa sídla / miesta podnikania
- [ ] IČO, DIČ, IČ DPH
- [ ] zápis v registri
- [ ] kontaktný e-mail (a e-mail pre súkromie)
- [ ] inšpektorát SOI: kraj a adresa
- [ ] veta o províznych odkazoch (ak budú)
- [ ] spôsob overovania pôvodnej ceny
- [ ] predplatné: obdobie, lehota na zrušenie, DPH
- [ ] formulár na odstúpenie od zmluvy
- [ ] kontrola odstúpenia právnikom (zákon č. 108/2024 Z. z.)
- [ ] región Supabase
- [ ] hosting
- [ ] poskytovateľ SMS
- [ ] platobná brána
- [ ] účtovník / účtovná firma
- [ ] mechanizmus prenosu mimo EÚ pri každom sprostredkovateľovi
- [ ] lehota záloh
- [ ] lehota bezpečnostných záznamov

## F. UX a vizuál

Prejdené: vstupná stránka (mobil, notebook), index a archív (náhľad bez prihlásenia; mobil resp. veľký monitor), detail produktu. Bez chýb v konzole, na mobile (375 px) bez vodorovného posunu, odkazy do e-shopu sa otvárajú v novej karte.

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | F1 | Karty majú sivý podklad so značkou, kým sa fotka načíta. | 🟠 | hotovo (nasadené 2. 12.) |
| ☑ | F2 | Počet e-shopov ráta len tie s produktmi. | 🟠 | hotovo (nasadené 2. 12.) |
| ☑ | F3 | Archív ukáže karty po prvej dávke. | 🟠 | hotovo (nasadené 2. 12.) |
| ☐ | F4 | Archív tvorí z veľkej väčšiny Šport (1675 z 1812, skončená akcia Sport Vision). | ⚪ | rozhodnutie |
| ☐ | F5 | Index: sporné akcie bez termínu („Platí do odvolania“) – overiť, že stále platia (Vivantis, Notino, Stylevana). | 🟠 | S |
| ☑ | F6 | Vyskúšané s prihláseným účtom na ostrom webe (2. 12.): wishlist, „Pre mňa“, nákupný zoznam, „Napíš nám“, správy v admine. | 🔴 | hotovo |
| ☐ | F7 | `overene-eshopy.html` je skrytá z menu, ale verejná a v `sitemap.xml`; v sitemap sú aj stránky vyžadujúce prihlásenie. | ⚪ | S |
| ☑ | F8 | Staré logo sa už nepublikuje (overené: 404). | 🟠 | hotovo (nasadené 2. 12.) |

## G. Beta

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | G1 | „Napíš nám“ + zoznam v admine; SQL spustené. | 🔴 | hotovo (nasadené 2. 12.) |
| ☐ | G2 | GoatCounter skript na stránkach je. Pozrieť v admine, aký dôvod ukazuje pri návštevnosti. | 🟠 | čaká na teba |
| ☐ | G3 | **Vrátiť sa neskôr (2. 12.):** zálohy databázy. Supabase zálohy sú platené; návrh: vlastný skript, ktorý raz týždenne stiahne tabuľky do priečinka mimo gitu a drží posledných 8. Neskôr automaticky s nočným behom. | 🟠 | S |

## Čo čaká na rozhodnutie

1. Nočný beh scraperov (B1, B2, B14) – odložený.
2. Alza: čo po 23. 12., keď skončí kód (B11).
3. Archív plný športu (F4).

## Neskôr: predplatné (po bete, zatiaľ neprogramovať)

- Pár blízkych ľudí: prístup vždy zadarmo (účty sa im vytvoria a označia).
- Ostatní: 1. mesiac zadarmo, potom platené.
- Za pozvanie nového zákazníka ďalší mesiac zadarmo.
- Predtým treba živnosť/IČO, platobnú bránu, podmienky a skutočné uzamknutie obsahu (A10).
