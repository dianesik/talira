-- Admin: do prehľadu účtov pridáme preferencie klienta (sledované značky a kategórie),
-- aby Diana videla, o čo má ktorý klient záujem, a vedela sa mu ozvať.
-- Spustiť v Supabase Studio → SQL editor.

BEGIN;

-- Signatúra sa mení (pribudli stĺpce) -> funkciu najprv zahodíme.
DROP FUNCTION IF EXISTS public.admin_prehlad_uctov();

CREATE OR REPLACE FUNCTION public.admin_prehlad_uctov()
RETURNS TABLE (
    id                   uuid,
    email                text,
    registrovana         timestamptz,
    potvrdena            timestamptz,
    posledne_prihlasenie timestamptz,
    meno                 text,
    priezvisko           text,
    subscription         text,
    podmienky_verzia     text,
    podmienky_prijate_at timestamptz,
    wishlist_pocet       bigint,
    znacky               text[],
    kategorie            text[]
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Prístup len pre adminov' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT u.id,
           u.email::text,
           u.created_at,
           u.email_confirmed_at,
           u.last_sign_in_at,
           p.meno,
           p.priezvisko,
           p.subscription,
           p.podmienky_verzia,
           p.podmienky_prijate_at,
           (SELECT count(*) FROM public.wishlist w WHERE w.user_id = u.id),
           (SELECT array_agg(b.znacka ORDER BY b.znacka)
              FROM public.user_brands b WHERE b.user_id = u.id),
           (SELECT array_agg(c.kategoria ORDER BY c.kategoria)
              FROM public.user_categories c WHERE c.user_id = u.id AND c.podkategoria IS NULL)
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE NOT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.id = u.id)
    ORDER BY u.created_at DESC;
END; $$;

REVOKE ALL ON FUNCTION public.admin_prehlad_uctov() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_prehlad_uctov() TO authenticated;

COMMIT;
