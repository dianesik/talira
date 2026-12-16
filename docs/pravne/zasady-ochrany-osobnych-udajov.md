# Zásady ochrany osobných údajov – Talira.sk

> **Koncept, nie živé znenie.** Platí verzia na webe (`podmienky.html`, `ochrana-udajov.html`, verzia 1.2). Tento koncept je podklad pre platenú verziu (predplatné, odstúpenie) a obsahuje neplatné údaje (Cloudflare, Anthropic).

**Verzia:** 1.0
**Dátum vydania:** 24. 11. 2026
**Účinné od:** [DÁTUM SPUSTENIA REGISTRÁCIÍ]

> **Poznámka pre prevádzkovateľa (pred zverejnením odstrániť):** Údaje v [hranatých zátvorkách] treba doplniť alebo overiť. Pred spustením odporúčame dať text skontrolovať advokátovi so zameraním na GDPR. Tento dokument zodpovedá tomu, ako Talira funguje k 24. 11. 2026: registrácia, profil, wishlist, nákupný zoznam s AI a beta bez platenej verzie. Pri každej novej funkcii (analytika, newsletter, SMS, predplatné) treba dokument aktualizovať *pred* jej spustením.

---

## Stručné zhrnutie

- Spracúvame len údaje potrebné na fungovanie Taliry. Údaje v profile nad rámec e-mailu sú dobrovoľné.
- Osobné údaje **nepredávame** a neposkytujeme ich e-shopom, ktorých zľavy zobrazujeme.
- Databáza je uložená v Európskej únii (Supabase, región [Frankfurt, Nemecko – overiť]).
- Analytické a marketingové cookies používame len s vaším súhlasom. Momentálne nepoužívame žiadne.
- Účet aj všetky údaje môžete kedykoľvek zmazať v nastaveniach účtu.

---

## 1. Prevádzkovateľ

Prevádzkovateľom osobných údajov spracúvaných na webe **talira.sk** je:

| | |
|---|---|
| **Obchodné meno / meno a priezvisko** | [doplniť] |
| **Sídlo / miesto podnikania** | [doplniť] |
| **IČO** | [doplniť] |
| **Zápis** | [Živnostenský register Okresného úradu … , č. … / Obchodný register Mestského súdu … , oddiel … , vložka …] |
| **E-mail pre ochranu údajov** | [sukromie@talira.sk] |
| **Poštová adresa pre žiadosti** | [doplniť, ak sa líši od sídla] |

(ďalej len „**Talira**“, „**my**“ alebo „**prevádzkovateľ**“)

**Zodpovedná osoba (DPO):** Nevymenovali sme ju, lebo nám to čl. 37 GDPR neukladá. Nevykonávame rozsiahle systematické monitorovanie ani rozsiahle spracúvanie osobitných kategórií údajov. So všetkými otázkami sa obracajte na e-mail uvedený vyššie.

Osobné údaje spracúvame v súlade s nariadením Európskeho parlamentu a Rady (EÚ) 2016/679 (ďalej len „**GDPR**“), so zákonom č. 18/2018 Z. z. o ochrane osobných údajov a so zákonom č. 452/2021 Z. z. o elektronických komunikáciách (pri cookies a elektronickom marketingu).

---

## 2. Koho sa tieto zásady týkajú

- **návštevníkov** webu talira.sk bez účtu,
- **registrovaných používateľov** s účtom Talira,
- osôb, ktoré nás **kontaktujú** e-mailom alebo cez formulár.

Zásady sa nevzťahujú na spracúvanie údajov v e-shopoch, do ktorých z Taliry prejdete kliknutím na ponuku. Každý e-shop (napr. Notino, Vivantis, Sport Vision, Alza) je samostatný prevádzkovateľ a spracúva vaše údaje podľa vlastných zásad. Talira od e-shopov nedostáva informácie o tom, čo ste si kúpili.

---

## 3. Aké údaje spracúvame, na aký účel a na akom právnom základe

### 3.1 Prehľad

