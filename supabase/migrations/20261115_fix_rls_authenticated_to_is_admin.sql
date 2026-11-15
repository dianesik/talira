-- Fix: parfum_znacky_filter a podkategorie_pravidla mali write policy
-- nastavenou na auth.role() = 'authenticated' namiesto is_admin().
-- Kazdy autentifikovany Supabase uzivatel mohol zapisovat do tychto tabuliek.

-- parfum_znacky_filter
DROP POLICY IF EXISTS "znacky_admin_write" ON public.parfum_znacky_filter;
CREATE POLICY "znacky_admin_write" ON public.parfum_znacky_filter
  FOR ALL USING (public.is_admin());

-- podkategorie_pravidla
DROP POLICY IF EXISTS "podkat_admin_write" ON public.podkategorie_pravidla;
CREATE POLICY "podkat_admin_write" ON public.podkategorie_pravidla
  FOR ALL USING (public.is_admin());
