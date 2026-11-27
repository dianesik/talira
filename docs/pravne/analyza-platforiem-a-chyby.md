# Analýza právnych dokumentov porovnateľných platforiem

**Dátum:** 24. 11. 2026 · Podklad k verzii 1.0 dokumentov Taliry

## Zdroje a čo sa podarilo prečítať

| Platforma | Prečítané dokumenty | Poznámka |
|---|---|---|
| **Heureka** | [Ochrana osobných údajov](https://heureka.group/en/terms-and-conditions/protection-of-personal-data-on-heureka-portal), [Podmienky používania portálu](https://heureka.group/en/terms-and-conditions/terms-of-use-of-the-heureka-portal) (účinné od 1. 8. 2025) | zásady prečítané v anglickej verzii, záväzná je česká |
| **Pricemania** | [Všeobecné zmluvné podmienky](https://www.pricemania.sk/vseobecne-zmluvne-podmienky), [Podmienky registrácie](https://www.pricemania.sk/podmienky-a-pravidla-registracie) | samostatné zásady ochrany údajov na webe nie sú |
| **Zľavomat** | [Spracúvanie osobných údajov](https://www.zlavomat.sk/spracuvani-osobnych-udajov) (12. 11. 2026), [Podmienky používania](https://www.zlavomat.sk/podmienky-pouzivania) (13. 11. 2026), [Premium klub](https://www.zlavomat.sk/premium-klub) | – |
| **Alza** | [Privacy policy](https://www.alza.sk/privacy-policy) | adresa `/ochrana-osobnych-udajov` vedie na článok, nie na zásady |
| **Notino** | [Ochrana osobných údajov](https://www.notino.sk/ochrana-osobnych-udajov/) | – |
| **Mall.sk** | – | mall.sk presmerúva na Allegro.sk. Zásady Allegra server pre automatizovaný prístup blokuje (HTTP 403). Videla som len cookie lištu: 18 partnerov, IAB TCF, súhlas platí 12 mesiacov |

---

## 1. Heureka – najbližší model (porovnávač cien)

**Silné stránky**
- Konkrétne lehoty: účet 4 roky od posledného prihlásenia, cookies do 12 mesiacov, konverzné cookies 30 dní.
- Účely sú priradené k právnym základom. Cookies rozdeľuje na nevyhnutné (oprávnený záujem) a analytické/marketingové (súhlas).
- **Transparentné poradie:** sponzorované ponuky sú prvé a radia sa podľa ceny za klik, ostatné podľa ceny (čl. 3.4). Takto má vyzerať informácia o hlavných parametroch poradia.
- Zmena podmienok sa oznamuje e-mailom 15 dní vopred. Pomenovaná zodpovedná osoba (dpo@heureka.cz).

**Slabé stránky**
- Pre slovenských používateľov platí české právo, česká ČOI a český ÚOOÚ. Slovenský úrad ani zákon č. 18/2018 Z. z. v texte nie sú.
- Zoznam sprostredkovateľov je v samostatnom PDF, zoznam cookies iba v lište (Didomi).
- Recenzie sa zverejňujú bez predchádzajúcej kontroly.
- Nie je výslovný zákaz scrapingu ani metodika „pôvodnej ceny“ či 30-dňovej najnižšej ceny.

**Pre Taliru:** prevziať štruktúru poradia (čl. 4.3 podmienok) a konkrétne lehoty. Neprevziať cudzie právo.

## 2. Pricemania – príklad, ako to nerobiť

**Silné stránky**
- Slovenské právo a slovenské súdy, konkrétna lehota (neaktívny účet sa vymaže po 6 mesiacoch).
- Pri newsletteri a hodnoteniach cituje súhlas s presným ustanovením.

**Slabé stránky**
- **Chýbajú samostatné zásady ochrany údajov.** Ochrana údajov je len v jednom článku VZP.
- O cookies, analytike ani pixeloch nie je ani slovo.
- Retencia „po dobu trvania záujmu“, sprostredkovatelia nie sú pomenovaní.
- **Dve rozdielne adresy sídla** v dvoch dokumentoch.
- Partneri platia PPC a od toho závisí poradie, ale používateľom to nie je jasne oznámené a platené výsledky nie sú označené.
- Zmeny podmienok platia od zverejnenia, bez oznámenia.

**Pre Taliru:** jednotné údaje o prevádzkovateľovi vo všetkých dokumentoch, samostatný dokument o ochrane údajov a výslovné označenie platených pozícií.

## 3. Zľavomat – zľavová platforma s klubom

**Silné stránky**
- Jasne vymedzená rola („prevádzkovateľ online trhu“, predávajúcim je poskytovateľ).
- **Overené recenzie:** hodnotiť môže len ten, kto voucher využil.
- Pomenovaní príjemcovia vrátane AI (OpenAI Ireland, chat sa uchováva 30 dní) a vyhlásenie, že AI nerobí rozhodnutia podľa čl. 22.
- Cookie lišta s tlačidlami „Iba nevyhnutné / Prispôsobiť / Prijať všetko“. ADR cez SOI, dátum verzie.

**Slabé stránky**
- **Chýbajú konkrétne lehoty uchovávania** („tak dlho, ako je nevyhnutné“).
- E-mailový marketing aj profilovanie stoja na oprávnenom záujme. Pri e-mailoch je to podľa § 116 zákona č. 452/2021 Z. z. sporné.
- Nešťastná formulácia „predávame osobné údaje mimo EHP“.
- Účet možno pozastaviť „výnimočne na neurčito“, podmienky sa menia jednostranne zverejnením.
- Vylučuje zodpovednosť za správnosť zliav, hoci ich sám propaguje.

**Pre Taliru:** inšpirácia pri informovaní o AI. Pri predplatnom však treba ísť ďalej (cena, obnovenie, odstúpenie). Premium klub Zľavomatu nie je platené predplatné, preto tieto pravidlá vôbec nerieši.

## 4. Alza – veľký e-shop

**Silné stránky**
- Mimoriadne konkrétne lehoty: účet + 5 rokov, cookies so správaním 30 dní, nahrávky hovorov 1 rok, AI asistenti 3 roky, kamery 90/21 dní.
- Pomenovaní príjemcovia s IČO (Adyen, Intrum, Heureka, ROUCEK Group) a firmy v skupine.
- Technická konkrétnosť zabezpečenia (bcrypt, cost 12, dvojfázové overenie).
- Tlačidlo „Žiadosť o zaslanie mojich údajov“ priamo v účte, teda samoobslužná prenosnosť.

**Slabé stránky**
- Personalizácia a cookies sú uvedené na oprávnenom záujme, hoci lišta žiada súhlas. To je vnútorný rozpor.
- Pri súhlase je všeobecná lehota „7 rokov“, ktorá nedáva zmysel.
- Zle nasmerovaná URL (`/ochrana-osobnych-udajov` je predajný článok o skartovačkách).
- Postup pri porušení ochrany údajov nie je opísaný, je len uvedené právo „byť informovaný“.

**Pre Taliru:** samoobslužné uplatnenie práv (export, zmazanie) a konkrétne lehoty pre každý typ údajov.

## 5. Notino – kozmetický e-shop (zdroj ponúk Taliry)

**Silné stránky**
- Údaje sú rozdelené podľa situácie („ak nakúpite“, „ak ste členom klubu“, „ak si nastavíte stráženie dostupnosti“). Je to veľmi čitateľné.
- Výslovne uvádza, že profilovanie nemá právne účinky. Wishlist aj stráženie dostupnosti sú opísané osobitne.
- Kategórie príjemcov a prenos mimo EÚ cez štandardné zmluvné doložky.

**Slabé stránky**
- Príjemcovia sú len v kategóriách, bez mien.
- Registrovaným posiela marketing „na základe plnenia zmluvy o klube“. Takýto právny základ je sporný.
- Lehoty sú opísané väčšinou všeobecne („po dobu zmluvného vzťahu“).
- Pri recenziách a strážení dostupnosti žiada súhlas, hoci by stačila zmluva. Súhlas je potom zbytočne krehký.

**Pre Taliru:** štruktúra „čo spracúvame v ktorej situácii“, výslovná zmienka o wishliste a upozorneniach na cenu.

## 6. Allegro (bývalé Mall.sk)

Celé dokumenty sa nepodarilo načítať. Z cookie lišty vyplýva rozsiahle profilovanie, spájanie zariadení a údajov z iných zdrojov a 18 reklamných partnerov. Je to opak toho, čím sa Talira chce odlíšiť. Ak chcete analýzu Allegra doplniť, stačí mi vložiť text zásad z prehliadača.

---

## Špecifiká agregátora zliav, ktoré žiadna z platforiem nerieši dobre

1. **Metodika zľavy.** Nikto nevysvetľuje, z akej „pôvodnej ceny“ sa zľava počíta. Talira má vlastnú cenovú históriu (`zlavy_historia`), takže môže zobraziť 30-dňové minimum. To by bola skutočná konkurenčná výhoda (čl. 4.2 podmienok).
2. **Prečo je ponuka na prvom mieste.** Zrozumiteľne to uvádza len Heureka (čl. 4.3 podmienok).
3. **Čo sa dozvie e-shop po prekliku.** Nikto neuvádza, či odkaz nesie identifikátor používateľa (čl. 5 zásad).
4. **AI vyhľadávanie a citlivé údaje.** Pri kozmetike napríklad „krém na atopický ekzém“ prezrádza zdravotný stav. Upozornenie na to nemá nikto (čl. 3.5 zásad).

---

## 5 najdôležitejších vecí, ktoré boli v pôvodnom návrhu zle alebo chýbali

### 1. „GDPR súhlas“ pri registrácii je nesprávny právny základ
V kóde sa pri registrácii natvrdo ukladá `gdpr_suhlas: true` ([vchod.html:760](../../vchod.html)). Používateľ pritom nič nezaškrtáva, je tam len text „Vytvorením účtu súhlasíš s podmienkami…“. Účet sa však spracúva na základe **plnenia zmluvy**, nie súhlasu. Súhlas podmienený registráciou nie je slobodný (čl. 7 ods. 4 GDPR), takže by bol neplatný. Záznam navyše tvrdí niečo, čo sa nestalo.
**Oprava:** stĺpec premenovať na `podmienky_prijate_at` + `podmienky_verzia`. Súhlas zbierať samostatne a nezaškrtnutý len tam, kde je naozaj potrebný: newsletter, analytické cookies, prípadne vek a pohlavie.

### 2. Úplne chýbal postup pri porušení ochrany údajov
Pôvodný návrh nemal kapitolu o úniku dát. Nebola tam lehota 72 hodín na oznámenie ÚOOÚ (čl. 33), kritérium „vysokého rizika“ na informovanie používateľov (čl. 34) ani povinná interná evidencia incidentov. Doplnené v čl. 9 zásad. Odporúčam založiť si aj jednoduchý súbor „Evidencia incidentov“ a v Supabase si nastaviť upozornenia na neobvyklé prístupy.

### 3. Chýbala transparentnosť poradia, odmeny a výpočtu zľavy
Podmienky mali affiliate len v hranatej zátvorke ako „ak budeš…“. Neopisovali, **podľa čoho sa ponuky radia**, a sľubovali „len zľavy od 40 % z pôvodnej ceny e-shopu“ bez overenia, či pôvodná cena nie je umelo nafúknutá. Agregátor, ktorý zľavu propaguje, sa môže sám dopustiť nekalej obchodnej praktiky (zákon č. 108/2024 Z. z.). Doplnené v čl. 2.3 a 4 podmienok: hlavné parametre poradia, vplyv personalizácie, označenie partnerských odkazov a 30-dňové minimum z vlastnej histórie cien.

### 4. Odstúpenie od zmluvy a paywall boli neúplné
Chýbali: **funkcia (tlačidlo) na odstúpenie**, povinná pri online zmluvách od 19. 6. 2026 (smernica (EÚ) 2023/2673), výslovná žiadosť o skoršie začatie plnenia, potvrdenie na trvanlivom nosiči a vzorový formulár. Chýbala aj ochrana existujúcich beta používateľov: že sa ich účet nikdy automaticky nezmení na platený, oznámenie 30 dní vopred, pripomienka pred ročným obnovením, zrušenie rovnako jednoduché ako objednávka a postup pri zmene ceny. Doplnené v čl. 9 a 10. Pred spustením platenej verzie to musí skontrolovať advokát.

### 5. Zoznam spracúvaní nezodpovedal reálnej platforme
- **História prezerania** (spomínate ju v zadaní) v návrhu vôbec nebola. Doplnená ako riadok G s právnym základom, 90-dňovou lehotou a možnosťou vypnutia. Ak ju zavediete, musí sa dať vypnúť v nastaveniach.
- **localStorage** (`talira-wishlist-prototyp` v [index.html](../../index.html)) a lehoty uchovávania pre jednotlivé účely chýbali. Väčšina bola v tvare „[napr. 90] dní“.
- **Google Fonts** sa načítavajú zo serverov Google, takže IP adresa každého návštevníka ide do Google bez súhlasu. Nemecký súd (LG München, 2022) to posúdil ako porušenie GDPR. **Odporúčam písma hostovať priamo na talira.sk.** Je to jednoduchá technická zmena a odpadne tým celá odrážka v zásadách.
- Pre úplnosť: návrh určoval len rozhodné právo, nie príslušnosť súdov, a neuvádzal ochranu spotrebiteľa podľa nariadení Rím I a Brusel I bis.

### Ďalšie drobnosti
- Pôvodné texty tykali a oslovovali výlučne v ženskom rode („sama“, „používateľky“). Databáza pritom pozná aj pohlavie `muz` a `ine`. V právnych dokumentoch je bezpečnejšie neutrálne vykanie, ktoré som použila. Na marketingových stránkach môže tón Taliry zostať tykací.
- Chýbalo číslo verzie a história zmien. Bez nich sa nedá preukázať, s ktorým znením používateľ súhlasil.
- Sprostredkovatelia mali „[overiť]“ pri mechanizme prenosu do USA. Pri Supabase je potrebné aj formálne akceptovať ich DPA v dashboarde (Organization → Legal Documents).
