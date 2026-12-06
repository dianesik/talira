-- =====================================================================
-- POHLAVIE, ÚČEL, VEK pri produktoch (2026-12-06)
-- ---------------------------------------------------------------------
-- Športové e-shopy (A3 Sport, Sport Vision) ich uvádzajú v špecifikácii
-- produktu. Na webe sa podľa nich bude dať filtrovať (dámske / pánske…).
-- pohlavie: 'ženy' | 'muži' | 'unisex' | 'deti' (alebo iný text z e-shopu)
-- Spustiť v Supabase → SQL Editor.
-- =====================================================================
begin;
alter table public.scraper_produkty
  add column if not exists pohlavie text,
  add column if not exists ucel text,
  add column if not exists vek text;
alter table public.zlavy
  add column if not exists pohlavie text,
  add column if not exists ucel text,
  add column if not exists vek text;
create index if not exists zlavy_pohlavie_idx on public.zlavy (pohlavie);
commit;

-- OVERENIE: má vrátiť 6 riadkov.
-- select table_name, column_name from information_schema.columns
-- where table_schema = 'public' and column_name in ('pohlavie', 'ucel', 'vek')
--   and table_name in ('zlavy', 'scraper_produkty');
