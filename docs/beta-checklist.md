# Talira – checklist pred uzavretou betou

**Stav k 16. 12. 2026.** Spája audit z 2. 12. a doplnok z 5. 12. (`audit-beta-2026-12-05.md`). `origin/master` = `fb370e7`, testy scraperov 179/179. Z databázy sa iba čítalo.

**Hosting:** Netlify (`netlify.toml`, `netlify/functions`, DNS `www.talira.sk` → `bohatibezpenazi.netlify.app`).

**Nasadzovanie:** commity voľne lokálne, do `master` naraz a len na pokyn (Netlify kredity). Prevádzka (`talira-prevadzka`) si ťahá `origin/master` sama.

**Závažnosť:** 🔴 blokuje betu · 🟠 dôležité · ⚪ neskôr
**Odhad práce:** S = do 1 h · M = pol dňa · L = 1–2 dni

## Čo treba teraz

| # | Problém | Záv. | Práca |
|---|---|---|---|
| B18 | Šport: asi polovica zliav na webe je vypredaná. Oprava rechecku je v masteri, overiť beh 17. 12. o 7:00. | 🔴 | S |
| B4 | E-mailové upozornenia nechodia (Gmail odmieta heslo v `SMTP_PASS`) | 🟠 | S (Diana) |
| H1 | Cesta nového človeka na telefóne: zostáva časť s novým účtom | 🟠 | S (Diana) |

## Stav v číslach

| | 2. 12. | 16. 12. |
|---|---|---|
| Zľavy viditeľné na webe | 456 | 5 055 |
| Pod 40 % bez kupónu / bez obrázka / rovnaká URL | 0 / 0 / 0 | 0 / 0 / 0 |
| Skener: čaká na publikovanie / nové | – | 391 / 35 |
| Účty / wishlist / spätná väzba | – | 5 / 0 / 1 |

- **E-shopy:** A3 Sport 2 007, Sport Vision 1 443, Alza 1 407, Teta 96, Vivantis 75, Allegro 18, Notino 7, Pilulka 2.
- **Kategórie:** Šport 3 727 (74 %), Technika 362, Domácnosť 294, Móda 196, Parfémy 99, Pleť 94, ostatné menej.

## A. Bezpečnosť

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | A0–A9, A12 | Zápisy a čítanie v DB (RLS), AI zoznam s limitom, na web ide len `dist/`, kontrola admina, zafixovaný `supabase-js`. | 🔴 | hotovo |
| ☐ | A10 | Zľavy, história cien a katalóg sú čitateľné bez účtu. Zámok s bezplatnou a platenou časťou je naprogramovaný, ostáva spustiť: `docs/navrh-a10-citanie-len-prihlaseni.md`. | ⚪ | S |
| ☐ | A11 | GitHub repo je verejné (odložené 2. 12.; pri audite sa v ňom kľúče nenašli). | ⚪ | S |