| # | Účel | Kategórie údajov | Právny základ | Doba uchovávania |
|---|---|---|---|---|
| A | **Vytvorenie a vedenie účtu**, prihlásenie, obnova hesla | e-mail, heslo (iba hash, k heslu nemáme prístup), dátum registrácie, dátum potvrdenia e-mailu, posledné prihlásenie | plnenie zmluvy, čl. 6 ods. 1 písm. b) GDPR | po dobu trvania účtu |
| B | **Preukázanie prijatia podmienok** | dátum a čas prijatia, verzia podmienok | oprávnený záujem na preukázaní obsahu zmluvy, čl. 6 ods. 1 písm. f) GDPR | po dobu trvania účtu + 3 roky (všeobecná premlčacia lehota) |
| C | **Personalizovaný výber zliav** | obľúbené značky, kategórie a podkategórie, rozpočtové pásmo | plnenie zmluvy, čl. 6 ods. 1 písm. b) GDPR (personalizácia je jadrom služby, ktorú si objednávate) | po dobu trvania účtu alebo kým preferenciu nezmažete |
| D | **Dobrovoľné údaje v profile**: oslovenie menom, odporúčania podľa veku a pohlavia | meno, priezvisko, rok narodenia, pohlavie | súhlas, čl. 6 ods. 1 písm. a) GDPR | kým súhlas neodvoláte (vymazaním poľa v profile) alebo nezrušíte účet |
| E | **Wishlist a strážené ceny**: uloženie produktov, upozornenie na zlacnenie | názov a odkaz produktu, cena pri pridaní, cieľová cena, informácia o odoslaní upozornenia | plnenie zmluvy, čl. 6 ods. 1 písm. b) GDPR | po dobu trvania účtu alebo do odstránenia položky |
| F | **Nákupný zoznam s AI** | text požiadavky, ktorý napíšete, a z neho vytvorené vyhľadávacie parametre | plnenie zmluvy, čl. 6 ods. 1 písm. b) GDPR | po dobu trvania účtu alebo do odstránenia položky; u poskytovateľa AI pozri čl. 5 |
| G | **História prezerania** v rámci účtu: naposledy zobrazené produkty, odporúčania podobných zliav *[iba ak bude funkcia spustená]* | ID zobrazených produktov, čas zobrazenia | oprávnený záujem na zlepšení odporúčaní, čl. 6 ods. 1 písm. f) GDPR, s možnosťou namietať a históriu vypnúť | najviac 90 dní, potom automatické vymazanie |
| H | **Odporúčací program** | váš odporúčací kód, počet jeho použití | plnenie zmluvy, čl. 6 ods. 1 písm. b) GDPR | po dobu trvania účtu |
| I | **Servisné e-maily**: potvrdenie registrácie, obnova hesla, upozornenia, ktoré si sami zapnete, oznámenie o zmene podmienok | e-mail, obsah správy | plnenie zmluvy, čl. 6 ods. 1 písm. b) GDPR; pri zmene podmienok aj čl. 6 ods. 1 písm. c) GDPR | logy o odoslaní najviac 12 mesiacov |
| J | **Newsletter a novinky o Talire** *[až po spustení]* | e-mail, meno (ak ste ho uviedli), záznam o udelení a odvolaní súhlasu | súhlas, čl. 6 ods. 1 písm. a) GDPR a § 116 ods. 15 zákona č. 452/2021 Z. z. | do odvolania súhlasu; záznam o súhlase ešte 3 roky po odvolaní |
| K | **Bezpečnosť a ochrana pred zneužitím** (útoky, hromadné sťahovanie obsahu, zneužitie účtu) | IP adresa, čas a typ požiadavky, identifikátor prehliadača, chybové záznamy | oprávnený záujem na bezpečnosti služby, čl. 6 ods. 1 písm. f) GDPR | najviac 90 dní, pri bezpečnostnom incidente do jeho uzavretia |
| L | **Vybavenie vašej správy, sťažnosti alebo žiadosti** podľa GDPR | e-mail, meno, obsah komunikácie | oprávnený záujem na vybavení komunikácie, čl. 6 ods. 1 písm. f) GDPR; pri žiadostiach dotknutej osoby čl. 6 ods. 1 písm. c) GDPR | 1 rok od vybavenia; žiadosti podľa GDPR 3 roky |
| M | **Predplatné a fakturácia** *[až po spustení platenej verzie]* | meno, e-mail, fakturačná adresa, typ a obdobie predplatného, história platieb (bez údajov o karte) | plnenie zmluvy, čl. 6 ods. 1 písm. b) GDPR; zákonná povinnosť, čl. 6 ods. 1 písm. c) GDPR | po dobu predplatného; účtovné doklady 10 rokov podľa § 35 zákona č. 431/2002 Z. z. o účtovníctve |
| N | **Uplatňovanie a obrana právnych nárokov** | údaje potrebné v konkrétnom spore | oprávnený záujem, čl. 6 ods. 1 písm. f) GDPR | do právoplatného skončenia veci |

