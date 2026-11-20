-- =====================================================================
-- GDPR SÚHLAS Z REGISTRÁCIE DO PROFILU (2026-11-20)
-- ---------------------------------------------------------------------
-- vchod.html posiela pri registrácii gdpr_suhlas + gdpr_datum v metadátach
-- (auth.users.raw_user_meta_data). Trigger ich teraz prepíše do profiles,
-- aby bol súhlas zaznamenaný aj s časom (dôkaz súhlasu podľa GDPR).
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.on_auth_user_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    new_code text;
    suhlas   boolean := coalesce((NEW.raw_user_meta_data ->> 'gdpr_suhlas')::boolean, false);
BEGIN
    INSERT INTO public.profiles (id, gdpr_suhlas, gdpr_datum)
    VALUES (NEW.id, suhlas, CASE WHEN suhlas THEN now() END);

    INSERT INTO public.notification_prefs (user_id) VALUES (NEW.id);

    LOOP
        new_code := upper(substring(md5(random()::text) FROM 1 FOR 8));
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.referral_codes WHERE kod = new_code);
    END LOOP;
    INSERT INTO public.referral_codes (user_id, kod) VALUES (NEW.id, new_code);

    RETURN NEW;
END; $$;

-- Doplň súhlas pre účty, ktoré vznikli pred touto opravou
UPDATE public.profiles p
SET gdpr_suhlas = true,
    gdpr_datum  = coalesce(p.gdpr_datum, u.created_at)
FROM auth.users u
WHERE u.id = p.id
  AND p.gdpr_suhlas = false
  AND (u.raw_user_meta_data ->> 'gdpr_suhlas')::boolean IS TRUE;

COMMIT;
