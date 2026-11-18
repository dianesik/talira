-- Kanonické produkty — reálne produkty nezávislé od eshopu.
-- Viacero listingov z rôznych eshopov môže ukazovať na jeden kanonický záznam.
-- Identifikované cez match_key (brand|corename|typ|objem).

CREATE TABLE IF NOT EXISTS public.kanonicky_produkty (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  brand        TEXT,
  nazov        TEXT,
  typ_parfumu  TEXT,
  objem        TEXT,
  kategoria    TEXT,
  match_key    TEXT        NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT kanonicky_produkty_match_key_unique UNIQUE (match_key)
);

CREATE INDEX IF NOT EXISTS idx_kanonicky_produkty_brand
  ON public.kanonicky_produkty (brand);

CREATE INDEX IF NOT EXISTS idx_kanonicky_produkty_kategoria
  ON public.kanonicky_produkty (kategoria);

-- Prepoj produkty_katalog → kanonicky_produkty
ALTER TABLE public.produkty_katalog
  ADD COLUMN IF NOT EXISTS kanonicky_produkt_id UUID REFERENCES public.kanonicky_produkty (id),
  ADD COLUMN IF NOT EXISTS match_key TEXT;

CREATE INDEX IF NOT EXISTS idx_produkty_katalog_kanonicky_id
  ON public.produkty_katalog (kanonicky_produkt_id);

CREATE INDEX IF NOT EXISTS idx_produkty_katalog_match_key
  ON public.produkty_katalog (match_key);

-- RLS
ALTER TABLE public.kanonicky_produkty ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'kanonicky_produkty'
      AND policyname = 'Public read kanonicky_produkty'
  ) THEN
    EXECUTE 'CREATE POLICY "Public read kanonicky_produkty"
      ON public.kanonicky_produkty FOR SELECT USING (true)';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'kanonicky_produkty'
      AND policyname = 'Service role full access kanonicky_produkty'
  ) THEN
    EXECUTE 'CREATE POLICY "Service role full access kanonicky_produkty"
      ON public.kanonicky_produkty FOR ALL
      USING (auth.role() = ''service_role'')
      WITH CHECK (auth.role() = ''service_role'')';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'kanonicky_produkty'
      AND policyname = 'Admin full access kanonicky_produkty'
  ) THEN
    EXECUTE 'CREATE POLICY "Admin full access kanonicky_produkty"
      ON public.kanonicky_produkty FOR ALL
      USING (is_admin())';
  END IF;
END $$;
