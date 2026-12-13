-- OPRAVA 20261213_ceny_historia.sql: funkcia zapis_cenu siahala aj pri tabuľke zlavy na stĺpec
-- cena_po_kupone, ktorý zlavy nemá → každá zmena ceny v zlavy padala („record "old" has no field
-- "cena_po_kupone"“). Teraz má každá tabuľka vlastnú funkciu. Spustiť v Supabase → SQL Editor.

-- spoločný zápis: rovnakú cenu ako posledný záznam produktu nezapisuje znova
CREATE OR REPLACE FUNCTION public.zapis_cenu_riadok(p_eshop text, p_url text, p_cena numeric, p_bez numeric,
  p_povodna numeric, p_kod text, p_zdroj text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE posledna record;
BEGIN
  IF p_url IS NULL OR p_eshop IS NULL OR p_cena IS NULL THEN RETURN; END IF;
  SELECT cena, povodna_cena INTO posledna FROM public.ceny_historia
    WHERE eshop = p_eshop AND odkaz_url = p_url ORDER BY zaznamene_at DESC LIMIT 1;
  IF FOUND AND posledna.cena IS NOT DISTINCT FROM p_cena AND posledna.povodna_cena IS NOT DISTINCT FROM p_povodna THEN
    RETURN;
  END IF;
  INSERT INTO public.ceny_historia (eshop, odkaz_url, cena, cena_bez_kodu, povodna_cena, kupon_kod, zdroj)
    VALUES (p_eshop, p_url, p_cena, p_bez, p_povodna, p_kod, p_zdroj);
END $$;

-- Skener: cena s kódom = cena_po_kupone
CREATE OR REPLACE FUNCTION public.zapis_cenu_skener() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_cena numeric;
BEGIN
  v_cena := CASE WHEN NEW.kupon_kod IS NOT NULL AND NEW.cena_po_kupone IS NOT NULL THEN NEW.cena_po_kupone ELSE NEW.nova_cena END;
  PERFORM public.zapis_cenu_riadok(NEW.eshop, NEW.odkaz_url, v_cena,
    CASE WHEN v_cena IS DISTINCT FROM NEW.nova_cena THEN NEW.nova_cena END,
    NEW.povodna_cena, NEW.kupon_kod, 'skener');
  RETURN NEW;
END $$;

-- Web (zlavy): nova_cena už je cena s kódom
CREATE OR REPLACE FUNCTION public.zapis_cenu_web() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.zapis_cenu_riadok(NEW.eshop, NEW.odkaz_url, NEW.nova_cena, NULL, NEW.povodna_cena, NEW.kupon_kod, 'web');
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS scraper_produkty_zapis_cenu ON public.scraper_produkty;
CREATE TRIGGER scraper_produkty_zapis_cenu AFTER INSERT OR UPDATE OF nova_cena, povodna_cena, cena_po_kupone, kupon_kod
  ON public.scraper_produkty FOR EACH ROW EXECUTE FUNCTION public.zapis_cenu_skener();

DROP TRIGGER IF EXISTS zlavy_zapis_cenu ON public.zlavy;
CREATE TRIGGER zlavy_zapis_cenu AFTER INSERT OR UPDATE OF nova_cena, povodna_cena, kupon_kod
  ON public.zlavy FOR EACH ROW EXECUTE FUNCTION public.zapis_cenu_web();

DROP FUNCTION IF EXISTS public.zapis_cenu();
