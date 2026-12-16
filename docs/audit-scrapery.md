# Audit scraperov — 2026-11-29 (vetva `scrapery-audit`)

> **Historický dokument (29. 11. 2026).** Väčšina bodov je vyriešená; aktuálny stav je v `docs/beta-checklist.md` a pravidlá v `docs/scrapery.md`.

Rozsah: len `scraper/` (bez frontendu a bez zmeny DB schémy). Testy boli `--dry-run` na malých vzorkách, stav DB sa len čítal.

## Tabuľka

| Scraper | Stav | Hlavné problémy | Priorita | Odporúčanie |
|---|---|---|---|---|
| **Notino** (`notino-scraper.js`) | bol **nefunkčný** → opravené | Text „Predaj bol ukončený“ je v slovníku každej stránky → každý produkt ≥40 % sa preskočil ako „vypredané“ (0 uložených, 17 z 17 aktívnych Notino zliav už má `platna_do` po dátume). Pôvodná cena sa brala z Apollo `originalPrice` (RRP) → nafúknutá zľava (Nuxe: 77,70 € namiesto 49,90 €). Žiadny exit kód pri masovom zlyhaní. | kritická (opravené) | Opravené. Po prvom nočnom behu skontrolovať, že sa `platna_do` obnovilo. |
| **Teta Drogéria** (`tetadrogeria-scraper.js`) | funguje, **čiastočne** | Strop 50 strán orezával ponuku (sekcia má ~65 strán, 60 ks/strana) → opravené na 150 + varovanie. Žiadne snapshoty cien (používa `upsertProdukty`, nie `upsertDoKatalogu`). V `zlavy` je 0 Teta produktov (93 schválených čaká, `AUTO_PUBLISH` vypnuté). `rejectUnauthorized:false` (cert je dnes v poriadku, v prehliadači sa stránka načíta). Výťažnosť 6 % (177 z 2867). | stredná | Zapnúť `AUTO_PUBLISH=1` alebo publikovať ručne; zvážiť prechod na `upsertDoKatalogu` (história cien). |
| **Sport Vision** (`sportvision-scraper.js`) | funguje | Čísla sedia s živou stránkou (kód BF sa počíta z ceny na stránke; zľava = voči prečiarknutej cene). Akcia končí **30. 11.**, ale v `zlavy` je 1386 aktívnych s `platna_do = 2026-12-23` a nič ich nestiahne (nie je v recheck ani v nočnom behu). Rovnaký názov+značka = 1 záznam (pomenovania farebných variantov sa spoja, ostane najlacnejší). Žiadne snapshoty cien. | **vysoká (dátum!)** | Pridaný `skonci-akciu.js` (pozri nižšie). |
| **Alza** (`index.js`) | funguje | Filter je len kupón `ALZADNI50` (log tvrdí „alebo priama zľava ≥50 %“ — nepravda, `--min-zlava` sa nepoužíva). V dry-run vypisuje „ULOZENYCH“. Nie je v nočnom behu. Recheck pre Alzu existuje (10–20 s pauza/produkt). | nízka | Dopísať Alzu do `nocny-beh.js` až keď bude akcia Alza Dni; opraviť log. |
| **Vivantis** (`vivantis-scraper.js`) | funguje (vzorka 8/8 s RRP, 0 ≥40 %) | „Pôvodná cena“ je **RRP** (odporúčaná cena výrobcu), nie cena, za ktorú e-shop reálne predával → riziko falošných zliav. 38 z 60 aktívnych zliav má `zlavnene_percento` ≠ percentu z `nova_cena/povodna_cena` o >2 p. b. 10 z 60 po `platna_do`. Nie je v nočnom behu ani v recheck. | stredná–vysoká | Rozhodnúť: brať RRP ako základ, alebo len cenu z histórie; pridať recheck pre Vivantis. |
| **Vivantis BF / BF scraper** (`vivantis-bf-scraper.js`, `bf-scraper.js`) | nespúšťané (akcia BF) | Jednorazové scrapery akcie, checkpointy v `output/`. | nízka | Nepoužívať v nočnom behu. |
| **Recheck** (`recheck.js`) | funguje | Pokrýva len Notino a Alzu (Teta, Sport Vision, Vivantis nie). Neobnovuje `platna_do` ani pri „bez zmeny“. Poistky (30 % chýb / 70 % stiahnutých, exit 2) sú dobré. | stredná | Rozšíriť o Teta/SV/Vivantis; pri „ok“ predĺžiť `platna_do`. |
| **Nočný spúšťač** (`nocny-beh.js`) | funguje | Zámok, logy, e-mail/ALERT súbor, exit kódy. Pokrýva len teta / notino / recheck. XML plánovača má `WorkingDirectory C:\Users\Dia\Projekty\talira\scraper` a štartovací dátum 2026-11-30. | stredná | Skontrolovať cesty na nočnom PC. |
| **Pipeline** (`store.js`, review-auto, publikuj-auto) | funguje | Chyby krokov po scrapingu sú len `WARN` → exit 0. | nízka | Zvážiť exit kód 3 pri pádoch pipeline. |

## Čo som overil ručne voči živej stránke (5+ produktov)

1. Teta — Ajax univerzálny čistiaci prostriedok (4 vône): 2,99 € → 1,69 € = 43 % ✔
2. Sport Vision — Nike Air Max: 89,99 € s kódom BF −50 % = 45,00 € ✔
3. Sport Vision — adidas Small logo: 44,99 € → 22,50 € ✔
4. Sport Vision — New Balance 574: 119,99 € → 60,00 € ✔
5. Sport Vision — Nike Air Max Bia: dva varianty (84,99 € a 75,99 €, pôvodná 94,99 €) ✔
6. Notino — Nuxe Huile Prodigieuse cestovná sada: 49,90 € → 23,90 € (−52 %) ✔ (pred opravou scraper ukladal „bolo 77,70 €“ a produkt zahodil ako vypredaný)

## Kvalita zliav / falošné zľavy

- Scrapery neporovnávajú zľavu s vlastnou cenovou históriou. Tabuľka `ceny_snapshots` má posledný záznam z 2026-11-18 (180 riadkov); Teta a Sport Vision do nej nikdy nezapisujú. `zlavy_historia` (80 riadkov) sa plní len pri zmene stavu/ceny (recheck, sync).
- Návrh (neimplementované): po 30 dňoch snapshotov uložiť `min_cena_30d`; ak je `nova_cena` ≥ `min_cena_30d`/(1−0,40) alebo `povodna_cena` je >20 % nad maximom z histórie, produkt označiť na ručnú kontrolu.

## Údržba dát

- Duplicity: Notino/Alza/Vivantis kľúčované `odkaz_url`/`notino_url`; zlučovanie variantov beží automaticky (`zluc-staging`).
- Skončené ponuky: stiahne ich len recheck (Notino, Alza) alebo ručný `sync`. `sync-skener-do-zliav.js` deaktivuje všetky aktívne zľavy e-shopu, ktoré nie sú v dávke schválených — nebezpečné pri čiastočnom behu.
- Archív: žiadny automatický presun, len `je_aktivna=false`.

## Test suite

`npm test`: 72 testov, 1 padá — `taxonomia.js je zhodná s kategorie.js`. Príčina je nezačlenená zmena `kategorie.js` v inej session (nové podkategórie Šport); `scraper/src/taxonomia.js` treba po zlúčení frontendu zosynchronizovať.
