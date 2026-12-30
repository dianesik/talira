# Návrh A10: zľavy len pre prihlásených

Stav k 30. 12. 2026. **Je to návrh, nič z toho nie je zapnuté.** Rozhodne Diana.

## O čo ide

Index a archív neprihláseného presmerujú na prihlásenie, ale robí to iba stránka v prehliadači. Databáza vydá zľavy, archív, akcie a históriu cien každému. Pred predplatným to treba zamknúť v databáze.

## Odporúčanie

Urobiť to **až pred spustením predplatného**, nie teraz:

- V bete je účet zadarmo a môže si ho urobiť každý. Zámok teda nezastaví nikoho, kto dáta naozaj chce.
- Vstupná stránka zľavy ukazuje zámerne, treba ju najprv prerobiť.
- Skutočný úžitok príde až s pravidlom „má predplatné“. Celú zmenu je lepšie urobiť raz.

Ak by sa ukázalo, že niekto obsah hromadne sťahuje, dá sa krok 1 a 2 nasadiť aj skôr.

## Čo sa stane, keď sa čítanie zamkne

| Miesto | Čo číta | Po zamknutí |
|---|---|---|
| `prihlasenie.html` | 40 najväčších aktívnych beauty zliav, 120 skončených, počet zliav, e-shopy všetkých aktívnych zliav, e-shopy akcií | **Pokazí sa:** zmiznú karty hore, bežiaci pás, ukážka archívu aj počty. Treba krok 1. |
| `index.html`, `archiv.html` | zľavy, akcie, história | Funguje pre prihlásených. Zľavy sa musia čítať až po overení prihlásenia, inak príde prázdny zoznam. |
| `wishlist.html`, `ucet.html`, `kategorie.js` | zľavy, katalóg, uložené ceny | Rovnako, len pre prihlásených. |
| `overene-eshopy.html` | e-shopy a recenzie | Bez zmeny, ostáva verejné. |
| `admin.html` | všetko | Funguje, admin je prihlásený. |
| Scrapery, recheck, nočný beh, e-maily | všetko | Bez zmeny, používajú servisný kľúč, na ktorý sa pravidlá nevzťahujú. |
| Netlify funkcie | len pomocné funkcie databázy, zľavy nečítajú | Bez zmeny. |
| Google | vstupnú stránku | Uvidí len ukážku z kroku 1. |

## Postup

1. **Ukážka pre vstupnú stránku.** Pribudne funkcia `uvod_ukazka()`, ktorá vráti len vybrané zľavy bez odkazu a kódu a k nim počty. `prihlasenie.html` sa prepne na ňu. Vedľajší úžitok: namiesto asi ôsmich dotazov jeden.
2. **Nasadiť web a overiť** vstupnú stránku bez prihlásenia (telefón aj počítač).
3. **Zamknúť čítanie** druhou časťou SQL. Hneď skontrolovať index, archív, wishlist, účet a vstup.
4. Keby niečo nefungovalo, spustiť **návrat späť** (dole). Zaberie to pár sekúnd a dáta sa nemenia.
5. **S predplatným** sa v jednej funkcii `smie_citat_zlavy()` zmení podmienka z „je prihlásená“ na „má predplatné“. Stránky ani pravidlá sa už meniť nemusia.

Poradie je dôležité: krok 3 pred krokom 2 by vyprázdnil vstupnú stránku.

## Čo zámok nevyrieši

- Prihlásený si zľavy stiahnuť môže. Pomohol by až limit alebo stránkovanie na serveri.
- Fotky sú na serveroch e-shopov, tých sa to netýka.

## SQL na skopírovanie, keď sa rozhodne

Zámerne nie je v `supabase/migrations/`. Pred použitím ho treba vyskúšať, v ostrej databáze ešte nebežalo.

### Časť 1: ukážka pre vstup (nič nezamyká)

```sql
begin;

create or replace function public.uvod_ukazka() returns jsonb
language sql stable security definer set search_path = '' as $$
  with z as (
    select id, produkt, eshop, kategoria, podkategoria, nova_cena, povodna_cena, zlavnene_percento,
           obrazok_url, banner_entry, je_aktivna, platna_do, created_at,
           (coalesce(je_aktivna, true) and (platna_do is null or platna_do::date >= current_date)) as plati
    from public.zlavy
  ), beauty as (
    select * from z where obrazok_url is not null and kategoria = any (array[
      'Parfémy','parfémy','Parfum','Pleť','Kozmetika','Kozmetika (pleťová)','Dekoratívna kozmetika',
      'Telo','Telová kozmetika','Vlasy','Vlasová kozmetika','Drogéria','Líčenie'])
  )
  select jsonb_build_object(
    'aktivne', (select coalesce(jsonb_agg(to_jsonb(a) - 'plati'), '[]') from
                 (select * from beauty where plati order by zlavnene_percento desc nulls last, id limit 40) a),
    'archiv',  (select coalesce(jsonb_agg(to_jsonb(b) - 'plati'), '[]') from
                 (select * from beauty where not plati order by created_at desc, id limit 120) b),
    'pocet_zliav',  (select count(*) from z where plati),
    'pocet_eshopov', (select count(distinct lower(btrim(eshop))) from z where plati and btrim(eshop) <> '')
  );
$$;
revoke all on function public.uvod_ukazka() from public;
grant execute on function public.uvod_ukazka() to anon, authenticated;

commit;
```

`prihlasenie.html` dnes z riadkov číta všetky stĺpce (`select *`), pri prepnutí treba overiť, že karty ani výpočet ceny (`TaliraCeny`) nepotrebujú iný.

### Časť 2: zamknutie

```sql
begin;

-- jediné miesto, kde sa neskôr zmení podmienka na predplatné
create or replace function public.smie_citat_zlavy() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null;
$$;
revoke all on function public.smie_citat_zlavy() from public;
grant execute on function public.smie_citat_zlavy() to anon, authenticated;

do $$
declare t text; p record;
begin
  foreach t in array array['zlavy','eshop_akcie','zlavy_historia','ceny_historia','ceny_snapshots',
                           'produkty_katalog','kanonicky_produkty'] loop
    -- zmaže doterajšie pravidlá na čítanie (názvy sa líšia), pravidlá na zápis ostanú
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t and cmd = 'SELECT' loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy "citanie pre prihlasenych" on public.%I for select using ((select public.smie_citat_zlavy()))', t);
  end loop;
end $$;

commit;
```

### Návrat späť

```sql
do $$
declare t text;
begin
  foreach t in array array['zlavy','eshop_akcie','zlavy_historia','ceny_historia','ceny_snapshots',
                           'produkty_katalog','kanonicky_produkty'] loop
    execute format('drop policy if exists "citanie pre prihlasenych" on public.%I', t);
    execute format('create policy "verejne citanie" on public.%I for select using (true)', t);
  end loop;
end $$;
```

### Kontrola po zamknutí

- Bez prihlásenia: vstup ukazuje karty, archív aj počty, `overene-eshopy.html` recenzie.
- Po prihlásení: index, archív, wishlist, detail s históriou ceny, účet.
- Admin: počty v Prehľade a zoznam produktov.
- Databáza bez prihlásenia vráti zo `zlavy` 0 riadkov.
