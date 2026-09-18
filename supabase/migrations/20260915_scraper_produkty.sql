-- =====================================================================
-- SCRAPER PRODUKTY - staging tabulka pre scraping z Alza.sk (2026-09-15)
-- ---------------------------------------------------------------------
-- Ucel: manualne spustany scraper (CLI v scraper/) vklada najdene
-- produkty (t.j. kupony ALZADNI50) sem. Admin ich skontroluje v
-- admin.html a publikuje do public.zlavy.
-- ---------------------------------------------------------------------
-- PRIPO. Anticipovane pouzitie service_role KEY IBA v CLI (server-side).
-- Frontend NIKDY neprijima service_role key. RLS chrani tabulku aj tak.
-- =====================================================================

begin;

create table if not exists public.scraper_produkty (
    id uuid primary key default gen_random_uuid(),
    eshop text not null default 'Alza',
    produkt text not null,
    alza_url text not null unique,
    obrazok_url text,
    odkaz_url text,
    alza_kategoria text,
    alza_podkategoria text,
    kategoria text,
    podkategoria text,
    potrebuje_kategoriu boolean not null default true,
    povodna_cena numeric,
    nova_cena numeric,
    zlavnene_percento numeric,
    kupon_kod text,
    kupon_zlava_perc numeric,
    cena_po_kupone numeric,
    status text not null default 'new',
    created_at timestamptz not null default now(),
    published_at timestamptz,
    constraint scraper_produkty_status_check
        check (status in ('new', 'approved', 'rejected', 'published'))
);

alter table public.scraper_produkty enable row level security;

create index if not exists scraper_produkty_status_idx on public.scraper_produkty (status);
create index if not exists scraper_produkty_kupon_kod_idx on public.scraper_produkty (kupon_kod);
create index if not exists scraper_produkty_potrebuje_idx on public.scraper_produkty (potrebuje_kategoriu) where potrebuje_kategoriu;

-- Admin-only pristup (rovnaky vzor is_admin() ako ostatne tabulky).
drop policy if exists "admin citanie scraper" on public.scraper_produkty;
create policy "admin citanie scraper" on public.scraper_produkty
    for select using (public.is_admin());

drop policy if exists "admin zapis scraper" on public.scraper_produkty;
create policy "admin zapis scraper" on public.scraper_produkty
    for insert with check (public.is_admin());

drop policy if exists "admin uprava scraper" on public.scraper_produkty;
create policy "admin uprava scraper" on public.scraper_produkty
    for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin mazanie scraper" on public.scraper_produkty;
create policy "admin mazanie scraper" on public.scraper_produkty
    for delete using (public.is_admin());

-- Realtime sa nepouziva - bezpecne vyradenie tabulky z publikacie
do $$
begin
    if exists (
        select 1 
        from pg_publication_rel pr
        join pg_class c on c.oid = pr.prrelid
        join pg_publication p on p.oid = pr.prpubid
        where p.pubname = 'supabase_realtime' and c.relname = 'scraper_produkty'
    ) then
        execute 'alter publication supabase_realtime drop table public.scraper_produkty';
    end if;
end $$;

commit;