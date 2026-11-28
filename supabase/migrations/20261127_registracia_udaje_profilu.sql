-- =====================================================================
-- REGISTRÁCIA: MENO, PRIEZVISKO, TELEFÓN, POHLAVIE, ROK NARODENIA, BUDGET
-- (2026-11-27)
-- ---------------------------------------------------------------------
-- prihlasenie.html posiela pri registrácii v metadátach (auth.users.
-- raw_user_meta_data) tieto kľúče:
--   meno, priezvisko, telefon, pohlavie ('zena'|'muz'|'ine'),
--   rok_narodenia, budget ('do20'|'20_50'|'50_100'|'100plus', voliteľný)
--   + podmienky_verzia (ako doteraz).
-- Trigger ich prepíše do public.profiles. Hodnoty sa čistia: čo nesedí
-- (neplatné pohlavie, rok mimo rozsahu…) sa uloží ako NULL, aby chybný
-- vstup nikdy neshodil samotnú registráciu (CHECK constraint na profiles).
-- subscription sa z metadát NEBERIE – zostáva 'free'.
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.on_auth_user_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    new_code     text;
    meta         jsonb := coalesce(NEW.raw_user_meta_data, '{}'::jsonb);
    verzia       text  := nullif(meta ->> 'podmienky_verzia', '');
    prijate_at   timestamptz;
    stary_suhlas boolean := coalesce((meta ->> 'gdpr_suhlas')::boolean, false);
    v_meno       text := left(nullif(btrim(meta ->> 'meno'), ''), 80);
    v_priezvisko text := left(nullif(btrim(meta ->> 'priezvisko'), ''), 80);
    v_telefon    text := left(nullif(btrim(meta ->> 'telefon'), ''), 30);
    v_pohlavie   text := nullif(meta ->> 'pohlavie', '');
    v_budget     text := nullif(meta ->> 'budget', '');
    v_rok        smallint;
BEGIN
    IF verzia IS NOT NULL THEN
        prijate_at := now();
    END IF;

    IF v_pohlavie IS NOT NULL AND v_pohlavie NOT IN ('zena', 'muz', 'ine') THEN
        v_pohlavie := NULL;
    END IF;
    IF v_budget IS NOT NULL AND v_budget NOT IN ('do20', '20_50', '50_100', '100plus') THEN
        v_budget := NULL;
    END IF;
    IF (meta ->> 'rok_narodenia') ~ '^\d{4}$'
       AND (meta ->> 'rok_narodenia')::int BETWEEN 1900 AND 2020 THEN
        v_rok := (meta ->> 'rok_narodenia')::smallint;
    END IF;

    INSERT INTO public.profiles (
        id, meno, priezvisko, telefon, pohlavie, rok_narodenia, budget,
        podmienky_prijate_at, podmienky_verzia, gdpr_suhlas, gdpr_datum
    )
    VALUES (
        NEW.id, v_meno, v_priezvisko, v_telefon, v_pohlavie, v_rok, v_budget,
        prijate_at, verzia,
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

COMMIT;