### 3.2 Čo je povinné a čo dobrovoľné

Na vytvorenie účtu potrebujeme len **e-mail a heslo**. Bez nich vám účet nevieme zriadiť. Všetky ostatné údaje v profile (meno, priezvisko, rok narodenia, pohlavie, telefón) sú **dobrovoľné**. Ak ich nevyplníte, Taliru môžete používať naplno, len výber nebude prispôsobený týmto údajom.

### 3.3 Odkiaľ údaje máme

Všetky osobné údaje získavame **priamo od vás** alebo z vášho používania Taliry. Nekupujeme databázy, nezískavame údaje zo sociálnych sietí a nespájame ich s údajmi z iných zdrojov.

### 3.4 Personalizácia a profilovanie

Výber zliav vám prispôsobujeme podľa preferencií, ktoré ste nám sami zadali (značky, kategórie, rozpočet, prípadne vek a pohlavie), a podľa produktov vo vašom wishlist-e. Ide o jednoduché profilovanie, ktoré:

- **nemá právne účinky** ani vás podobne závažne neovplyvňuje v zmysle čl. 22 GDPR. Ovplyvňuje len poradie a výber zobrazených zliav,
- **neovplyvňuje cenu**. Všetci používatelia vidia rovnaké ceny,
- môžete kedykoľvek obmedziť zmenou alebo vymazaním preferencií v profile.

### 3.5 Nákupný zoznam a umelá inteligencia

Text, ktorý napíšete do nákupného zoznamu (napr. „hydratačný krém pre suchú pleť do 20 €“), odošleme poskytovateľovi umelej inteligencie (čl. 5). Ten z neho vytvorí vyhľadávacie parametre (kategória, značka, cenové rozpätie).

- Odosielame **iba text požiadavky**, nie vaše meno, e-mail ani identifikátor účtu.
- O pomoci AI vás informujeme priamo pri tejto funkcii (čl. 50 nariadenia (EÚ) 2024/1689 o umelej inteligencii).
- Výsledok AI slúži len na vyhľadanie zliav. Nerobíme na jeho základe žiadne rozhodnutia s právnymi účinkami.
- **Do nákupného zoznamu nepíšte citlivé údaje**, najmä o zdravotnom stave (napr. diagnózy či lieky), ani údaje iných osôb. Takéto údaje cielene nespracúvame. Ak ich napriek tomu uvediete, spracujeme ich len v rozsahu nevyhnutnom na vyhľadanie a môžete ich kedykoľvek vymazať.

### 3.6 Údaje, ktoré nespracúvame

- údaje o platobných kartách (ani po spustení predplatného, tie spracúva výlučne platobná brána),
- informácie o vašich nákupoch v e-shopoch,
- polohu zariadenia,
- údaje zo sociálnych sietí.

---

## 4. Cookies a úložisko v prehliadači

### 4.1 Čo používame

Podľa § 109 ods. 8 zákona č. 452/2021 Z. z. môžeme bez vášho súhlasu ukladať do zariadenia iba informácie nevyhnutné na poskytnutie služby, o ktorú ste požiadali. Na všetko ostatné potrebujeme váš predchádzajúci súhlas. Toto pravidlo platí rovnako pre cookies aj pre lokálne úložisko prehliadača (localStorage).

| Kategória | Čo konkrétne | Účel | Doba | Súhlas |
|---|---|---|---|---|
| **Nevyhnutné (technické)** | prihlasovací token Supabase (`sb-…-auth-token`, localStorage) | udržanie prihlásenia | do odhlásenia, token sa automaticky obnovuje | nie je potrebný |
| **Nevyhnutné (technické)** | uložené nastavenia zobrazenia a dočasný wishlist neprihláseného návštevníka (`talira-…`, localStorage) | zapamätanie si voľby, ktorú ste sami urobili | do vymazania prehliadača | nie je potrebný |
| **Nevyhnutné (technické)** | záznam o vašej voľbe v cookie lište *[po zavedení lišty]* | aby sme sa vás nepýtali znova | 6 mesiacov | nie je potrebný |
| **Analytické** | *momentálne nepoužívame* [ak sa zavedú, doplniť nástroj, napr. Plausible / Google Analytics 4, názvy cookies a dobu] | štatistika návštevnosti | [doplniť] | **áno, vopred** |
| **Marketingové** | *nepoužívame* | – | – | **áno, vopred** |

