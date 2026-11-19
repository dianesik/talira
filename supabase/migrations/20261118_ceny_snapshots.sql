-- História cien — každý scrape run pridá jeden riadok za deň.
-- Nikdy sa neprepíše, len rastie. Umožňuje cenové grafy a sledovanie trendov.
-- Závisí od: produkty_katalog, eshop_akcie

CREATE TABLE IF NOT EXISTS public.ceny_snapshots (
  id                  BIGSERIAL    PRIMARY KEY,
  produkt_id          UUID         NOT NULL REFERENCES public.produkty_katalog (id) ON DELETE CASCADE,
  eshop               TEXT,
  datum               DATE         NOT NULL DEFAULT CURRENT_DATE,
  cena                NUMERIC(10,2),
  povodna_cena        NUMERIC(10,2),
  zlavnene_percento   NUMERIC(5,2),
  kupon_kod           TEXT,
  cena_po_kupone      NUMERIC(10,2),
  eshop_akcia_id      INTEGER      REFERENCES public.eshop_akcie (id),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT ceny_snapshots_unique_day UNIQUE (produkt_id, datum)
);

CREATE INDEX IF NOT EXISTS idx_ceny_snapshots_produkt_id
  ON public.ceny_snapshots (produkt_id);

CREATE INDEX IF NOT EXISTS idx_ceny_snapshots_datum
  ON public.ceny_snapshots (datum DESC);

-- RLS
ALTER TABLE public.ceny_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read ceny_snapshots"
  ON public.ceny_snapshots FOR SELECT USING (true);

CREATE POLICY "Service role full access ceny_snapshots"
  ON public.ceny_snapshots FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Admin full access ceny_snapshots"
  ON public.ceny_snapshots FOR ALL
  USING (is_admin());
