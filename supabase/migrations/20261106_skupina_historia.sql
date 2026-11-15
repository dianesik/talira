-- =====================================================================
-- SKUPINY + HISTÓRIA CIEN pre zlavy (2026-11-06)
-- ---------------------------------------------------------------------
-- skupina_id  : UUID – produkty s rovnakým skupina_id sú "ten istý
--               produkt" z rôznych e-shopov (prepojenie admin panelom)
-- cena_historia: JSONB pole záznamov { datum, nova_cena, povodna_cena }
--               automaticky plnené pri zmene ceny v admin paneli
-- =====================================================================

begin;

alter table public.zlavy add column if not exists skupina_id uuid;
alter table public.zlavy add column if not exists cena_historia jsonb default '[]';

create index if not exists zlavy_skupina_id_idx on public.zlavy (skupina_id)
    where skupina_id is not null;

commit;