### 4.2 Ak zavedieme analytické alebo marketingové cookies

Predtým, ako ich spustíme:

1. doplníme ich do tabuľky vyššie (nástroj, poskytovateľ, doba, prenos mimo EÚ),
2. zobrazíme cookie lištu s tlačidlami **„Prijať všetko“** a **„Odmietnuť všetko“** rovnako viditeľnými na prvej úrovni a s možnosťou podrobného nastavenia,
3. pred udelením súhlasu sa nenačíta žiadny analytický ani marketingový skript.

Súhlas budete môcť kedykoľvek zmeniť cez odkaz **„Nastavenia cookies“** v pätičke webu.

### 4.3 Obsah tretích strán

Pri zobrazení webu načítavame:

- **písma** zo služby Google Fonts (Google Ireland Ltd.) *[odporúčanie: písma hostovať priamo na talira.sk, potom túto odrážku odstrániť]*,
- **knižnice** zo služby jsDelivr (CDN),
- **obrázky produktov** priamo zo serverov e-shopov.

Pri načítaní sa vaša IP adresa a údaje o prehliadači technicky dostanú k týmto poskytovateľom, inak by obsah nemohli doručiť. Talira im nedáva žiadne ďalšie údaje.

---

## 5. Príjemcovia a sprostredkovatelia

Vaše údaje **nepredávame a neprenajímame**. Poskytujeme ich len sprostredkovateľom, ktorí pre nás zabezpečujú technickú prevádzku. Konajú výlučne podľa našich pokynov a na základe zmluvy podľa čl. 28 GDPR.

| Sprostredkovateľ | Činnosť | Miesto uloženia údajov | Záruky pri prenose mimo EHP |
|---|---|---|---|
| **Supabase, Inc.**, USA [doplniť adresu zmluvnej strany podľa DPA Supabase] | databáza, autentifikácia, odosielanie servisných e-mailov | **EÚ – [Frankfurt, AWS eu-central-1 – overiť v Project Settings]** | Údaje sú fyzicky uložené v EÚ. Pre prípadný vzdialený prístup z USA platia štandardné zmluvné doložky (SCC) v DPA Supabase |
| **Anthropic PBC**, San Francisco, USA (alebo Anthropic Ireland Ltd. – [overiť zmluvnú stranu]) | spracovanie textu požiadaviek v nákupnom zozname | USA | štandardné zmluvné doložky (rozhodnutie Komisie (EÚ) 2021/914), prípadne EU-US Data Privacy Framework [overiť certifikáciu]. Podľa obchodných podmienok API poskytovateľ údaje nepoužíva na trénovanie modelov a uchováva ich najviac [30] dní [overiť aktuálnu lehotu] |
| **[Cloudflare, Inc. – overiť hosting]** | hosting webu, ochrana pred útokmi | globálna sieť | štandardné zmluvné doložky / EU-US DPF |
| *[Poskytovateľ newslettera – po spustení]* | rozosielanie noviniek | [doplniť] | [doplniť] |
| *[Platobná brána, napr. Stripe Payments Europe Ltd. / GoPay s.r.o. – po spustení predplatného]* | spracovanie platieb | [doplniť] | [doplniť] |
| *[Účtovník/účtovná kancelária – po spustení predplatného]* | vedenie účtovníctva | SR | – |

Aktuálny zoznam sprostredkovateľov vám na požiadanie pošleme e-mailom. Pred zapojením nového sprostredkovateľa tento zoznam aktualizujeme.

**Orgány verejnej moci:** Údaje môžeme poskytnúť súdom, orgánom činným v trestnom konaní alebo dozorným orgánom (napr. Úrad na ochranu osobných údajov SR, Slovenská obchodná inšpekcia), ak nám to ukladá zákon.

**E-shopy:** Keď kliknete na ponuku, prejdete na web e-shopu. Odkaz môže obsahovať parameter, ktorý e-shopu alebo partnerskej sieti oznamuje, že ste prišli z Taliry (napr. `utm_source=talira`) *[ak budú partnerské odkazy, doplniť: „alebo partnerský identifikátor siete [Dognet / CJ / Awin]“]*. Tento parameter **neobsahuje vaše osobné údaje** (e-mail, meno ani ID účtu).

