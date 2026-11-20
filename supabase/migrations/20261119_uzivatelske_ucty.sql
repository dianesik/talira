-- =====================================================================
-- POUŽÍVATEĽSKÉ ÚČTY – TALIRA  (2026-11-19)
-- ---------------------------------------------------------------------
-- Tabuľky:
--   profiles               – profil klienta (meno, vek, pohlavie, tel., budget…)
--   user_brands            – sledované značky
--   user_categories        – sledované kategórie / podkategórie
--   wishlist               – konkrétne produkty (link alebo popis)
--   shopping_list          – voľný opis čo chcú + AI-parsované štruktúrované dáta
--   notification_prefs     – kedy a ako dostávať notifikácie
--   referral_codes         – referral kód každého usera
-- ---------------------------------------------------------------------
-- RLS: každý vidí a mení IBA svoje záznamy.
-- =====================================================================

BEGIN;

-- ----------------------------------------------------------------
-- 1) PROFILES
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id              uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    meno            text,
    priezvisko      text,
    telefon         text,
    -- pohlavie: 'zena' | 'muz' | 'ine' | NULL (nevyplnené)
    pohlavie        text CHECK (pohlavie IN ('zena', 'muz', 'ine')),
    -- rok narodenia namiesto veku – nevyžaduje ročnú aktualizáciu
    rok_narodenia   smallint CHECK (rok_narodenia BETWEEN 1900 AND 2020),
    -- budget: 'do20' | '20_50' | '50_100' | '100plus' | NULL
    budget          text CHECK (budget IN ('do20', '20_50', '50_100', '100plus')),
    -- subscription: 'free' | 'active' | 'expired' | 'cancelled'
    subscription    text NOT NULL DEFAULT 'free'
                    CHECK (subscription IN ('free', 'active', 'expired', 'cancelled')),
    subscription_do timestamptz,
    gdpr_suhlas     boolean NOT NULL DEFAULT false,
    gdpr_datum      timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user cita vlastny profil" ON public.profiles;
CREATE POLICY "user cita vlastny profil" ON public.profiles
    FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "user meni vlastny profil" ON public.profiles;
CREATE POLICY "user meni vlastny profil" ON public.profiles
    FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "user vytvori profil" ON public.profiles;
CREATE POLICY "user vytvori profil" ON public.profiles
    FOR INSERT WITH CHECK (auth.uid() = id);

-- Admin vidí všetky profily
DROP POLICY IF EXISTS "admin cita vsetky profily" ON public.profiles;
CREATE POLICY "admin cita vsetky profily" ON public.profiles
    FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "admin meni vsetky profily" ON public.profiles;
CREATE POLICY "admin meni vsetky profily" ON public.profiles
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Trigger: updated_at automaticky
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Po registrácii (auth.users INSERT) automaticky vytvor prázdny profil + referral kód
CREATE OR REPLACE FUNCTION public.on_auth_user_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    new_code text;
BEGIN
    INSERT INTO public.profiles (id) VALUES (NEW.id);
    -- Generuj unikátny 8-znakový referral kód
    LOOP
        new_code := upper(substring(md5(random()::text) FROM 1 FOR 8));
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.referral_codes WHERE kod = new_code);
    END LOOP;
    INSERT INTO public.referral_codes (user_id, kod) VALUES (NEW.id, new_code);
    RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_on_auth_user_created ON auth.users;
CREATE TRIGGER trg_on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.on_auth_user_created();

-- ----------------------------------------------------------------
-- 2) REFERRAL KÓDY
--    (vytvorené pred profilom kôli triggeru vyššie)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_codes (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    kod         text NOT NULL UNIQUE,
    pouzity     integer NOT NULL DEFAULT 0,
    created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user cita vlastny referral" ON public.referral_codes;
CREATE POLICY "user cita vlastny referral" ON public.referral_codes
    FOR SELECT USING (auth.uid() = user_id);

-- Kód môže overiť ktokoľvek (pri registrácii) – čítanie len kódu (nie user_id)
DROP POLICY IF EXISTS "overenie referral kodu" ON public.referral_codes;
CREATE POLICY "overenie referral kodu" ON public.referral_codes
    FOR SELECT USING (true);

-- ----------------------------------------------------------------
-- 3) SLEDOVANÉ ZNAČKY
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_brands (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    znacka      text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, znacka)
);

ALTER TABLE public.user_brands ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user vlastne znacky" ON public.user_brands;
CREATE POLICY "user vlastne znacky" ON public.user_brands
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- ----------------------------------------------------------------
-- 4) SLEDOVANÉ KATEGÓRIE / PODKATEGÓRIE
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_categories (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    kategoria       text NOT NULL,
    -- NULL = celá kategória, inak konkrétna podkategória
    podkategoria    text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, kategoria, podkategoria)
);