## B. Dáta a scrapery

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | B1 | Nočný beh: plánovač `Talira-planovac`, plán sa mení v admine. Staré úlohy Windows (Recheck, Notino, Teta) sú vypnuté. | 🔴 | hotovo |
| ☑ | B2 | Recheck beží denne o 7:00 a sťahuje vypredané zľavy. | 🔴 | hotovo |
| ☑ | B3 | Recheck prepočítava Alza cenu po kóde. | 🔴 | hotovo |
| ☐ | B4 | E-maily z nočného behu nechodia: Gmail odmieta heslo (`BadCredentials`) od 7. 12., naposledy 16. 12. Upozornenia končia len v `logs/ALERT_*.txt`. Test 16. 12.: heslo v `SMTP_PASS` má tvar hesla aplikácie (16 písmen), ale Gmail ho odmieta s medzerami aj bez nich. Heslo je teda zrušené alebo patrí inému účtu ako `SMTP_USER`. | 🟠 | S (nové heslo aplikácie v účte zo `SMTP_USER`) |
| ☐ | B5 | Upozornenie, keď úloha vôbec nezačne (vypnutý počítač). Hotové v kóde: Netlify funkcia `strazca` každú hodinu pošle e-mail, ak úloha hodinu po termíne neodštartovala. Ostáva: nasadiť web, spustiť migráciu `20261216_strazca_planovaca.sql` a v Netlify nastaviť `SMTP_USER`, `SMTP_PASS` a `NOTIFY_EMAIL` (po oprave B4). | 🟠 | S |
| ☑ | B6, B7 | Publikovanie ostáva ručné, zaradenie sa kontroluje pred publikovaním. | 🟠 | netreba |
| ☑ | B8 | Viditeľné parfémy sú už len pod názvom `Parfémy`. | ⚪ | hotovo |
| ☑ | B9 | 516 názvov sa opakuje (farby A3 Sport a Sport Vision). Web ich už od 14. 12. spája do jednej karty s výberom farby; staršie karty ukazujú „Iná farba“, kým scraper pri ďalšom behu nedoplní jej názov. | ⚪ | hotovo |
| ☑ | B10 | Vivantis sa pravidelne scrapovať nebude (16. 12.: zľavy z odporúčanej ceny sú zavádzajúce). Pridávajú sa len ručne nájdené zľavy. Zvyšné zľavy stráži denný recheck. Hero na úvodnej stránke dáva prednosť zľavám z reálnej ceny (čaká na nasadenie webu). | ⚪ | hotovo |
| ☑ | B11 | Alza sa scrapuje ďalej. Zľavy s kódom do 23. 12. sa skryjú samy (`platna_do`), novú akciu prinesie najbližší beh (streda a sobota). | ⚪ | hotovo |
| ☑ | B12, B13 | Správanie neaktívnych zliav vysvetlené, sync má poistku. | 🟠 | hotovo |
| ☑ | B14 | Teta sa sťahuje v pondelok a piatok. | 🟠 | hotovo |
| ☐ | B15 | Porovnanie s vlastnou históriou cien: história sa už zapisuje (od 13. 12.), porovnanie za 30 dní ešte nie. | ⚪ | M |
| ☐ | B16 | Sport Vision nemá vlastnú nočnú úlohu (13. 12. zlyhal a je vypnutý), hoci má 1 443 zliav. | 🟠 | M |
| ☐ | B17 | Málo kozmetiky a drogérie: Notino 7, Pilulka 2. Z 391 čakajúcich v Skeneri je kozmetika len 37 (Notino 19, Pilulka 14, Teta 4). Zvyšok je Alza 148, A3 Sport 198, Allegro 8. Kozmetiku treba doplniť novým zdrojom. | 🟠 | M–L |
| ☐ | B18 | A3 Sport a Sport Vision: úplne vypredaný produkt nemá na stránke cenu, recheck ho bral ako „nečitateľný“ a 16. 12. ho zastavila poistka (989 z 2 192 a 780 z 1 567). Vzorka 40 + 40: všetky nečitateľné boli vypredané. Oprava na vetve `fix/recheck-vypredane-sport`, skúšobný beh: 0 nečitateľných. Bez nasadenia platnosť ~3 300 zliav vyprší 21.–22. 12. | 🔴 | S |

## C. Účty a uzavretá beta

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | C1–C8 | Otvorená registrácia, vlastné SMTP, potvrdenie a obnova hesla, úprava a zrušenie účtu, krátka registrácia. | 🔴 | hotovo |

## D. Texty a pravdivosť sľubov

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | D1–D6 | Jednotné tykanie, odstránené nesplnené sľuby, „Pre mňa“ filtruje. Rozpočet zatiaľ nevyužitý. | 🔴 | hotovo |

## E. Právne

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | E1–E4, E6, E7 | Dokumenty zosúladené so skutočnosťou, súhlas a 16+. | 🔴 | hotovo |
| ☑ | E5 | IČO a údaje prevádzkovateľa sú v oboch dokumentoch na živom webe. | 🔴 | hotovo |

### Overiť pred ostrým spustením (s právnikom)

- [ ] DIČ doplniť, keď ho pridelí daňový úrad (IČ DPH len ak bude)
- [ ] adresu inšpektorátu SOI overiť na soi.sk
- [ ] zmluvy o spracúvaní (čl. 28) so Supabase, Netlify, Resend, Google, GoatCounter, Hostcreators
- [ ] či bezplatná verzia Gemini nepoužíva texty na trénovanie
- [ ] mechanizmus prenosu mimo EÚ pri jednotlivých poskytovateľoch
- [ ] región Supabase a lehota záloh
- [ ] či niektoré kupóny alebo odkazy prinášajú províziu (ak áno, musí to byť uvedené)
- [ ] predplatné, odstúpenie od zmluvy a platobná brána pred platenou verziou

