-- =====================================================================
-- BEZPEČNOSŤ: oprava zápisových politík (2026-12-02)
-- ---------------------------------------------------------------------
-- V databáze mali politiky INSERT/UPDATE/DELETE na zlavy, eshop_akcie,
-- eshopy, eshop_recenzie a nastavenia podmienku TRUE – zapisovať mohol
-- ktokoľvek s verejným kľúčom. Povolené ostáva len adminom (is_admin()).
-- Mení iba prístupové práva, dáta sa nemenia.
-- Scrapery používajú service_role kľúč, RLS sa ich netýka.
-- =====================================================================
begin;

alter policy "admin zapis zlavy"    on public.zlavy with check (public.is_admin());
alter policy "admin uprava zlavy"   on public.zlavy using (public.is_admin()) with check (public.is_admin());
alter policy "admin mazanie zlavy"  on public.zlavy using (public.is_admin());

alter policy "admin zapis eshop_akcie"   on public.eshop_akcie with check (public.is_admin());
alter policy "admin uprava eshop_akcie"  on public.eshop_akcie using (public.is_admin()) with check (public.is_admin());
alter policy "admin mazanie eshop_akcie" on public.eshop_akcie using (public.is_admin());

alter policy "admin zapis eshopy"   on public.eshopy with check (public.is_admin());
alter policy "admin uprava eshopy"  on public.eshopy using (public.is_admin()) with check (public.is_admin());
alter policy "admin mazanie eshopy" on public.eshopy using (public.is_admin());

alter policy "admin zapis eshop_recenzie"   on public.eshop_recenzie with check (public.is_admin());
alter policy "admin uprava eshop_recenzie"  on public.eshop_recenzie using (public.is_admin()) with check (public.is_admin());
alter policy "admin mazanie eshop_recenzie" on public.eshop_recenzie using (public.is_admin());

alter policy "admin zapis nastavenia"   on public.nastavenia with check (public.is_admin());
alter policy "admin uprava nastavenia"  on public.nastavenia using (public.is_admin()) with check (public.is_admin());
alter policy "admin mazanie nastavenia" on public.nastavenia using (public.is_admin());

-- A1: referral kódy (vrátane user_id) už nečíta ktokoľvek
drop policy if exists "overenie referral kodu" on public.referral_codes;

-- A2: blocklist športových značiek smie meniť len admin
alter policy "sport_vyluc_admin_write" on public.sport_vylucene_znacky
  using (public.is_admin()) with check (public.is_admin());

commit;

-- OVERENIE: tento dotaz nesmie vrátiť žiadny riadok.
-- select tablename, policyname, cmd from pg_policies
-- where schemaname = 'public' and cmd <> 'SELECT'
--   and (qual = 'true' or with_check = 'true' or qual like '%authenticated%');