---

## 6. Ako dlho údaje uchovávame

Konkrétne lehoty pre jednotlivé účely sú v tabuľke v čl. 3.1. Všeobecne platí:

- **Zrušenie účtu:** Všetky údaje účtu, profilu, wishlistu, nákupného zoznamu a histórie vymažeme **do 30 dní** od zrušenia. Zo záloh databázy zmiznú automaticky najneskôr do **[7] dní** po tomto vymazaní [overiť podľa plánu Supabase: Free – bez záloh, Pro – 7 dní denných záloh]. Uchováme iba záznam o prijatí podmienok (čl. 3.1, riadok B) a údaje, ktoré musíme uchovávať podľa zákona.
- **Neaktívny účet:** Ak sa do účtu **24 mesiacov** neprihlásite, e-mailom vás upozorníme. Ak sa neprihlásite ani do 30 dní od upozornenia, účet aj s údajmi vymažeme.
- Po uplynutí doby uchovávania údaje **vymažeme alebo nezvratne anonymizujeme** (napr. na štatistiku, koľko ľudí sleduje danú značku, bez možnosti spätne určiť osobu).

---

## 7. Vaše práva

Vo vzťahu k svojim osobným údajom máte tieto práva:

| Právo | Čo znamená | Ako ho uplatniť |
|---|---|---|
| **Prístup** (čl. 15 GDPR) | potvrdenie, či vaše údaje spracúvame, a ich kópia | e-mailom; prvá kópia je bezplatná |
| **Oprava** (čl. 16) | oprava nesprávnych alebo doplnenie neúplných údajov | sami v nastaveniach profilu alebo e-mailom |
| **Vymazanie** (čl. 17) | „právo na zabudnutie“ | tlačidlo **„Zrušiť účet“** v nastaveniach alebo e-mailom |
| **Obmedzenie spracúvania** (čl. 18) | dočasné „zmrazenie“ údajov, napr. kým preverujeme ich správnosť | e-mailom |
| **Prenosnosť** (čl. 20) | údaje, ktoré ste nám poskytli (profil, preferencie, wishlist, nákupný zoznam), v strojovo čitateľnom formáte JSON | e-mailom *[odporúčanie: tlačidlo „Stiahnuť moje údaje“ v nastaveniach]* |
| **Námietka** (čl. 21) | proti spracúvaniu na základe oprávneného záujmu (riadky B, G, K, L, N v čl. 3.1). Proti priamemu marketingu máte toto právo vždy, bez udania dôvodu | e-mailom; históriu prezerania vypnete v nastaveniach |
| **Odvolanie súhlasu** (čl. 7 ods. 3) | kedykoľvek, rovnako jednoducho, ako ste ho udelili. Spracúvanie pred odvolaním zostáva zákonné | vymazaním údajov v profile, odkazom „Odhlásiť sa“ v e-maile alebo v nastaveniach cookies |
| **Nebyť predmetom automatizovaného rozhodovania** (čl. 22) | takéto rozhodovanie nevykonávame | – |

**Postup vybavenia:**

1. Žiadosť pošlite na **[sukromie@talira.sk]**, ideálne z e-mailu, ktorý máte pri účte.
2. Ak ju pošlete z iného e-mailu, môžeme vás požiadať o overenie totožnosti (napr. potvrdením odkazu zaslaného na e-mail pri účte). Robíme to preto, aby údaje nedostal niekto iný.
3. Odpovieme **bez zbytočného odkladu, najneskôr do 1 mesiaca**. Pri zložitých alebo početných žiadostiach môžeme lehotu predĺžiť o ďalšie 2 mesiace. O predĺžení vás informujeme v pôvodnej lehote aj s dôvodom.
4. Vybavenie je **bezplatné**. Za zjavne neopodstatnené alebo opakované žiadosti môžeme účtovať primeraný poplatok alebo ich odmietnuť (čl. 12 ods. 5 GDPR).

**Sťažnosť dozornému orgánu:** Ak sa domnievate, že vaše údaje spracúvame v rozpore s predpismi, môžete podať návrh na začatie konania na:

