-- =====================================================================
-- ZLAVY_HISTORIA – história cien produktov (2026-11-24)
-- ---------------------------------------------------------------------
-- Každý záznam = snímka ceny v danom okamihu:
--   • pri prvom INSERT produktu do zlavy
--   • pri každej zmene ceny počas sync
-- Používa sa na zobrazenie cenového grafu a sledovanie histórie.
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.zlavy_historia (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  zlavy_id        BIGINT      NOT NULL REFERENCES public.zlavy(id) ON DELETE CASCADE,
  nova_cena       NUMERIC,
  povodna_cena    NUMERIC,
  zlavnene_percento NUMERIC,
  je_aktivna      BOOLEAN     NOT NULL DEFAULT true,
  zaznamene_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index pre rýchle načítanie histórie jedného produktu (graf)
CREATE INDEX IF NOT EXISTS idx_zlavy_historia_zlavy_id
  ON public.zlavy_historia (zlavy_id, zaznamene_at DESC);

CREATE INDEX IF NOT EXISTS idx_zlavy_historia_zaznamene
  ON public.zlavy_historia (zaznamene_at DESC);

ALTER TABLE public.zlavy_historia ENABLE ROW LEVEL SECURITY;

-- Verejne čitateľné (rovnaký vzor ako zlavy)
DROP POLICY IF EXISTS "verejne citanie historia" ON public.zlavy_historia;
CREATE POLICY "verejne citanie historia" ON public.zlavy_historia
  FOR SELECT USING (true);

-- Admin zápis (pre prípad priameho vkladania cez authenticated rolu)
DROP POLICY IF EXISTS "admin zapis historia" ON public.zlavy_historia;
CREATE POLICY "admin zapis historia" ON public.zlavy_historia
  FOR INSERT WITH CHECK (public.is_admin());

-- Poznámka: sync skript používa service_role key → obchádza RLS automaticky.

COMMIT;
