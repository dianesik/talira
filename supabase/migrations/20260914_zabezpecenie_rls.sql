-- =====================================================================
-- ZABEZPECENIE PROJEKTU "BOHATI BEZ PENAZI"  (2026-09-14)
-- RLS na vsetkych tabulkach + supabase auth admin_users
-- ---------------------------------------------------------------------
-- PORADIE DODRZIAVAT:
--   1. ZALOHUJ DATA (RUNBOOK cast A)
--   2. Tento skript spusti v Supabase SQL editore (Storage > SQL editor)
--   3. Over pomocou supabase/verify/01_zabezpecenie_verify.sql
-- ---------------------------------------------------------------------
-- Transakcia: cely skript je atomicky (v pripade chyby sa nic neulozi).
-- =====================================================================

begin;

-- ----------------------------------------------------------------
-- 1) POMOCNE FUNKCIE
-- ----------------------------------------------------------------

-- Je prihlaseny pouzivatel v tabulke admin_users?
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.admin_users
        where id = auth.uid()
    );
$$;

-- Verejne citatelne nastavenia (LEN banner) - SECURITY DEFINER,
-- priame citanie tabulky "nastavenia" pre anon rolu NIE je povolene.
create or replace function public.get_public_settings()
returns table (kluc text, hodnota text)
language sql
stable
security definer
set search_path = public
as $$
    select kluc, hodnota
    from public.nastavenia
    where kluc in ('banner_text', 'banner_url');
$$;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.get_public_settings() to anon, authenticated;

-- ----------------------------------------------------------------
-- 2) TABULKA ADMINOV (tim 2-3 clenov)
--    Ziadne verejne policies = citatelna len cez is_admin()
--    a ako superuser (DB owner).
-- ----------------------------------------------------------------
create table if not exists public.admin_users (
    id uuid primary key references auth.users(id) on delete cascade,
    email text not null unique,
    created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

-- ----------------------------------------------------------------
-- 3) ZAPNI RLS na VSETKYCH datovych tabulkach
-- ----------------------------------------------------------------
alter table public.zlavy         enable row level security;
alter table public.eshop_akcie   enable row level security;
alter table public.eshopy        enable row level security;
alter table public.eshop_recenzie enable row level security;
alter table public.nastavenia    enable row level security;

-- ----------------------------------------------------------------
-- 4) VEREJNE CITANIE (SELECT) - content web
-- ----------------------------------------------------------------
drop policy if exists "verejne citanie zlavy" on public.zlavy;
create policy "verejne citanie zlavy" on public.zlavy
    for select using (true);

drop policy if exists "verejne citanie akcie" on public.eshop_akcie;
create policy "verejne citanie akcie" on public.eshop_akcie
    for select using (true);

drop policy if exists "verejne citanie eshopy" on public.eshopy;
create policy "verejne citanie eshopy" on public.eshopy
    for select using (true);

drop policy if exists "verejne citanie recenzie" on public.eshop_recenzie;
create policy "verejne citanie recenzie" on public.eshop_recenzie
    for select using (true);

-- "nastavenia": NEMA ziadnu anon select policy -> anon vidí prazdno.
-- Admin moze citat nastavenia (policy "admin citanie nastavenia").

-- ----------------------------------------------------------------
-- 5) ADMIN ZAPISY (INSERT / UPDATE / DELETE) na vsetky tabulky
-- ----------------------------------------------------------------
do $$
declare t text;
begin
    foreach t in array array['zlavy','eshop_akcie','eshopy','eshop_recenzie','nastavenia']
    loop
        execute format('drop policy if exists %I on public.%I', 'admin zapis ' || t, t);
        execute format('create policy %I on public.%I for insert with check (public.is_admin())',
                       'admin zapis ' || t, t);

        execute format('drop policy if exists %I on public.%I', 'admin uprava ' || t, t);
        execute format('create policy %I on public.%I for update using (public.is_admin()) with check (public.is_admin())',
                       'admin uprava ' || t, t);

        execute format('drop policy if exists %I on public.%I', 'admin mazanie ' || t, t);
        execute format('create policy %I on public.%I for delete using (public.is_admin())',
                       'admin mazanie ' || t, t);
    end loop;
end $$;

-- ----------------------------------------------------------------
-- 6) ADMIN CITANIE "nastavenia" (admin panel nacita banner)
-- ----------------------------------------------------------------
drop policy if exists "admin citanie nastavenia" on public.nastavenia;
create policy "admin citanie nastavenia" on public.nastavenia
    for select using (public.is_admin());

-- ----------------------------------------------------------------
-- 7) REALTIME - nie je pouzivany, odoberat tabulky z publikácie
-- ----------------------------------------------------------------
do $$
begin
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
        alter publication supabase_realtime drop table if exists public.zlavy;
        alter publication supabase_realtime drop table if exists public.eshop_akcie;
        alter publication supabase_realtime drop table if exists public.eshopy;
        alter publication supabase_realtime drop table if exists public.eshop_recenzie;
        alter publication supabase_realtime drop table if exists public.nastavenia;
    end if;
end $$;

commit;

-- =====================================================================
-- PO SPUSTENI:
--   - spusti verify skript (supabase/verify/01_zabezpecenie_verify.sql)
--   - pridaj admin uzivatelov (RUNBOOK cast D)
-- =====================================================================