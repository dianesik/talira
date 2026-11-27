-- =====================================================================
-- SPORT VYLÚČENÉ ZNAČKY (2026-11-19)
-- Blocklist značiek pre Sport Vision scraper.
-- Produkt, ktorého značka (data-productbrand) sa zhoduje so zápisom,
-- sa pri scrapovaní VYNECHÁ.
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.sport_vylucene_znacky (
  id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  znacka  text NOT NULL,
  UNIQUE(znacka)
);

ALTER TABLE public.sport_vylucene_znacky ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sport_vyluc_read_all"    ON public.sport_vylucene_znacky FOR SELECT USING (true);
CREATE POLICY "sport_vyluc_admin_write" ON public.sport_vylucene_znacky FOR ALL    USING (auth.role() = 'authenticated');

COMMIT;
