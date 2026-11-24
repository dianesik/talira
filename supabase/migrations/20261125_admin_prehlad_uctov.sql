-- =====================================================================
-- ADMIN: PREHĽAD ZÁKAZNÍCKYCH ÚČTOV (2026-11-25)
-- ---------------------------------------------------------------------
-- auth.users nie je cez API čitateľná (a nemá byť). Admin panel preto
-- číta účty cez tieto funkcie (SECURITY DEFINER), ktoré:
--   - pustia LEN adminov (public.is_admin()), inak vyhodia chybu
--   - vracajú len to, čo admin potrebuje (žiadne heslá ani tokeny)
-- Admin účty (admin_users) sa medzi zákaznícke nepočítajú.
-- =====================================================================

BEGIN;

-- ----------------------------------------------------------------
-- 1) Zoznam účtov
-- ----------------------------------------------------------------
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
    wishlist_pocet       bigint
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
           (SELECT count(*) FROM public.wishlist w WHERE w.user_id = u.id)
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE NOT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.id = u.id)
    ORDER BY u.created_at DESC;
END; $$;

-- ----------------------------------------------------------------
-- 2) Najčastejšie ukladané produkty vo wishlistoch
-- ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_top_wishlist(limit_pocet int DEFAULT 10)
RETURNS TABLE (
    zlava_id   bigint,
    produkt    text,
    eshop      text,
    nova_cena  text,
    aktivna    boolean,
    pocet      bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Prístup len pre adminov' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT w.zlava_id,
           coalesce(z.produkt, max(w.nazov)),
           z.eshop,
           z.nova_cena::text,
           (z.id IS NOT NULL AND coalesce(z.je_aktivna, true)
                AND (z.platna_do IS NULL OR z.platna_do >= current_date)),
           count(*)
    FROM public.wishlist w
    LEFT JOIN public.zlavy z ON z.id = w.zlava_id
    WHERE w.zlava_id IS NOT NULL
    GROUP BY w.zlava_id, z.id, z.produkt, z.eshop, z.nova_cena, z.je_aktivna, z.platna_do
    ORDER BY count(*) DESC, max(w.created_at) DESC
    LIMIT greatest(1, least(limit_pocet, 100));
END; $$;

-- Volať smie len prihlásený (vnútri sa ešte overí is_admin)
REVOKE ALL ON FUNCTION public.admin_prehlad_uctov()   FROM public, anon;
REVOKE ALL ON FUNCTION public.admin_top_wishlist(int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_prehlad_uctov()   TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_top_wishlist(int) TO authenticated;

COMMIT;

-- =====================================================================
-- PO SPUSTENÍ over (prihlásená ako admin v admin.html → záložka Účty),
-- alebo v SQL editore: SELECT proname FROM pg_proc WHERE proname LIKE 'admin_%';
-- =====================================================================
