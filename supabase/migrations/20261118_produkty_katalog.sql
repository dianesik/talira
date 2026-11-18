-- Katalóg produktov — stabilné UUID identifikátory pre každý produkt
-- Každý produkt má jeden záznam tu navždy, bez ohľadu na počet cenových zmien.
-- Identifikovaný cez odkaz_url (UNIQUE), ktorý je stabilnou adresou produktu u eshopu.

CREATE TABLE IF NOT EXISTS public.produkty_katalog (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  eshop         TEXT        NOT NULL,
  odkaz_url     TEXT        NOT NULL,
  nazov         TEXT,
  brand         TEXT,
  kategoria     TEXT,
  podkategoria  TEXT,
  typ_parfumu   TEXT,
  pohlavie      TEXT,
  obrazok_url   TEXT,
  je_schvaleny  BOOLEAN     NOT NULL DEFAULT false,
  je_aktivny    BOOLEAN     NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT produkty_katalog_odkaz_url_unique UNIQUE (odkaz_url)
);

CREATE INDEX IF NOT EXISTS idx_produkty_katalog_eshop
  ON public.produkty_katalog (eshop);

CREATE INDEX IF NOT EXISTS idx_produkty_katalog_brand
  ON public.produkty_katalog (brand);

CREATE INDEX IF NOT EXISTS idx_produkty_katalog_kategoria
  ON public.produkty_katalog (kategoria);

CREATE INDEX IF NOT EXISTS idx_produkty_katalog_je_aktivny
  ON public.produkty_katalog (je_aktivny) WHERE je_aktivny = true;

-- Auto-aktualizácia updated_at pri každom UPDATE
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_produkty_katalog_updated_at
  BEFORE UPDATE ON public.produkty_katalog
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- RLS
ALTER TABLE public.produkty_katalog ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read produkty_katalog"
  ON public.produkty_katalog FOR SELECT USING (true);

CREATE POLICY "Service role full access produkty_katalog"
  ON public.produkty_katalog FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Admin full access produkty_katalog"
  ON public.produkty_katalog FOR ALL
  USING (is_admin());
