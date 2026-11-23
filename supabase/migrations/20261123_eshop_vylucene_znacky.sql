-- =====================================================================
-- JEDNOTNÝ BRAND BLOCKLIST PRE VŠETKY E-SHOPY (2026-11-23)
--
-- Všetkých 5 scraperov (Notino, Vivantis, Teta Drogéria, Sport Vision, Alza)
-- prechádza na blocklist: uloží sa VŠETKO okrem vylúčených značiek.
--
-- Pôvodné tabuľky ostávajú ako archív (scrapery ich už nečítajú):
--   parfum_znacky_filter       (allowlist Notino/Vivantis)
--   kozmetika_vylucene_znacky  (blocklist Teta Drogéria)
--   sport_vylucene_znacky      (blocklist Sport Vision)
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.eshop_vylucene_znacky (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  eshop      text NOT NULL,
  znacka     text NOT NULL CHECK (length(btrim(znacka)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Jedna značka raz na e-shop (bez ohľadu na veľkosť písmen / okrajové medzery)
CREATE UNIQUE INDEX IF NOT EXISTS eshop_vylucene_znacky_eshop_znacka_uniq
  ON public.eshop_vylucene_znacky (eshop, lower(btrim(znacka)));

ALTER TABLE public.eshop_vylucene_znacky ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "eshop_vyluc_read_all"    ON public.eshop_vylucene_znacky;
DROP POLICY IF EXISTS "eshop_vyluc_admin_write" ON public.eshop_vylucene_znacky;
CREATE POLICY "eshop_vyluc_read_all"    ON public.eshop_vylucene_znacky
  FOR SELECT USING (true);
CREATE POLICY "eshop_vyluc_admin_write" ON public.eshop_vylucene_znacky
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ── Presun existujúcich dát ───────────────────────────────────────────

-- Teta Drogéria
INSERT INTO public.eshop_vylucene_znacky (eshop, znacka)
SELECT 'Teta Drogéria', btrim(znacka) FROM public.kozmetika_vylucene_znacky
ON CONFLICT DO NOTHING;

-- Sport Vision (tabuľka mohla byť vytvorená ručne — preto podmienene)
DO $$
BEGIN
  IF to_regclass('public.sport_vylucene_znacky') IS NOT NULL THEN
    INSERT INTO public.eshop_vylucene_znacky (eshop, znacka)
    SELECT 'Sport Vision', btrim(znacka) FROM public.sport_vylucene_znacky
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- Notino / Vivantis: ručne ZABLOKOVANÉ značky z allowlistu.
--   kategoria 'parfum'    → platil pre parfémy oboch e-shopov → Notino aj Vivantis
--   kategoria 'kozmetika' → Vivantis
-- Nové neschválené (je_nova = true) sa NEpresúvajú — tie neboli vedome zablokované.
INSERT INTO public.eshop_vylucene_znacky (eshop, znacka)
SELECT e.eshop, btrim(f.znacka)
FROM public.parfum_znacky_filter f
CROSS JOIN LATERAL (
  SELECT unnest(CASE f.kategoria WHEN 'kozmetika' THEN ARRAY['Vivantis']
                                 ELSE ARRAY['Notino', 'Vivantis'] END) AS eshop
) e
WHERE f.je_povolena = false AND COALESCE(f.je_nova, false) = false
ON CONFLICT DO NOTHING;

-- Sprísni aj staré blocklisty (mali write policy na 'authenticated')
DROP POLICY IF EXISTS "kozm_vyluc_admin_write" ON public.kozmetika_vylucene_znacky;
CREATE POLICY "kozm_vyluc_admin_write" ON public.kozmetika_vylucene_znacky
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

COMMIT;
