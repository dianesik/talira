-- Kód výrobcu pre párovanie rovnakého produktu v Sport Vision a A3 Sport.
-- Databáza si ho vypĺňa sama z adresy obrázka (scraper ani admin ho nemusia posielať).
-- Spustiť v Supabase → SQL Editor. Dá sa spustiť aj opakovane.

ALTER TABLE public.scraper_produkty ADD COLUMN IF NOT EXISTS kod_vyrobcu text;
ALTER TABLE public.zlavy            ADD COLUMN IF NOT EXISTS kod_vyrobcu text;

CREATE OR REPLACE FUNCTION public.vypln_kod_vyrobcu() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.eshop IN ('Sport Vision', 'A3 Sport') THEN
    NEW.kod_vyrobcu := coalesce(
      upper(substring(NEW.obrazok_url from '/slike_proizvoda/media/[^/]+/([^/]+)/images/')),
      NEW.kod_vyrobcu);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS scraper_produkty_kod_vyrobcu ON public.scraper_produkty;
CREATE TRIGGER scraper_produkty_kod_vyrobcu BEFORE INSERT OR UPDATE ON public.scraper_produkty
  FOR EACH ROW EXECUTE FUNCTION public.vypln_kod_vyrobcu();

DROP TRIGGER IF EXISTS zlavy_kod_vyrobcu ON public.zlavy;
CREATE TRIGGER zlavy_kod_vyrobcu BEFORE INSERT OR UPDATE ON public.zlavy
  FOR EACH ROW EXECUTE FUNCTION public.vypln_kod_vyrobcu();

-- doplnenie existujúcich záznamov
UPDATE public.scraper_produkty SET kod_vyrobcu = upper(substring(obrazok_url from '/slike_proizvoda/media/[^/]+/([^/]+)/images/'))
  WHERE eshop IN ('Sport Vision', 'A3 Sport') AND kod_vyrobcu IS NULL;
UPDATE public.zlavy SET kod_vyrobcu = upper(substring(obrazok_url from '/slike_proizvoda/media/[^/]+/([^/]+)/images/'))
  WHERE eshop IN ('Sport Vision', 'A3 Sport') AND kod_vyrobcu IS NULL;

CREATE INDEX IF NOT EXISTS scraper_produkty_kod_vyrobcu_idx ON public.scraper_produkty (kod_vyrobcu) WHERE kod_vyrobcu IS NOT NULL;
CREATE INDEX IF NOT EXISTS zlavy_kod_vyrobcu_idx            ON public.zlavy (kod_vyrobcu)            WHERE kod_vyrobcu IS NOT NULL;

-- Prehľad spárovaných produktov (len na čítanie v SQL Editore):
--   SELECT * FROM public.sparovane_produkty LIMIT 50;
CREATE OR REPLACE VIEW public.sparovane_produkty WITH (security_invoker = true) AS
  SELECT kod_vyrobcu, count(DISTINCT eshop) AS pocet_eshopov,
         string_agg(eshop || ': ' || produkt || ' — ' || nova_cena || ' €', ' | ' ORDER BY nova_cena) AS ponuky
  FROM public.zlavy
  WHERE kod_vyrobcu IS NOT NULL AND je_aktivna IS NOT FALSE
  GROUP BY kod_vyrobcu
  HAVING count(DISTINCT eshop) > 1;