ALTER TABLE public.user_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user vlastne kategorie" ON public.user_categories;
CREATE POLICY "user vlastne kategorie" ON public.user_categories
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- ----------------------------------------------------------------
-- 5) WISHLIST
--    Konkrétny produkt (link alebo popis) – notifikácia ak zlacnie
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.wishlist (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nazov           text NOT NULL,
    url             text,
    -- zlava_id: ak sa zhoduje s existujúcim produktom v DB
    zlava_id        bigint REFERENCES public.zlavy(id) ON DELETE SET NULL,
    cena_pri_pridani numeric(10,2),
    cena_target     numeric(10,2),  -- notifikuj ak cena klesne pod túto hodnotu
    notifikovany    boolean NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.wishlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user vlastny wishlist" ON public.wishlist;
CREATE POLICY "user vlastny wishlist" ON public.wishlist
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_wishlist_updated_at ON public.wishlist;
CREATE TRIGGER trg_wishlist_updated_at
    BEFORE UPDATE ON public.wishlist
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------
-- 6) SHOPPING LIST
--    Voľný opis + AI-parsované dáta; notifikácia ak sa nájde zhoda
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shopping_list (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    popis_raw       text NOT NULL,         -- čo user napísal
    -- AI-parsované štruktúrované dáta (JSON):
    -- { category, subcategory, gender, brands[], price_max, keywords[], notes }
    ai_data         jsonb,
    ai_spracovany   boolean NOT NULL DEFAULT false,
    -- posledná nájdená zhoda
    posledna_zhoda  timestamptz,
    aktivny         boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.shopping_list ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user vlastny shopping list" ON public.shopping_list;
CREATE POLICY "user vlastny shopping list" ON public.shopping_list
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_shopping_list_updated_at ON public.shopping_list;
CREATE TRIGGER trg_shopping_list_updated_at
    BEFORE UPDATE ON public.shopping_list
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------
-- 7) NOTIFIKAČNÉ PREFERENCIE
--    Jeden riadok na usera; vytvorí sa s profilom (default = email, hneď)
-- ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_prefs (
    user_id         uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    -- kanály
    email           boolean NOT NULL DEFAULT true,
    sms             boolean NOT NULL DEFAULT false,
    -- digest: 'immediately' | 'daily_morning' | 'weekly'
    frekvencia      text NOT NULL DEFAULT 'immediately'
                    CHECK (frekvencia IN ('immediately', 'daily_morning', 'weekly')),
    -- čas pre daily_morning digest (hodina 0–23)
    cas_hodina      smallint NOT NULL DEFAULT 8 CHECK (cas_hodina BETWEEN 0 AND 23),
    -- wishlist & shopping list notifikácie
    wishlist_notif  boolean NOT NULL DEFAULT true,
    shopping_notif  boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notification_prefs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user vlastne notif prefs" ON public.notification_prefs;
CREATE POLICY "user vlastne notif prefs" ON public.notification_prefs
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_notif_prefs_updated_at ON public.notification_prefs;
CREATE TRIGGER trg_notif_prefs_updated_at
    BEFORE UPDATE ON public.notification_prefs
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Vytvor notifikačné preferencie spolu s profilom
CREATE OR REPLACE FUNCTION public.on_auth_user_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    new_code text;
BEGIN
    INSERT INTO public.profiles (id) VALUES (NEW.id);
    INSERT INTO public.notification_prefs (user_id) VALUES (NEW.id);
    LOOP
        new_code := upper(substring(md5(random()::text) FROM 1 FOR 8));
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.referral_codes WHERE kod = new_code);
    END LOOP;
    INSERT INTO public.referral_codes (user_id, kod) VALUES (NEW.id, new_code);
    RETURN NEW;
END; $$;

-- ----------------------------------------------------------------
-- 8) INDEXY pre výkon
-- ----------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_user_brands_user_id      ON public.user_brands(user_id);
CREATE INDEX IF NOT EXISTS idx_user_categories_user_id  ON public.user_categories(user_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_user_id         ON public.wishlist(user_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_zlava_id        ON public.wishlist(zlava_id);
CREATE INDEX IF NOT EXISTS idx_shopping_list_user_id    ON public.shopping_list(user_id);
CREATE INDEX IF NOT EXISTS idx_shopping_list_ai_data    ON public.shopping_list USING gin(ai_data);
CREATE INDEX IF NOT EXISTS idx_referral_codes_kod       ON public.referral_codes(kod);

COMMIT;

-- =====================================================================
-- PO SPUSTENÍ:
--   1. Spusti v Supabase SQL editore (bez transakcií ak sa CREATE TRIGGER
--      na auth.users sťažuje – triggery na auth schéme vyžadujú owner perms)
--   2. Over: SELECT * FROM pg_tables WHERE schemaname = 'public'
--      → mali by sa objaviť: profiles, user_brands, user_categories,
--        wishlist, shopping_list, notification_prefs, referral_codes
--   3. Over trigger: SELECT * FROM pg_trigger WHERE tgname = 'trg_on_auth_user_created'
-- =====================================================================
