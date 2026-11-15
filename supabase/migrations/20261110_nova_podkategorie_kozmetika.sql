-- =====================================================================
-- NOVÉ PODKATEGÓRIE KOZMETIKY (2026-11-10)
-- ---------------------------------------------------------------------
-- Pridáva/aktualizuje podkategórie pre kozmetiku:
--   Kozmetika: Riasenky → Riasenky a mihalnice, nové Nechty
--   Vlasy: split Vlasové masky a séra → Vlasové masky + Vlasové séra, nové Farby na vlasy
--
-- POZOR — mismatch kategórií:
--   podkategorie_pravidla používa: Vlasy, Kozmetika (nova_taxonomia)
--   kozmetika-auto.js / zlavy.kategoria používa: Vlasová kozmetika, Dekoratívna kozmetika
--   Zladiť v budúcej migrácii ak UI filtre majú zobrazovať kozmetiku správne.
-- =====================================================================

BEGIN;

-- ─── Kozmetika: Riasenky → Riasenky a mihalnice ──────────────────────────────
UPDATE public.podkategorie_pravidla
SET
  podkategoria = 'Riasenky a mihalnice',
  keywords     = ARRAY['riasenka','maskara','mihalnice','false lash','umelé mihalnice','strip lashes']
WHERE kategoria = 'Kozmetika' AND podkategoria = 'Riasenky';

-- ─── Kozmetika: Nechty (akrylové sady, nail kity — nie lak na nechty) ────────
INSERT INTO public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) VALUES
  ('Kozmetika', 'Nechty',
   ARRAY['akrylový','acrylic nails','nail extension','nail kit','quick dip','dip powder','gel builder','uv gel na nechty'],
   78);

-- ─── Vlasy: split "Vlasové masky a séra" na dve podkategórie ─────────────────
DELETE FROM public.podkategorie_pravidla
WHERE kategoria = 'Vlasy' AND podkategoria = 'Vlasové masky a séra';

INSERT INTO public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) VALUES
  ('Vlasy', 'Vlasové masky',
   ARRAY['vlasová maska','vlasová kúra','keratín','hair mask','vlasový zábal','deep conditioner'],
   92),
  ('Vlasy', 'Vlasové séra',
   ARRAY['vlasový olej','vlasové sérum','hair serum','hair oil','mlieko na vlasy','hair milk','proti vypadávaniu','hair loss','vlasová ampulka'],
   93);

-- ─── Vlasy: Suché šampóny (pred Šampóny, aby dry shampoo nezapadol do šampónov) ──
INSERT INTO public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) VALUES
  ('Vlasy', 'Suché šampóny',
   ARRAY['suchý šampón','suchy sampon','dry shampoo','sec shampoo','shampoo sec'],
   90);

-- ─── Vlasy: Farby na vlasy ────────────────────────────────────────────────────
INSERT INTO public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) VALUES
  ('Vlasy', 'Farby na vlasy',
   ARRAY['farba na vlasy','hair color','hair colour','hair dye','farbenie vlasov','tónovacia farba','zafarbenie vlasov','vlasová farba'],
   95);

COMMIT;
