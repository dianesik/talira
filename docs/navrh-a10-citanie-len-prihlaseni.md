# A10: čo je zadarmo a čo platené

Stav k 30. 12. 2026. **Naprogramované, ale nenasadené a nezapnuté.** Obe migrácie, koniec bety aj návrat späť prešli na skúšobnej databáze v počítači (PGlite) s dnešnými zľavami. **V ostrej databáze už beží migrácia 1** (Diana, 30. 12. 2026, overené). Migrácia 2 čaká na nasadenie webu. Stránky sú overené s náhradnými odpoveďami databázy.

## Ako to spustiť (poradie je dôležité)

1. ✓ Hotovo 30. 12.: v Supabase spustiť `supabase/migrations/20261231_clenstvo_1_urovne.sql`. Nič nezamyká. Na konci ukáže dnešných 10 zliav.
2. Nasadiť web.
3. Až potom spustiť `20261231_clenstvo_2_zamknutie.sql`. Na konci má ukázať 0 riadkov.
4. Prejsť tabuľku „Kontrola po zamknutí“ dole.

Keby sa niečo pokazilo, SQL v časti „Návrat časti 2“ vráti čítanie do dnešného stavu.

## Rozhodnuté (Diana, 30. 12. 2026)

| | Bez účtu | Účet zadarmo | Platiaci člen |
|---|---|---|---|
| 10 najlepších zliav dňa | áno | áno | áno |
| Kódy a akcie e-shopov | áno | áno | áno |
| Archív skončených zliav | áno | áno | áno |
| Wishlist | – | do 5 vecí | bez limitu |
| Všetky zľavy, filtre a hľadanie | – | – | áno |
| „Pre mňa“ | – | – | áno |
| E-maily o zlacnení | – | – | áno |
| Nákupný zoznam | – | – | áno |

**Počas bety má každý s účtom všetko.** Bez účtu platí prvý stĺpec. Predbežná cena členstva je 5 € mesačne (Diana, 30. 12. 2026), na web zatiaľ nepatrí.

**Mesiac zadarmo** (rozhodnuté 30. 12. 2026): kto má účet už počas bety, tomu začne plynúť koncom bety. Kto sa zaregistruje až po nej, tomu začne registráciou. Ešte nie je naprogramovaný, treba ho mať hotový pred prepnutím na `platene`.

**Názov** je „10 zliav dňa“ (rozhodnuté 30. 12. 2026). „Výber dňa“ je iná vec, označuje sa ručne v admine (◆) a vidia ho len členovia. Platená časť sa volá „Členstvo“, človek je „člen“.

## Prečo to treba riešiť v databáze

Dnes neprihláseného iba presmeruje stránka. Databáza vydá všetky zľavy každému, kto sa jej opýta priamo. Platená časť bude naozaj zamknutá, až keď ju bude strážiť databáza.

## Ako to bude fungovať

Tri miesta, každé rozhoduje o jednej veci:

| Čo sa mení | Kde |
|---|---|
| **Kto je na akej úrovni** (0 bez účtu, 1 zadarmo, 2 platiaci) | funkcia `uroven_uctu()` |
| **Koniec bety** | jeden riadok v `nastavenia`: `clenstvo_rezim` = `beta` alebo `platene` |
| **Ktoré zľavy sú zadarmo a koľko** | funkcia `vyber_zliav_dna()` |

Platiaci je účet so `subscription` = `active`, alebo `cancelled` do konca zaplateného obdobia (`subscription_do`). Člen bez dátumu konca má prístup natrvalo, to je pre blízkych. Mesiac zadarmo a odmena za pozvanie sú len posunutý dátum. Používateľ si tieto stĺpce sám zmeniť nevie, to je už zabezpečené.

### Kde sa uloží 10 zliav dňa

V novej tabuľke `denny_vyber` (deň, poradie, zľava). Vyberie sa raz, a preto ho majú všetci rovnaký. Keby si ho počítala každá stránka sama, líšil by sa podľa toho, kedy sa otvorila.

- Výber pripraví prvá návšteva dňa (funkcia `zlavy_dna()`). Nočný beh ani zapnutý počítač na to netreba.
- Ďalšie otvorenia nič nezamiešajú, len doplnia zľavy, ktoré medzitým skončili.
- Tabuľka zároveň ukáže, čo bolo zadarmo v ktorý deň.

Pravidlá (menia sa iba vo funkcii `vyber_zliav_dna()`):

1. platná zľava 40 až 90 %, s fotkou, cenou a kategóriou, ušetrí aspoň 5 €,
2. najprv kategória, ktorá vo výbere ešte nie je,
3. v nej vyhráva percento zľavy a k tomu bod za každé ušetrené 4 € (najviac 30 bodov),
4. najviac 3 zľavy z jedného e-shopu,
5. bez podmienok typu 1+1, bez klubových cien a bez Vivantisu,
6. ten istý produkt z viacerých e-shopov len raz,
7. čo bolo vo výbere za posledných 7 dní, sa neopakuje.

