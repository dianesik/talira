-- Kedy scraper naposledy videl produkt (a obnovil jeho cenu).
-- Admin ho ukazuje v Skeneri pri každom produkte, aby bolo vidno staré ceny.
-- Scrapery ho nastavujú pri vložení aj pri obnove ceny (store.js, sport-scraper.js).

ALTER TABLE public.scraper_produkty
  ADD COLUMN IF NOT EXISTS naposledy_scrapnute timestamptz;

-- Staré riadky: najlepší odhad je dátum, kedy sa produkt prvý raz uložil.
UPDATE public.scraper_produkty
  SET naposledy_scrapnute = created_at
  WHERE naposledy_scrapnute IS NULL;

ALTER TABLE public.scraper_produkty
  ALTER COLUMN naposledy_scrapnute SET DEFAULT now();
