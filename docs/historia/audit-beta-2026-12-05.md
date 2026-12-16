# Talira – pripravenosť na betu (5. 12. 2026)

> **Historický dokument.** Body sú prenesené do `docs/beta-checklist.md` (sekcia H), tam sa sleduje ich stav.

Doplnok k `beta-checklist.md` (audit z 2. 12.). Kód ani databáza sa nemenili, z databázy sa iba čítalo.

**Verdikt:** web vyzerá a drží sa dobre, ale cudzím ľuďom by som ho ešte neposlala. Najväčšie riziko je dôvera: neplatné zľavy. Najprv body 1–6, potom prvá malá vlna 5–10 ľudí.

## Ako sa overovalo

- Vstupná stránka a registračný formulár: živý web talira.sk (bez odoslania).
- Zľavy, archív, účet, právne texty: lokálna kópia s ostrými dátami a vypnutým presmerovaním na prihlásenie.
- Platnosť zliav: skúšobný recheck (bez zápisu), prvých 20 zliav Tety a 20 Vivantisu.

**Neoverené:** registrácia a potvrdzovací e-mail, obnova hesla, wishlist, „Pre mňa“, ukladanie preferencií, „Napíš nám“, zrušenie účtu, nákupný zoznam s AI, admin, platnosť Alza zliav.

## Pred pozvaním ľudí

| # | Problém | Dôkaz | Čo urobiť | Práca |
|---|---|---|---|---|
| 1 | **Na webe visia neplatné zľavy** | Teta: z 20 skontrolovaných by recheck stiahol 6 (0 % alebo 14 % zľava, nedostupné), 1 má inú cenu, 1 sa nedala prečítať. Vivantis: 20 z 20 v poriadku. Vzorka nie je náhodná. | Spustiť recheck a pravidelne ho plánovať (aspoň denne) | S–M |
| 2 | **Automatika je deravá** | Úlohy: len Teta, Notino, Vivantis, raz týždenne v pondelok. Alza ani recheck naplánované nie sú. Notino a Vivantis 30. 11. skončili s chybou (kód 1). Bežia z hlavného priečinka na vetve `scrapery-audit`, takže si nesťahujú nový kód. | Hlavný priečinok na `master`, doplniť recheck, pozrieť logy z 30. 11. | M |
| 3 | **Po 23. 12. zmizne väčšina ponuky** | Z 512 aktívnych zliav platí po 23. 12. len 127. | Rozhodnúť termín bety a doplniť ďalšie zdroje | rozhodnutie |
| 4 | **Hľadanie zlyháva na bežných slovách** | „sampon“ 0, „šampón“ 1. Bez diakritiky nenájde nič ani „sluchadla“. Neprehľadáva kategóriu ani značku (`index.html:1594`). | Odstrániť diakritiku na oboch stranách, pridať kategóriu a značku, hľadať po slovách | S |
| 5 | **Cesta nového človeka nie je otestovaná** | V DB sú 3 profily, 0 položiek wishlistu, 0 spätných väzieb. | Prejsť s novou schránkou na mobile celý zoznam z „Neoverené“; v Supabase overiť vlastné SMTP | M |
| 6 | **Chybné údaje na očiach** | 14 pokazených názvov, napr. „VICTORIA CRUZ (Ag 925/1000, )“, „…veľ. S –“. Na vstupnej stránke je Alza cena 12,15 € bez zmienky, že platí len s kódom. | Opraviť čistenie názvov; pridať „+ kód“ na úvodné karty | S–M |

## Dôležité, ideálne ešte pred betou

| # | Problém | Čo urobiť |
|---|---|---|
| 7 | Odkaz na web nemá obrázok ani nadpis pre zdieľanie (`og:`) a web nemá favicon. Pozvánka v správe bude vyzerať holo. | Doplniť |
| 8 | V „Môj účet“ sú medzi značkami celé názvy produktov („AlzaErgo Chair Dune 2 čierna“). Príčina: `ucet.html:274` berie text pred „ - “, a keď tam nie je, celý názov. | Brať len skutočné značky |
| 9 | 414 zo 494 produktov nemá vyplnenú značku, takže filtrovanie podľa značky je slabé. | Dopĺňať značku pri scrapovaní |
| 10 | Úvod sľubuje najprv kozmetiku, no Líčenie má 1 produkt a Vlasy 2. | Doplniť ponuku alebo zmeniť poradie v texte |
| 11 | Na mobile sa „Všetky zľavy“ začínajú až po približne dvoch obrazovkách (1 800 px), nad nimi sú kupóny a výber dňa. | Zbaliť kupóny na mobile |
| 12 | Podľa kódu detail produktu nemení históriu prehliadača, takže tlačidlo „späť“ na mobile pravdepodobne odíde zo stránky namiesto zavretia detailu. Neodskúšané. | Overiť na telefóne |
| 13 | Notino a Stylevana majú kupón „Platí do odvolania“ a žiadne produkty. | Overiť, že kódy ešte fungujú, dať termín |
| 14 | Bežiaci pás má nejednotné texty („AŽ -50% NA ASUS NOTEBOOKY“). | Upraviť v admine |

## Môže počkať

- Chýba vlastná stránka 404.
- „Vidíš 24 z 490“ popri „494 zliav“ (4 sú vo Výbere dňa) môže miasť.
- `sitemap.xml` obsahuje aj stránky za prihlásením.
- „Len pre členov“ je iba presmerovanie; dáta sú verejne čitateľné (A10). Pred platenou verziou nutné.
- Údaje prevádzkovateľa (adresa, IČO) a kontrola textov právnikom. Či môže beta bežať bez nich, nech potvrdí právnik.

## Čo je v poriadku

- Bez chýb v konzole na vstupnej stránke a v zozname zliav, bez vodorovného posunu v zozname na mobile.
- Citlivé súbory (`.env`, `CLAUDE.md`, `RUNBOOK.md`) na webe nie sú; bezpečnostné hlavičky áno.
- Registrácia je krátka (meno, e-mail, heslo, súhlas 16+).
- Zrušenie účtu a spätná väzba majú v databáze pripravenú funkciu aj tabuľku.
- Právne texty uvádzajú skutočných poskytovateľov a už nesľubujú neexistujúce funkcie.
- Žiadna aktívna zľava pod 40 % ani bez obrázka (podľa uložených údajov).

## Navrhované poradie

1. Recheck a automatika (1, 2).
2. Hľadanie, názvy, kód na úvodnej stránke (4, 6).
3. Náhľad pri zdieľaní a značky (7, 8).
4. Skúška celej cesty na telefóne (5, 12).
5. Pozvať 5–10 ľudí, po týždni vyhodnotiť, až potom viac.
