-- =====================================================================
-- PARFUM ZNAČKY FILTER (2026-11-09)
-- Allowlist/blocklist pre scrapovanie parfumov.
-- je_povolena=true → scraper uloží, false → preskočí.
-- Produkty zo značky, ktorá nie je v zozname, sa automaticky VYNECHAJÚ.
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.parfum_znacky_filter (
  id          uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  znacka      text    NOT NULL,
  je_povolena boolean NOT NULL DEFAULT true,
  UNIQUE(znacka)
);

ALTER TABLE public.parfum_znacky_filter ENABLE ROW LEVEL SECURITY;

CREATE POLICY "znacky_read_all"    ON public.parfum_znacky_filter FOR SELECT USING (true);
CREATE POLICY "znacky_admin_write" ON public.parfum_znacky_filter FOR ALL    USING (auth.role() = 'authenticated');

-- Seed: základné luxusné a designer značky (použi admin panel na úpravu)
INSERT INTO public.parfum_znacky_filter (znacka, je_povolena) VALUES
  -- Luxusné
  ('Chanel',           true),
  ('Dior',             true),
  ('Christian Dior',   true),
  ('Hermès',           true),
  ('Guerlain',         true),
  ('Tom Ford',         true),
  ('Jo Malone',        true),
  ('Byredo',           true),
  ('Maison Margiela',  true),
  ('Diptyque',         true),
  ('Le Labo',          true),
  ('Acqua di Parma',   true),
  ('Creed',            true),
  -- Designer
  ('Yves Saint Laurent', true),
  ('YSL',              true),
  ('Givenchy',         true),
  ('Lancôme',          true),
  ('Paco Rabanne',     true),
  ('Rabanne',          true),
  ('Carolina Herrera', true),
  ('Versace',          true),
  ('Dolce & Gabbana',  true),
  ('Giorgio Armani',   true),
  ('Armani',           true),
  ('Hugo Boss',        true),
  ('Burberry',         true),
  ('Calvin Klein',     true),
  ('Marc Jacobs',      true),
  ('Viktor & Rolf',    true),
  ('Mugler',           true),
  ('Jean Paul Gaultier', true),
  ('Issey Miyake',     true),
  ('Kenzo',            true),
  ('Lacoste',          true),
  ('Ralph Lauren',     true),
  ('Narciso Rodriguez', true),
  ('Valentino',        true),
  ('Gucci',            true),
  ('Loewe',            true),
  ('Balenciaga',       true),
  ('Montblanc',        true),
  ('Davidoff',         true),
  ('Joop',             true),
  ('Azzaro',           true),
  ('Cartier',          true),
  ('Bvlgari',          true),
  ('Bulgari',          true),
  ('Salvatore Ferragamo', true),
  ('Prada',            true),
  ('Bottega Veneta',   true),
  -- SK/CZ obľúbené
  ('Antonio Banderas', true),
  ('David Beckham',    true),
  ('Trussardi',        true),
  ('Escada',           true),
  ('Nina Ricci',       true),
  ('Cacharel',         true),
  ('Mexx',             true),
  ('Chopard',          true)
ON CONFLICT (znacka) DO NOTHING;

COMMIT;
