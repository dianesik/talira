# Algoritmus odporúčaní

Stav k 30. 12. 2026: jadro a ukážka sú hotové, **na webe zatiaľ zapojené nie sú**. Kód je v `web/odporucania.js`, testy v `scraper/test/odporucania.test.js`.

**Vyskúšať:** `node scripts/server.mjs 5505` a otvoriť `http://127.0.0.1:5505/ukazka-odporucania`. Ukážka číta skutočné zľavy, nič neukladá a na talira.sk sa nenasadí.

## Ako rozmýšľa

1. **Všíma si, čo človek robí.** Preklik do e-shopu znamená väčší záujem než otvorený detail, detail väčší než hľadanie alebo filter.
2. **Z toho odvodí témy:** kategóriu, podkategóriu, značku, e-shop, obvyklú cenu a pre koho produkty sú.
3. **Nezľakne sa jedného kliknutia.** Téma začne platiť, až keď má aspoň 3 body z aspoň 2 rôznych produktov alebo hľadaní. Opakované otváranie jedného produktu nepomôže.
4. **Mení web postupne.** Pri slabom profile sú z 10 kariet osobné 2, pri istom 8.
5. **Dve z desiatich kariet sú vždy mimo profilu**, na 5. a 10. mieste, aby človek neostal zatvorený v jednej téme.
6. **Zabúda.** Po 3 týždňoch má signál polovičnú silu, po 90 dňoch sa zmaže.

Nový človek má presne dnešné poradie. Kto má viac záujmov, dostane z každého toľko kariet, aký je silný. Výslovne vybrané kategórie a značky platia hneď a majú aspoň takú váhu ako najsilnejší naučený záujem.

O tom, či je zľava dobrá, naďalej rozhoduje `web/poradie.js`, a ten aj strieda e-shopy a kategórie. Nový súbor vyberá len to, ktoré zľavy sa do desiatky dostanú. Striedanie platí zvlášť pre osobné karty a zvlášť pre karty mimo profilu.

**„Toto ma nezaujíma“:** produkt hneď zmizne na 90 dní. Po druhom odmietnutí tej istej značky alebo podkategórie ide aj tá na koniec, ak o ňu človek inak neprejavil záujem. Kategória sa netrestá.

**Hranice:** skryté produkty miznú len v poradí „Odporúčané“, pri radení podľa ceny či zľavy ostávajú. Pri darčekoch pre iných sa web chvíľu mýli, kým záujem nezoslabne. Osobných je prvých 480 kariet (20 stránok). Váhy sú odhad, nie výsledok merania: pri pár účtoch sa A/B test robiť nedá.

## Váhy

Všetky sú na jednom mieste, v objekte `VAHY` na začiatku `web/odporucania.js`.

| Čo | Hodnota |
|---|---|
| Preklik / wishlist / detail / hľadanie / filter | 5 / 4 / 2 / 1,5 / 1 |
| „Toto ma nezaujíma“ (značka, podkategória) | −3, od −5 ide na koniec |
| Najviac z jedného produktu | 6 bodov |
| Polčas / zabudnutie | 21 / 90 dní |
| Kedy téma platí | 3 body a 2 rôzne zdroje |
| Istý profil (8 osobných kariet z 10) | 25 bodov |
| Najviac v desiatke | 3 karty jednej značky, 4 jednej podkategórie, ak je z čoho vyberať |
| Zhoda pri výbere karty | značka 3, podkategória 3, cena 1, pre koho 1, e-shop 0,5 |
| Obvyklá cena / pre koho | až od 3 / 4 produktov |

Strop jednej značky neplatí pre značku, ktorú si človek sám vybral.

**Rýchlosť** pri 5 000 zľavách: 76 ms, dnešné poradie 52 ms (najlepší čas v Node). Na zaťaženom počítači boli obe čísla niekoľkokrát vyššie. V prehliadači pri 3 084 zľavách 61 a 70 ms.

## Súkromie

**Čo sa pamätá:** druh signálu, deň (nie hodina), číslo produktu, kategória, podkategória, značka, e-shop, zaokrúhlená cena a pre koho produkt je. Najviac 200 signálov. **Nikdy nie hľadaný text.** Na server nejde nič. Každý účet má na spoločnom počítači vlastný profil.

