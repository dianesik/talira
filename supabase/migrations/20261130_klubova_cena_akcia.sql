-- =====================================================================
-- KLUBOVÁ CENA + TYP AKCIE (2026-11-30)
-- Teta Drogéria: cena pre členov Teta klubu sa ukladá SAMOSTATNE (nova_cena
-- ostáva bežná cena, ktorú dostane každý). Akcia 1+1 sa značí v akcia_typ.
--   klubova_cena   : cena pre členov klubu (napr. 1,49 pri bežnej 1,69)
--   akcia_typ      : '1+1' (pri 1+1 je nova_cena = cena za kus pri kúpe 2 ks)
--   akcia_poznamka : podmienka z webu, napr. '*za kus pri kúpe 2 KS'
-- =====================================================================

BEGIN;

ALTER TABLE public.scraper_produkty ADD COLUMN IF NOT EXISTS klubova_cena   numeric(10,2);
ALTER TABLE public.scraper_produkty ADD COLUMN IF NOT EXISTS akcia_typ      text;
ALTER TABLE public.scraper_produkty ADD COLUMN IF NOT EXISTS akcia_poznamka text;

ALTER TABLE public.zlavy ADD COLUMN IF NOT EXISTS klubova_cena   numeric(10,2);
ALTER TABLE public.zlavy ADD COLUMN IF NOT EXISTS akcia_typ      text;
ALTER TABLE public.zlavy ADD COLUMN IF NOT EXISTS akcia_poznamka text;

COMMIT;