> **Úrad na ochranu osobných údajov Slovenskej republiky**
> Hraničná 12, 820 07 Bratislava 27
> [www.dataprotection.gov.sk](https://www.dataprotection.gov.sk) · statny.dozor@pdp.gov.sk

Budeme radi, ak sa najprv obrátite na nás. Väčšinu vecí vieme vyriešiť rýchlo.

---

## 8. Zabezpečenie údajov

Prijali sme tieto technické a organizačné opatrenia (čl. 32 GDPR):

- šifrovaná komunikácia (HTTPS/TLS) a šifrovanie databázy v pokoji,
- heslá ukladáme iba ako hash (bcrypt), nie v čitateľnej podobe,
- **riadkové zabezpečenie databázy (Row Level Security):** každý používateľ technicky vidí len svoje vlastné údaje,
- prístup do administrácie má len prevádzkovateľ a [počet] poverených osôb, s dvojfaktorovým overením,
- bezpečnostné hlavičky webu (Content Security Policy, zákaz vkladania do rámcov a pod.),
- minimalizácia: poskytovateľovi AI neposielame identifikátory používateľa.

---

## 9. Postup pri porušení ochrany osobných údajov

Porušením ochrany osobných údajov je napríklad únik databázy, neoprávnený prístup k účtom alebo omylom zverejnené údaje. Pri podozrení na porušenie postupujeme takto:

1. **Zastavenie a zabezpečenie (ihneď):** obmedzíme ďalší únik (zmena prístupových kľúčov, zablokovanie útočníka, odpojenie dotknutej funkcie) a zabezpečíme záznamy.
2. **Posúdenie rizika (do 24 hodín):** zistíme, aké údaje a koľkých osôb sa porušenie týka a aké riziko vám hrozí (napr. phishing, zneužitie hesla na iných weboch).
3. **Oznámenie Úradu na ochranu osobných údajov SR (do 72 hodín):** ak porušenie pravdepodobne povedie k riziku pre vaše práva, oznámime ho Úradu najneskôr do 72 hodín od zistenia (čl. 33 GDPR).
4. **Oznámenie vám (bez zbytočného odkladu):** ak porušenie pravdepodobne povedie k **vysokému riziku** (napr. únik e-mailov spolu s obsahom nákupného zoznamu), informujeme vás e-mailom (čl. 34 GDPR). Uvedieme, čo sa stalo, aké údaje sú dotknuté, čo sme urobili a čo môžete urobiť vy (napr. zmeniť heslo).
5. **Sprostredkovatelia:** zmluvy so sprostredkovateľmi (Supabase, Anthropic a ďalší) ich zaväzujú oznámiť nám porušenie bez zbytočného odkladu, aby sme mohli dodržať uvedené lehoty.
6. **Evidencia:** každé porušenie, aj také, ktoré nebolo potrebné oznamovať, zaznamenáme do internej evidencie (čl. 33 ods. 5 GDPR) spolu s prijatými opatreniami.

Ak zistíte bezpečnostnú chybu alebo podozrivú aktivitu vo svojom účte, napíšte nám ihneď na **[bezpecnost@talira.sk / sukromie@talira.sk]**.

---

## 10. Vek používateľov

Talira je určená osobám **od 16 rokov** (§ 15 ods. 1 zákona č. 18/2018 Z. z.). Vedome nespracúvame údaje mladších osôb. Ak zistíme, že účet založila osoba mladšia ako 16 rokov, účet aj s údajmi bez zbytočného odkladu vymažeme. Zákonný zástupca nás o tom môže informovať na e-mail uvedený v čl. 1.

---

## 11. Zmeny týchto zásad

Zásady aktualizujeme pri zmene spracúvania (napr. pri novej funkcii alebo novom sprostredkovateľovi) alebo pri zmene predpisov.

- Pri **podstatnej zmene** (nový účel, nová kategória údajov, nový príjemca mimo EÚ) vás budeme informovať e-mailom a oznámením po prihlásení **aspoň 14 dní pred účinnosťou**. Ak by zmena vyžadovala nový súhlas, požiadame vás oň zvlášť.
- Každá verzia má číslo a dátum. Predchádzajúce verzie sú dostupné na [talira.sk/ochrana-udajov/archiv].

| Verzia | Dátum | Zmena |
|---|---|---|
| 1.0 | 24. 11. 2026 | prvé vydanie |

---

## 12. Kontakt

So všetkými otázkami o osobných údajoch sa obracajte na:
**[sukromie@talira.sk]** · [poštová adresa z čl. 1]
