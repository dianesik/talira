# Scrapery: jednotný výstup

Platí pre **všetky** scrapery Talira, aj pre každý nový. Rozhodla Diana 13. 12. 2026: každý e-shop má končiť rovnako, žiadny vlastný štýl.

## Čo scraper robí sám

1. Nájde produkty so zľavou **od 40 %** (`MIN_ZLAVA_PERC` v `review-auto.js`, nikdy nie vlastný prah, žiadnych 50 %).
   - Douglas: zľava sa počíta voči **najnižšej cene za 30 dní**, nie voči „pôvodnej cene“ (tá je odporúčaná cena výrobcu).
   - Notino: „Ušetríte X %“ je skutočná zľava. „O X % výhodnejšie“ je rozdiel oproti odporúčanej cene; ukladá sa tiež (Diana 31. 12. 2026), ale s `akcia_typ = odporucana`, aby web ukázal „oproti odporúčanej cene“. Porovnanie s najvyššou cenou za dva roky sa neukladá. Produkty bez štítku Výpredaj sa hľadajú na stránkach značiek zo `src/config.notino.js`. Za beh sa prejde asi 1 500 produktov, značky sa striedajú (`src/notino-poradie.js`, stav v `logs/notino-znacky.json`) a tie, čo neboli na rade, sa ako nevidené nearchivujú.
   - VIP lekáreň: zľava sa počíta z „najnižšej ceny za 30 dní pred zľavou“ na stránke produktu, prečiarknutá cena býva nadsadená. Lieky sa neukladajú, len vypíšu (`lekaren-liek.js`).
   - Medikament: „najnižšia cena za posledných 30 dní“ zahŕňa už aj terajšiu zľavu, zľava sa preto počíta z pôvodnej ceny e-shopu, prípadne z 30-dňovej, keď je vyššia než terajšia. Keď bol produkt za 30 dní lacnejší než teraz, zľava sa neuzná. Medzi požiadavkami minúta (robots.txt).
   - Lookfantastic: číta sa verzia pre EÚ (`eu.lookfantastic.com`, eurá, doručuje na Slovensko). Prečiarknutá je odporúčaná cena výrobcu, preto sa ukladá s `akcia_typ = odporucana`. Triedenie a filtre zakazuje robots.txt, číta sa celý výpredaj.
2. Uloží ich do Skenera (`scraper_produkty`):
   - nový produkt → `status: 'new'`
   - produkt, ktorý už v Skeneri je → **len obnoví** ceny, platnosť, veľkosti a `naposledy_scrapnute`. Stav nemení: už skontrolovaný produkt nikdy nevracia do „Nové".
   - vždy zapíše `naposledy_scrapnute` (podľa neho admin triedi a `archivuj-stare.js` archivuje).
3. Na webe (`zlavy`) nič nepublikuje ani nemaže sám.
4. **Platnosť (`platna_do`) len keď ju e-shop uvádza** (Alza dni, „Cena platí do“ na Tete). Žiadny vymyslený dátum „dnes + 30 dní“: zľavy, ktoré scraper prestane vidieť, archivuje `archivuj-stare.js` a `deaktivuj-nevidene.js`. Výnimka: A3 Sport a NAY bazár majú krátku poistku 3 dni (tovar sa rýchlo vypredáva, ďalší beh ju predĺži).
5. **Varianty len vo veľkej zľave.** Odtiene a veľkosti za plnú cenu sa k produktu neukladajú (`varianty.js` → `lenZlavneneVarianty`, robí to `store.js`). Hlavná cena produktu = najlacnejší zľavnený variant.
6. **Parfumy len pod 1 € za 1 ml** (Diana 25. 12. 2026): 100 ml pod 100 €, 50 ml pod 50 €. Počíta sa cena s kódom. Robí to `store.js` cez `parfum-cena.js`, pred zverejnením ešte `publikuj-auto.js`. Scraper, ktorého e-shop nemá objem v názve, ho pošle v `objem_ml` (nejde do databázy); parfum bez známeho objemu sa neuloží.
7. **Vypredané alebo stiahnuté z ponuky sa neukladá.** Ak detail hlási „nie je v ponuke“, „vypredané“ a pod., produkt sa preskočí; ak už je v Skeneri, ide do Zamietnutých so štítkom *nie je v ponuke* a zo stránky do archívu.

