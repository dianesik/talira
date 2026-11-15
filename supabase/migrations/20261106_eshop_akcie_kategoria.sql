-- =====================================================================
-- ESHOP_AKCIE — kategoria, podkategoria (2026-11-06)
-- =====================================================================

begin;

alter table public.eshop_akcie
  add column if not exists kategoria    text,
  add column if not exists podkategoria text;

commit;
