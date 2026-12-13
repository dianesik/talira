-- Viac akcií e-shopu pri jednom produkte (napr. „1+1“ aj „Alza Dni“ naraz).
-- Nový stĺpec eshop_akcie_ids (zoznam id z eshop_akcie) v skeneri aj v zľavách.
-- Starý stĺpec eshop_akcia_id ostáva (scrapery ho naďalej vypĺňajú):
--   - keď scraper nastaví eshop_akcia_id, databáza ho sama pridá do zoznamu,
--   - keď admin zmení zoznam, eshop_akcia_id = prvá akcia zo zoznamu (alebo prázdne).
-- Spustiť v Supabase → SQL Editor. Dá sa spustiť aj opakovane.

ALTER TABLE public.scraper_produkty ADD COLUMN IF NOT EXISTS eshop_akcie_ids integer[] NOT NULL DEFAULT '{}';
ALTER TABLE public.zlavy            ADD COLUMN IF NOT EXISTS eshop_akcie_ids integer[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION public.zosuladit_akcie() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.eshop_akcie_ids IS NULL THEN NEW.eshop_akcie_ids := '{}'; END IF;
  IF TG_OP = 'UPDATE' AND NEW.eshop_akcie_ids IS DISTINCT FROM OLD.eshop_akcie_ids THEN
    -- zoznam zmenil admin → hlavná akcia sa riadi zoznamom
    NEW.eshop_akcia_id := NEW.eshop_akcie_ids[1];
  ELSIF NEW.eshop_akcia_id IS NOT NULL AND NOT (NEW.eshop_akcia_id = ANY (NEW.eshop_akcie_ids)) THEN
    -- akciu nastavil scraper → pridá sa do zoznamu
    NEW.eshop_akcie_ids := array_append(NEW.eshop_akcie_ids, NEW.eshop_akcia_id);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS scraper_produkty_zosuladit_akcie ON public.scraper_produkty;
CREATE TRIGGER scraper_produkty_zosuladit_akcie BEFORE INSERT OR UPDATE ON public.scraper_produkty
  FOR EACH ROW EXECUTE FUNCTION public.zosuladit_akcie();

DROP TRIGGER IF EXISTS zlavy_zosuladit_akcie ON public.zlavy;
CREATE TRIGGER zlavy_zosuladit_akcie BEFORE INSERT OR UPDATE ON public.zlavy
  FOR EACH ROW EXECUTE FUNCTION public.zosuladit_akcie();

-- doterajšie prepojenia do zoznamu
UPDATE public.scraper_produkty SET eshop_akcie_ids = ARRAY[eshop_akcia_id]
  WHERE eshop_akcia_id IS NOT NULL AND eshop_akcie_ids = '{}';
UPDATE public.zlavy SET eshop_akcie_ids = ARRAY[eshop_akcia_id]
  WHERE eshop_akcia_id IS NOT NULL AND eshop_akcie_ids = '{}';
