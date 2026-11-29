-- Bod 1: výber jednotlivých zliav do bežiaceho banneru (admin hviezdička).
--  banner_index = AKTÍVNA zľava zobrazená v banneri na indexe (index.html)
--  banner_entry = SKONČENÁ zľava zobrazená v banneri na vstupnej (prihlasenie.html)
-- Spustiť v Supabase Studio → SQL editor (DDL cez PostgREST nejde).

alter table public.zlavy
    add column if not exists banner_index boolean not null default false,
    add column if not exists banner_entry boolean not null default false;

-- Čiastočné indexy – rýchle načítanie len označených položiek.
create index if not exists zlavy_banner_index_idx on public.zlavy (banner_index) where banner_index;
create index if not exists zlavy_banner_entry_idx on public.zlavy (banner_entry) where banner_entry;

comment on column public.zlavy.banner_index is 'Zobraziť túto AKTÍVNU zľavu v hornom banneri na indexe (admin hviezdička).';
comment on column public.zlavy.banner_entry is 'Zobraziť túto SKONČENÚ zľavu v hornom banneri na vstupnej stránke (admin hviezdička).';