**Z čoho sa neučí:** kategórie Zdravie a Deti, dámska hygiena, detská výživa a kozmetika, a produkty so slovami ako tehotenský, dojčenie, inkontinencia, chudnutie, akné, erotika či náboženské veci. Lekáreň sa nezapamätá ako e-shop. Takýto produkt nedostane ani naučené body, ani dôvod na karte. Výnimky:

- Kto si Zdravie alebo Deti sám vyberie v účte, zľavy z nich dostane.
- Pri „Toto ma nezaujíma“ sa uloží číslo skrytého produktu, aj keď je citlivý. Inak by sa nedal skryť.

Zoznam nie je dokonalý, slová treba dopĺňať. Údaj „pre koho“ môže nepriamo napovedať pohlavie človeka, preto sa ukazuje v profile a dá sa zabudnúť.

### Treba súhlas s ukladaním (na overenie s právnikom)

**Rozhodnuté 30. 12. 2026:** web sa pred zapamätaním záujmov raz opýta. Kým človek nesúhlasí, neuloží sa nič.

Uloženie iba v prehliadači znamená, že Talira profil nevidí. **Samo osebe však nestačí.** Podľa § 109 ods. 8 zákona 452/2021 treba súhlas na ukladanie do zariadenia, ak nie je nevyhnutné pre službu, o ktorú človek požiadal ([stanovisko úradu](https://www.teleoff.gov.sk/files/urad/odbory-oddelenia/odbor-statneho-dohladu-elektronickych-komunikacii/problematika-cookies/stanovisko-uradu-k-ziskavaniu-suhlasu/cookies-stanovisko_12-11-2025.pdf)). Naše podklady v `docs/pravne/` to vzťahujú aj na `localStorage`. Web by fungoval aj bez profilu, preto je bezpečnejšie predpokladať, že súhlas treba.

Kód to podporuje:

- **Bez súhlasu:** `vytvor({ ulozisko: null })`. Web sa učí len do zatvorenia alebo obnovenia stránky a v zariadení nič nenechá.
- **Po súhlase:** `odp.zapamataj()` prenesie doterajšie signály do prehliadača.

Pozor: samotné `vytvor()` ukladá do prehliadača hneď, bez pýtania. Pred nasadením preto použiť variant bez úložiska, ako je v návode nižšie.

Návrh otázky, raz a až keď sa web niečo naučil: **„Zapamätať si v tomto prehliadači, čo ťa zaujíma? Nabudúce ti hneď ukážeme zľavy pre teba. Nič neposielame na server a kedykoľvek to vymažeš.“** Tlačidlá **Zapamätať** a **Nie, ďakujem**, rovnako výrazné.

### Synchronizácia medzi zariadeniami (nenaprogramovaná)

Priniesla by rovnaký profil na mobile aj počítači a prežila by vymazanie prehliadača. Cena: Talira by mala na serveri záznam o správaní konkrétneho človeka. Potrebovala by:

- samostatný dobrovoľný súhlas (nie ako súčasť podmienok), s rovnako ľahkým odvolaním,
- tabuľku, kde každý vidí len svoje, automatické mazanie po 90 dňoch a mazanie s účtom,
- posielať len výsledné témy, nie jednotlivé kliknutia,
- doplnené zásady a posúdenie právnikom.

Odporúčanie: zatiaľ nie, najprv overiť, či algoritmus ľuďom pomáha.

### Návrh textov (stránky sa nemenili)

Zásady ochrany údajov vykajú, preto vyká aj návrh.

**Do tabuľky v časti 2, „Odporúčanie zliav podľa vášho správania“:** značky, kategórie, ceny, e-shopy a čísla zliav, ktoré ste si pozreli, uložili alebo skryli, a deň, kedy sa to stalo. Údaje sú len vo vašom prehliadači, neposielajú sa nám. Právny základ: súhlas, odvoláte ho v sekcii Môj účet.

**Do časti 4:** Údaje o záujmoch v prehliadači sa mažú najneskôr po 90 dňoch, alebo hneď, keď ich vymažete.

**Do časti 6, za vetu o prihlasovacom tokene:** Ak s tým súhlasíte, prehliadač si zapamätá aj to, aké značky a kategórie vás zaujímajú, aby sme vám zľavy zoradili podľa toho. Z produktov z kategórií Zdravie a Deti a z ďalších citlivých produktov sa neučíme. Rozhodnutie o súhlase si prehliadač uloží tiež.

**Do okna „Ako zoraďujeme zľavy“ (tyká):** zákon 108/2024 žiada zverejniť hlavné parametre poradia a ich vzájomný význam ([dôvodová správa](https://www.najpravo.sk/dovodove-spravy/rok-2024/dovodova-sprava-k-zakonu-c-108-2024-z-z.html)). Prvý bod zoznamu nahradiť dvoma:

> 1. patria do kategórií a značiek, ktoré máš vybrané,
> 2. podobajú sa na to, čo na Talire pozeráš, ukladáš a hľadáš: značka, druh produktu, cena, e-shop a pre koho je,

A odsek pod ním:

> Najväčšiu váhu má tvoj výber, potom to, čo pozeráš, a potom výška zľavy a ušetrené eurá. Dve z desiatich kariet sú schválne mimo tvojich tém. Čo si web o tebe pamätá, nájdeš a vymažeš v sekcii Môj účet.

Podobne upraviť bod 4.3 v podmienkach používania.

## Zapojenie do webu

Robiť až po zlúčení vetvy o rýchlosti webu. Zmeny boli 30. 12. vyskúšané na dočasnej kópii webu bez prihlásenia, s vypnutým ukladaním. **Neskúšané:** prihlásený účet, výber z účtu a skutočný wishlist.

1. `scripts/build-web.mjs`: pridať `'odporucania.js'` do `SUBORY`. Súbor `ukazka-odporucania.html` tam **nepridávať**.
2. `web/index.html`: zmeny nižšie. Čísla riadkov sa po zlúčení posunú, hľadať podľa názvov funkcií.
3. `web/index.html`: štýl `.karta-dovod` a nové texty v `otvorPoradie()`.
4. `web/index.html`: otázka na súhlas, keď `odp.zobraz().istota > 0` a človek ešte neodpovedal. Odpoveď uložiť pod `SUHLAS + '_' + idÚčtu` (`ano` / `nie`), pri `ano` zavolať `odp.zapamataj()`.
5. `web/ucet.html`: časť „Čo si o mne web pamätá“ z `zobraz()`, s tlačidlami `zabudni()`, `vymaz()` a `nastavUcenie(false)`. Odvolanie súhlasu zmaže profil aj odpoveď. Zrušenie účtu tiež.
6. `web/ochrana-udajov.html` a podmienky: texty vyššie, v rovnakom nasadení.

**Na rozhodnutie pri zapájaní:** režim „Pre mňa“ sa dnes ľuďom s vybranými záujmami zapína sám a ukáže výhradne ich výber. Kým je zapnutý, karty mimo profilu sa neukážu. Odporúčanie: v `personalizuj()` nevolať `zapniPreMna()`, filter nechať na tlačidle.

Zmeny v `index.html`:

```diff
@@ -26,2 +26,3 @@
     <script src="poradie.js?v=1"></script>
+    <script src="odporucania.js?v=1"></script>
     <script src="uvod.js?v=3"></script>
@@ -1099,3 +1100,3 @@
 // Poradie „Odporúčané“ (poradie.js): dobré zľavy hore, e-shopy a kategórie sa striedajú
-const odporucane = pole => TaliraPoradie.zorad(pole, {
+const nastaveniePoradia = () => ({
     den: dnes(),
@@ -1105,2 +1106,22 @@
 });
+const odporucane = pole => TaliraPoradie.zorad(pole, nastaveniePoradia());
+
+// Učenie podľa správania (odporucania.js). Bez súhlasu sa učí len do zatvorenia stránky.
+const SUHLAS = 'talira_zaujmy_suhlas';
+let odp = TaliraOdporucania.vytvor({ ulozisko: null });
+let otvorenaZlava = null, filterCas;
+function spustiOdporucania(kto) {
+    let ano = false;
+    try { ano = localStorage.getItem(SUHLAS + '_' + kto) === 'ano'; } catch (e) {}
+    odp = TaliraOdporucania.vytvor(ano ? { kto } : { kto, ulozisko: null });
+}
+// Hľadanie alebo filter sa počíta, až keď pri ňom človek aspoň 3 sekundy ostane
+function naucSaZFiltra(vysledky) {
+    clearTimeout(filterCas);
+    const s = { ...stav }, hodnota = h => h === 'všetky' ? '' : h;
+    if (!s.hladat && !hodnota(s.kat) && !s.znacka && !s.eshopFilter) return;
+    filterCas = setTimeout(() => s.hladat
+        ? odp.zaznamenaj('hladanie', { text: s.hladat, vysledky })
+        : odp.zaznamenaj('filter', { kat: hodnota(s.kat), pod: hodnota(s.pod), znacka: s.znacka, eshop: s.eshopFilter, pohlavie: s.pohlavie, vysledky }), 3000);
+}
 // Výber dňa: každý deň iné z najlepších (nie stále tie isté 4)
@@ -1114,2 +1135,3 @@
     if (e.target.closest('#detail a[target="_blank"], #listky a[target="_blank"]')) zmeraj('klik-do-eshopu');
+    if (otvorenaZlava && e.target.closest('#detail .detail-akcie a, #detail .detail-ine a')) odp.zaznamenaj('preklik', otvorenaZlava);
 });
@@ -2039,2 +2061,3 @@
     mojeZnacky = (b.data || []).map(r => lenSlova(r.znacka)).filter(z => z.trim());
+    odp.nastavVybrane({ kategorie: [...mojeKategorie], znacky: mojeZnacky });
 }
@@ -2051,2 +2074,3 @@
 async function personalizuj(s) {
+    spustiOdporucania(s.user.id);
     try { await nacitajPreferencie(); } catch (e) { return; }
@@ -2054,2 +2078,3 @@
     if (maPreferencie()) { vyplnPas(nastaveniaWebu); zapniPreMna(); vykresli(); return; }
+    if (odp.zobraz().istota) vykresli();   // nič nevybrané, ale web si niečo pamätá z minula
     const { data, error } = await _supabase.from('profiles').select('uvod_hotovy').eq('id', s.user.id).maybeSingle();
@@ -2186,5 +2211,3 @@
         (!stav.cenaMax || Number(z.nova_cena) <= stav.cenaMax));
-    if (stav.zorad === 'dna') v = !stav.preMna && maPreferencie()
-        ? odporucane(v.filter(jeMoje)).concat(odporucane(v.filter(z => !jeMoje(z))))
-        : odporucane(v);
+    if (stav.zorad === 'dna') v = odp.zorad(v, nastaveniePoradia());
     if (stav.zorad === 'zlava') v.sort((a, b) => (b.zlavnene_percento || 0) - (a.zlavnene_percento || 0));
@@ -2247,2 +2270,3 @@
             ${TaliraCeny.popis(z)}
+            ${stav.zorad === 'dna' && odp.dovod(z) ? `<div class="karta-dovod">${esc(odp.dovod(z))}</div>` : ''}
             ${konciCoskoro ? `<div class="karta-koniec">Platí do ${datum(koniec)}</div>` : ''}
@@ -2253,3 +2277,5 @@
 function vykresli(posunNaVrch) {
+    if (stav.zobrazene === NA_STRANU) odp.obnov();   // pri „Ukázať viac“ sa poradie nesmie zmeniť
     const vsetky = filtrovane();
+    naucSaZFiltra(vsetky);
     vyplnDetailneFiltre();
@@ -2383,2 +2409,4 @@
     }
+    const ulozena = najdiZlavu(id);
+    if (ulozena) ma ? odp.odober('wishlist', ulozena) : odp.zaznamenaj('wishlist', ulozena);
     if (!ma) zmeraj('ulozene-do-wishlistu');
@@ -2503,2 +2531,4 @@
     zmeraj('otvoreny-detail');
+    otvorenaZlava = z;
+    odp.zaznamenaj('detail', z);
     const od = maVarianty(z) ? 'od ' : '';
@@ -2541,2 +2571,3 @@
             <span>Cenu si pred nákupom skontroluj v košíku e-shopu.</span>
+            <button type="button" class="odkaz-ui" onclick="nezaujimaMa(${Number(z.id)})">Toto ma nezaujíma</button>
         </div>
@@ -2544,3 +2575,12 @@
 }
+function nezaujimaMa(id) {
+    const z = najdiZlavu(id);
+    if (!z) return;
+    odp.nezaujimaMa(z);
+    zavriDetail();
+    vykresli();
+    toast('Túto zľavu ti už neukážeme');
+}
 function zavriDetail() {
+    otvorenaZlava = null;
     document.getElementById('detail-obal').classList.remove('otvorene');
```
