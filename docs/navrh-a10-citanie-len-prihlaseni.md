# Návrh A10: čo je zadarmo a čo platené

Stav k 30. 12. 2026. **Je to návrh, nič z toho nie je naprogramované ani zapnuté.** SQL dole ešte nikde nebežalo.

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

**Počas bety má každý s účtom všetko.** Bez účtu platí prvý stĺpec. Cena určená nie je.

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

- Výber spustí nočný beh po obnove cien. Opakované spustenie nič nezamieša, len doplní zľavy, ktoré medzitým skončili.
- Keby počítač v noci nebežal, ostane posledný výber. Stránka nebude prázdna.
- Tabuľka zároveň ukáže, čo bolo zadarmo v ktorý deň.

Navrhnuté pravidlá (dajú sa zmeniť):

1. platná zľava 40 až 90 %, s fotkou, cenou a kategóriou,
2. najprv najlepšia z každej kategórie, potom druhá z každej, až kým ich nie je 10,
3. bez podmienok typu 1+1 a bez klubových cien,
4. ten istý produkt z viacerých e-shopov len raz,
5. čo bolo vo výbere za posledných 7 dní, sa neopakuje.

Pozor na názov: na indexe už je „Výber dňa“, ktorý označuješ ručne v admine (◆). To je iná vec. Jeden z nich treba premenovať.

### Wishlist zadarmo

- Šiestu vec databáza odmietne a stránka to vysvetlí.
- Uložiť sa dá len zľava, ktorú človek práve vidí. Uloženú vidí ďalej, aj keď z desiatky vypadne.
- Kto má po bete uložených viac než 5 vecí, o nič nepríde. Aktuálnu cenu uvidí pri 5 najnovších, pri ostatných uložený názov a odkaz. Ďalšiu pridá, až keď ich bude mať menej než 5.

## Čo treba zmeniť na stránkach a v skriptoch

| Miesto | Zmena |
|---|---|
| `prihlasenie.html` (vstup) | Hore ukáže 10 zliav dňa zo všetkých kategórií, dnes ukazuje 40 beauty zliav. Pribudnú kódy a akcie. Počty zliav a e-shopov vezme z `pocty_zliav()`, inak by ukázali len to, čo je verejné. |
| `archiv.html` | Otvoriť bez prihlásenia. Srdiečko neprihláseného pošle na registráciu. |
| `index.html` | Účet zadarmo uvidí 10 zliav, akcie a koľko ďalších je pre členov. Filtre, hľadanie, „Pre mňa“ a nákupný zoznam dostanú zámok s vysvetlením. Zľavy sa musia čítať až po overení prihlásenia. |
| `wishlist.html` | Hláška o limite 5 a položka, ktorej zľavu účet nevidí. |
| `ucet.html` | Úroveň účtu. Výber značiek dnes číta zľavy a katalóg, účtu zadarmo by sa skrátil. |
| `upozornenia.js` | Posielať len úrovni 2. **Databáza to sama nezastaví**, skripty majú servisný kľúč a zámok obchádzajú. |
| nočný beh | Zavolať `vyber_zliav_dna()` po obnove cien. |
| `ai-zoznam.js` a jeho limit v databáze | Kontrola úrovne pred volaním AI, s inou hláškou než pri vyčerpanom limite. |
| Admin | Bez zmeny, admin má úroveň 2. Neskôr môže pribudnúť náhľad výberu dňa. |
| Scrapery, recheck, `overene-eshopy.html` | Bez zmeny. |

## Postup

1. **Časť 1 SQL.** Len pridá tabuľku a funkcie, nič nezamkne. Pár dní sledovať, či je výber dobrý.
2. **Upraviť a nasadiť stránky.** V bete sa pre ľudí s účtom nič nezmení.
3. **Časť 2 SQL** zamkne čítanie. V bete to pocíti len človek bez účtu. Účet zadarmo sa dá vyskúšať na testovacom účte so `subscription` = `expired`, ten má úroveň 1 už počas bety.
4. **Oznámiť koniec bety** e-mailom aspoň 30 dní vopred. Počíta s tým aj koncept podmienok (čl. 9.1 b), ktorý ešte neplatí. Existujúci účet sa nikdy sám nezmení na platený.
5. **Prepnúť `clenstvo_rezim` na `platene`.** Stránky ani pravidlá sa pritom nemenia.

Krok 3 pred krokom 2 by vyprázdnil vstupnú stránku. Kroky 1 až 3 sa oplatí mať hotové ešte počas bety, aby sa na konci iba prepínalo.

## Čo zámok nevyrieši

