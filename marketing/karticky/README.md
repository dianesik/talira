# Kartičky Talira

Tri návrhy v rozmere vizitky (85 × 55 mm, tretí na výšku). Nič nie je objednané.

| Návrh | Náhľad | Súbor do tlačiarne |
|---|---|---|
| 1 Podpis: veľké logo, biela, kúsok limetkovej | [náhľad](1-podpis-nahlad.png) | [PDF](1-podpis-tlac.pdf) |
| 2 Nálepka: veľký magenta kruh „od 40 %“ | [náhľad](2-nalepka-nahlad.png) | [PDF](2-nalepka-tlac.pdf) |
| 3 Odkaz: osobná, vzadu riadok „Pre …“ na meno | [náhľad](3-odkaz-nahlad.png) | [PDF](3-odkaz-tlac.pdf) |

## Kam vedie QR kód

`https://talira.sk/prihlasenie?ref=karticka`. Prečo nie krátke `talira.sk/?z=karticka` (overené 30. 12. 2026 na živom webe a v kóde GoatCountera):

- `z` GoatCounter nepozná. Rozumie `ref`, `src`, `source` a `utm_…` ([návod](https://www.goatcounter.com/help/campaigns)).
- Z hlavnej stránky sa neprihlásený presmeruje na `prihlasenie.html` skôr, než sa návšteva započíta, a označenie sa stratí. V skúške sa stratilo 4 z 4 ráz na rýchlom aj na mobilnom internete. Pri priamej adrese sa odoslalo 8 z 8 ráz.

V GoatCounteri hľadaj zdroj **karticka** a stránku `/prihlasenie?ref=karticka`. Skúšobné návštevy boli zablokované, preto prvý skutočný záznam over tak, že kartičku naskenuješ mobilom.

**Kým sú kartičky medzi ľuďmi, adresa `/prihlasenie` musí fungovať.** Keď sa stránka raz premenuje, treba pridať presmerovanie, ktoré zachová `?ref=`.

## Tlač

- PDF má 91 × 61 mm (návrh 3: 61 × 91 mm) vrátane spadávky 3 mm, dve strany, farby CMYK, vložené písma, bez orezových značiek.
- Papier: matný alebo nenatieraný, asi 300 – 350 g. Na návrh 3 určite nenatieraný, aby sa naň dalo písať perom.
- Limetková a ružová budú na papieri tlmenejšie než na telefóne, bežná tlač ich žiarivosť nedokáže. Náhľady to už ukazujú približne. Pred väčším počtom si pýtaj skúšobný výtlačok.
- Texty zámerne nesľubujú „zadarmo“ ani počet zliav: kartička bude v obehu dlhšie, než to bude istá pravda.

## Tvoje napísané slová

Obrázky `*-miesto-na-pismo.png` ukazujú miesto. Napíš slová čiernou fixkou na biely papier a pošli fotku. Po odstránení pozadia sa uložia do `pismo/` ako `podpis.png`, `nalepka.png` alebo `odkaz.png` a skript ich vloží. Bez nich ostane na mieste biela, pri návrhu 3 tlačený text.

## Nové vytvorenie

`python marketing/karticky/vytvor-karticky.py` (potrebné balíky sú na začiatku súboru). Skript po každom behu skontroluje rozmery, spadávku a prečíta QR kód z hotového PDF. Písma si stiahne z Google Fonts, QR kód vytvára sám.

## Online karta

`web/karta.html`, po nasadení `talira.sk/karta`. Zdroj **karta** = naskenované z telefónu, **karta-odkaz** = poslaný odkaz. Karty členov sú pripravené, ale vypnuté (`CLENSKE_KARTY`): kód člena musí najprv vedieť uložiť registrácia.
