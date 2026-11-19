-- =====================================================================
-- KOZMETIKA VYLÚČENÉ ZNAČKY (2026-11-19)
-- Blocklist značiek pre kozmetické scrapery (Teta Drogéria a pod.).
-- Produkt, ktorého názov obsahuje niektorú zo značiek, sa VYNECHÁ.
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.kozmetika_vylucene_znacky (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  znacka    text NOT NULL,
  UNIQUE(znacka)
);

ALTER TABLE public.kozmetika_vylucene_znacky ENABLE ROW LEVEL SECURITY;

CREATE POLICY "kozm_vyluc_read_all"    ON public.kozmetika_vylucene_znacky FOR SELECT USING (true);
CREATE POLICY "kozm_vyluc_admin_write" ON public.kozmetika_vylucene_znacky FOR ALL    USING (auth.role() = 'authenticated');

COMMIT;