- Archív je zadarmo aj s odkazmi. Skončená zľava môže v e-shope ešte chvíľu platiť.
- Platiaci člen si zľavy stiahnuť môže. Pomohol by až limit na serveri.
- Desať zliav denne je za mesiac asi 300 verejných zliav. To je zámer, len o tom treba vedieť.

## Čo ešte treba rozhodnúť

Nič z toho nebrzdí krok 1.

- Cena a názov členstva.
- Či je mesiac zadarmo na skúšku pre každého a či začne registráciou, alebo koncom bety. Odporúčam koncom bety, aby o neho terajší ľudia neprišli.
- Ako sa bude volať 10 zliav dňa, aby sa neplietli s „Výberom dňa“.

---

## SQL

Zámerne nie je v `supabase/migrations/`. Pred použitím vyskúšať na kópii databázy.

### Časť 1: úrovne a denný výber (nič nezamyká)

```sql
begin;

-- KTO JE NA AKEJ ÚROVNI: 0 = bez účtu, 1 = účet zadarmo, 2 = platiaci
create or replace function public.uroven_uctu(p_user uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case
    when p_user is null then 0
    when exists (select 1 from public.admin_users a where a.id = p_user) then 2
    when exists (select 1 from public.profiles p where p.id = p_user and (
           (p.subscription = 'active' and (p.subscription_do is null or p.subscription_do > now()))
        or (p.subscription = 'cancelled' and p.subscription_do > now()))) then 2
    -- beta: každý s účtom má všetko; 'expired' slúži na vyskúšanie účtu zadarmo
    when coalesce((select n.hodnota from public.nastavenia n where n.kluc = 'clenstvo_rezim'), 'beta') <> 'platene'
         and not exists (select 1 from public.profiles p where p.id = p_user and p.subscription = 'expired') then 2
    else 1
  end;
$$;
-- cudziu úroveň smie zisťovať len server (e-maily), človek len svoju
revoke all on function public.uroven_uctu(uuid) from public, anon, authenticated;
grant execute on function public.uroven_uctu(uuid) to service_role;

create or replace function public.moja_uroven() returns int
language sql stable security definer set search_path = '' as $$
  select public.uroven_uctu(auth.uid());
$$;
revoke all on function public.moja_uroven() from public;
grant execute on function public.moja_uroven() to anon, authenticated;

create or replace function public.dnes_sk() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Bratislava')::date;
$$;

-- DENNÝ VÝBER: raz uložený, pre všetkých rovnaký
create table if not exists public.denny_vyber (
  den      date   not null,
  poradie  int    not null,
  zlava_id bigint not null references public.zlavy(id) on delete cascade,
  primary key (den, poradie),
  unique (den, zlava_id)
);
alter table public.denny_vyber enable row level security;
create policy "verejne citanie" on public.denny_vyber for select using (true);

-- KTORÉ ZĽAVY SÚ ZADARMO: pravidlá aj počet sa menia iba tu
create or replace function public.vyber_zliav_dna(p_pocet int default 10) returns int
language plpgsql security definer set search_path = '' as $$
declare
  d date := public.dnes_sk();
  chyba int;
  pridane int;
begin
  perform pg_advisory_xact_lock(hashtext('denny_vyber'));
  -- koľko z dnešných ešte platí; doplní sa len zvyšok
  select p_pocet - count(*) into chyba
  from public.denny_vyber v join public.zlavy z on z.id = v.zlava_id
  where v.den = d and coalesce(z.je_aktivna, true) and (z.platna_do is null or z.platna_do >= d);
  if chyba <= 0 then return 0; end if;

  insert into public.denny_vyber (den, poradie, zlava_id)
  select d,
         coalesce((select max(poradie) from public.denny_vyber where den = d), 0)
           + row_number() over (order by k.kolo, k.zlavnene_percento desc, k.id),
         k.id
  from (
    -- kolo 1 = najlepšia z každej kategórie, kolo 2 = druhá z každej…
    select j.id, j.zlavnene_percento,
           row_number() over (partition by lower(btrim(j.kategoria)) order by j.zlavnene_percento desc, j.id) as kolo
    from (
      select distinct on (coalesce(z.skupina_id::text, z.id::text)) z.id, z.kategoria, z.zlavnene_percento
      from public.zlavy z
      where coalesce(z.je_aktivna, true) and (z.platna_do is null or z.platna_do >= d)
        and z.zlavnene_percento between 40 and 90
        and z.nova_cena > 0 and z.obrazok_url is not null and btrim(z.kategoria) <> ''
        and z.akcia_typ is null and z.klubova_cena is null
        and not exists (
          select 1 from public.denny_vyber v join public.zlavy s on s.id = v.zlava_id
          where v.den > d - 7 and (s.id = z.id or s.skupina_id = z.skupina_id))
      order by coalesce(z.skupina_id::text, z.id::text), z.zlavnene_percento desc, z.id
    ) j
  ) k
  order by k.kolo, k.zlavnene_percento desc, k.id
  limit chyba;
  get diagnostics pridane = row_count;
  return pridane;
end $$;
revoke all on function public.vyber_zliav_dna(int) from public, anon, authenticated;
grant execute on function public.vyber_zliav_dna(int) to service_role;

-- posledný výber (dnešný, alebo starší, ak dnes ešte nevznikol)
create or replace function public.zlavy_zadarmo() returns bigint[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(v.zlava_id order by v.poradie), '{}')
  from public.denny_vyber v
  where v.den = (select max(den) from public.denny_vyber where den <= public.dnes_sk());
$$;
revoke all on function public.zlavy_zadarmo() from public;
grant execute on function public.zlavy_zadarmo() to anon, authenticated;

-- len čísla, žiadne zľavy: „ďalších 3 600 zliav je pre členov“
create or replace function public.pocty_zliav() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('zliav', count(*), 'eshopov', count(distinct lower(btrim(eshop))))
  from public.zlavy
  where coalesce(je_aktivna, true) and (platna_do is null or platna_do >= public.dnes_sk());
$$;
revoke all on function public.pocty_zliav() from public;
grant execute on function public.pocty_zliav() to anon, authenticated;

commit;
```

