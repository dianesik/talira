-- =====================================================================
-- ČLENSTVO 1/2: úrovne účtov a 10 zliav dňa (2026-12-31, A10)
-- ---------------------------------------------------------------------
-- Len pridáva tabuľku a funkcie, NIČ NEZAMYKÁ a dáta nemení.
-- Spustiť v Supabase -> SQL Editor PRED nasadením webu. Dá sa aj opakovane.
-- Zamknutie je zvlášť v 20261231_clenstvo_2_zamknutie.sql.
-- Prečo a ako: docs/navrh-a10-citanie-len-prihlaseni.md
-- =====================================================================
begin;

-- KTO JE NA AKEJ ÚROVNI: 0 = bez účtu, 1 = účet zadarmo, 2 = platiaci člen (počas bety každý s účtom)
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

-- 10 ZLIAV DŇA: uložené raz, pre všetkých rovnaké
create table if not exists public.denny_vyber (
  den      date   not null,
  poradie  int    not null,
  zlava_id bigint not null references public.zlavy(id) on delete cascade,
  primary key (den, poradie),
  unique (den, zlava_id)
);
alter table public.denny_vyber enable row level security;
drop policy if exists "verejne citanie" on public.denny_vyber;
create policy "verejne citanie" on public.denny_vyber for select using (true);

-- Koľko z dnešného výberu ešte platí
create or replace function public.platnych_dnes() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from public.denny_vyber v join public.zlavy z on z.id = v.zlava_id
  where v.den = public.dnes_sk() and coalesce(z.je_aktivna, true)
    and (z.platna_do is null or z.platna_do >= public.dnes_sk());
$$;
revoke all on function public.platnych_dnes() from public, anon, authenticated;

-- PRAVIDLÁ VÝBERU sú iba tu. Opakované volanie nič nezamieša, len doplní zľavy, ktoré medzitým skončili.
create or replace function public.vyber_zliav_dna(p_pocet int default 10) returns int
language plpgsql security definer set search_path = '' as $$
declare
  d date := public.dnes_sk();
  pridane int := 0;
begin
  if public.platnych_dnes() >= p_pocet then return 0; end if;
  perform pg_advisory_xact_lock(hashtext('denny_vyber'));   -- dvaja naraz nesmú vybrať dvakrát

  while public.platnych_dnes() < p_pocet loop
    insert into public.denny_vyber (den, poradie, zlava_id)
    select d, coalesce((select max(v.poradie) from public.denny_vyber v where v.den = d), 0) + 1, z.id
    from public.zlavy z
    left join (select lower(btrim(s.kategoria)) as kat, count(*) as n
               from public.denny_vyber v join public.zlavy s on s.id = v.zlava_id
               where v.den = d group by 1) k on k.kat = lower(btrim(z.kategoria))
    left join (select lower(btrim(s.eshop)) as eshop, count(*) as n
               from public.denny_vyber v join public.zlavy s on s.id = v.zlava_id
               where v.den = d group by 1) e on e.eshop = lower(btrim(z.eshop))
    where coalesce(z.je_aktivna, true) and (z.platna_do is null or z.platna_do >= d)
      and z.zlavnene_percento between 40 and 90
      and z.nova_cena > 0 and z.obrazok_url is not null and btrim(z.kategoria) <> ''
      and z.povodna_cena - z.nova_cena >= 5                   -- nech sa naozaj oplatí (nie náplasti za 0,59 €)
      and z.akcia_typ is null and z.klubova_cena is null      -- bez podmienok typu 1+1 a bez klubových cien
      and lower(btrim(z.eshop)) <> 'vivantis'                 -- zľava len oproti odporúčanej cene (web/ceny.js)
      and coalesce(e.n, 0) < 3                                -- najviac 3 z jedného e-shopu
      and not exists (                                        -- čo bolo za posledných 7 dní, sa neopakuje
        select 1 from public.denny_vyber v join public.zlavy s on s.id = v.zlava_id
        where v.den > d - 7 and (s.id = z.id or s.skupina_id = z.skupina_id))
    -- najprv kategória, ktorá ešte vo výbere nie je; v nej percentá + bod za každé ušetrené 4 € (najviac 30)
    order by coalesce(k.n, 0),
             z.zlavnene_percento + least(30, (z.povodna_cena - z.nova_cena) / 4) desc,
             z.id
    limit 1;
    exit when not found;
    pridane := pridane + 1;
  end loop;
  return pridane;
end $$;
revoke all on function public.vyber_zliav_dna(int) from public, anon, authenticated;
grant execute on function public.vyber_zliav_dna(int) to service_role;

-- Toto volá web. Prvá návšteva dňa výber pripraví, netreba naň nočný beh ani plánovač.
create or replace function public.zlavy_dna() returns setof public.zlavy
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.vyber_zliav_dna();
  return query
    select z.* from public.denny_vyber v join public.zlavy z on z.id = v.zlava_id
    where v.den = public.dnes_sk() and coalesce(z.je_aktivna, true)
      and (z.platna_do is null or z.platna_do >= public.dnes_sk())
    order by v.poradie limit 10;
end $$;
revoke all on function public.zlavy_dna() from public;
grant execute on function public.zlavy_dna() to anon, authenticated;

-- Čísla zliav z posledného výberu, používa ich zámok v časti 2
create or replace function public.zlavy_zadarmo() returns bigint[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(v.zlava_id order by v.poradie), '{}')
  from public.denny_vyber v
  where v.den = (select max(den) from public.denny_vyber where den <= public.dnes_sk());
$$;
revoke all on function public.zlavy_zadarmo() from public;
grant execute on function public.zlavy_zadarmo() to anon, authenticated;

-- Len čísla, žiadne zľavy: „ďalších 3 600 zliav je pre členov“
create or replace function public.pocty_zliav() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('zliav', count(*), 'eshopov', count(distinct lower(btrim(eshop))), 'najviac', max(zlavnene_percento))
  from public.zlavy
  where coalesce(je_aktivna, true) and (platna_do is null or platna_do >= public.dnes_sk());
$$;
revoke all on function public.pocty_zliav() from public;
grant execute on function public.pocty_zliav() to anon, authenticated;

notify pgrst, 'reload schema';
commit;

-- KONTROLA: ukáže dnešný výber. Čaká sa 10 riadkov z rôznych kategórií, najviac 3 z jedného e-shopu.
select kategoria, eshop, produkt, zlavnene_percento, povodna_cena, nova_cena from public.zlavy_dna();