Najjednoduchšie je ukladať cez `createStore()` zo `store.js`. Kto ukladá inak (napr. `sport-scraper.js`), zavolá na konci:

```js
import { spracujPoBehu } from './po-behu.js';
await spracujPoBehu({ supabase, eshop, od: zaciatokBehu });
```

## Spoločný postup po behu (`src/po-behu.js`)

| Krok | Súbor | Výsledok |
|---|---|---|
| 1. zlúčenie variantov | `zluc-staging.js` | odtiene a veľkosti → jedna karta |
| 2. zaradenie do kategórie | `kategorizuj-staging.js` | AI + pevné pravidlá, len nezaradené |
| 3. automatické schválenie | `review-auto.js` | Nové → **Čaká na publikovanie** len s potvrdenou kategóriou aj podkategóriou z taxonómie a zľavou 40–90 %; inak ostane Nové so **štítkom** |
| 4. pohlavie parfémov | `ai-review.js` | |
| 5. kontrola kvality | `kontrola-kvality.js` | sporné späť do Nové so štítkom |
| 6. obnova webu | `po-behu.js` → `obnovWeb` | zverejneným produktom, ktoré scraper videl, obnoví cenu na webe; platnú zľavu vráti z archívu (okrem ručne archivovaných) |
| 7. auto-publikovanie | `publikuj-auto.js` | len pri `AUTO_PUBLISH=1` (od 22. 12. 2026 zapnuté): po druhej AI kontrole zverejní všetko schválené; neistému pridá štítok; skončené zľavy, vylúčené značky, erotický sortiment a ručne archivované nezverejní |

## Stavy v Skeneri (rovnaké pre všetky e-shopy)

- **Nové** = treba Dianin zásah. Produkt má štítky (`scraper_produkty.stitky`) s dôvodom: chýba kategória, chýba pohlavie, zľava pod 40 %, podozrivo veľká zľava, chýba obrázok, duplicitný záznam…
- **Čaká na publikovanie** = prešiel všetkými kontrolami, publikuje sa ručne.
- **V indexe** = zverejnený a aktívny na webe.
- **V archíve** = zverejnený, ale na webe vypnutý. Dôvod je v `zlavy.archiv_dovod`: `rucne`, `recheck`, `nevidene`, `stare`, `cena`, `skoncene`.
- **Zamietnuté** = vylúčená značka alebo nechcený sortiment.

## Nový scraper: kontrolný zoznam

- [ ] prah 40 % z `MIN_ZLAVA_PERC`, nie vlastné číslo
- [ ] ukladá cez `createStore()` alebo na konci volá `spracujPoBehu`
- [ ] existujúcim produktom len obnovuje ceny, stav nemení
- [ ] zapisuje `naposledy_scrapnute`
- [ ] `platna_do` len z e-shopu, inak `null`
- [ ] varianty len so zľavou od 40 % (`lenZlavneneVarianty`)
- [ ] vypredané a stiahnuté z ponuky neukladá (a recheck ich vie rozpoznať)
- [ ] má úlohu v `nocny-beh.js` (JOBY) s detekciou nuly (`nula`) a `eshop`, aby fungovala deaktivácia nevidených
- [ ] počas behu priebežne vypisuje postup (inak ho nočný beh po 20 min ticha zastaví)
- [ ] test v `scraper/test/`

## Zmazanie v admine (od 22. 12. 2026)

„Zmazať“ v Skeneri aj v Produktoch odstráni produkt z webu, Skenera aj archívu. Odkaz sa zapamätá v `nastavenia` (kľúč `vymazane:<odkaz>`) a scrapery ho preskočia (`src/vymazane.js`). Na dočasné skrytie slúži archív.

