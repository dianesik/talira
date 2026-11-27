-- =====================================================================
-- ZLAVY — pridanie kupon_kod stĺpca (2026-11-19)
-- Pre produkty scrapované s kuponovým kódom (napr. Sport Vision BF).
-- nova_cena v zlavy = cena_po_kupone (finálna cena s kódom).
-- kupon_kod = kód ktorý treba zadať v košíku (napr. "BF").
-- =====================================================================

BEGIN;

ALTER TABLE public.zlavy ADD COLUMN IF NOT EXISTS kupon_kod text;

COMMIT;
