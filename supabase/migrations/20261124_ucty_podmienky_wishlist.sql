-- =====================================================================
-- ZÁKAZNÍCKE ÚČTY – PODMIENKY + WISHLIST (2026-11-24)
-- ---------------------------------------------------------------------
-- 1) Súhlas s podmienkami sa už neukladá ako boolean gdpr_suhlas, ale ako
--    DÁTUM prijatia + VERZIA podmienok (dôkaz: kedy a s čím súhlasila).
--    vchod.html posiela v metadátach registrácie:
--      podmienky_prijate_at (ISO čas), podmienky_verzia ('1.0')
--    Trigger ich prepíše do profiles. Staré stĺpce gdpr_suhlas/gdpr_datum
--    zostávajú (kvôli starším účtom), nové registrácie ich už nepoužívajú.
--
-- 2) Wishlist – tabuľka public.wishlist už existuje (20261119). Stĺpec na
--    zľavu sa volá zlava_id (BIGINT → zlavy.id). Doplníme:
--      - unikátnosť (user_id, zlava_id) – ten istý produkt len raz
--      - nazov môže byť prázdny (pri produkte zo zliav ho berieme zo zlavy)
--    RLS „každý vidí len svoje" už platí z 20261119; tu ju len potvrdíme.
-- =====================================================================

BEGIN;

-- ----------------------------------------------------------------
-- 1) PODMIENKY: dátum + verzia v profile
-- ----------------------------------------------------------------
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS podmienky_prijate_at timestamptz,
    ADD COLUMN IF NOT EXISTS podmienky_verzia     text;

CREATE OR REPLACE FUNCTION public.on_auth_user_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    new_code     text;
    meta         jsonb := coalesce(NEW.raw_user_meta_data, '{}'::jsonb);
    verzia       text  := nullif(meta ->> 'podmienky_verzia', '');
    prijate_at   timestamptz;
    stary_suhlas boolean := coalesce((meta ->> 'gdpr_suhlas')::boolean, false);
BEGIN
    -- Čas súhlasu berieme zo servera (now()), nie z prehliadača – ten sa dá
    -- podvrhnúť. Hodnota z metadát slúži len ako signál, že súhlas bol daný.
    IF verzia IS NOT NULL THEN
        prijate_at := now();
    END IF;

    INSERT INTO public.profiles (id, podmienky_prijate_at, podmienky_verzia, gdpr_suhlas, gdpr_datum)
    VALUES (
        NEW.id,
        prijate_at,
        verzia,
        -- spätná kompatibilita: starý boolean nastavíme, ak prišiel súhlas
        (verzia IS NOT NULL) OR stary_suhlas,
        CASE WHEN verzia IS NOT NULL OR stary_suhlas THEN now() END
    );

    INSERT INTO public.notification_prefs (user_id) VALUES (NEW.id);

    LOOP
        new_code := upper(substring(md5(random()::text) FROM 1 FOR 8));
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.referral_codes WHERE kod = new_code);
    END LOOP;
    INSERT INTO public.referral_codes (user_id, kod) VALUES (NEW.id, new_code);

    RETURN NEW;
END; $$;

-- Staršie účty: kto mal gdpr_suhlas = true, dostane dátum prijatia z gdpr_datum.
-- Verziu nevieme – necháme NULL (nevymýšľame dôkaz, ktorý nemáme).
UPDATE public.profiles
SET podmienky_prijate_at = gdpr_datum
WHERE podmienky_prijate_at IS NULL
  AND gdpr_suhlas = true
  AND gdpr_datum IS NOT NULL;

-- ----------------------------------------------------------------
-- 2) WISHLIST
-- ----------------------------------------------------------------
ALTER TABLE public.wishlist ALTER COLUMN nazov DROP NOT NULL;

-- Rovnaký produkt len raz na používateľku (NULL zlava_id = vlastný popis, tie neobmedzujeme)
CREATE UNIQUE INDEX IF NOT EXISTS uq_wishlist_user_zlava
    ON public.wishlist (user_id, zlava_id)
    WHERE zlava_id IS NOT NULL;

-- user_id sa doplní sám z prihlásenej relácie (frontend ho nemusí posielať)
ALTER TABLE public.wishlist ALTER COLUMN user_id SET DEFAULT auth.uid();

ALTER TABLE public.wishlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user vlastny wishlist" ON public.wishlist;
CREATE POLICY "user vlastny wishlist" ON public.wishlist
    FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- Admin vidí všetky wishlisty (štatistiky, čo ľudia chcú)
DROP POLICY IF EXISTS "admin cita vsetky wishlisty" ON public.wishlist;
CREATE POLICY "admin cita vsetky wishlisty" ON public.wishlist
    FOR SELECT USING (public.is_admin());

COMMIT;

-- =====================================================================
-- PO SPUSTENÍ over:
--   SELECT column_name FROM information_schema.columns
--   WHERE table_name = 'profiles' AND column_name LIKE 'podmienky%';
--   SELECT indexname FROM pg_indexes WHERE tablename = 'wishlist';
-- =====================================================================
