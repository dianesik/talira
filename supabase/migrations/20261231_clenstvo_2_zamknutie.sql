-- =====================================================================
-- ČLENSTVO 2/2: ZAMKNUTIE ČÍTANIA (2026-12-31, A10)
-- ---------------------------------------------------------------------
-- !!! SPUSTIŤ AŽ PO NASADENÍ NOVÉHO WEBU !!!
-- Skôr by vstupná stránka nemala čo ukázať. Pred ňou musí bežať
-- 20261231_clenstvo_1_urovne.sql. Dá sa spustiť aj opakovane.
--
-- Počas bety to pocíti len človek bez účtu. Dáta sa nemenia, scrapery a admin
-- fungujú ďalej. Návrat späť: docs/navrh-a10-citanie-len-prihlaseni.md
-- =====================================================================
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

-- Zmaže doterajšie pravidlá na čítanie, pravidlá na zápis ostanú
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

-- História len k zľave, ktorú človek vidí (pravidlo tabuľky zlavy sa použije samo)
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

-- Wishlist: pridať sa dá len zľava, ktorú človek vidí (inak by sa cez ňu dali prezerať platené)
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
drop trigger if exists wishlist_limit on public.wishlist;
create trigger wishlist_limit before insert on public.wishlist
  for each row execute function public.wishlist_limit();

-- Nákupný zoznam: pridávať smie len platiaci, svoje staré položky vidí a zmaže každý
drop policy if exists ai_zoznam_insert on public.ai_zoznam;
create policy ai_zoznam_insert on public.ai_zoznam for insert
  with check (auth.uid() = user_id and (select public.moja_uroven()) >= 2);

commit;

-- KONTROLA: čaká sa 0 riadkov (každá tabuľka má RLS a jediné pravidlo na čítanie).
select t as tabulka, 'zlé pravidlo na čítanie alebo vypnuté RLS' as problem
from unnest(array['zlavy','zlavy_historia','ceny_historia','ceny_snapshots','produkty_katalog','kanonicky_produkty']) t
where not (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass)
   or (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t and p.cmd = 'SELECT') <> 1
   or exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t and p.permissive = 'PERMISSIVE'
              and coalesce(p.qual, '') = 'true');
