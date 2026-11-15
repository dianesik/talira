-- =====================================================================
-- ZLAVY — modelovy_rad, akcia_id (2026-11-06)
-- ---------------------------------------------------------------------
-- modelovy_rad : názov modelového radu (napr. "iPhone 16 Pro")
-- akcia_id     : FK na eshop_akcie — prepojenie produktu s akciou
-- =====================================================================

begin;

alter table public.zlavy
  add column if not exists modelovy_rad text,
  add column if not exists akcia_id     uuid references public.eshop_akcie(id) on delete set null;

create index if not exists zlavy_akcia_id_idx on public.zlavy (akcia_id)
  where akcia_id is not null;

commit;
