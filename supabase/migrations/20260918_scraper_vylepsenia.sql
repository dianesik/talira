-- =====================================================================
-- SCRAPER PRODUKTY v3 - stavy skladu + naviazanie na kampan (2026-09-18)
-- ---------------------------------------------------------------------
-- pocet_kusov   : pocet kusov z karty Alza (null = neznáme, 0 = vypredané)
-- platna_do     : datum platnosti (predvyplnené z kampane, admin môže zmeniť)
-- eshop_akcia_id: naviazana kampan (Alza Dni...) z eshop_akcie
-- =====================================================================

begin;

alter table public.scraper_produkty add column if not exists pocet_kusov integer;
alter table public.scraper_produkty add column if not exists platna_do date;
alter table public.scraper_produkty add column if not exists eshop_akcia_id uuid;

-- Index na sklad/chýbajúce zásoby (skladová núdza).
create index if not exists scraper_produkty_pocet_kusov_idx on public.scraper_produkty (pocet_kusov)
    where pocet_kusov is not null and pocet_kusov < 5;

commit;