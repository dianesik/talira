-- Prepojenie zlavy → produkty_katalog cez FK produkt_id.
-- Nullable pre spätnú kompatibilitu — existujúce riadky sa naplnia cez migrate-katalog.js

ALTER TABLE public.zlavy
  ADD COLUMN IF NOT EXISTS produkt_id UUID REFERENCES public.produkty_katalog (id);

CREATE INDEX IF NOT EXISTS idx_zlavy_produkt_id
  ON public.zlavy (produkt_id);
