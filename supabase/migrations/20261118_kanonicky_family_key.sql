-- Pridaj family_key a variant_klic do kanonicky_produkty
-- family_key  = match_key bez volume/odtieňa → zoskupuje varianty (rôzne veľkosti, odtiene)
-- variant_klic = dimenzia odlišujúca variant (napr. "100ml" alebo "208 Elegant Brown")

ALTER TABLE public.kanonicky_produkty
  ADD COLUMN IF NOT EXISTS family_key  TEXT,
  ADD COLUMN IF NOT EXISTS variant_klic TEXT;

-- Dočasný backfill: family_key = match_key kým migrate-match-keys.js neprebehne znova
UPDATE public.kanonicky_produkty
SET family_key = match_key
WHERE family_key IS NULL;

CREATE INDEX IF NOT EXISTS idx_kanonicky_produkty_family_key
  ON public.kanonicky_produkty (family_key);
