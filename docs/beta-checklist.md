| ☑ | G1 | „Napíš nám“ + zoznam v admine. SQL spustené, nasadené 2. 12. (PR #22). | 🔴 | hotovo || ☐ | G2 | GoatCounter účet `talira` existuje a skript je na stránkach. Po nasadení pozrieť v admine, aký dôvod ukáže pri návštevnosti. | 🟠 | po nasadení || ☐ | G1 | Tlačidlo „Napíš nám“ pre prihlásených + zoznam v admine (Účty). Kód hotový, **treba spustiť `20261202_spatna_vazba.sql`**. | 🔴 | čaká || ☑ | F8 | Staré `logo.png` sa už nepublikuje. | 🟠 | hotovo (nasadené 2. 12.) || ☐ | F6 | Prejdené: filtre, hľadanie, zoradenie, kupóny „Ako na to“ (opravené „Zrušiť filtre“ pri prázdnom hľadaní). **Ostáva s prihláseným účtom po nasadení:** wishlist, Môj účet, „Pre mňa“, nákupný zoznam, živý web. | 🔴 | po nasadení || ☑ | F3 | Archív ukáže karty po prvej dávke; súhrnné čísla po načítaní všetkého. | 🟠 | hotovo (nasadené 2. 12.) || ☑ | F2 | Počet e-shopov ráta len tie s produktmi. | 🟠 | hotovo (nasadené 2. 12.) || ☑ | F1 | Kým sa fotka načíta, karta ukazuje sivý podklad so značkou. | 🟠 | hotovo (nasadené 2. 12.) || ☑ | E7 | Podmienky zladené so skutočnosťou (kategórie, kontrola pred zverejnením, odporúčaná cena). | 🟠 | hotovo (nasadené 2. 12.) || ☑ | E6 | Pri registrácii je políčko 16+ a súhlas; ukladá sa dátum a verzia (1.1). Po zrušení účtu sa záznam zmaže a zásady to tak uvádzajú. | 🟠 | hotovo (nasadené 2. 12.) || ☑ | E4 | SMS, upozornenia, predplatné a odstúpenie vypustené; odporúčací kód uvedený ako zatiaľ nepoužívaný. Verzia podmienok 1.1. | 🔴 | hotovo (nasadené 2. 12.) || ☑ | E3 | Doplnené Netlify, Resend, Google, GoatCounter, Hostcreators, Supabase. | 🔴 | hotovo (nasadené 2. 12.) || ☑ | E2 | Zásady uvádzajú Google Gemini. | 🔴 | hotovo (nasadené 2. 12.) || ☑ | E1 | Box „Návrh na kontrolu“, ružové miesta a interné poznámky odstránené z verejných stránok. | 🔴 | hotovo (nasadené 2. 12.) || ☑ | D6 | Prepínač „Pre mňa“ na indexe filtruje podľa uložených kategórií a značiek. Rozpočet zatiaľ nevyužitý. | 🟠 | hotovo (nasadené 2. 12.) |

Audit z 2. 12. 2026, `master` = `origin/master` = `7b991a1`. Pri audite sa nemenil kód ani databáza (z DB sa len čítalo). Pribudol iba tento súbor.

> Blok A je hotový (PR #18, #19). Odložené: A10 a A11.

**Hosting:** Netlify (`netlify.toml`, `netlify/functions`, DNS `www.talira.sk` → `bohatibezpenazi.netlify.app`).

**Nasadzovanie (od 2. 12.):** commity len lokálne, jedno spoločné zlúčenie na konci (Netlify kredity: 15 za produkčné nasadenie).

**Závažnosť:** 🔴 blokuje betu · 🟠 dôležité · ⚪ neskôr
**Odhad práce:** S = do 1 h · M = pol dňa · L = 1–2 dni

## Pozor pred prvým blokom

- Na tomto PC beží od 2. 12. 9:25 ručne spustený `vivantis-scraper.js` (zapisuje do DB). Nechať dobehnúť pred zásahmi do scraperov alebo schémy.
- Súbory plánovača `scraper/scheduler/plan-*.xml` ukazujú na iný počítač (`DESKTOP-D4UOQ4B`). Treba rozhodnúť, **ktorý jeden PC** robí nočný beh.
- Existujú ešte 2 worktree v `.claude/worktrees` a viaceré staré vetvy.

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
| ☐ | B6 | `AUTO_PUBLISH` je **vypnuté** (v `.env` nie je). Nové produkty sa publikujú ručne; 56 Vivantis čaká v stave `new`. Rozhodnúť, či pre betu ostane ručné publikovanie (odporúčam áno). | 🟠 | S |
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
| ☐ | C2 | Vlastné SMTP: nastavenie z repa nevidno. Ak je zapnutý predvolený Supabase e-mail, limit na betu nestačí. Overiť v dashboarde; slovenské šablóny e-mailov (vykanie). | 🔴 | M |
| ☐ | C3 | Registrácia, potvrdenie, prihlásenie, obnova hesla, odhlásenie neboli otestované s reálnou schránkou. Overiť aj povolené Redirect URL. | 🔴 | M |
| ☐ | C4 | **Zrušenie účtu neexistuje**, hoci ho sľubujú podmienky, zásady aj vstupná stránka („jedným klikom“). | 🔴 | M + funkcia |
| ☐ | C5 | „Môj účet“ vie len kategórie a značky. Chýba úprava a zmazanie osobných údajov, rozpočet, zmena hesla (zásady to sľubujú). | 🔴 | M |
| ☐ | C6 | Podmienky a zásady: „Späť“ aj logo vedú natvrdo na `prihlasenie.html`, aj pre prihlásených. | 🟠 | S |
| ☑ | C7 | Prihlásený ide zo vstupnej stránky rovno na zľavy (obnova hesla ostáva na mieste). Hotové lokálne, nasadí sa v spoločnom nasadení. | 🟠 | hotovo (nasadené 2. 12.) |
| ☐ | C8 | Kratšia registrácia: dnes povinné meno, priezvisko, e-mail, pohlavie, rok narodenia, heslo. Zásady pritom tvrdia, že tieto údaje sú dobrovoľné. **Návrh:** e-mail + heslo + potvrdenie 16+ a podmienok; zvyšok dobrovoľne v profile (závisí od C5). | 🔴 | M |

## D. Texty a pravdivosť sľubov

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☐ | D1 | Web tyká, dokumenty miešajú tykanie a vykanie. Prepísať na neutrálne vykanie: stránky, JS hlášky, funkcie, e-maily. Pomôcka: `docs/zmeny-texty-neutralny-rod.md`. | 🔴 | L |
| ☐ | D2 | Sľubované upozornenia (e-mail pri zlacnení, nákupný zoznam, wishlist) **neexistujú**. Odstrániť alebo označiť „pripravujeme“. | 🔴 | S |
| ☐ | D3 | „Overené každé ráno“, „Každý deň nové“, „Každé ráno vyberieme“ – nočný beh nebeží (B1). | 🔴 | S |
| ☐ | D4 | „Členovia Taliry o nich vedeli v deň, keď začali“ (2 miesta) – prepísať. Návrh: „Také zľavy často vydržia len pár dní.“ | 🔴 | S |
| ☐ | D5 | Vstupná stránka hovorí o kozmetike, parfémoch a starostlivosti, no z 456 zliav je v týchto kategóriách len 83 (zvyšok móda, technika, šport, domácnosť a iné). | 🔴 | S (rozhodnutie) |
| ☐ | D6 | Ďalšie sľuby na overenie: „vybrané podľa toho, čo vás baví“, rozpočet, personalizácia (preferencie sa ukladajú; či podľa nich index filtruje, treba otestovať), ukážka nákupného zoznamu s vymyslenými cenami pôsobí ako skutočná. | 🟠 | M |

## E. Právne

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☐ | E1 | Na webe je box „Návrh na kontrolu“, ružové `[…]` miesta a interná poznámka o províziách. Návrh nižšie. | 🔴 | M |
| ☐ | E2 | Zásady uvádzajú **Anthropic**, kód posiela text do **Google Gemini**. | 🔴 | S |
| ☐ | E3 | Chýba Netlify (hosting + funkcie, v texte je Cloudflare), GoatCounter, Google ako poskytovateľ AI. Overiť podmienky použitia údajov v bezplatnej verzii Gemini. | 🔴 | S |
| ☐ | E4 | Texty opisujú SMS, odporúčací program, upozornenia, predplatné, zrušenie účtu – nič z toho nefunguje (kód odporúčania sa generuje a ukladá, no nikde sa nepoužíva). | 🔴 | M |
| ☑ | E5 | Uvedené meno prevádzkovateľky a kontakt info@talira.sk (2. 12.). Adresa a IČO po zápise živnosti; potvrdiť s právnikom. | 🔴 | hotovo (nasadené 2. 12.) |
| ☐ | E6 | Súhlas: dátum a verzia sa **ukladajú** (3 z 3 profilov), čas berie server. Chýba zaškrtávacie políčko a potvrdenie veku 16+; po zmene textu zvýšiť `PODMIENKY_VERZIA`. | 🟠 | S |
| ☐ | E7 | Podmienky hovoria o „najmä kozmetike“ a o overovaní cien, čo treba zladiť s realitou (D5, B3, B10). | 🟠 | S |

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
| ☐ | F1 | Úvodné karty na vstupnej stránke sa pri prvom načítaní vykresľujú postupne, na chvíľu sú prázdne. Pridať zástupný obsah / prednačítanie. | 🟠 | S |
| ☐ | F2 | Počty: „456“ sedí s DB. „5 e-shopov“ ráta aj Notino a Stylevana, ktoré majú len akciu, nie produkty. Čísla v bloku štatistík sú „—“, kým sa na ne neposunie. | 🟠 | S |
| ☐ | F3 | Archív načítava všetkých ~1800 položiek, niekoľko sekúnd ukazuje „—“. | 🟠 | M |
| ☐ | F4 | Archív tvorí z veľkej väčšiny Šport (1675 z 1812, skončená akcia Sport Vision). | ⚪ | rozhodnutie |
| ☐ | F5 | Index: sporné akcie bez termínu („Platí do odvolania“) – overiť, že stále platia (Vivantis, Notino, Stylevana). | 🟠 | S |
| ☐ | F6 | Ešte neprejdené: filtre, kategórie, kupóny „Ako na to“, wishlist, Môj účet, nákupný zoznam (všetko s testovacím účtom), živý web talira.sk (z tohto prostredia nedostupný). | 🔴 | M |
| ☐ | F7 | `overene-eshopy.html` je skrytá z menu, ale verejná a v `sitemap.xml`; v sitemap sú aj stránky vyžadujúce prihlásenie. | ⚪ | S |
| ☐ | F8 | `logo.png` na webe je ešte staré logo „Bohatí bez peňazí“. Nahradiť alebo vyradiť z `dist/`. | 🟠 | S |

## G. Beta

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☐ | G1 | Formulár spätnej väzby neexistuje. Návrh: tabuľka `spatna_vazba` (zápis len prihlásený, čítanie len admin) + tlačidlo na webe + zoznam v admine. | 🔴 | M + SQL |
| ☐ | G2 | Meranie bez cookies: GoatCounter skript na stránkach je, `GOATCOUNTER_API_TOKEN` je podľa majiteľky v Netlify nastavený. Admin napriek tomu štatistiky neukázal; po nasadení zobrazí skutočný dôvod. | 🟠 | S |
| ☐ | G3 | Zálohy DB: overiť v Supabase, aké sú, a pred prvou zmenou schémy spraviť export. | 🔴 | S |

## Rozhodnutia, ktoré treba od teba

1. Ako uzavrieť betu: pozývací kód, zoznam e-mailov, alebo ručné pozvánky (C1).
2. Sľúbené upozornenia a zrušenie účtu: dorobiť pred betou, alebo sľuby odstrániť (zrušenie účtu odporúčam dorobiť).
3. Zameranie: len krása, alebo všetky kategórie (D5).
4. Vivantis RRP: ponechať s označením, alebo nezobrazovať (B10).
5. Nočný beh: ktorý počítač (B1).

## Neskôr: predplatné (po bete, zatiaľ neprogramovať)

- Pár blízkych ľudí: prístup vždy zadarmo (účty sa im vytvoria a označia).
- Ostatní: 1. mesiac zadarmo, potom platené.
- Za pozvanie nového zákazníka ďalší mesiac zadarmo.
- Predtým treba živnosť/IČO, platobnú bránu, podmienky a skutočné uzamknutie obsahu (A10).