## F. UX a vizuál

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | F1–F3, F6, F8 | Načítavanie kariet, počty e-shopov, archív, funkcie s prihláseným účtom, staré logo. | 🔴 | hotovo |
| ☑ | F4 | Archív je z veľkej časti Šport (2 078 z 2 812). V pohľade „Všetko, najnovšie“ sa kategórie v rámci dňa konca striedajú, filtre a iné zoradenia ostávajú bez zmeny. Čaká na nasadenie webu. | ⚪ | hotovo |
| ☐ | F5 | 5 akcií e-shopov je bez termínu. Overené 16. 12.: ASOS platí (výpredaj do −80 %, kódy HALLO a HALLOAPP), Vivantis platí (kód 10VIVA pri produktoch na stránke „Zľava na heslo“). NAY bazár a Notino rozbalené sú trvalé programy. Stylevana (kód NSHALF18) sa nedá overiť automaticky, lebo stránka blokuje robotov. Ostáva ručne pozrieť v prehliadači. | ⚪ | S (Diana) |
| ☑ | F7 | `sitemap.xml` obsahuje len verejné stránky (bez archívu a overených e-shopov), čisté adresy. Čaká na nasadenie webu. | ⚪ | hotovo |

## G. Spätná väzba a meranie

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☑ | G1 | „Napíš nám“ a zoznam v admine. | 🔴 | hotovo |
| ☐ | G2 | Návštevnosť v admine (`GOATCOUNTER_API_TOKEN`): od 2. 12. neoverené. | 🟠 | S |
| ☑ | G3 | Záloha databázy: `scraper/src/zaloha.js`, úloha `zaloha` v nočnom behu (deň a čas sa nastaví v admine), súbory v `C:\Users\Dia\Projekty\talira-zalohy`, posledných 8, bez údajov používateľov. Prvá 16. 12. (2,7 MB). | 🟠 | hotovo |

## H. Z doplnku 5. 12.

| ✓ | # | Problém | Záv. | Práca |
|---|---|---|---|---|
| ☐ | H1 | Vyskúšať celú cestu nového človeka na telefóne s novou schránkou. Wishlist má 0 položiek. 16. 12. overená časť bez prihlásenia (iPhone 13): úvodná stránka bez vodorovného posunu a bez chýb, počítadlá, registrácia, detail z pásu. Väčšie odkazy v pätičke. Ostáva: registrácia s novou schránkou, potvrdzovací e-mail, prvé prihlásenie, výber kategórií, wishlist (spraví Diana, účet nevytváram ja). | 🟠 | S |
| ☑ | H2 | Náhľad pri zdieľaní (`og-obrazok.png`) a ikona webu. Čaká na nasadenie webu. | 🟠 | hotovo |
| ☑ | H3 | Hľadanie bez diakritiky, čistenie názvov, kód na kartách. | 🔴 | hotovo |
| ☑ | H4 | Do značiek v „Môj účet“ sa už neberú celé názvy produktov. | 🟠 | hotovo |
| ☑ | H5 | Tlačidlo „späť“ pri otvorenom okne ho zavrie a neopustí stránku (index, archív, úvodná stránka). Na úvodnej stránke overené v prehliadači, na index a archív ešte ťuknúť po nasadení. Čaká na nasadenie webu. | ⚪ | hotovo |
| ☐ | H6 | Na mobile sú nad zľavami kupóny a výber dňa. Od 5. 12. neoverené. | ⚪ | S |
| ☑ | H7 | Vlastná stránka 404. Čaká na nasadenie webu. | ⚪ | hotovo |

## Čo čaká na rozhodnutie

1. Termín a veľkosť prvej vlny bety (návrh: 5–10 ľudí po H1 a H2).
2. Douglas: od čoho počítať zľavu. Scraper je hotový (`npm run douglas:dry`, úloha `douglas` v nočnom behu, recheck). 16. 12. bolo vo výpredaji 2 056 produktov so zľavou, 94 z nich od 40 % voči pôvodnej cene, 55 sa dalo objednať. Voči najnižšej cene za posledných 30 dní (Douglas ju uvádza pri každej zľave) by prešlo len 9. Predvolene sa počíta voči pôvodnej cene ako pri ostatných e-shopoch, prísnejšie `--voci-najnizsej`. Pred zapnutím: logo v admine (Nastavenia → Logá e-shopov), deň a čas v Nastavenia → Nočný beh.

## Neskôr: predplatné (po bete, zatiaľ neprogramovať)

- Pár blízkych ľudí: prístup vždy zadarmo (účty sa im vytvoria a označia).
- Ostatní: 1. mesiac zadarmo, potom platené.
- Za pozvanie nového zákazníka ďalší mesiac zadarmo.
- Predtým treba platobnú bránu, podmienky a skutočné uzamknutie obsahu (A10).
