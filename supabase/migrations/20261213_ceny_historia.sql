-- História cien pre graf v admine (2026-12-13).
-- Jeden riadok = cena produktu v danom čase (podľa e-shopu a odkazu, teda rovnaká pre Skener aj web).
-- Zapisuje ju databáza sama: pri každom vložení alebo zmene ceny v scraper_produkty alebo zlavy
-- (scrapery, recheck, admin). Rovnaká cena ako posledný záznam sa nezapisuje znova.
--   cena          = čo zákazník zaplatí (s kódom, ak ho produkt má)
--   cena_bez_kodu = cena pred kódom (len keď je kód)
-- Spustiť v Supabase → SQL Editor. Dá sa spustiť aj opakovane (doplnenie starých údajov len raz).

CREATE TABLE IF NOT EXISTS public.ceny_historia (
  id            bigserial PRIMARY KEY,
  eshop         text NOT NULL,
  odkaz_url     text NOT NULL,
  cena          numeric,
  cena_bez_kodu numeric,
  povodna_cena  numeric,
  kupon_kod     text,
  zdroj         text,                                    -- skener | web | stare
  zaznamene_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ceny_historia_produkt ON public.ceny_historia (eshop, odkaz_url, zaznamene_at);

ALTER TABLE public.ceny_historia ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "citanie ceny_historia" ON public.ceny_historia;
CREATE POLICY "citanie ceny_historia" ON public.ceny_historia FOR SELECT USING (true);   -- ceny sú aj tak verejné

CREATE OR REPLACE FUNCTION public.zapis_cenu() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cena numeric; v_bez numeric; v_kod text; v_zdroj text;
  posledna record;
BEGIN
  IF NEW.odkaz_url IS NULL OR NEW.eshop IS NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'scraper_produkty' THEN
    v_kod   := NEW.kupon_kod;
    v_cena  := CASE WHEN NEW.kupon_kod IS NOT NULL AND NEW.cena_po_kupone IS NOT NULL THEN NEW.cena_po_kupone ELSE NEW.nova_cena END;
    v_bez   := CASE WHEN v_cena IS DISTINCT FROM NEW.nova_cena THEN NEW.nova_cena END;
    v_zdroj := 'skener';
  ELSE
    v_kod := NEW.kupon_kod; v_cena := NEW.nova_cena; v_bez := NULL; v_zdroj := 'web';
  END IF;
  IF v_cena IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND v_cena IS NOT DISTINCT FROM
     (CASE WHEN TG_TABLE_NAME = 'scraper_produkty' AND OLD.kupon_kod IS NOT NULL AND OLD.cena_po_kupone IS NOT NULL THEN OLD.cena_po_kupone ELSE OLD.nova_cena END)
     AND NEW.povodna_cena IS NOT DISTINCT FROM OLD.povodna_cena THEN
    RETURN NEW;   -- cena sa nezmenila
  END IF;
  SELECT cena, povodna_cena INTO posledna FROM public.ceny_historia
    WHERE eshop = NEW.eshop AND odkaz_url = NEW.odkaz_url ORDER BY zaznamene_at DESC LIMIT 1;
  IF FOUND AND posledna.cena IS NOT DISTINCT FROM v_cena AND posledna.povodna_cena IS NOT DISTINCT FROM NEW.povodna_cena THEN
    RETURN NEW;   -- to isté už zapísal Skener alebo web
  END IF;
  INSERT INTO public.ceny_historia (eshop, odkaz_url, cena, cena_bez_kodu, povodna_cena, kupon_kod, zdroj)
    VALUES (NEW.eshop, NEW.odkaz_url, v_cena, v_bez, NEW.povodna_cena, v_kod, v_zdroj);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS scraper_produkty_zapis_cenu ON public.scraper_produkty;
CREATE TRIGGER scraper_produkty_zapis_cenu AFTER INSERT OR UPDATE OF nova_cena, povodna_cena, cena_po_kupone, kupon_kod
  ON public.scraper_produkty FOR EACH ROW EXECUTE FUNCTION public.zapis_cenu();

DROP TRIGGER IF EXISTS zlavy_zapis_cenu ON public.zlavy;
CREATE TRIGGER zlavy_zapis_cenu AFTER INSERT OR UPDATE OF nova_cena, povodna_cena, kupon_kod
  ON public.zlavy FOR EACH ROW EXECUTE FUNCTION public.zapis_cenu();

-- Doplnenie starých údajov (len keď je tabuľka prázdna):
--   1. zmeny cien, ktoré zapisoval recheck a synchronizácia (zlavy_historia)
--   2. cena zo Skenera v čase, keď ju scraper naposledy videl
--   3. cena na webe v čase zverejnenia, ak o produkte nič iné nevieme
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ceny_historia) THEN
    INSERT INTO public.ceny_historia (eshop, odkaz_url, cena, povodna_cena, kupon_kod, zdroj, zaznamene_at)
      SELECT z.eshop, z.odkaz_url, h.nova_cena, h.povodna_cena, z.kupon_kod, 'stare', h.zaznamene_at
      FROM public.zlavy_historia h JOIN public.zlavy z ON z.id = h.zlavy_id
      WHERE z.odkaz_url IS NOT NULL AND z.eshop IS NOT NULL AND h.nova_cena IS NOT NULL;

    INSERT INTO public.ceny_historia (eshop, odkaz_url, cena, cena_bez_kodu, povodna_cena, kupon_kod, zdroj, zaznamene_at)
      SELECT s.eshop, s.odkaz_url,
             CASE WHEN s.kupon_kod IS NOT NULL AND s.cena_po_kupone IS NOT NULL THEN s.cena_po_kupone ELSE s.nova_cena END,
             CASE WHEN s.kupon_kod IS NOT NULL AND s.cena_po_kupone IS NOT NULL THEN s.nova_cena END,
             s.povodna_cena, s.kupon_kod, 'stare', COALESCE(s.naposledy_scrapnute, s.created_at)
      FROM public.scraper_produkty s
      WHERE s.odkaz_url IS NOT NULL AND s.eshop IS NOT NULL AND s.nova_cena IS NOT NULL;

    INSERT INTO public.ceny_historia (eshop, odkaz_url, cena, povodna_cena, kupon_kod, zdroj, zaznamene_at)
      SELECT z.eshop, z.odkaz_url, z.nova_cena, z.povodna_cena, z.kupon_kod, 'stare', z.created_at
      FROM public.zlavy z
      WHERE z.odkaz_url IS NOT NULL AND z.eshop IS NOT NULL AND z.nova_cena IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM public.ceny_historia c WHERE c.eshop = z.eshop AND c.odkaz_url = z.odkaz_url);

    -- 4. dnešná cena na webe, ak sa líši od posledného záznamu (napr. recheck zmenil cenu bez zápisu)
    INSERT INTO public.ceny_historia (eshop, odkaz_url, cena, povodna_cena, kupon_kod, zdroj, zaznamene_at)
      SELECT z.eshop, z.odkaz_url, z.nova_cena, z.povodna_cena, z.kupon_kod, 'web', now()
      FROM public.zlavy z
      JOIN LATERAL (SELECT c.cena, c.povodna_cena FROM public.ceny_historia c
                    WHERE c.eshop = z.eshop AND c.odkaz_url = z.odkaz_url ORDER BY c.zaznamene_at DESC LIMIT 1) p ON true
      WHERE z.je_aktivna AND z.nova_cena IS NOT NULL
        AND (p.cena IS DISTINCT FROM z.nova_cena OR p.povodna_cena IS DISTINCT FROM z.povodna_cena);
  END IF;
END $$;