## Denník scraperov

Admin → Nastavenia → Denník scraperov číta `nocny_behy`. Riadky `sprava` so začiatkom „» “ sú výsledok behu (`src/dennik.js`), ostatné sú problémy.

## Alza: dve úlohy

- `alza` (`index.js`) = Alza dni, kódy ALZADNI40/50. Mimo akcie nemá čo zbierať, v pláne má byť vypnutá.
- `alza-mega` (`alza-mega-scraper.js`) = Mega výpredaj (25. 12. 2026 – 25. 1. 2027), kódy s číslom 40, 45 alebo 50 (`config.mega.js`).
- `lenKod` v JOBY: každá úloha archivuje nevidené len medzi zľavami so svojím kódom.

## Množstevné akcie Alzy (1+1)

Ikonka `buy-some-get-other-free` na karte = produkt je v akcii 1+1 (`mnozstevne-akcie.js`). Pripojí sa k akcii e-shopu „1+1 zadarmo“ cez `eshop_akcie_ids`, popri Mega výpredaji. Produkt s kódom od 40 % si necháva cenu s kódom. Bez takého kódu sa 1+1 ráta ako **zľava 50 %** (Diana 25. 12. 2026): `akcia_typ = bonus`, podmienka v `akcia_poznamka`, bez kódu a platnosti. 2+1 je 33 %, samo osebe sa neukladá. Po kategóriách sa prejdú aj celé stránky značiek, ktoré 1+1 majú.

Kód 30ALZAPOWERGUARD je len akcia e-shopu s odkazom (`config.mega.js` → `kuponoveAkcie`).

## Skončené zľavy

`archivuj-skoncene.js` beží denne pred recheckom: aktívne zľavy po `platna_do` presunie do archívu. Recheck by ich inak chcel stiahnuť naraz a zastavila by ho poistka (Alza dni, 24. 12. 2026).

## Nevidené zľavy

Zľava, ktorú scraper v zozname akcií nenašiel, sa archivuje až po otvorení stránky produktu (`recheck.js` → `overNevidene`, Diana 28. 12. 2026). Ak stránka stále ukazuje aspoň 40 %, ostáva na webe. Nečitateľná stránka sa nearchivuje, skúsi sa pri ďalšom behu. Najviac 100 stránok za beh.

## Rozhodca a notifikácie

Posledný krok po behu (`src/rozhodni.js`): dočasný dôvod (cena, zľava, platnosť) záznam zo Skenera zmaže, trvalý zamietne, zvyšok AI zaradí v dvoch kolách a zverejní, len keď sa obe zhodnú. Inak sa produkt nezverejní a skúsi sa pri ďalšom behu. Po 3 neistých behoch ostane v Nových so štítkom **otázka: kam patrí?** (`src/neiste.js`). Keď Diana kategóriu zmení alebo produkt zverejní, jej odpoveď slúži AI ako príklad.
Po každom behu príde notifikácia cez ntfy (`NTFY_TOPIC` v `.env`). Keď sa úloha nespustí (vypnutý počítač), upozorní cez ten istý kanál strážca na Netlify (`NTFY_TOPIC` v nastaveniach Netlify).

## Súbežné behy

Najviac 2 rôzne e-shopy naraz (`NOC_SUBEZNE`), ten istý nikdy dvakrát; kontrola cien a záloha samy. `po-behu.js` beží po jednom (`src/zamok.js`).

## Príručka pre AI

`scraper/pravidla-ai.txt` je spoločná príručka zaraďovania pre všetky AI kroky. Každá podkategória v nej musí byť (test `prirucka.test.js`). Po chybe AI sa dopĺňa sem.

Keď používateľka pošle zle zaradený produkt, doplň pravidlo (s produktom ako príkladom) do `pravidla-ai.txt`, oprav ho v Skeneri aj na webe a prenes do prevádzky.
