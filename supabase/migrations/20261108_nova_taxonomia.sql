-- =====================================================================
-- NOVÁ TAXONÓMIA KATEGÓRIÍ (2026-11-08)
-- ---------------------------------------------------------------------
-- Kozmetika → rozdelená na: Pleť, Kozmetika (makeup), Telo, Vlasy
-- Nové kategórie: Drogéria, Jedlo
-- Existujúce: Technika, Domácnosť, Šport, Zdravie, Parfémy — bez zmeny
-- =====================================================================

BEGIN;

-- Vymaž starú Kozmetiku (rozkladáme ju na nové kategórie)
DELETE FROM public.podkategorie_pravidla WHERE kategoria = 'Kozmetika';

-- ─── PLEŤ (Skincare) ─────────────────────────────────────────────────────────
INSERT INTO public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) VALUES
  ('Pleť', 'Čistenie pleti',    ARRAY['micelárna','odličovač','čistiaci gél','čistiaca pena','odličovacie tampóny','make-up remover'], 60),
  ('Pleť', 'Tonikum a esencia', ARRAY['tonikum','toner','esencia','pleťová voda'], 61),
  ('Pleť', 'Sérum',             ARRAY['sérum','pleťové sérum','ampoule','ampulka'], 62),
  ('Pleť', 'Pleťové krémy',     ARRAY['pleťový krém','denný krém','nočný krém','hydratačný krém','očný krém','anti-aging','anti-wrinkle'], 63),
  ('Pleť', 'Pleťové masky',     ARRAY['pleťová maska','sheet mask','peel-off maska'], 64),
  ('Pleť', 'Opaľovanie',        ARRAY['opaľovací','spf ','sun protection','after sun','samoopaľovací'], 65);

-- ─── KOZMETIKA (Makeup / dekoratívna) ───────────────────────────────────────
INSERT INTO public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) VALUES
  ('Kozmetika', 'Rúž a lesky',         ARRAY['rúž','rtěnka','lesk na pery','lip gloss','lip liner','lip tint'], 70),
  ('Kozmetika', 'Foundation a bázy',   ARRAY['foundation','make-up základ','tónovaný krém','bb krém','cc krém','primer','tinted moisturizer'], 71),
  ('Kozmetika', 'Riasenky',            ARRAY['riasenka','maskara'], 72),
  ('Kozmetika', 'Očné tiene',          ARRAY['očné tiene','eyeshadow','eyeshadow palette','paletka'], 73),
  ('Kozmetika', 'Eyeliner a ceruzky',  ARRAY['eyeliner','ceruzka na oči','kohl','kajal'], 74),
  ('Kozmetika', 'Púder a korektor',    ARRAY['púder','korektor','concealer','setting powder','sypký púder'], 75),
  ('Kozmetika', 'Bronzer a tvárenka',  ARRAY['bronzer','tvárenka','blush','rozjasňovač','highlighter','contouring','kontúrovanie'], 76),
  ('Kozmetika', 'Lak na nechty',       ARRAY['lak na nechty','gel lak','nail polish','nail gel'], 77);

-- ─── TELO (Body) ─────────────────────────────────────────────────────────────
INSERT INTO public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) VALUES
  ('Telo', 'Sprchová kozmetika',    ARRAY['sprchový gél','sprchový krém','sprchový olej','kúpeľová pena','kúpeľová soľ','kúpeľový olej'], 80),
  ('Telo', 'Telové mlieko a krémy', ARRAY['telové mlieko','telový krém','telový olej','telový balzam','body lotion','body cream'], 81),
  ('Telo', 'Dezodoranty',           ARRAY['dezodorant','deodorant','antiperspirant'], 82),
  ('Telo', 'Holenie a depilace',    ARRAY['pena na holenie','gél na holenie','after shave','holiaci','depilačný krém','depilačné'], 83);

-- ─── VLASY (Hair) ────────────────────────────────────────────────────────────
INSERT INTO public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) VALUES
  ('Vlasy', 'Šampóny',              ARRAY['šampón','suchý šampón','dry shampoo'], 90),
  ('Vlasy', 'Kondicionéry',         ARRAY['kondicionér','balzam na vlasy','hair conditioner','hair balm'], 91),
  ('Vlasy', 'Vlasové masky a séra', ARRAY['vlasová maska','vlasový olej','vlasové sérum','vlasová kúra','keratín'], 92),
  ('Vlasy', 'Styling',              ARRAY['gél na vlasy','lak na vlasy','pomáda','hairspray','stylingový krém','hair wax'], 93);

-- ─── DROGÉRIA ────────────────────────────────────────────────────────────────
INSERT INTO public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) VALUES
  ('Drogéria', 'Ústna hygiena',   ARRAY['zubná pasta','zubná kefka','ústna voda','zubná niť','bielenie zubov'], 100),
  ('Drogéria', 'Osobná hygiena',  ARRAY['mydlo','antibakteriálny gél','dezinfekčný gél','vlhčené obrúsky','tuhé mydlo','tekuté mydlo'], 101),
  ('Drogéria', 'Dámska hygiena',  ARRAY['dámske vložky','tampóny','intímna hygiena','menštruačná','intímne'], 102),
  ('Drogéria', 'Papierový tovar', ARRAY['toaletný papier','papierové vreckovky','kuchynské utierky'], 103);

-- ─── JEDLO ───────────────────────────────────────────────────────────────────
INSERT INTO public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) VALUES
  ('Jedlo', 'Sladkosti',      ARRAY['čokoláda','cukrovinka','bonbóny','tyčinka','sladkosti','cereálie','müsli','proteínová tyčinka'], 110),
  ('Jedlo', 'Nápoje',         ARRAY['nápoj','džús','energy drink','smoothie','minerálna voda','sport drink'], 111),
  ('Jedlo', 'Káva a čaj',     ARRAY['káva','kávové kapsuly','čaj','čajové vrecúška','nespresso','dolce gusto','espresso'], 112),
  ('Jedlo', 'Bio a vegánske', ARRAY['bio ','organic','vegánske','vegan','rastlinné mlieko','tofu','tempeh'], 113);

COMMIT;
