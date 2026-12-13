-- OPRAVA č. 2 histórie cien: ceny v zlavy sú double precision, funkcia zapis_cenu_riadok čaká numeric,
-- a bez pretypovania ju databáza nenájde („function zapis_cenu_riadok(text, text, double precision, …)
-- does not exist“) → zmena ceny v zlavy padá. Teraz sa všetko pretypuje výslovne.
-- Spustiť v Supabase → SQL Editor (po 20261213_ceny_historia_oprava.sql).

CREATE OR REPLACE FUNCTION public.zapis_cenu_skener() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_cena numeric; v_nova numeric;
BEGIN
  v_nova := NEW.nova_cena::numeric;
  v_cena := CASE WHEN NEW.kupon_kod IS NOT NULL AND NEW.cena_po_kupone IS NOT NULL THEN NEW.cena_po_kupone::numeric ELSE v_nova END;
  PERFORM public.zapis_cenu_riadok(NEW.eshop::text, NEW.odkaz_url::text, v_cena,
    (CASE WHEN v_cena IS DISTINCT FROM v_nova THEN v_nova END)::numeric,
    NEW.povodna_cena::numeric, NEW.kupon_kod::text, 'skener'::text);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.zapis_cenu_web() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.zapis_cenu_riadok(NEW.eshop::text, NEW.odkaz_url::text, NEW.nova_cena::numeric, NULL::numeric,
    NEW.povodna_cena::numeric, NEW.kupon_kod::text, 'web'::text);
  RETURN NEW;
END $$;