### Časť 2: zamknutie

```sql
begin;

-- 5 najnovších uložených zliav vidí aj účet zadarmo
create or replace function public.zlavy_z_wishlistu() returns bigint[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(w.zlava_id), '{}') from (
    select zlava_id from public.wishlist
    where user_id = auth.uid() and zlava_id is not null
    order by created_at desc, id desc limit 5) w;
$$;
revoke all on function public.zlavy_z_wishlistu() from public;
grant execute on function public.zlavy_z_wishlistu() to anon, authenticated;

-- zmaže doterajšie pravidlá na čítanie, pravidlá na zápis ostanú
do $$
declare p record;
begin
  for p in select tablename, policyname from pg_policies
           where schemaname = 'public' and cmd = 'SELECT'
             and tablename in ('zlavy','zlavy_historia','ceny_historia','ceny_snapshots','produkty_katalog','kanonicky_produkty')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy "citanie podla urovne" on public.zlavy for select using (
  (select public.moja_uroven()) >= 2
  or je_aktivna = false or platna_do < (select public.dnes_sk())        -- archív
  or id = any ((select public.zlavy_zadarmo())::bigint[])               -- 10 zliav dňa
  or id = any ((select public.zlavy_z_wishlistu())::bigint[])
);

-- história: len k zľave, ktorú človek vidí (pravidlo zlavy sa použije samo)
create policy "citanie podla urovne" on public.zlavy_historia for select using (
  (select public.moja_uroven()) >= 2
  or exists (select 1 from public.zlavy z where z.id = zlavy_id));

do $$
declare t text;
begin
  foreach t in array array['ceny_historia','ceny_snapshots','produkty_katalog','kanonicky_produkty'] loop
    execute format('create policy "citanie podla urovne" on public.%I for select using ((select public.moja_uroven()) >= 2)', t);
  end loop;
end $$;

-- wishlist: pridať sa dá len zľava, ktorú človek vidí (inak by sa cez ňu dali prezerať platené)
drop policy if exists "user vlastny wishlist" on public.wishlist;
create policy "user vlastny wishlist" on public.wishlist for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id
    and (zlava_id is null or exists (select 1 from public.zlavy z where z.id = zlava_id)));

create or replace function public.wishlist_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.moja_uroven() >= 2 then return new; end if;
  perform pg_advisory_xact_lock(hashtext('wishlist:' || auth.uid()));
  if (select count(*) from public.wishlist where user_id = auth.uid()) >= 5 then
    raise exception 'WISHLIST_LIMIT' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.wishlist_limit() from public, anon, authenticated;
create trigger wishlist_limit before insert on public.wishlist
  for each row execute function public.wishlist_limit();

-- nákupný zoznam: pridávať smie len platiaci, svoje staré položky vidí a zmaže každý
drop policy if exists ai_zoznam_insert on public.ai_zoznam;
create policy ai_zoznam_insert on public.ai_zoznam for insert
  with check (auth.uid() = user_id and (select public.moja_uroven()) >= 2);

commit;
```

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
| Rýchlosť | Archív číta históriu cien po riadkoch cez pravidlo zliav, treba odmerať, či sa nespomalil. |