### Wishlist zadarmo

- Šiestu vec databáza odmietne a stránka to vysvetlí.
- Uložiť sa dá len zľava, ktorú človek práve vidí. Uloženú vidí ďalej, aj keď z desiatky vypadne.
- Kto má po bete uložených viac než 5 vecí, o nič nepríde. Aktuálnu cenu uvidí pri 5 najnovších, pri ostatných uložený názov a odkaz. Ďalšiu pridá, až keď ich bude mať menej než 5.

## Čo sa zmenilo na stránkach a v skriptoch

| Miesto | Zmena |
|---|---|
| `prihlasenie.html` (vstup) | 10 zliav dňa, kódy a akcie, skutočné počty zliav. |
| `archiv.html` | Otvorený bez prihlásenia. „Sledovať“ bez účtu vedie na registráciu. |
| `index.html`, `index.js`, `index-data.js` | Účet zadarmo vidí 10 zliav, akcie a zoznam toho, čo je pre členov. |
| `wishlist.html` | Limit 5 a položka, ktorej dnešnú cenu účet nevidí. |
| `ucet.html`, `ucet.js` | „Moje členstvo“. Úroveň zisťuje `TaliraUcet.uroven`. |
| `upozornenia.js` | Posiela len členom. **Databáza to sama nezastaví**, skripty majú servisný kľúč a zámok obchádzajú. |
| `ai-zoznam.js` | Úroveň overí pred limitom aj pred volaním AI. |

Kým migrácia 1 nebeží, stránky, e-maily aj nákupný zoznam sa správajú ako k členovi a vstupná stránka nové zľavy skryje.

## Koniec bety

1. Oznámiť e-mailom aspoň 30 dní vopred. Počíta s tým aj koncept podmienok (čl. 9.1 b), ktorý ešte neplatí. Existujúci účet sa nikdy sám nezmení na platený.
2. Upraviť texty na `prihlasenie.html`: „Teraz zadarmo“, „Stačí účet zadarmo a zľavy máš pred sebou“ a „Ďalších … zliav uvidíš po prihlásení“. Po bete už nebudú pravda. Skontrolovať aj `podmienky.html`.
3. Prepnúť `clenstvo_rezim` na `platene` (SQL dole).

## Čo zámok nevyrieši

- Archív je zadarmo aj s odkazmi. Skončená zľava môže v e-shope ešte chvíľu platiť.
- Platiaci člen si zľavy stiahnuť môže. Pomohol by až limit na serveri.
- Desať zliav denne je za mesiac asi 300 verejných zliav. To je zámer, len o tom treba vedieť.

## Čo ešte treba rozhodnúť

Spustenie to nebrzdí.

- Konečná cena členstva (predbežne 5 € mesačne). Potvrdiť podľa ohlasov z bety, najneskôr pred oznámením jej konca, a prepočítať náklady, poplatky a dane.

---

## SQL na prepnutie a návrat

`eshop_akcie`, `eshopy` a `eshop_recenzie` ostávajú verejné.

### Koniec bety

```sql
insert into public.nastavenia (kluc, hodnota) values ('clenstvo_rezim', 'platene')
on conflict (kluc) do update set hodnota = excluded.hodnota;
```

Späť do bety: to isté s hodnotou `beta`.

### Návrat časti 2

```sql
begin;
do $$
declare t text;
begin
  foreach t in array array['zlavy','zlavy_historia','ceny_historia','ceny_snapshots','produkty_katalog','kanonicky_produkty'] loop
    execute format('drop policy if exists "citanie podla urovne" on public.%I', t);
    execute format('drop policy if exists "verejne citanie" on public.%I', t);
    execute format('create policy "verejne citanie" on public.%I for select using (true)', t);
  end loop;
end $$;
drop trigger if exists wishlist_limit on public.wishlist;
drop policy if exists "user vlastny wishlist" on public.wishlist;
create policy "user vlastny wishlist" on public.wishlist for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists ai_zoznam_insert on public.ai_zoznam;
create policy ai_zoznam_insert on public.ai_zoznam for insert with check (auth.uid() = user_id);
commit;
```

### Kontrola po zamknutí

| Kto | Čo má vidieť |
|---|---|
| Bez účtu | 10 zliav dňa, akcie a archív. Aktívnych zliav databáza vydá najviac toľko, koľko je v dennom výbere. |
| Testovací účet `expired` | To isté, plus wishlist: piata vec prejde, šiesta nie. Zľavu mimo výberu nepridá. |
| Bežný účet v bete | Všetko ako dnes. |
| Admin | Rovnaké počty ako pred zmenou. |
| Rýchlosť | Archív číta históriu cien po riadkoch cez pravidlo zliav, v skúšobnej databáze bez spomalenia, na ostrej ho ešte pozrieť. |
