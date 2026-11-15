-- =====================================================================
-- PARFUMY TAXONÓMIA — oprava podkategórií
-- (2026-11-09)
-- Pred: Dámske parfémy / Pánske parfémy / EDP / EDT / EDC (zmätok)
-- Po:   Dámske / Pánske / Unisex (pohlavie v podkategoria)
--       EDP / EDT / EDC → pole typ_parfumu (separátne)
-- =====================================================================

BEGIN;

-- Zmaž staré parfumové podkategórie
DELETE FROM public.podkategorie_pravidla WHERE kategoria = 'Parfémy';

-- Nové podkategórie: len pohlavie
INSERT INTO public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) VALUES
  ('Parfémy', 'Dámske',  ARRAY['pour femme','for her','for women','dámsky parfum','ženský parfum','femme'], 50),
  ('Parfémy', 'Pánske',  ARRAY['pour homme','for men','for him','pánsky parfum','mužský parfum','homme'], 51),
  ('Parfémy', 'Unisex',  ARRAY['unisex','unisex parfum','neutral','gender neutral','for all'], 52);

-- Pridaj typ_parfumu stĺpec (ak ešte nie je)
ALTER TABLE public.scraper_produkty ADD COLUMN IF NOT EXISTS typ_parfumu text;
ALTER TABLE public.zlavy           ADD COLUMN IF NOT EXISTS typ_parfumu text;

COMMIT;
